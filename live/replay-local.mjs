// Offline replay of entire mic segments including pauses and background speech.
// No API keys, real microphone or edits to the presenter's browser profile.
// Use --trace only for local inspection. It includes private transcripts.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { browserForChecks } from './browser.mjs'

const args = process.argv.slice(2)
const files = args.filter((a) => !a.startsWith('--'))
if (!files.length) throw Error('Pass one or more pen recordings with audio.')
const browser = await browserForChecks()
const origin = 'http://127.0.0.1:' + Number(process.env.PORT || 8766)
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin === origin && u.pathname !== '/realtime') return r.continue()
    return r.abort()
  })
  await page.goto(origin + '/live.css')
  await page.setContent('<link rel="stylesheet" href="/live.css">')
  await page.evaluate(async () => {
    const { local } = await import('/inputs.js')
    await local('/speech/warm', '')
    await document.fonts.ready
  })
  for (const file of files) {
    const { audio, dots, raw, frame, format, diagnostics } = JSON.parse(await readFile(file))
    if (!audio?.some((s) => s.src)) continue
    // A 32 ms analysis window can start at any point in real speech.
    for (const offsetMs of args.includes('--offsets') ? [0, 4, 8, 12, 16, 20, 24, 28] : [0]) {
      const turns = []
      for (const segment of audio) {
        if (!segment.src?.startsWith('data:audio/')) continue
        turns.push(...(await page.evaluate(listen, { ...segment, offsetMs })))
      }
      const reset = diagnostics?.events?.some((e) => e.id === 'reset' && e.ms < dots[0]?.ms)
      const report = await page.evaluate(simulate, {
        take: { dots, raw, frame: reset ? null : frame, format },
        turns,
      })
      const output = { file: basename(file), offsetMs, ...report }
      if (!args.includes('--trace')) {
        delete output.texts
        output.turns = output.turns.map(({ text, edits, error, ...t }) => ({
          ...t,
          kinds: edits?.map((e) => e.kind),
        }))
      }
      console.log(JSON.stringify(output))
    }
  }
} finally {
  await browser.close()
}

async function listen({ src, startMs, offsetMs }) {
  const { localSegments } = await import('/local-segments.mjs')
  const { local } = await import('/inputs.js')
  const ctx = new OfflineAudioContext(1, 1, 16000)
  const decoded = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer())
  const audio = new Float32Array(decoded.length + offsetMs * 16)
  audio.set(decoded.getChannelData(0), offsetMs * 16)
  startMs -= offsetMs
  const worker = new Worker('/wire/speech-meter.worker.js', { type: 'module' })
  const clips = []
  let at = 0
  const segments = localSegments(({ data, metrics }) => {
    const ms = startMs + at / 16
    clips.push({
      data,
      ms,
      detected: ms - metrics.silenceMs,
      started: ms - metrics.clipMs - metrics.trimmedMs + metrics.leadMs,
    })
  })
  // Bound memory. Keep the worker's recurrent state across these slices.
  try {
    for (let i = 0; i + 512 <= audio.length; i += 512 * 160) {
      await new Promise((resolve, reject) => {
        const end = Math.min(i + 512 * 160, audio.length - (audio.length % 512))
        const timeout = setTimeout(() => reject(Error('Detector timeout')), 20000)
        worker.onerror = () => reject(Error('Detector failed to start'))
        worker.onmessage = ({ data }) => {
          if (data.failed) return reject(Error('Detector unavailable'))
          at = data.time
          segments.push(audio.subarray(at - 512, at), data.probability)
          if (at === end) {
            clearTimeout(timeout)
            resolve()
          }
        }
        for (let j = i; j < end; j += 512)
          worker.postMessage({ time: j + 512, samples: audio.slice(j, j + 512), score: true })
      })
    }
    segments.finish()
  } finally {
    worker.terminate()
  }
  const turns = []
  for (const { data, ...clip } of clips) {
    const start = performance.now()
    const { text } = await local('/speech', data, AbortSignal.timeout(11000))
    turns.push({ ...clip, text, asrMs: Math.round(performance.now() - start) })
  }
  return turns
}

async function simulate({ take, turns }) {
  const { writing } = await import('/writing.mjs')
  const { read, ready } = await import('/recognize.js')
  const { preparedReader } = await import('/handwriting.mjs')
  const { compose } = await import('/html-text.js')
  const { penStream } = await import('/pen.mjs')
  const { restoredDots } = await import('/recording.mjs')
  const { localEdits, localTurns } = await import('/local-edits.mjs')
  const localContext = localTurns()
  await ready
  const reader = preparedReader(read)
  const measure = (s) => compose(s).boxes
  const app = writing({ sketch: true, update() {}, paint() {}, read: reader.read, measure })
  const pen = penStream(app)
  for (const line of take.frame || []) {
    app.start('pen', ...line[0], 'frame')
    for (const xy of line.slice(1)) app.move('pen', ...xy)
    app.end('pen')
  }
  const samples = restoredDots(take)
  let index = 0
  function advance(ms) {
    while (index < samples.length && (app.drawing || samples[index].ms <= ms))
      pen.dot(samples[index++])
    if (index === samples.length) pen.up()
  }
  for (const item of turns) {
    advance(item.ms)
    const turn = app.capture()
    const intents = localContext.begin(turn, item.text, item.started)
    item.edits = []
    try {
      if (intents.length) {
        const boxes = measure(app.state)
        const scene = await app.scene(turn, boxes)
        item.edits = localEdits(intents, scene)
        turn.request = item.text
        const start = performance.now()
        const changed = await app.applyEdits(item.edits, turn, boxes)
        measure(app.state)
        item.applyMs = Math.round(performance.now() - start)
        item.status =
          changed === false ? 'No change' : item.edits[0].kind === 'undo' ? 'Undone' : 'Applied'
        app.remember(item.text, item.edits, item.status)
      } else item.status = 'No edits'
    } catch (e) {
      item.status = 'Skipped'
      item.error = e.message
    }
    localContext.end(turn, item.text, item.detected, item.error || item.status, item.edits)
  }
  advance(Infinity)
  const state = app.state,
    scene = await app.scene(app.capture(), measure(state))
  return {
    turns,
    texts: state.texts,
    boxes: measure(state),
    stickers: state.stickers.length,
    originals: scene.originals,
    ink: scene.ink.length,
    loops: scene.loops,
  }
}
