import { companion, hosted } from './companion.mjs'
import { connectPen } from './wire/pen.js'
import { arrangement } from './arrange.js'
import { narration, requestsTypesetting } from './realtime.mjs'
import { snapshot } from './snapshot.js'
import { openDeck } from './deck.js'
import { colors, regions, preparePreview } from './actions.mjs'
import { localEdits } from './local-edits.mjs'
import { batches } from './edits.mjs'
import { recordPen } from './recording.mjs'
import { cues, fonts } from './cues.mjs'
import { writing, expandable } from './writing.mjs'
import { view } from './slide.js'
import { neo, pointer, listen } from './inputs.js'
import { read, ready as readerReady } from './recognize.js'
import { preparedReader, defaultSpellings, extraSpellings } from './handwriting.mjs'

const reader = preparedReader(read, () => $('spellings').value)
let prepareTimer
readerReady.then((result) => {
  if (hosted && (!result || !connectPen)) {
    $('warming').textContent = ''
    $('companionHelp').hidden = false
    $('pen').disabled = !connectPen
    $('mic').disabled = !result
    $('prepared').disabled = !result
  } else {
    $('warming').textContent = result ? '' : 'Using browser handwriting recognition'
  }
})

const $ = (id) => document.getElementById(id)
const slide = $('slide')
const template = slide.cloneNode(true)
const director = view(slide.querySelector('svg'))
let popup, audience, frame, recording
const deck = await openDeck().catch(() => null)
const page = 0
let prepared = false
function storageWarning() {
  $('storage').textContent = 'Changes are only in memory. Keep this window open.'
}
if (!deck) storageWarning()

function backup(el) {
  const image = el.querySelector('img')
  if (prepared) {
    image.crossOrigin = 'anonymous'
    image.src = companion + '/slide-1.png'
  }
  image.hidden = !prepared
  el.classList.toggle('still', prepared)
}

function showEditor(open) {
  $('inspector').hidden = !open
  $('edit').setAttribute('aria-expanded', String(open))
}
$('edit').onclick = () => showEditor($('inspector').hidden)
$('closeEdit').onclick = () => {
  showEditor(false)
  $('edit').focus()
}
$('prepared').onclick = () => {
  if (controller.drawing) return
  controller.invalidate()
  prepared = !prepared
  recording?.event('page', { page, prepared })
  refreshPage()
}
function refreshPage() {
  $('prepared').textContent = prepared ? 'Back to sketch' : 'Show finished cover'
  $('prepared').setAttribute('aria-pressed', String(prepared))
  backup(slide)
  if (popup && !popup.closed) backup(popup.document.getElementById('slide'))
  eachView((v) => v.render(controller.state, false))
  update(controller.state)
}
$('skip').onclick = () => controller.skipFrame()
function options(select, values) {
  for (const value of values) select.add(new Option(value[0].toUpperCase() + value.slice(1), value))
}
options($('region'), regions)
options($('color'), ['mixed', ...colors])
function batchFields() {
  const id = $('batch').value
  const batch = batches(controller.state.stickers).find((b) => b.id === id)
  $('count').disabled = id === 'originals'
  $('count').value =
    batch?.count ??
    (id === 'originals' ? controller.state.stickers.filter((d) => !d.generated).length : 12)
  $('region').value = batch?.region || 'anywhere'
  $('region').disabled = id !== 'new'
  $('color').value = batch?.color || 'mixed'
  $('applyBatch').textContent = id === 'new' ? 'Add stickers' : 'Apply'
}
let lastDots
function showBatches(dots) {
  $('batchForm').hidden = prepared || !dots.length
  if (lastDots === dots) return
  lastDots = dots
  const field = $('batch')
  field.replaceChildren(new Option('New batch', 'new'), new Option('Originals', 'originals'))
  for (const b of batches(dots))
    field.add(new Option('Batch ' + b.id.slice(1) + ' · ' + b.count, b.id))
  field.value = controller.state.focus?.startsWith('b') ? controller.state.focus : 'new'
  if (!field.value) field.value = 'new'
  batchFields()
}
$('batch').onchange = batchFields
$('batchForm').onsubmit = async (event) => {
  event.preventDefault()
  const target = $('batch').value
  const edit = { kind: target === 'new' ? 'add' : 'batch', target, count: Number($('count').value) }
  if (!$('region').disabled) edit.region = $('region').value
  if (edit.kind === 'add' || $('color').value !== 'mixed') edit.color = $('color').value
  try {
    await controller.applyEdits([edit], controller.capture(), director.textBounds(), false)
  } catch (error) {
    $('read').textContent = error.message
  }
}

