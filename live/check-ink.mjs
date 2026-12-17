// Local benchmark. Pass pen files after starting live/server.mjs.
// DELAYS lists preparation head starts in ms. -1 skips background reads.
// No microphone tracks, recorded answers, or transcripts enter the browser.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { browserForChecks } from './browser.mjs'
import { writing } from './ui/writing.mjs'
import { split } from './ui/grouping.mjs'

const files = process.argv.slice(2)
if (!files.length) throw Error('Pass one or more pen recordings.')
const delays = (process.env.DELAYS ?? '-1,160,600').split(',').map(Number)
if (delays.some((d) => !Number.isInteger(d) || d < -1 || d > 30000)) throw Error('Invalid delay.')

// Check the complete page after every pen lift, including corrections.
// Count falls when a newly added stroke disqualifies a previous loop.
function geometry(take) {
  const app = writing({ sketch: true, update() {}, paint() {} })
  app.replay(take)
  const { lines, map, frame } = app.state
  const changes = []
  let previous = 0
  for (let i = 1; i <= lines.length; i++) {
    const count = split({ lines: lines.slice(0, i), map }).loops.length
    if (count !== previous) changes.push([i, count])
    previous = count
  }
  const scene = split({ lines, map })
  return {
    frame: !!frame,
    strokes: lines.length,
    loops: previous,
    corrections: scene.loops.filter((l) => l.rim).length,
    textStrokes: scene.letters.length,
    changes,
  }
}

async function convert({ take, delay }) {
  const { writing } = await import('/writing.mjs')
  const { read, ready } = await import('/recognize.js')
  const { preparedReader } = await import('/handwriting.mjs')
  await ready
  const reader = preparedReader(read)
  const reports = []
  const app = writing({
    sketch: true,
    update() {},
    paint() {},
    read(lines, signal) {
      const report = {}
      reports.push(report)
      return reader.read(lines, signal, report)
    },
  })
  app.replay(take)
  if (!app.handwriting().length) return { delay, text: [] }
  if (delay >= 0) {
    app.prepare(reader.prepare)
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  const start = performance.now()
  const turn = { ...app.capture(), request: 'Use Helvetica' }
  let error
  try {
    await app.applyEdits([{ kind: 'typeset', font: 'Helvetica' }], turn)
  } catch (e) {
    error = e.message
  }
  const elapsed = Math.round(performance.now() - start)
  const rows = reports.map(({ optical, native, durationMs, result }) => ({
    optical: optical?.text,
    native: native?.text,
    result: result?.text,
    opticalMs: optical?.ms,
    nativeMs: native?.ms,
    waitMs: durationMs,
  }))
  return { delay, elapsed, text: app.state.texts, rows, error }
}

const browser = await browserForChecks()
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 8766) + '/live.css')
  for (const delay of delays)
    for (const file of files) {
      const {
        dots,
        raw,
        frame: initial,
        format,
        diagnostics,
        transcript = [],
      } = JSON.parse(await readFile(file))
      const frame = diagnostics?.events?.some((e) => e.id === 'reset' && e.ms < dots[0]?.ms)
        ? null
        : initial
      const end = transcript.find(
        (t) =>
          t.ended?.dots &&
          (t.actions?.some((a) => a.kind === 'typeset') ||
            (t.scene?.ink?.length && /\b(?:font|georgia|helvetica|typeset)\b/i.test(t.text))),
      )?.ended
      const take = { dots: dots.slice(0, end?.dots), raw: raw?.slice(0, end?.raw), frame, format }
      const summary = delay === delays[0] ? geometry({ dots, raw, frame, format }) : undefined
      const result = await page.evaluate(convert, { take, delay })
      console.log(
        JSON.stringify({
          file: basename(file),
          at: end?.ms ?? 'end',
          geometry: summary,
          ...result,
        }),
      )
    }
} finally {
  await browser.close()
}
