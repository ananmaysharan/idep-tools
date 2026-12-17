import {
  defaultTextSize,
  arrange,
  positionStack,
  prune,
  release,
  stackFor,
  pinAligned,
} from './stacks.mjs'
import { colors } from './actions.mjs'
import {
  changeBatch,
  dotBox,
  extend,
  idsFor,
  selection,
  union,
  matchesShape,
  shapeId,
} from './edits.mjs'
import { sticker } from './stickers.mjs'

const slide = { x: 0, y: 0, width: 1920, height: 1080 }
const dots = (state, id) => state.stickers.filter((d) => matchesShape(d, id))
const keys = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))
export function select(state, ids) {
  return { ...state, selection: ids, focus: ids.length === 1 ? ids[0] : ids.length ? 'all' : null }
}

function resolve(state, targets) {
  const ids = idsFor(state)
  const shapes = [...new Set(state.stickers.map((d) => d.batch || 'originals'))]
  const all = [...ids, ...shapes]
  const result = [
    ...new Set(
      (targets || ['selection']).flatMap((id) => {
        if (id === 'selection') return selection(state)
        if (id === 'all') return all
        if (id === 'text') return ids
        if (id === 'shapes') return shapes
        return [id]
      }),
    ),
  ]
  if (!result.length || result.some((id) => !all.includes(id) && !dots(state, id).length))
    throw Error('Which elements should change?')
  return result
}

function remove(state, targets) {
  const ids = idsFor(state)
  const keep = ids.map((_, i) => i).filter((i) => !targets.includes(ids[i]))
  return select(
    {
      ...state,
      ids: keep.map((i) => ids[i]),
      texts: keep.map((i) => state.texts[i]),
      styles: keep.map((i) => state.styles[i]),
      positions: keep.map((i) => state.positions[i]),
      stickers: state.stickers.filter((d) => !targets.some((id) => matchesShape(d, id))),
    },
    [],
  )
}

function styled(style, edit, b) {
  const { font, color, size, bold, opacity, align, scale } = edit
  if (color === 'mixed') throw Error('Choose one text color.')
  const result = { ...style, ...keys({ font, color, bold, opacity, paragraph: align }) }
  if (size || scale) {
    result.size = Math.min(
      240,
      Math.max(12, (size ?? b.size ?? style?.size ?? b.height) * (scale ?? 1)),
    )
    result.scale = 1
    result.resized = true
  }
  return result
}
function create(state, edit, boxes) {
  const { x = 960, y = 540, object, text } = edit
  if (object !== 'text') {
    const color = colors.indexOf(edit.color)
    if (edit.color === 'black') throw Error('Choose a palette color.')
    const dot = sticker(
      { x, y, plain: object === 'circle' },
      color < 0 ? state.stickers.length : color,
    )
    if (edit.size) dot.d = edit.size
    return select({ ...state, stickers: [...state.stickers, dot] }, [shapeId(dot)])
  }
  if (!text?.trim()) throw Error('What should the text say?')
  if (state.texts.length >= 40) throw Error('No room for more text.')
  const ref = edit.reference ? idsFor(state).indexOf(edit.reference) : -1
  if (edit.reference && ref < 0) throw Error('Which text should I use as a reference?')
  const b = boxes[ref]
  const style = styled(
    { size: b?.size || defaultTextSize, font: state.styles[ref]?.font },
    edit,
    b || {},
  )
  const fresh = extend(state)
  const styles = state.texts.map((_, i) => state.styles[i])
  const position = { x: b?.x ?? x, y: b?.y ?? y, height: style.size, width: 0, created: true }
  return select(
    {
      ...state,
      ...fresh,
      texts: [...state.texts, text.trim()],
      styles: [...styles, style],
      positions: [...state.positions, position],
    },
    [fresh.ids.at(-1)],
  )
}
function editText(state, edit, targets, boxes) {
  const ids = idsFor(state),
    indices = targets.map((id) => ids.indexOf(id))
  if (indices.includes(-1)) throw Error('Which text should change?')
  const i = indices[0]
  const { operation, text, separator } = edit
  const sep = separator === 'newline' ? '\n' : separator === 'none' ? '' : ' '
  if (operation !== 'join' && indices.length !== 1) throw Error('Choose one block of text.')
  let replacement = text?.trim()
  if (operation === 'join') {
    if (indices.length < 2) throw Error('Which blocks should I join?')
    replacement = indices.map((j) => state.texts[j]).join(sep)
  }
  if (operation === 'one_line' && !state.texts[i].includes('\n')) return state
  if (operation === 'one_line') replacement = state.texts[i].replace(/\s*\n\s*/g, ' ')
  if (!replacement) throw Error('What should the text say?')
  if (operation === 'append') replacement = state.texts[i] + sep + replacement
  const parts = operation === 'split' ? replacement.split('\n') : [replacement]
  if (operation === 'split' && (parts.length < 2 || parts.some((p) => !p.trim())))
    throw Error('Where should I split the text?')
  if (state.texts[i] === replacement && operation === 'replace') return state
  const b = boxes[i],
    style = { ...state.styles[i], reflow: true }
  if (b?.size) {
    style.size = b.size
    style.scale = 1
  }
  if (style.bold !== '*' && !replacement.includes(style.bold)) delete style.bold
  const styles = state.styles.slice()
  styles[i] = style
  let next = { ...state, texts: state.texts.with(i, parts[0]), styles }
  if (indices.length > 1) next = remove(next, targets.slice(1))
  const created = [targets[0]]
  for (const [k, part] of parts.slice(1).entries()) {
    next = create(
      next,
      {
        object: 'text',
        text: part,
        x: b.x,
        y: b.y + (k + 1) * (b.size || defaultTextSize) * 1.2,
        font: style.font,
        size: style.size,
        color: style.color,
      },
      boxes,
    )
    created.push(next.focus)
  }
  return select(next, created)
}

