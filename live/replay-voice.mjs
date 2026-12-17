// Opt-in, paid replay of recorded microphone windows through the real WebRTC path.
// Use the recorded slide at each turn. No editor or live microphone is opened.
import { readFileSync } from 'node:fs'
import { subject } from './ui/voice-targets.mjs'
import { browserForChecks } from './browser.mjs'

const [mode, path, ...ranges] = process.argv.slice(2)
if (mode !== '--live' || !path || !ranges.length)
  throw Error(
    'Use --live recording.json first:last ... (zero-based turn numbers). Selected audio and recorded scenes go to OpenAI.',
  )
const take = JSON.parse(readFileSync(path))
// Restore distinct context fields for older files that conflated UI
// selection with the last task. Never add a new command to the audio.
function restoreScene(scene) {
  if (!scene || scene.picked) return scene
  const { selection = [], focus, recent = [], ...rest } = scene
  const lastSubject = recent.map((r) => subject(r.request || '')).findLast(Boolean)
  return {
    ...rest,
    picked: [],
    lastEdited: selection,
    conversationFocus: lastSubject || selection,
    recent: recent.map((r) => ({ subject: r.selection, edits: r.edits })),
  }
}
const clips = ranges.map((range) => {
  if (!/^\d+(:\d+)?$/.test(range)) throw Error('Expected first:last')
  const [first, last = first] = range.split(':').map(Number)
  const rows = take.transcript.slice(first, last + 1)
  if (!rows.length || !rows.every((r) => r.started && r.ended) || !rows.some((r) => r.scene))
    throw Error('Missing recorded scene or timing')
  const start = Math.max(rows[0].started.ms - 520, 0)
  const end = rows.at(-1).ended.ms + 180
  const audio = take.audio.findIndex((a) => a.startMs <= start && a.endMs >= end)
  if (audio < 0) throw Error('Select a window covered by one recording')
  const scenes = rows.filter((r) => r.scene)
  return {
    range,
    start,
    end,
    audio,
    rows: rows.map((r) => ({
      end: r.ended.ms - start,
      scene: restoreScene(
        r.scene ||
          scenes.reduce((a, b) =>
            Math.abs(a.ended.ms - r.ended.ms) < Math.abs(b.ended.ms - r.ended.ms) ? a : b,
          ).scene,
      ),
    })),
  }
})
const browser = await browserForChecks(['--autoplay-policy=no-user-gesture-required'])
try {
  const page = await browser.newPage()
  page.on('console', (m) => console.log(m.text().slice(0, 550)))
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 8766) + '/live.css')
  await page.evaluate(
    async ({ clips, audio }) => {
      const { realtimeMic } = await import('/realtime.mjs')
      const ctx = new AudioContext()
      const out = ctx.createMediaStreamDestination()
      const pad = ctx.createConstantSource()
      pad.offset.value = 0
      pad.connect(out)
      pad.start()
      const buffers = await Promise.all(
        audio.map(async (a) => ctx.decodeAudioData(await (await fetch(a.src)).arrayBuffer())),
      )
      let cost = 0,
        clip,
        base,
        failed
      const wait = (ms) => new Promise((done) => setTimeout(done, ms))
      const record = {
        mark: () => ({ ms: performance.now() }),
        layout() {},
        begin() {
          return { status: 'Pending' }
        },
        event(type, error) {
          console.log(type, JSON.stringify(error))
        },
        speech(text, edits, status, started, m, row) {
          row.status = status
          console.log(
            JSON.stringify({
              range: row.range,
              status,
              text,
              edits,
              queue: m.queueMs,
              response: m.responseMs,
              asr: m.transcriptMs,
              asrWait: m.transcriptWaitMs,
              wait: m.wait,
              tool: m.argumentsMs,
              relativeToRecordedEnd: Math.round(performance.now() - row.anchor),
              error: m.error,
              ...(status === 'error' ? { proposal: row.response?.calls?.[0]?.arguments } : {}),
            }),
          )
        },
      }
      const mic = realtimeMic(out.stream, {
        notice: {},
        getRecording: () => record,
        charge: (v) => (cost += v),
        fail: (msg) => {
          failed = msg
          console.log(msg)
        },
        capture: () => ({ ready: Promise.resolve(), at: performance.now() }),
        scene(turn) {
          const at = turn.at - base
          const nearest = clip.rows.reduce((a, b) =>
            Math.abs(a.end - at) < Math.abs(b.end - at) ? a : b,
          )
          turn.record.range = clip.range
          turn.record.anchor = base + nearest.end
          return structuredClone(nearest.scene)
        },
        apply(text, log, started, m, edits, turn) {
          log.speech(text, edits, 'ok', started, m, turn.record)
        },
      })
      try {
        await mic.ready
        await wait(600)
        for (const window of clips) {
          if (failed) throw Error(failed)
          clip = window
          const player = ctx.createBufferSource()
          player.buffer = buffers[clip.audio]
          player.connect(out)
          base = performance.now()
          console.log('Window', clip.range)
          player.start(
            0,
            (clip.start - audio[clip.audio].startMs) / 1000,
            (clip.end - clip.start) / 1000,
          )
          await wait(clip.end - clip.start + 2600)
          await Promise.race([
            mic.finish(),
            wait(12000).then(() => {
              throw Error('Turn timed out')
            }),
          ])
        }
      } finally {
        mic.close()
        await ctx.close()
        console.log('Estimated response USD', cost.toFixed(4))
      }
    },
    { clips, audio: take.audio },
  )
} finally {
  await browser.close()
}
