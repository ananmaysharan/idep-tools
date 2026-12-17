import { writing } from './writing.mjs'
import { restoredDots, replayPen } from './recording.mjs'
import { bounds } from './stickers.mjs'
import { inkPath } from './ink.mjs'
import { readers, recognizeRow } from './compare.js'

const $ = (id) => document.getElementById(id)
function add(parent, tag, text = '') {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}
for (const name of Object.values(readers)) add($('head'), 'th', name)
let files = [],
  take,
  start,
  stop,
  frame,
  job,
  current,
  paperMap,
  lastFrame,
  version = 0
const blank = () => writing({ sketch: true, update() {}, paint() {} })
const count = (dots) => dots.filter((d) => d.dotType === 1).length
function pause() {
  cancelAnimationFrame(frame)
  frame = null
  $('play').textContent = 'Play'
}
function error(e) {
  pause()
  $('error').hidden = false
  $('error').textContent = e.message
}
function cancel() {
  job?.abort()
  job = null
  $('run').textContent = 'Read lines'
}
function openFiles(list) {
  files = Array.from(list)
  $('take').replaceChildren(...files.map((f, i) => new Option(f.name, i)))
  $('take').hidden = files.length < 2
  load()
}
// Use the unmodified notebook as a stable reference while scrubbing,
// even when the comparison stream or the detected frame changes.
function notebook(take) {
  const lines = []
  replayPen(
    take,
    {
      start(id, x, y) {
        lines.push([[x, y]])
      },
      move(id, x, y) {
        lines.at(-1).push([x, y])
      },
      end() {},
    },
    'raw',
  )
  return lines
}
async function load() {
  const id = ++version
  pause()
  cancel()
  $('error').hidden = true
  try {
    const file = files[$('take').value]
    if (!file || file.size > 80_000_000) throw Error('Choose a pen recording smaller than 80 MB.')
    const { format, dots, raw, frame } = JSON.parse(await file.text())
    if (version !== id) return
    const next = { format, dots, frame, raw: Array.isArray(raw) && raw.length ? raw : null }
    replayPen(next, blank())
    const original = notebook(next)
    if (!original.length) throw Error('This recording contains no pen contacts.')
    paperMap = fit(original, 1920, 1080, 58)
    lastFrame = null
    if (!dots.every((d) => Number.isFinite(d.ms))) throw Error('This recording has no timeline.')
    take = next
    start = dots[0].ms
    stop = Math.max(start + 1, dots.at(-1).ms, next.raw?.at(-1)?.ms || 0)
    $('seek').max = stop - start
    $('seek').value = stop - start
    $('stream').querySelector('[value=raw]').disabled = !take.raw
    $('stream').value = 'restored'
    $('drop').hidden = true
    $('work').hidden = false
    const added = count(restoredDots(take)) - count(dots)
    $('counts').textContent = take.raw
      ? count(raw) + ' raw points · ' + added + ' restored'
      : count(dots) + ' points · No raw data'
    await render()
  } catch (e) {
    error(e instanceof SyntaxError ? Error('Choose a Live Sketch recording (.json).') : e)
  }
}
$('open').onclick = $('drop').onclick = () => $('files').click()
$('files').onchange = (e) => {
  if (e.target.files.length) openFiles(e.target.files)
  e.target.value = ''
}
$('take').onchange = load
document.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('over')
}
document.ondragleave = () => document.body.classList.remove('over')
document.ondrop = (e) => {
  e.preventDefault()
  document.body.classList.remove('over')
  openFiles(e.dataTransfer.files)
}