function eachView(fn) {
  fn(director)
  if (popup && !popup.closed && audience) fn(audience)
}

// Keep each correction field mounted while recognition and voice events arrive.
function showLines({ texts, guided }) {
  const list = $('steps')
  const count = guided ? cues.length : texts.length
  while (list.children.length > count) list.lastChild.remove()
  for (let i = 0; i < count; i++) {
    const li = list.children[i] || list.appendChild(document.createElement('li'))
    if (texts[i] === undefined) {
      li.className = i === texts.length ? 'current' : ''
      li.textContent = cues[i].prompt
      continue
    }
    li.className = 'done'
    let field = li.querySelector('textarea')
    if (!field) {
      field = document.createElement('textarea')
      field.rows = 1
      field.setAttribute('aria-label', 'Edit line ' + (i + 1))
      field.onkeydown = (e) => {
        if (e.key === 'Escape') field.value = controller.state.texts[i]
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
          e.preventDefault()
          field.blur()
        }
      }
      field.onchange = () => {
        controller.edit(i, field.value)
        field.value = controller.state.texts[i] || ''
      }
      const choice = document.createElement('input')
      choice.type = 'checkbox'
      choice.setAttribute('aria-label', 'Select text block ' + (i + 1))
      choice.onchange = arrange.choose
      choice.hidden = guided
      li.replaceChildren(choice, field)
    }
    if (field !== document.activeElement) field.value = texts[i]
  }
}
for (const name of Object.keys(fonts)) $('font').add(new Option(name, name))

function update(state, message, needsCorrection = false) {
  if (state !== controller.state) return
  if (!controller.drawing) deck?.save(controller.save(), storageWarning)
  showBatches(state.stickers)
  const start = performance.now()
  cancelAnimationFrame(frame)
  frame = null
  eachView((v) => v.render(state))
  const count = state.texts.length
  const complete = state.guided && count === cues.length
  showLines(state)
  arrange.show(state)
  $('tools').hidden = prepared
  $('selectAll').hidden = count < 2 || state.guided
  $('edit').hidden = prepared || !(count || state.stickers.length || state.guided)
  if ($('edit').hidden && !$('inspector').hidden) showEditor(false)

  $('mode').value = state.guided ? 'guided' : state.sketch ? 'sketch' : 'free'
  $('mode').disabled = !!(
    prepared ||
    state.frame ||
    count ||
    state.lines.length ||
    state.drawings.length
  )
  const hasInk = !state.checkingFrame && !!(state.lines.length || state.drawings.length)
  $('modeNote').hidden = prepared || !$('mode').disabled
  $('font').hidden = !hasInk && !count
  clearTimeout(prepareTimer)
  if (hasInk && !controller.drawing)
    prepareTimer = setTimeout(() => controller.prepare(reader.prepare), 800)
  const activeFonts = new Set(state.texts.map((_, i) => state.styles[i]?.font || state.font))
  $('font').value = hasInk || activeFonts.size > 1 ? '' : [...activeFonts][0] || state.font
  $('manual').hidden = prepared || !hasInk || controller.drawing || state.guided
  $('commit').hidden = controller.drawing || !hasInk || complete
  $('convert').hidden = controller.drawing || !hasInk
  $('more').hidden = !state.stickers.length
  $('more').disabled = controller.drawing
  $('reset').disabled =
    !state.frame &&
    !state.skipFrame &&
    !count &&
    !state.lines.length &&
    !state.drawings.length &&
    !state.stickers.length
  $('undo').disabled = controller.drawing || !controller.canUndo
  $('expand').hidden = expandable(state.texts) < 0
  const override = $('override')
  override.hidden = prepared || !needsCorrection || !hasInk || state.guided
  if (override.hidden) override.value = ''
  $('read').textContent = message || ''
  updateHint(state)
  $('skip').hidden =
    prepared ||
    !state.sketch ||
    state.skipFrame ||
    state.frame ||
    state.lines.length > 0 ||
    state.texts.length > 0 ||
    state.stickers.length > 0 ||
    state.drawings.length > 0
  $('history').hidden = prepared
  $('replay').disabled = prepared || !!recording
  recording?.timing('update', performance.now() - start)
  recording?.observe(state, message)
}

