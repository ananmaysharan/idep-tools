import { idsFor, union } from './edits.mjs'

export function stackFor(state, targets) {
  return state.stacks?.find(
    (s) => s.ids.length === targets.length && s.ids.every((id) => targets.includes(id)),
  )
}

const axes = {
  left: ['x', 0],
  centerX: ['x', 0.5],
  right: ['x', 1],
  top: ['y', 0],
  centerY: ['y', 0.5],
  bottom: ['y', 1],
}
const length = (axis) => (axis === 'x' ? 'width' : 'height')
const anchor = (b, axis, fraction) => b[axis] + b[length(axis)] * fraction
const fractions = { start: 0, center: 0.5, end: 1 }

// A stack holds stable text IDs and an anchor in slide units. CSS owns
// the children's positions. Only bake positions when releasing the stack.
export function release(state, targets, boxes) {
  const stacks = state.stacks || []
  const kept = stacks.filter((s) => !s.ids.some((id) => targets.includes(id)))
  if (kept.length === stacks.length) return state
  const ids = idsFor(state)
  const styles = state.styles.slice()
  for (const s of stacks) {
    if (kept.includes(s)) continue
    for (const id of s.ids) {
      const i = ids.indexOf(id)
      const b = boxes[i]
      styles[i] = {
        ...styles[i],
        size: b.size || styles[i]?.size,
        scale: 1,
        dx: 0,
        dy: 0,
        pinX: [b.x, 0],
        pinY: [b.y, 0],
      }
    }
  }
  return { ...state, styles, stacks: kept }
}

// Deleting a child closes its space. The final child of a stack returns
// to free placement without snapping back to its original ink position.
export function prune(state, targets, boxes) {
  let next = state
  for (const stack of state.stacks || []) {
    const ids = stack.ids.filter((id) => !targets.includes(id))
    if (ids.length === stack.ids.length) continue
    if (ids.length < 2) next = release(next, stack.ids, boxes)
    else next = { ...next, stacks: next.stacks.map((s) => (s === stack ? { ...s, ids } : s)) }
  }
  return next
}

export function arrange(state, edit, targets, boxes) {
  const ids = idsFor(state)
  if (targets.some((id) => !ids.includes(id))) throw Error('Choose text blocks to arrange.')
  if (edit.operation === 'unstack') return release(state, targets, boxes)
  if (targets.length < 2) throw Error('Choose at least two text blocks.')
  const previous = stackFor(state, targets)
  const direction = edit.direction ?? previous?.direction ?? 'column'
  const gap = edit.gap ?? previous?.gap ?? 16
  const align = edit.align ?? previous?.align ?? 'start'
  const box = (id) => boxes[ids.indexOf(id)]
  const bounds = union(targets.map(box))
  const vertical = direction === 'column'
  if ((targets.length - 1) * gap + targets.length * 12 > (vertical ? 1080 : 1920))
    throw Error('Choose a smaller gap to fit the slide.')
  const axis = vertical ? 'y' : 'x'
  const order = previous?.ids.slice() ?? targets.slice()
  if (!previous && !edit.targets?.every((id) => ids.includes(id))) {
    order.sort(
      (a, b) =>
        box(a)[axis] - box(b)[axis] || box(a)[vertical ? 'x' : 'y'] - box(b)[vertical ? 'x' : 'y'],
    )
  }
  const ax =
    vertical && edit.align ? fractions[align] : (previous?.ax ?? (vertical ? fractions[align] : 0))
  const ay =
    !vertical && edit.align ? fractions[align] : (previous?.ay ?? (vertical ? 0 : fractions[align]))
  const stack = {
    ids: order,
    direction,
    gap,
    align,
    ax,
    ay,
    x: anchor(bounds, 'x', ax),
    y: anchor(bounds, 'y', ay),
  }
  const next = previous ? state : release(state, targets, boxes)
  const styles = next.styles.slice()
  // Freeze the measured handwriting size when entering flow, so a font
  // change or correction can grow the line without refitting the ink.
  if (!previous)
    for (const id of targets) {
      const i = ids.indexOf(id)
      styles[i] = { ...styles[i], size: box(id).size || styles[i]?.size, scale: 1 }
    }
  const stacks = previous
    ? state.stacks.map((s) => (s === previous ? stack : s))
    : [...(next.stacks || []), stack]
  return { ...next, styles, stacks }
}