function draw(canvas, lines, map, weight = 3.9) {
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, canvas.width, canvas.height)
  c.fillStyle = '#111'
  for (const line of lines) c.fill(new Path2D(inkPath(line, map, weight)))
  return c
}
function fit(lines, w, h, pad) {
  const box = bounds(lines)
  const scale = Math.min((w - pad * 2) / (box.width || 1), (h - pad * 2) / (box.height || 1))
  return {
    scale,
    tx: w / 2 - scale * (box.x + box.width / 2),
    ty: h / 2 - scale * (box.y + box.height / 2),
  }
}
function paint() {
  const { state, blocks, loops } = current
  const c = draw($('slideInk'), state.checkingFrame ? [] : state.lines, state.map)
  const mode = $('show').value
  if (mode === 'none') return
  c.lineWidth = 3
  c.strokeStyle = '#00855a'
  for (const [x, y] of loops) {
    c.beginPath()
    c.arc(x, y, 45, 0, Math.PI * 2)
    c.stroke()
  }
  c.strokeStyle = '#2473ef'
  for (const block of blocks) {
    const regions =
      mode === 'blocks'
        ? [block.letters]
        : block.rows.flatMap((r) => (mode === 'words' ? r.words : [r.letters]))
    for (const region of regions) {
      const { x, y, width, height } = bounds(region, block.map)
      c.strokeRect(x - 8, y - 8, width + 16, height + 16)
    }
  }
}
function table() {
  $('body').replaceChildren()
  const { blocks, loops } = current
  const rows = blocks.flatMap((b) => b.rows)
  $('summary').textContent = [
    ['block', blocks.length],
    ['line', rows.length],
    ['circle', loops.length],
  ]
    .map(([n, k]) => k + ' ' + n + (k === 1 ? '' : 's'))
    .join(' · ')
  $('run').disabled = !rows.length
  $('note').textContent = rows.length
    ? 'Read the visible lines with four local readers. Times include model startup on the first run.'
    : 'No handwriting in this frame.'
  for (const [i, r] of rows.entries()) {
    const tr = add($('body'), 'tr')
    const cell = add(tr, 'td')
    const crop = add(cell, 'canvas')
    crop.width = 540
    crop.height = 95
    const map = fit(r.letters, 540, 95, 8)
    draw(crop, r.letters, map, Math.min(5, map.scale * bounds(r.letters).height * 0.065))
    add(cell, 'small', i + 1 + ' · ' + r.letters.length + ' strokes')
    for (const key in readers) add(tr, 'td', '—').dataset.reader = key
  }
}
async function render(playing = false) {
  cancel()
  const time = Number($('seek').value) + start
  const partial = {
    ...take,
    dots: take.dots.filter((d) => d.ms <= time),
    raw: take.raw?.filter((d) => d.ms <= time),
  }
  const seconds = (ms) => (ms / 1000).toFixed(1) + 's'
  $('time').textContent = seconds(time - start) + ' / ' + seconds(stop - start)
  const key = [partial.dots.length, partial.raw?.length, $('stream').value].join('/')
  if (playing && lastFrame === key) return
  lastFrame = key
  const w = blank()
  if (partial.dots.some((d) => d.dotType === 0)) replayPen(partial, w, $('stream').value)
  const state = w.state
  const lines = partial.dots.some((d) => d.dotType === 0) ? notebook(partial) : []
  draw($('paper'), lines, paperMap)
  const blocks = state.checkingFrame ? [] : w.handwriting()
  const { loopCenters: loops } = await w.scene(w.capture())
  current = { blocks, loops, state }
  paint()
  table()
}
$('show').onchange = paint
$('stream').onchange = $('seek').oninput = () => {
  pause()
  render().catch(error)
}
$('last').onclick = () => {
  $('seek').value = stop - start
  $('seek').oninput()
}
$('play').onclick = () => {
  if (frame) return pause()
  if (+$('seek').value >= stop - start) $('seek').value = 0
  let previous = performance.now()
  $('play').textContent = 'Pause'
  function tick(now) {
    if (now - previous >= 33) {
      $('seek').value = +$('seek').value + (now - previous) * +$('rate').value
      previous = now
      render(true).catch(error)
    }
    if (+$('seek').value >= stop - start) return pause()
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}
$('run').onclick = async () => {
  if (job) {
    cancel()
    table()
    return
  }
  pause()
  job = new AbortController()
  const { signal } = job
  $('run').textContent = 'Stop'
  $('note').textContent = 'Reading each line on this Mac…'
  const rows = current.blocks.flatMap((b) => b.rows)
  let failed = false
  for (const [i, r] of rows.entries()) {
    for (const cell of $('body').rows[i].querySelectorAll('[data-reader]')) {
      cell.textContent = 'Reading…'
      try {
        const result = await recognizeRow(
          r.letters,
          cell.dataset.reader,
          AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        )
        if (signal.aborted) return
        cell.textContent = result.text || 'No reading'
        add(cell, 'small', result.ms + ' ms')
      } catch (e) {
        if (signal.aborted) return
        failed = true
        cell.textContent = 'Unavailable'
      }
    }
  }
  cancel()
  $('note').textContent = failed
    ? 'Some readers were unavailable. Check the Live Sketch setup instructions.'
    : 'Times include model startup on the first run. Change the sample stream to compare the same recording.'
}