function updateHint(state) {
  const empty =
    !state.lines.length && !state.drawings.length && !state.texts.length && !state.stickers.length
  let hint = ''
  if (state.checkingFrame) hint = 'Finish the frame or keep writing'
  else if (empty && state.guided) hint = cues[0].prompt
  else if (empty && state.frame) hint = 'Write inside the frame'
  else if (empty && state.sketch && !state.skipFrame) hint = 'Draw a rectangle to frame the slide'
  else if (empty) hint = 'Write or draw on the slide'
  $('hint').textContent = hint
}

const controller = writing({
  page: 'cover',
  saved: deck?.cover,
  sketch: true,
  peek: reader.peek,
  corroborated: reader.corroborated,
  measure: director.measure,
  async read(lines, signal) {
    return reader.read(lines, signal, recording?.handwriting(lines))
  },
  update,
  paint(state) {
    if (frame) return
    const log = recording,
      queued = performance.now()
    frame = requestAnimationFrame(() => {
      const start = performance.now()
      log?.timing('frameWait', start - queued)
      frame = null
      eachView((v) => v.paint(state))
      log?.timing('paint', performance.now() - start)
    })
  },
})
const arrange = arrangement(() => controller, director)
$('convert').onclick = () => controller.makeStickers()
$('font').onchange = () => controller.font($('font').value)
$('mode').onchange = () => controller.setMode($('mode').value)
$('manual').onclick = () => {
  $('override').hidden = false
  $('override').focus()
}
$('commit').onclick = () => controller.commit($('override').value)
$('override').onkeydown = (e) => {
  if (e.key === 'Enter') controller.commit($('override').value)
}
for (const id of ['undo', 'reset', 'expand']) $(id).onclick = () => controller[id]()
async function addMore() {
  const added = await controller.more(director.textBounds())
  if (!added) {
    $('read').textContent = controller.state.stickers.length
      ? 'No room for more stickers.'
      : 'Draw a circle first.'
  }
  return added
}
$('more').onclick = addMore
$('fillTab').onclick = () => {
  $('presentOptions').hidePopover()
  document.body.classList.add('fill-tab')
  slide.focus({ preventScroll: true })
}
$('full').onclick = async () => {
  $('presentOptions').hidePopover()
  try {
    await slide.requestFullscreen()
    slide.focus()
  } catch {
    $('connection').textContent = 'Full screen unavailable. Try Present → Fill tab.'
  }
}
$('openAudience').onclick = () => {
  $('presentOptions').hidePopover()
  recording?.event('present')
  if (popup && !popup.closed) return popup.focus()
  popup = window.open('', '_blank', 'popup,width=1152,height=648')
  if (!popup) {
    $('connection').textContent = 'Allow pop-ups for this page to present.'
    return
  }
  const doc = popup.document
  doc.title = 'Live slide'
  doc.body.className = 'audience'
  const style = doc.createElement('link')
  style.rel = 'stylesheet'
  style.href = new URL('live.css', location.href).href
  doc.head.append(style)
  const copy = template.cloneNode(true)

  doc.body.append(copy)
  backup(copy)
  audience = view(copy.querySelector('svg'))
  audience.render(controller.state)
  copy.ondblclick = () => copy.requestFullscreen()
  popup.onkeydown = keys
}
function keys(e) {
  if (
    $('guide').open ||
    $('presentOptions').matches(':popover-open') ||
    ['INPUT', 'TEXTAREA'].includes(e.target.tagName)
  )
    return
  if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === 'Escape' && e.view === window && document.body.classList.contains('fill-tab')) {
      document.body.classList.remove('fill-tab')
      $('present').focus()
      return
    }
    if (recording && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      $('flag').click()
      return
    }
    if (e.key.toLowerCase() === 'm') {
      e.preventDefault()
      $('mute').click()
      return
    }
    if (e.target.tagName === 'SELECT') return
    if (
      !prepared &&
      (document.fullscreenElement ||
        document.body.classList.contains('fill-tab') ||
        (popup && e.view === popup))
    ) {
      const id = { s: 'convert', '+': 'more', '=': 'more', e: 'expand', t: 'commit' }[
        e.key.toLowerCase()
      ]
      if (id && !$(id).hidden) {
        e.preventDefault()
        $(id).click()
        return
      }
    }
    if (e.key === 'Escape' && !$('inspector').hidden) {
      $('closeEdit').click()
      return
    }
  }
  if (prepared) return
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault()
    controller.undo()
  }
  if (e.key === 'Enter' && !e.repeat && e.target.tagName !== 'BUTTON') {
    e.preventDefault()
    controller.commit($('override').value)
  }
}
window.addEventListener('keydown', keys)
window.addEventListener('pagehide', () => popup?.close())
document.addEventListener('visibilitychange', () =>
  recording?.event('visibility', { state: document.visibilityState }),
)
for (const id of ['reset', 'undo', 'convert', 'commit', 'more', 'expand', 'font', 'mode', 'mic']) {
  $(id).addEventListener(
    ['font', 'mode'].includes(id) ? 'change' : 'click',
    () => recording?.event('control', { id }),
    true,
  )
}
const input = Object.fromEntries(
  ['start', 'move', 'end'].map((key) => [
    key,
    (...args) => {
      if (!prepared) controller[key](...args)
    },
  ]),
)
pointer(slide, input)
neo(
  $('pen'),
  $('connection'),
  input,
  () => updateHint(controller.state),
  (sample, raw) => recording?.sample(sample, raw),
)
$('flag').onclick = () => {
  recording?.flag()
  $('read').textContent = 'Flagged for review'
}
$('record').onclick = async () => {
  if (controller.drawing) {
    $('read').textContent = 'Lift the pen first.'
    return
  }
  if (!recording) {
    const audio = $('saveAudio').checked
    $('saveAudio').disabled = true
    recording = recordPen(controller.state, performance.now(), {
      audio,
      view: () => ({ state: controller.state, boxes: director.textBounds(), prepared }),
    })
    recording.event('start', {
      audience: !!popup && !popup.closed,
      penConnected: $('pen').getAttribute('aria-pressed') === 'true',
      viewport: [innerWidth, innerHeight],
    })
    mic.record(recording)
    $('record').textContent = 'Stop and save'
    $('record').setAttribute('aria-pressed', 'true')
    $('flag').hidden = false
    $('replay').disabled = true
    $('read').textContent = audio ? 'Recording with audio' : ''
    return
  }
  $('flag').hidden = true
  recording.stop()
  const { take } = recording
  $('record').disabled = true
  $('record').textContent = 'Saving…'
  await mic.finish(recording)
  await recording.finish()
  $('saveAudio').disabled = false
  $('record').disabled = false
  recording = null
  $('record').textContent = 'Record'
  $('record').setAttribute('aria-pressed', 'false')
  $('replay').disabled = prepared
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(take)], { type: 'application/json' }))
  link.download = 'idep-pen-' + new Date().toISOString().replaceAll(':', '-') + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  $('read').textContent =
    take.diagnostics.audioRequested && !take.audio?.some((s) => s.src)
      ? 'Saved without microphone audio'
      : 'Recording saved'
}
$('replay').onclick = () => $('take').click()
$('take').onchange = async () => {
  const file = $('take').files[0]
  $('take').value = ''
  if (!file) return
  $('guide').close()
  try {
    if (file.size > 80_000_000) throw Error()
    controller.replay(JSON.parse(await file.text()))
  } catch {
    $('read').textContent = 'Couldn’t replay this file. Choose a saved pen recording.'
  }
}
function capture() {
  return { ...controller.capture(), page, still: prepared }
}
async function scene(turn, previousMarks) {
  if (turn.page !== page || turn.still || prepared) throw Error('Return to the sketch to edit.')
  const eligible = await turn.ready
  const data = await controller.scene(turn, director.textBounds())
  const render = () => snapshot(slide.querySelector('svg'), controller.state, eligible)
  turn.previewMarks = preparePreview(data, previousMarks, $('visual').checked ? render : null)
  // Selection is an explicit UI choice. The last edit has its own field.
  const { selection, focus, lastEdit, ...pageData } = data
  return pageData
}
async function voice(text, log, started, metrics, actions, turn = capture()) {
  const applying = performance.now()
  if (turn.page !== page || turn.still || prepared) {
    log?.speech(text, [], 'Skipped page', started, metrics, turn.record)
    return
  }
  if (turn.record) {
    turn.record.applying = log.mark()
    turn.record.atApply = log.layout()
  }
  let status = 'No edits'
  try {
    if (metrics.engine === 'local') {
      const intents = turn.intents
      actions = []
      if (intents.length) {
        const state = await controller.scene(turn, director.textBounds())
        if (turn.record) {
          turn.record.scene = state
          turn.record.intents = intents
        }
        actions = localEdits(intents, state, $('spellings').value)
      }
      turn.localActions = actions
      if (turn.record) turn.record.proposed = actions
    } else if (actions.some((a) => a.kind === 'typeset') && !requestsTypesetting(text)) actions = []
    turn.request = text
    if (actions.length) {
      const changed = await controller.applyEdits(actions, turn, director.textBounds())
      status = changed === false ? 'No change' : actions[0].kind === 'undo' ? 'Undone' : 'Applied'
    }
  } catch (error) {
    status = error.message
  }
  if (turn.cancelled?.() || turn.page !== page) return
  if (metrics.engine === 'local' ? actions?.length : !metrics.wait && !narration(text))
    controller.remember(text, actions || [], status)
  if (metrics.engine === 'local') $('heard').textContent = 'Listening…'
  const elapsed = Math.round(performance.now() - applying)
  const applyMs = Math.max(0, elapsed - (metrics.delayMs || 0))
  const row = log?.speech(
    text,
    actions || [],
    status,
    started,
    { ...metrics, applyMs },
    turn.record,
  )
  if (row && ['Applied', 'Undone'].includes(status)) {
    if (row?.timing)
      requestAnimationFrame(() => {
        const wait = Math.round(performance.now() - applying)
        row.timing.paintWaitMs = wait - elapsed
        if (metrics.engine === 'local')
          row.timing.estimatedVisibleMs =
            metrics.detectionMs + metrics.transcribeMs + metrics.queueMs + wait
        else if (metrics.detectionMs !== undefined)
          row.timing.estimatedVisibleMs =
            metrics.detectionMs +
            metrics.queueMs +
            metrics.penWaitMs +
            metrics.responseMs +
            (metrics.transcriptWaitMs || 0) +
            wait
      })
  }
  return status
}
$('visual').checked = localStorage.getItem('idep-slide-preview') !== 'off'
$('visual').onchange = () =>
  localStorage.setItem('idep-slide-preview', $('visual').checked ? 'on' : 'off')
$('early').checked = localStorage.getItem('idep-early-voice') === 'on'
$('early').onchange = () =>
  localStorage.setItem('idep-early-voice', $('early').checked ? 'on' : 'off')
$('commands').onclick = () => $('guide').showModal()
$('defaults').textContent = defaultSpellings.join(', ')
$('spellings').value = extraSpellings(localStorage.getItem('idep-spellings') || '')
$('spellings').oninput = () => localStorage.setItem('idep-spellings', $('spellings').value)
const mic = listen($('mic'), $('heard'), voice, () => recording, $('engines'), $('cost'), {
  early: $('early'),
  scene,
  capture,
  mute: $('mute'),
  invalidate: () => {
    controller.invalidate()
  },
})
refreshPage()