function layout(state, edit, targets, boxes) {
  if (['stack', 'unstack'].includes(edit.operation)) {
    if (targets.length === 1) {
      const existing = state.stacks?.find((s) => s.ids.includes(targets[0]))
      if (existing) targets = existing.ids
    }
    return select(arrange(state, edit, targets, boxes), targets)
  }
  const ids = idsFor(state)
  function box(id) {
    if (id === 'slide') return slide
    const b = boxes[ids.indexOf(id)]
    if (b) return b
    const group = dots(state, id)
    if (group.length) return union(group.map(dotBox))
    throw Error('Which element should I align to?')
  }
  const { reference, operation, axis = 'y', gap = 16 } = edit
  const items = targets.map((id) => ({ id, ...box(id), dx: 0, dy: 0 }))
  const group = union(items),
    ref = reference ? box(reference) : operation === 'align' && targets.length > 1 ? group : slide
  const stack = stackFor(state, targets)
  if (
    operation === 'place' &&
    (!reference || reference === 'slide') &&
    (!edit.edge || ['above', 'below'].includes(edit.edge))
  )
    throw Error('Choose a slide edge or an object.')
  if (stack) {
    const next = positionStack(state, stack, edit, group, ref)
    if (next) return select(next, targets)
  }
  const edge = edit.edge || 'left'
  const center = (a, b) => [
    b.x - a.x + (b.width - a.width) / 2,
    b.y - a.y + (b.height - a.height) / 2,
  ]
  function delta(a) {
    const [cx, cy] = center(a, ref)
    const x = ref.x - a.x,
      y = ref.y - a.y
    return {
      left: [x, 0],
      right: [x + ref.width - a.width, 0],
      top: [0, y],
      bottom: [0, y + ref.height - a.height],
      centerX: [cx, 0],
      centerY: [0, cy],
      center: [cx, cy],
      above: [x, y - gap - a.height],
      below: [x, y + ref.height + gap],
    }[edge]
  }
  if (operation === 'distribute') {
    if (items.length < 2) throw Error('Which elements should I space out?')
    const size = axis === 'x' ? 'width' : 'height'
    items.sort((a, b) => a[axis] - b[axis])
    const space =
      edit.gap ?? (group[size] - items.reduce((s, b) => s + b[size], 0)) / (items.length - 1)
    if (space < 0) throw Error('Give these elements more room first.')
    let pos = group[axis]
    for (const item of items) {
      item['d' + axis] = pos - item[axis]
      pos += item[size] + space
    }
  } else {
    for (const item of items) {
      const [dx, dy] =
        operation === 'move'
          ? [0, 0]
          : operation === 'center'
            ? center(group, ref)
            : delta(operation === 'align' && edge !== 'center' ? item : group)
      item.dx = dx + (edit.dx || 0)
      item.dy = dy + (edit.dy || 0)
    }
  }
  // A redundant alignment request shouldn't dissolve a live column.
  if (
    operation === 'align' &&
    !reference &&
    targets.length > 1 &&
    items.every((item) => Math.abs(item.dx) < 0.01 && Math.abs(item.dy) < 0.01) &&
    state.stacks?.some((s) => s.auto && s.ids.every((id) => targets.includes(id)))
  )
    return state
  // Moving the entire composition should keep its existing text stacks.
  const moved = new Set()
  if (operation === 'center' || operation === 'move' || operation === 'place') {
    for (const s of state.stacks || []) {
      if (!s.ids.every((id) => targets.includes(id))) continue
      const { dx, dy } = items[0]
      state = positionStack(state, s, { operation: 'move', dx, dy }, union(s.ids.map(box)), ref)
      s.ids.forEach((id) => moved.add(id))
    }
  }
  state = release(
    state,
    targets.filter((id) => !moved.has(id)),
    boxes,
  )
  const styles = state.styles.slice()
  let stickers = state.stickers
  for (const item of items) {
    const { id, dx, dy, size } = item
    if (moved.has(id)) continue
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001 && operation !== 'align') continue
    const i = ids.indexOf(id)
    if (i >= 0) {
      const s = styles[i] || {}
      styles[i] = pinAligned(
        {
          ...s,
          ...(size ? { size, scale: 1 } : {}),
          dx: (s.dx || 0) + dx,
          dy: (s.dy || 0) + dy,
        },
        edit,
        item,
      )
    } else {
      stickers = stickers.map((d) => (matchesShape(d, id) ? { ...d, x: d.x + dx, y: d.y + dy } : d))
    }
  }
  return select({ ...state, styles, stickers }, targets)
}

