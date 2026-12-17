import { idsFor } from './edits.mjs'
import { stackFor } from './stacks.mjs'

// Private layout controls use the same edits and selection as voice.
export function arrangement(getController, view) {
  const $ = (id) => document.getElementById(id)
  const panel = $('arrange')
  const alignButtons = Array.from(panel.querySelectorAll('[data-align]'))
  const flowButtons = Array.from(panel.querySelectorAll('[data-flow]'))
  let targets = [],
    stack,
    shown
  const fields = ['texts', 'styles', 'stacks', 'picked', 'font', 'positions', 'guided']
  function show(state, force = false) {
    if (!force && !panel.hidden && shown && fields.every((key) => state[key] === shown[key])) return
    shown = state
    const ids = idsFor(state)
    targets = (state.picked || []).filter((id) => ids.includes(id))
    const selected = targets
    if (!targets.length) targets = ids
    stack = stackFor(state, targets)
    panel.hidden = !ids.length || state.guided
    if (panel.hidden) return
    const all = ids.length === selected.length
    $('selectAll').textContent = all ? 'Clear selection' : 'Select all'
    for (const [i, checkbox] of Array.from($('steps').querySelectorAll('input')).entries()) {
      checkbox.hidden = ids.length < 2
      checkbox.checked = selected.includes(ids[i])
    }
    const inRow = stack?.direction === 'row'
    const mixed = !stack && state.stacks?.some((s) => s.ids.some((id) => targets.includes(id)))
    for (const button of flowButtons) {
      const value = button.dataset.flow
      button.setAttribute('aria-pressed', !mixed && value === (stack?.direction || 'free'))
      button.disabled = value === 'free' ? !stack && !mixed : targets.length < 2
    }
    $('flow').hidden = ids.length < 2
    for (const [i, button] of alignButtons.entries()) {
      button.textContent = (inRow ? ['Top', 'Middle', 'Bottom'] : ['Left', 'Center', 'Right'])[i]
      button.setAttribute('aria-pressed', !!stack && stack.align === button.dataset.align)
    }
    $('edges').hidden = targets.length < 2
    $('gapLabel').hidden = !stack
    if (stack && document.activeElement !== $('gap')) $('gap').value = stack.gap
    const boxes = view.textBounds()
    const sizes = new Set(targets.map((id) => Math.round(boxes[ids.indexOf(id)].size * 10) / 10))
    if (document.activeElement !== $('textSize'))
      $('textSize').value = sizes.size === 1 ? [...sizes][0] : ''
  }
  function choose() {
    const ids = idsFor(getController().state)
    const fields = $('steps').querySelectorAll('input')
    getController().choose(ids.filter((id, i) => fields[i].checked))
  }
  $('selectAll').onclick = () => {
    const controller = getController()
    const ids = idsFor(controller.state)
    controller.choose(ids.every((id) => controller.state.picked?.includes(id)) ? [] : ids)
  }
  async function apply(edit) {
    const controller = getController()
    const boxes = view.textBounds()
    const selected = targets.slice()
    if (edit.operation === 'stack' && !stack) {
      const axis = edit.direction === 'row' ? 'x' : 'y'
      const ids = idsFor(controller.state)
      selected.sort((a, b) => boxes[ids.indexOf(a)][axis] - boxes[ids.indexOf(b)][axis])
    }
    try {
      await controller.applyEdits(
        [{ kind: 'layout', targets: selected, ...edit }],
        controller.capture(),
        boxes,
        false,
      )
    } catch (e) {
      $('read').textContent = e.message
    }
    if (controller === getController()) show(controller.state, true)
  }
  flowButtons.forEach(
    (button) =>
      (button.onclick = () => {
        const direction = button.dataset.flow
        apply(direction === 'free' ? { operation: 'unstack' } : { operation: 'stack', direction })
      }),
  )
  alignButtons.forEach(
    (button, i) =>
      (button.onclick = () => {
        apply(
          stack
            ? { operation: 'stack', align: button.dataset.align }
            : { operation: 'align', edge: ['left', 'centerX', 'right'][i] },
        )
      }),
  )
  $('centerSlide').onclick = () => apply({ operation: 'center' })
  for (const id of ['gap', 'textSize']) {
    const field = $(id)
    field.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        field.blur()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        field.value = ''
        field.blur()
        show(getController().state, true)
      }
    }
    field.onchange = () => {
      if (!field.reportValidity()) return
      const value = field.valueAsNumber
      if (Number.isFinite(value))
        apply(id === 'gap' ? { operation: 'stack', gap: value } : { kind: 'style', size: value })
    }
    field.onblur = () => show(getController().state, true)
  }
  return { show, choose }
}
