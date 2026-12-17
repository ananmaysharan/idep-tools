import { penStream, recoverContact } from './pen.mjs'

import { audioRecorder } from './record-audio.mjs'
import { describe } from './edits.mjs'

const format = 'idep-pen-v1'

// Measurements use one monotonic clock. Keep per-frame work small and
// calculate percentiles only once, when the user saves the take.
function summary(samples) {
  const sorted = samples.sort((a, b) => a - b)
  const count = sorted.length
  if (!count) return { count }
  return {
    count,
    meanMs: Math.round((sorted.reduce((a, b) => a + b, 0) * 100) / count) / 100,
    p95Ms: sorted[Math.ceil(count * 0.95) - 1],
    maxMs: sorted[count - 1],
    over16Ms: count - sorted.filter((n) => n <= 16).length,
  }
}

export function recordPen(state, now = performance.now(), { audio = false, view } = {}) {
  const take = {
    format,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    frame: state.frame?.lines ?? null,
    raw: [],
    dots: [],
    transcript: [],
    diagnostics: {
      version: 2,
      audioRequested: audio,
      mode: state.guided ? 'guided' : state.sketch ? 'sketch' : 'free',
      font: state.font,
      initialLayout: {
        texts: state.texts,
        positions: state.positions,
        stickers: state.stickers?.length,
      },
      events: [],
      handwriting: [],
      render: {},
    },
  }
  const debug = take.diagnostics
  const timings = { update: [], paint: [], frameWait: [] }
  let stopped = Infinity,
    previous = state
  const at = () => Math.round(performance.now() - now)
  const mic = audio ? audioRecorder(take, at) : null
  const turns = new Set()
  const strokes = new WeakMap()
  // Keep the actual ink visible on this page, including pointer marks,
  // older ink and marks still in progress, without copying it every turn.
  function stroke(line) {
    const cached = strokes.get(line)
    if (cached?.count === line.length) return cached.id
    const id = (take.strokes ??= []).length
    take.strokes.push({ time: line.time, points: line.slice(), samples: line.samples?.slice() })
    strokes.set(line, { id, count: line.length })
    return id
  }
  function layout() {
    if (!view) return
    const { state, boxes, prepared } = view()
    return {
      page: state.page,
      prepared,
      ...describe(state, boxes),
      positions: state.positions,
      styles: state.styles,
      stacks: state.stacks || [],
      stickers: state.stickers,
      frame: state.frame?.map,
      ink: [...state.drawings, state]
        .filter((g) => g.lines.length)
        .map((g) => ({ source: g.source, map: g.map, strokes: g.lines.map(stroke) })),
    }
  }
  const mark = () => ({
    ms: at(),
    dots: take.dots.length,
    raw: take.raw.length,
    reads: debug.handwriting.length,
  })
  if (view) debug.start = layout()
  function begin(started, engine, detail = {}) {
    if (started < now || started >= stopped) return
    const row = {
      id: 'v' + (take.transcript.length + 1),
      ms: Math.round(started - now),
      text: '',
      actions: [],
      status: 'Pending',
      engine,
      ...detail,
    }
    turns.add(row)
    take.transcript.push(row)
    return row
  }
  function finish() {
    for (const row of turns.values()) {
      row.status = 'Interrupted'
      row.completed = mark()
      row.completedMs = row.completed.ms
    }
    turns.clear()
    return mic?.finish()
  }
  function event(type, detail = {}) {
    if (stopped === Infinity) debug.events.push({ ms: at(), type, ...detail })
  }
  function observe(next, message) {
    if (stopped !== Infinity) return
    if (message) event('notice', { message })
    if (next.frame !== previous.frame) event('frame', { set: !!next.frame, map: next.frame?.map })
    if (next.font !== previous.font) event('font', { font: next.font })
    if (
      next.texts !== previous.texts ||
      next.positions !== previous.positions ||
      next.styles !== previous.styles ||
      next.stacks !== previous.stacks ||
      (view && next.font !== previous.font)
    )
      event('layout', {
        texts: next.texts,
        positions: next.positions,
        rendered: view?.().boxes,
        styles: next.styles,
        stacks: next.stacks,
        page: next.page,
      })
    if (next.stickers !== previous.stickers)
      event('stickers', {
        total: next.stickers.length,
        drawn: next.stickers.filter((dot) => !dot.generated).length,
      })
    previous = next
  }
  function timing(name, ms) {
    if (stopped === Infinity) timings[name].push(Math.round(ms * 100) / 100)
  }
  function handwriting(lines) {
    if (stopped !== Infinity) return
    const entry = {
      ms: at(),
      strokes: lines.length,
      strokeIds: lines.map(stroke),
      points: lines.reduce((n, l) => n + l.length, 0),
      status: 'pending',
    }
    debug.handwriting.push(entry)
    return entry
  }
  function speech(text, actions, status, started, metrics, row) {
    if (started < now || started >= stopped) return
    if (row) {
      if (!turns.delete(row)) return
      row.completed = mark()
      row.completedMs = row.completed.ms
      row.after = layout()
    } else {
      row = { ms: Math.round(started - now) }
      take.transcript.push(row)
    }
    Object.assign(row, { text, actions, status })
    if (metrics) row.timing = { ...metrics, totalMs: Math.round(performance.now() - started) }
    return row
  }
  function sample(d, raw = false) {
    if (stopped !== Infinity) return
    const p = d.pageInfo || d
    const { x, y, f, angle, timeDiff, timeStamp } = d
    const pageInfo = { section: p.section, owner: p.owner, book: p.book ?? p.note, page: p.page }
    const row = {
      ms: Math.round(performance.now() - now),
      dotType: d.dotType ?? d.DotType,
      x,
      y,
      f,
      timeDiff,
      timeStamp,
      angle: angle && { ...angle },
      pageInfo,
    }
    if (raw) take.raw.push(row)
    else take.dots.push(row)
  }
  return {
    take,
    begin,
    mark,
    layout,
    finish,
    flag() {
      if (stopped !== Infinity) return
      const turn = take.transcript.at(-1)
      if (turn) turn.flagged = true
      event('flag', { turn: turn?.id })
    },
    startAudio(stream) {
      if (stopped === Infinity) return mic?.start(stream)
    },
    endAudio() {
      mic?.end()
    },
    sample,
    speech,
    event,
    timing,
    observe,
    handwriting,
    stop() {
      if (stopped !== Infinity) return
      mic?.end()
      stopped = performance.now()
      debug.durationMs = Math.round(stopped - now)
      for (const [name, values] of Object.entries(timings)) debug.render[name] = summary(values)
      debug.pen = {
        recoveredPoints: restoredDots(take).length - take.dots.length,
        rawPoints: take.raw.filter((d) => d.dotType === 1).length,
        filteredPoints: take.dots.filter((d) => d.dotType === 1).length,
        strokes: take.dots.filter((d) => d.dotType === 0).length,
      }
    },
  }
}