// Whole-stack edits retain the relationship after a change to any line.
export function positionStack(state, stack, edit, bounds, ref) {
  const next = { ...stack, auto: false }
  const { operation, edge = 'left', gap = 16 } = edit
  if (operation === 'place' && axes[edge]) {
    const [axis, f] = axes[edge]
    next['a' + axis] = f
    next[axis] = anchor(ref, axis, f)
  } else if (operation === 'align' && axes[edge]) {
    const [axis, f] = axes[edge]
    if (axis === (stack.direction === 'column' ? 'x' : 'y'))
      next.align = ['start', 'center', 'end'][f * 2]
    next['a' + axis] = f
    next[axis] = anchor(ref, axis, f)
  } else if (
    operation === 'center' ||
    ((operation === 'align' || operation === 'place') && edge === 'center')
  ) {
    next.x = anchor(ref, 'x', 0.5)
    next.y = anchor(ref, 'y', 0.5)
    next.ax = next.ay = 0.5
  } else if (operation === 'move') {
    next.x = anchor(bounds, 'x', stack.ax)
    next.y = anchor(bounds, 'y', stack.ay)
  } else if (operation === 'place' && ['above', 'below'].includes(edge)) {
    next.ax = 0
    next.ay = edge === 'above' ? 1 : 0
    next.x = ref.x
    next.y = edge === 'above' ? ref.y - gap : ref.y + ref.height + gap
  } else return null
  next.x += edit.dx || 0
  next.y += edit.dy || 0
  return { ...state, stacks: state.stacks.map((s) => (s === stack ? next : s)) }
}

export function pinAligned(style, edit, b) {
  const pin = edit.operation === 'align' && axes[edit.edge || 'left']
  if (!pin) return style
  const [axis, f] = pin
  const key = axis === 'x' ? 'pinX' : 'pinY'
  return { ...style, [key]: [anchor(b, axis, f) + b['d' + axis] - (style['d' + axis] || 0), f] }
}

// Typesetting is one transaction. Anchor columns to the first writing in
// them and let flexbox maintain spacing when the text or font changes.
export const defaultTextSize = 72
const maxInkGap = 90
const margin = 120
const lineGap = 16

function columnAnchor(x, columns) {
  if (x <= margin * 2) return margin
  let anchor = x
  let distance = margin
  for (const candidate of columns.keys()) {
    if (Math.abs(candidate - x) > distance) continue
    anchor = candidate
    distance = Math.abs(candidate - x)
  }
  return anchor
}

export function typesetLayout(state, firstNew) {
  if (!state.sketch) return state
  const ids = idsFor(state)
  const styles = state.styles.slice()
  let stacks = state.stacks || []
  const columns = new Map()
  const box = (i) => state.positions[i]
  const start = (i) => box(i).rows?.[0] || box(i)
  const top = (i) => start(i).y + start(i).height / 2 - defaultTextSize * 0.59
  // Retain the ink bounds for replay and for subsequent pen input. Ignore
  // manually positioned text, including a column the user has taken over.
  for (const i of ids.keys()) {
    if (i < firstNew) {
      const s = styles[i]
      if (!s?.autoType || s.pinX || s.pinY || s.dx || s.dy) continue
      if (stacks.some((g) => !g.auto && g.ids.includes(ids[i]))) continue
    }
    const anchor = i < firstNew ? styles[i].anchorX : columnAnchor(start(i).x, columns)
    if (!columns.has(anchor)) columns.set(anchor, [])
    columns.get(anchor).push(i)
    if (i >= firstNew)
      styles[i] = {
        ...styles[i],
        autoType: true,
        anchorX: anchor,
        size: defaultTextSize,
        reflow: true,
      }
  }
  function stack(run, x) {
    if (run.length < 2 || !run.some((i) => i >= firstNew)) return
    const members = run.map((i) => ids[i])
    stacks = stacks.filter((s) => !s.ids.some((id) => members.includes(id)))
    stacks.push({
      auto: true,
      ids: members,
      x,
      y: top(run[0]),
      ax: 0,
      ay: 0,
      direction: 'column',
      align: 'start',
      gap: lineGap,
    })
  }
  for (const [x, column] of columns) {
    let run = []
    for (const i of column.sort((a, b) => top(a) - top(b))) {
      const last = run.at(-1)
      if (last !== undefined && box(i).y - box(last).y - box(last).height > maxInkGap) {
        stack(run, x)
        run = []
      }
      run.push(i)
    }
    stack(run, x)
  }
  return { ...state, styles, stacks }
}
