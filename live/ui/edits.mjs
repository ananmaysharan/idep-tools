import { colors } from './actions.mjs'
import { scatter } from './stickers.mjs'

export const textId = (i, state) => state?.ids?.[i] || 't' + (i + 1)
export const idsFor = (state) => state.texts.map((_, i) => textId(i, state))
export function extend(state, count = 1) {
  const ids = idsFor(state)
  let nextId = state.nextId ?? state.texts.length + 1
  while (count--) ids.push('t' + nextId++)
  return { ids, nextId }
}
export function selection(state) {
  if (state.selection?.length) return state.selection
  return state.focus === 'all' ? idsFor(state) : state.focus ? [state.focus] : []
}
export function rect(b) {
  return b && Object.fromEntries(['x', 'y', 'width', 'height'].map((k) => [k, Math.round(b[k])]))
}
export function union(boxes) {
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}
export const dotBox = (d) => ({ x: d.x - d.d / 2, y: d.y - d.d / 2, width: d.d, height: d.d })
export const shapeId = (d) => d.ref || 's' + d.id.slice(0, 8)
export function matchesShape(d, id) {
  if (id === 'stickers') return !d.plain
  if (id === 'circles') return !!d.plain
  return id === (d.batch || 'originals') || id === shapeId(d)
}
export function batches(dots) {
  const byId = new Map()
  for (const dot of dots) {
    if (!dot.generated) continue
    if (!byId.has(dot.batch))
      byId.set(dot.batch, {
        id: dot.batch,
        count: 0,
        object: dot.plain ? 'circle' : 'sticker',
        region: dot.region,
        color: colors[dot.ink],
      })
    const b = byId.get(dot.batch)
    b.count++
    if (colors[dot.ink] !== b.color) b.color = 'mixed'
  }
  return [...byId.values()]
}
export function describe(state, boxes) {
  const texts = state.texts.map((text, i) => {
    const b = boxes[i] || state.positions[i]
    const style = state.styles[i]
    return {
      id: textId(i, state),
      text,
      ...rect(b),
      align: style?.paragraph || 'left',
      opacity: style?.opacity ?? 1,
      font: style?.font || state.font,
      size: b?.size ? Math.round(b.size * 10) / 10 : style?.size,
      bold: style?.bold,
      color: style?.color,
    }
  })
  return {
    canvas: [1920, 1080],
    stacks: (state.stacks || []).map(({ ids, direction, gap, align }) => ({
      ids,
      direction,
      gap,
      align,
    })),
    selection: selection(state),
    picked: state.picked || [],
    lastCreated: state.lastCreated || [],
    focus: state.focus,
    texts,
    font: state.font,
    originals: state.stickers.filter((d) => !d.generated).length,
    batches: batches(state.stickers).map((b) => ({
      ...b,
      ...rect(union(state.stickers.filter((d) => d.batch === b.id).map(dotBox))),
    })),
    originalItems: state.stickers
      .filter((d) => !d.generated)
      .map((d) => ({
        id: shapeId(d),
        x: Math.round(d.x),
        y: Math.round(d.y),
        size: d.d,
        color: colors[d.ink],
        object: d.plain ? 'circle' : 'sticker',
      })),
  }
}
export function changeBatch(state, edit, boxes, dense = false) {
  const { stickers } = state
  const fresh = edit.kind === 'add'
  const target = edit.target && edit.target !== 'last' ? edit.target : state.focus
  const group = fresh
    ? []
    : stickers.filter(
        (d) => target === 'all' || (target === 'originals' ? !d.generated : d.batch === target),
      )
  if (!fresh && !group.length) throw Error('Which sticker group?')
  if (fresh && !stickers.length) throw Error('Draw or create a circle first.')
  if (edit.color === 'black') throw Error('Choose a sticker palette color.')
  const count = edit.count ?? (fresh ? 28 : group.length)
  if (group.some((d) => !d.generated) && count !== group.length)
    throw Error('Choose a generated batch to change its count.')
  const region = edit.region || group[0]?.region || 'anywhere'
  const extra =
    count > group.length
      ? scatter(stickers, boxes, Math.random, count - group.length, region, dense)
      : []
  // “Add more” can fill the remaining space. An explicit number is exact.
  const fill = dense && fresh && edit.count == null && extra.length > 0
  if (!fill && group.length + extra.length < count)
    throw Error(
      'Only ' + (group.length + extra.length) + ' fit here. Try a smaller count or a wider area.',
    )
  const id = fresh ? extra[0]?.batch : target
  if (!id) throw Error('How many stickers should I add?')
  const keep = new Set(group.slice(0, count)),
    remove = new Set(group.slice(count))
  const uniform = group.length && group.every((d) => d.ink === group[0].ink)
  const color = edit.color || (uniform ? colors[group[0].ink] : null)
  const paint = (d, i) =>
    !color ? d : { ...d, ink: color === 'mixed' ? i % 7 : colors.indexOf(color) }
  const retained = stickers
    .filter((d) => !remove.has(d))
    .map((d, i) => (keep.has(d) && edit.color ? paint(d, i) : d))
  const source =
    group[0] ||
    stickers.find((d) => matchesShape(d, edit.target)) ||
    stickers.findLast((d) => !d.generated)
  const added = extra.map((d, i) =>
    paint(
      {
        ...d,
        batch: id,
        plain: edit.target === 'circles' || (edit.target !== 'stickers' && !!source?.plain),
      },
      i,
    ),
  )
  return { ...state, stickers: [...retained, ...added], focus: count ? id : null }
}

