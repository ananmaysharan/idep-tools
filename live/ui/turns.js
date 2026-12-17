import { benchmarkCase, clipRange, proposal } from './cases.mjs'
import { inkPath } from './ink.mjs'
import { fonts } from './cues.mjs'
import { colors } from './actions.mjs'
import { stickerColors } from './wire/stickers.js'
const $ = (id) => document.getElementById(id)
const entries = []
let selected, playing, context, cache
const pretty = (value) => JSON.stringify(value, null, 2)
const time = (ms) =>
  Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
function error(e) {
  $('error').hidden = !e
  $('error').textContent = e?.message || ''
  if (e) $('error').scrollIntoView({ block: 'nearest' })
}
function paint(id, take, state) {
  const c = $(id).getContext('2d')
  c.setTransform(0.5, 0, 0, 0.5, 0, 0)
  c.clearRect(0, 0, 1920, 1080)
  if (!state || state.prepared) {
    c.fillStyle = '#888'
    c.font = '36px Arial'
    c.fillText(state ? 'Prepared slide' : 'Layout unavailable', 60, 100)
    return
  }
  for (const t of state.texts) {
    const lines = t.text.split('\n')
    const size = t.size || 60
    c.fillStyle = stickerColors[colors.indexOf(t.color)] || '#111'
    c.globalAlpha = t.opacity ?? 1
    c.font = (t.bold === '*' ? '700 ' : '400 ') + size + 'px ' + (fonts[t.font] || 'Arial')
    c.letterSpacing = -0.02 * size + 'px'
    for (const [i, line] of lines.entries()) {
      const offset = t.align === 'right' ? 1 : t.align === 'center' ? 0.5 : 0
      const x = t.x + (t.width - c.measureText(line).width) * offset
      c.fillText(line, x, t.y + ((i + 0.5) * t.height) / lines.length + size * 0.34)
    }
  }
  for (const s of state.stickers) {
    c.globalAlpha = s.opacity ?? 1
    c.fillStyle = stickerColors[s.ink] || '#111'
    c.beginPath()
    c.arc(s.x, s.y, s.d / 2, 0, Math.PI * 2)
    c.fill()
  }
  c.globalAlpha = 1
  c.fillStyle = '#111'
  for (const group of state.ink) {
    for (const i of group.strokes) {
      const stroke = take.strokes[i]
      const line = Object.assign(stroke.points.slice(), { samples: stroke.samples })
      c.fill(new Path2D(inkPath(line, group.map)))
    }
  }
}
function stop() {
  playing?.stop()
  playing = null
  $('play').textContent = 'Play clip'
}
async function clip(entry) {
  const { segment } = entry.range
  const { start, end } = entry.label
  if (!(start >= segment.startMs && end <= segment.endMs && end > start))
    throw Error('Choose start and end times within the audio segment.')
  if (cache?.segment !== segment) {
    if (!/^data:audio\/[^,]{1,128};base64,/i.test(segment.src))
      throw Error('Unsupported audio format.')
    const bytes = Uint8Array.from(atob(segment.src.split(',')[1]), (c) => c.charCodeAt(0))
    const decoder = new OfflineAudioContext(1, 1, 24000)
    cache = { segment, buffer: decoder.decodeAudioData(bytes.buffer) }
  }
  const buffer = await cache.buffer
  const samples = buffer
    .getChannelData(0)
    .subarray(Math.round((start - segment.startMs) * 24), Math.round((end - segment.startMs) * 24))
  if (!samples.length) throw Error('No audio in that interval.')
  return samples
}
$('play').onclick = async () => {
  if (playing) return stop()
  const entry = selected
  try {
    context ??= new AudioContext()
    await context.resume()
    const samples = await clip(entry)
    if (entry !== selected) return
    const source = context.createBufferSource()
    source.buffer = context.createBuffer(1, samples.length, 24000)
    source.buffer.copyToChannel(samples, 0)
    source.connect(context.destination)
    source.onended = () => {
      if (playing === source) stop()
    }
    source.start()
    playing = source
    $('play').textContent = 'Stop'
  } catch (e) {
    error(e)
  }
}
async function exportAudio(entry) {
  if (!entry.label.include) return
  const samples = await clip(entry)
  const pcm = new Int16Array(samples.length)
  for (const [i, v] of samples.entries()) pcm[i] = Math.min(32767, Math.max(-32768, v * 32768))
  const bytes = new Uint8Array(pcm.buffer)
  let str = ''
  for (let i = 0; i < bytes.length; i += 8192)
    str += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return {
    format: 'pcm_s16le',
    sampleRate: 24000,
    channels: 1,
    startMs: entry.label.start,
    endMs: entry.label.end,
    data: btoa(str),
  }
}
function refresh() {
  const n = entries.filter((e) => e.label.outcome).length
  $('export').disabled = !n
  $('export').textContent = n ? 'Export ' + n + (n === 1 ? ' case' : ' cases') : 'Export cases'
  $('jsonLabel').hidden = $('outcome').value !== 'edit'
  if (selected) caption(selected)
}
function caption({ button, turn, label }) {
  button.firstChild.textContent = [
    time(turn.ms),
    turn.engine || turn.timing?.engine,
    turn.flagged ? 'Flagged' : '',
    label.outcome ? '✓ ' + label.outcome : turn.status,
  ]
    .filter(Boolean)
    .join(' · ')
}
function select(entry) {
  stop()
  error()
  if (selected) selected.button.removeAttribute('aria-current')
  selected = entry
  const { turn, take, index, file, label, range } = entry
  entry.button.setAttribute('aria-current', 'true')
  entry.button.scrollIntoView({ block: 'nearest' })
  $('source').textContent = file + ' · Turn ' + (index + 1)
  $('heard').textContent = turn.text || 'No transcript'
  $('status').textContent = [
    turn.status,
    turn.timing?.error,
    turn.timing?.speechDetector === 'silero' ? turn.timing.detectionMs + ' ms after speech' : '',
    turn.timing?.engine === 'local' && turn.timing?.transcribeMs != null
      ? turn.timing.detectionMs +
        ' ms after speech · ' +
        turn.timing.transcribeMs +
        ' ms transcription'
      : '',
    turn.timing?.delayMs ? turn.timing.delayMs + ' ms intentional delay' : '',
    turn.timing?.responseMs != null ? turn.timing.responseMs + ' ms response' : '',
    turn.timing?.estimatedVisibleMs != null ? turn.timing.estimatedVisibleMs + ' ms to slide' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  $('clip').hidden = $('audioChoice').hidden = !range
  $('missing').textContent = [
    range ? '' : 'No saved audio.',
    turn.before || turn.after
      ? 'Slide views are reconstructed from the recorded layout.'
      : 'This recording has no turn snapshots.',
  ].join(' ')
  if (range)
    for (const key of ['start', 'end']) {
      const input = $(key)
      input.min = range.segment.startMs / 1000
      input.max = range.segment.endMs / 1000
      input.value = label[key] / 1000
    }
  $('include').checked = label.include
  $('snapshots').hidden = !turn.before && !turn.after
  if (!$('snapshots').hidden) for (const id of ['before', 'after']) paint(id, take, turn[id])
  $('proposed').textContent = pretty(proposal(turn)) || 'Unavailable'
  $('applied').textContent = pretty(turn.actions)
  $('accept').disabled = !turn.actions?.length
  for (const key of ['transcript', 'outcome', 'notes', 'edits']) $(key).value = label[key]
  const { image, ...scene } = turn.scene || {}
  $('sent').hidden = !/^data:image\/jpeg;base64,/.test(image)
  if (!$('sent').hidden) $('sent').src = image
  $('details').textContent = pretty({ ...turn, scene: turn.scene ? scene : undefined })
  const list = visible()
  $('previous').disabled = list[0] === entry
  $('next').disabled = list.at(-1) === entry
  refresh()
}
function visible() {
  return entries.filter((e) => !$('flagged').checked || e.turn.flagged)
}
function list() {
  const shown = visible()
  $('count').textContent = shown.length + (shown.length === 1 ? ' turn' : ' turns')
  $('list').replaceChildren(...shown.map((e) => e.button))
  $('review').hidden = !shown.length
  if (shown.length) select(shown.includes(selected) ? selected : shown[0])
  else stop()
}
$('flagged').onchange = list
for (const [id, d] of [
  ['previous', -1],
  ['next', 1],
])
  $(id).onclick = () => {
    const items = visible()
    select(items[items.indexOf(selected) + d])
  }
for (const key of ['outcome', 'notes', 'edits', 'transcript', 'include', 'start', 'end'])
  $(key).oninput = () => {
    const field = $(key)
    if (key === 'start' || key === 'end') {
      stop()
      selected.label[key] = Math.round(field.valueAsNumber * 1000)
    } else selected.label[key] = key === 'include' ? field.checked : field.value
    refresh()
  }
$('accept').onclick = () => {
  selected.label.outcome = $('outcome').value = 'edit'
  selected.label.edits = $('edits').value = pretty(selected.turn.actions)
  refresh()
}
$('export').onclick = async () => {
  const rows = []
  let entry
  try {
    $('export').disabled = true
    for (entry of entries.filter((e) => e.label.outcome)) {
      const { take, file, index, label } = entry
      const data = benchmarkCase(take, file, index, label, await exportAudio(entry))
      rows.push(JSON.stringify(data) + '\n')
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(rows, { type: 'application/x-ndjson' }))
    link.download = 'idep-turns-' + Date.now() + '.jsonl'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    error()
  } catch (e) {
    $('flagged').checked = false
    list()
    if (entry) select(entry)
    error(e)
  } finally {
    refresh()
  }
}
async function open(files) {
  error()
  try {
    for (const file of files) {
      if (file.size > 80000000) throw Error('Choose a recording under 80 MB.')
      const take = JSON.parse(await file.text())
      if (
        take.format !== 'idep-pen-v1' ||
        !Array.isArray(take.transcript) ||
        !take.transcript.length
      )
        throw Error(file.name + ' has no recorded turns.')
      if (entries.some((e) => (e.take.id || e.file) === (take.id || file.name))) continue
      for (const [index, turn] of take.transcript.entries()) {
        const range = clipRange(take, turn)
        const button = document.createElement('button')
        button.append(document.createElement('small'), turn.text || 'No transcript')
        const label = {
          transcript: turn.text || '',
          outcome: '',
          edits: '',
          notes: '',
          include: !!range,
          start: range?.start,
          end: range?.end,
        }
        const entry = { turn, index, button, take, file: file.name, range, label }
        caption(entry)
        button.onclick = () => select(entry)
        entries.push(entry)
      }
    }
    $('drop').hidden = !!entries.length
    $('work').hidden = !entries.length
    list()
  } catch (e) {
    error(e)
  }
}
$('open').onclick = $('drop').onclick = () => $('files').click()
$('files').onchange = (e) => {
  open(Array.from(e.target.files))
  e.target.value = ''
}
document.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('over')
}
document.ondragleave = () => document.body.classList.remove('over')
document.ondrop = (e) => {
  e.preventDefault()
  document.body.classList.remove('over')
  open(Array.from(e.dataTransfer.files))
}