export function operate(state, edit, boxes, measure) {
  if (edit.kind === 'create') {
    const next = create(state, edit, boxes)
    if (!edit.reference || edit.object !== 'text') return next
    return layout(
      next,
      { ...edit, operation: 'place', edge: edit.edge || 'below' },
      [next.focus],
      measure(next),
    )
  }
  // Repeating a class creates new objects. Repeating an existing batch
  // without a region changes that batch's final count.
  if (
    edit.kind === 'repeat' &&
    edit.targets?.length === 1 &&
    ['shapes', 'stickers', 'circles'].includes(edit.targets[0])
  ) {
    const target = edit.targets[0]
    const next = changeBatch(state, { ...edit, kind: 'add', target }, boxes)
    return select(next, [next.focus])
  }
  if (edit.kind === 'match') {
    const i = idsFor(state).indexOf(edit.reference)
    const source = i < 0 ? dots(state, edit.reference) : []
    if (i < 0 && source.length !== 1) throw Error('Choose one reference object.')
    const style = state.styles[i] || {}
    const value =
      i >= 0
        ? {
            font: style.font || state.font,
            size: boxes[i]?.size ?? style.size ?? state.positions[i]?.height,
            color: style.color || 'black',
            align: style.paragraph || 'left',
            opacity: style.opacity ?? 1,
          }[edit.property]
        : {
            color: colors[source[0].ink],
            size: source[0].d,
            opacity: source[0].opacity ?? 1,
          }[edit.property]
    if (value === undefined) throw Error('This object does not have that property.')
    edit = { kind: 'style', targets: edit.targets, [edit.property]: value }
  }
  const targets = resolve(state, edit.targets)
  if (edit.kind === 'layout') return layout(state, edit, targets, boxes)
  if (edit.kind === 'delete') return remove(prune(state, targets, boxes), targets)
  if (edit.kind === 'edit_text' && ['join', 'split'].includes(edit.operation))
    state = release(state, targets, boxes)
  if (edit.kind === 'edit_text') return editText(state, edit, targets, boxes)
  const ids = idsFor(state)
  if (edit.kind === 'repeat') {
    if (targets.length !== 1) throw Error('Which element should I repeat?')
    const target = targets[0],
      i = ids.indexOf(target)
    if (i >= 0) {
      if (edit.count < 1 || edit.count > 12) throw Error('Choose between 1 and 12 copies.')
      let next = state
      const created = []
      for (let n = 0; n < edit.count; n++) {
        next = create(
          next,
          {
            object: 'text',
            text: state.texts[i],
            x: boxes[i].x,
            y: boxes[i].y + (n + 1) * (boxes[i].height + 16),
            size: boxes[i].size,
            font: state.styles[i]?.font,
            bold: state.styles[i]?.bold,
            color: edit.color || state.styles[i]?.color,
          },
          boxes,
        )
        created.push(next.focus)
      }
      return select(next, created)
    }
    const fresh =
      target === 'originals' ||
      edit.region !== undefined ||
      state.stickers.some((d) => shapeId(d) === target)
    const next = changeBatch(state, { ...edit, kind: fresh ? 'add' : 'batch', target }, boxes)
    return select(next, next.focus ? [next.focus] : [])
  }
  if (edit.kind !== 'style') throw Error('Unknown edit.')
  const styles = state.styles.slice()
  let stickers = state.stickers
  for (const id of targets) {
    const i = ids.indexOf(id)
    if (i >= 0) styles[i] = styled(styles[i], edit, boxes[i])
    else {
      if (edit.color === 'black' || edit.font || edit.bold !== undefined || edit.align)
        throw Error('Which text should change?')
      stickers = stickers.map((d, j) => {
        if (!matchesShape(d, id)) return d
        const ink = edit.color === 'mixed' ? j % 7 : edit.color ? colors.indexOf(edit.color) : d.ink
        const size = Math.round((edit.size || d.d) * (edit.scale || 1))
        return {
          ...d,
          ink,
          d: Math.max(12, Math.min(240, size)),
          ...keys({ opacity: edit.opacity }),
        }
      })
    }
  }
  return select({ ...state, styles, stickers }, targets)
}