// Remove one spoken change from every subsequent snapshot. Chronological
// undo can then pop a newer pen stroke without reviving a reversed edit.
export function reverseSpeech(before, after, current, force = false) {
  if (current === after) return before
  const next = {
    ...current,
    focus: before.focus,
    lastCreated: before.lastCreated,
    lastEdited: before.lastEdited,
    selection: before.selection,
    lastEdit: before.lastEdit,
    recent: before.recent,
  }
  const conflict = () => {
    if (!force) throw Error('Undo would replace a later manual change.')
  }
  if (before.stacks !== after.stacks) {
    if (current.stacks !== after.stacks) conflict()
    next.stacks = before.stacks || []
  }
  if (before.font !== after.font) {
    if (current.font !== after.font) conflict()
    next.font = before.font
  }
  const old = idsFor(before),
    changed = idsFor(after),
    live = idsFor(current)
  const restoredIds = old
    .filter((id) => !changed.includes(id) || live.includes(id))
    .concat(live.filter((id) => !changed.includes(id) && !old.includes(id)))
  next.ids = restoredIds
  for (const key of ['texts', 'positions', 'styles']) {
    next[key] = restoredIds.map((id) => {
      const i = old.indexOf(id),
        j = changed.indexOf(id),
        k = live.indexOf(id)
      if (i < 0) return current[key][k]
      if (j < 0) return before[key][i]
      if (before[key][i] === after[key][j]) return current[key][k]
      if (current[key][k] !== after[key][j]) conflict()
      return before[key][i]
    })
    for (let j = 0; j < changed.length; j++) {
      if (!old.includes(changed[j]) && current[key][live.indexOf(changed[j])] !== after[key][j])
        conflict()
    }
  }
  if (before.stickers !== after.stickers) {
    const now = new Map(current.stickers.map((d) => [d.id, d]))
    const then = new Map(after.stickers.map((d) => [d.id, d]))
    const prev = new Set(before.stickers.map((d) => d.id))
    for (const d of after.stickers) if (!prev.has(d.id) && now.get(d.id) !== d) conflict()
    next.stickers = before.stickers
      .flatMap((old) => {
        const d = then.get(old.id),
          live = now.get(old.id)
        if (!d) return [old]
        if (d === old) return live ? [live] : []
        if (live !== d) conflict()
        return [old]
      })
      .concat(current.stickers.filter((d) => !then.has(d.id) && !prev.has(d.id)))
  }
  const retained = new Set([...after.drawings, after].flatMap((g) => g.lines))
  const restored = []
  for (const g of [...before.drawings, before]) {
    const lines = g.lines.filter((line) => !retained.has(line))
    if (lines.length) restored.push({ source: g.source, map: g.map ? current.paper : null, lines })
  }
  if (restored.length) next.drawings = [...restored, ...current.drawings]
  return next
}