// Restore the ink in a single pass. Run samples through exactly the same
// stroke boundaries and page handling used during live input.
export function restoredDots(take) {
  if (!Array.isArray(take.raw) || take.raw.length > 250000) return take.dots
  const starts = new Map()
  let down
  for (const sample of take.raw) {
    if (sample?.dotType === 0) down = sample.timeStamp
    if (sample?.dotType === 1 && down != null && sample.x >= 0 && sample.y >= 0) {
      starts.set(down, sample)
      down = null
    }
  }
  let first
  return take.dots.flatMap((d) => {
    if (d?.dotType === 0) first = starts.get(d.timeStamp)
    if (d?.dotType !== 1 || !first) return [d]
    const contact = first
    first = null
    return recoverContact(contact, d) ? [contact, d] : [d]
  })
}
export function replayPen(take, input, stream = 'restored') {
  const valid = (value) => Number.isFinite(value) && Math.abs(value) < 10000
  if (
    take?.format !== format ||
    !Array.isArray(take.dots) ||
    !take.dots.length ||
    take.dots.length > 250000
  )
    throw Error('Choose a pen recording.')
  // A reset after Record and before drawing discards the saved calibration.
  const cleared =
    Array.isArray(take.diagnostics?.events) &&
    take.diagnostics.events.some((e) => e?.id === 'reset' && e.ms < take.dots[0]?.ms)
  if (take.frame && !cleared) {
    if (!Array.isArray(take.frame) || take.frame.length > 4) throw Error('Invalid frame.')
    for (const line of take.frame) {
      if (
        !Array.isArray(line) ||
        !line.length ||
        line.length > 10000 ||
        !line.every((p) => Array.isArray(p) && valid(p[0]) && valid(p[1]))
      )
        throw Error('Invalid frame.')
      input.start('pen', line[0][0], line[0][1], 'frame')
      for (const [x, y] of line.slice(1)) input.move('pen', x, y)
      input.end('pen')
    }
  }
  const { dot, up } = penStream(input)
  let previous = 0,
    strokes = 0
  try {
    const samples =
      stream === 'raw' && take.raw?.length
        ? take.raw
        : stream === 'filtered'
          ? take.dots
          : restoredDots(take)
    if (!Array.isArray(samples) || samples.length > 250000) throw Error('Invalid samples.')
    for (const sample of samples) {
      if (
        !sample ||
        !valid(sample.dotType) ||
        (sample.x != null && !valid(sample.x)) ||
        (sample.y != null && !valid(sample.y))
      )
        throw Error('Invalid pen sample.')
      if (sample.dotType === 0 && ++strokes > 3000) throw Error('Recording too long.')
      if (sample.ms - previous > 3000) up()
      dot(sample)
      previous = sample.ms
    }
  } finally {
    up()
  }
  if (!strokes) throw Error('No pen strokes recorded.')
}
