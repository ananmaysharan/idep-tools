import { stickerColors } from './wire/stickers.js'
import { colors } from './actions.mjs'
import { cues, fonts } from './cues.mjs'
import { idsFor } from './edits.mjs'

const px = (n) => n + 'px'
const clamp = (n, min, max) => Math.max(min, Math.min(n, max))
const flexAlign = { start: 'flex-start', center: 'center', end: 'flex-end' }
function div(name, style) {
  const el = document.createElement('div')
  el.className = name
  Object.assign(el.style, style)
  return el
}

// Reserve the next writing row. Long pages shrink together to fit the slide.
export function layout(state, i) {
  if (state.guided && cues[i]) return cues[i]
  const box = state.positions[i]
  if (box?.slot !== undefined) return cues[box.slot]
  if (box) {
    const size = Math.min(180, Math.max(16, (box.rows?.[0] || box).height * 1.18))
    return {
      x: Math.max(0, (box.rows?.[0] || box).x),
      y: Math.max(0, Math.min(1080 - size * 1.2, box.y)),
      size,
      spacing: -0.02,
    }
  }
  const scale = Math.min(1, 860 / (120 + 88 * state.texts.length))
  return {
    x: 121,
    y: 126 + (i === 0 ? 0 : 120 + (i - 1) * 88) * scale,
    size: (i === 0 ? 96 : 60) * scale,
    spacing: i === 0 ? -0.02 : -0.022,
  }
}

function label(state, i, id) {
  const base = layout(state, i)
  const style = state.styles[i] || {}
  const box = state.positions[i]
  const centered = style.align === 'center' || style.centered
  const ink = box && !box.created && box.slot === undefined && !state.guided
  const original = ink && !style.reflow && !style.resized ? box.rows : null
  const first = box?.rows?.[0] || box
  const size = clamp((style.size || (centered ? 96 : base.size)) * (style.scale || 1), 12, 240)
  const left = style.anchorX ?? (centered ? 960 : base.x)
  const fitInk = ink && !style.size && !style.scale && !style.reflow && !centered
  const keepLeft = style.autoType && style.resized && !centered && !style.pinX && !style.dx
  const limit = fitInk
    ? Math.max(1, Math.min(1910 - left, Math.max(60, box.width * 1.15)))
    : keepLeft
      ? Math.max(60, 1910 - left)
      : 1900
  const el = div('text-block', {
    display: 'flex',
    flexDirection: 'column',
    alignItems:
      { left: 'flex-start', right: 'flex-end', center: 'center' }[style.paragraph] || 'flex-start',
    width: 'max-content',
    flex: 'none',
    fontFamily: fonts[style.font || state.font],
    fontSize: px(size),
    fontWeight: style.bold === '*' ? 700 : 400,
    letterSpacing: base.spacing + 'em',
    lineHeight: '1.18',
    whiteSpace: 'pre',
    color: stickerColors[colors.indexOf(style.color)] || 'black',
    opacity: style.opacity ?? 1,
  })
  el.dataset.line = i
  el.dataset.id = id
  for (const [j, line] of state.texts[i].split('\n').entries()) {
    const row = div('text-row', { minHeight: '1.18em' })
    if (original?.[j] && j) {
      if (!style.paragraph) row.style.marginLeft = px(original[j].x - first.x)
      row.style.marginTop = px(
        Math.max(-0.16 * size, original[j].y - original[j - 1].y - 1.18 * size),
      )
    }
    const at =
      style.bold && style.bold !== '*' ? line.toLowerCase().indexOf(style.bold.toLowerCase()) : -1
    if (at < 0) row.textContent = line
    else {
      const bold = document.createElement('strong')
      bold.style.fontWeight = '700'
      bold.textContent = line.slice(at, at + style.bold.length)
      row.append(line.slice(0, at), bold, line.slice(at + style.bold.length))
    }
    // A zero-height inline box reports the browser's actual text baseline
    // when drawing a private raster preview for Realtime.
    const baseline = document.createElement('span')
    baseline.style.display = 'inline-block'
    row.append(baseline)
    el.append(row)
  }
  return { el, limit, style, base, centered, ink, first }
}

function place(el, x, y, ax, ay, rect) {
  el.style.left = px(clamp(x - ax * rect.width, 0, 1920 - rect.width))
  el.style.top = px(clamp(y - ay * rect.height, 0, 1080 - rect.height))
}

// Build at presentation resolution, independent of browser zoom, stage
// size, or the audience window. The exact same tree measures draft edits
// and renders the committed slide. Never relayout on a pen move.
export function compose(state) {
  const layer = div('text-layer', {
    visibility: 'hidden',
    position: 'fixed',
    left: '0',
    top: '0',
    width: '1920px',
    height: '1080px',
    pointerEvents: 'none',
    contain: 'layout style paint',
    letterSpacing: 'normal',
  })
  const ids = idsFor(state)
  const items = ids.map((id, i) => label(state, i, id))
  const blocks = items.map((item) => item.el)
  const stacks = (state.stacks || []).map((s) => {
    const group = div('text-stack', {
      position: 'absolute',
      display: 'flex',
      flexDirection: s.direction,
      alignItems: flexAlign[s.align],
      gap: px(s.gap),
      width: 'max-content',
    })
    const children = s.ids.map((id) => blocks[ids.indexOf(id)])
    group.append(...children)
    layer.append(group)
    return { group, s, children }
  })
  const free = items.filter(({ el }) => !el.parentNode)
  for (const { el } of free) {
    el.style.position = 'absolute'
    layer.append(el)
  }
  document.body.append(layer)
  try {
    // Batch geometry reads before writing styles to avoid layout per label.
    const natural = blocks.map((el) => el.getBoundingClientRect())
    // If an unusually long line reaches the slide edge, fit the column
    // together. Explicit sizing and positioning remain independent.
    const fits = new Map()
    const columns = items.map(({ style }, i) => {
      if (!style.autoType || style.resized || style.pinX || style.dx) return
      const x = style.anchorX
      const width = Math.max(60, 1910 - x)
      fits.set(x, Math.min(fits.get(x) ?? 1, width / natural[i].width))
      return x
    })
    items.forEach(({ el, limit }, i) => {
      const b = natural[i]
      const factor = Math.min(fits.get(columns[i]) ?? 1, limit / b.width, 1060 / b.height)
      if (factor < 1) el.style.fontSize = px(parseFloat(el.style.fontSize) * factor)
    })
    // Bound overly long rows as a unit while keeping the requested gap.
    for (const { group, s, children } of stacks) {
      const r = group.getBoundingClientRect()
      if (r.width <= 1920 && r.height <= 1080) continue
      const gaps = s.gap * (children.length - 1)
      const gx = s.direction === 'row' ? gaps : 0,
        gy = gaps - gx
      const scale = Math.min((1918 - gx) / (r.width - gx), (1078 - gy) / (r.height - gy))
      for (const child of children)
        child.style.fontSize = px(parseFloat(child.style.fontSize) * Math.max(0.01, scale))
    }
    const metrics = [...free.map((o) => o.el), ...stacks.map((o) => o.group)].map((el) =>
      el.getBoundingClientRect(),
    )
    free.forEach(({ el, style, base, centered, ink, first }, i) => {
      const [x, ax] = style.pinX || [style.anchorX ?? (centered ? 960 : base.x), centered ? 0.5 : 0]
      const [y, ay] = style.pinY || [
        style.anchorY ?? (centered ? 540 : ink ? first.y + first.height / 2 : base.y),
        centered ? 0.5 : 0,
      ]
      const offset = ink && !centered && !style.pinY ? parseFloat(el.style.fontSize) * 0.59 : 0
      place(el, x + (style.dx || 0), y + (style.dy || 0) - offset, ax, ay, metrics[i])
    })
    stacks.forEach(({ group, s }, i) =>
      place(group, s.x, s.y, s.ax, s.ay, metrics[free.length + i]),
    )
    const boxes = blocks.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return { x, y, width, height, size: parseFloat(el.style.fontSize) }
    })
    return { layer, blocks, boxes }
  } finally {
    layer.remove()
    layer.style.position = 'relative'
    layer.style.visibility = ''
  }
}

export function drawTextPreview(svg, ctx) {
  const matrix = svg.getScreenCTM()
  if (!matrix?.a) return
  const range = document.createRange()
  ctx.save()
  for (const el of svg.querySelectorAll('#type .text-block')) {
    ctx.fillStyle = el.style.color
    ctx.globalAlpha = Number(el.style.opacity)
    ctx.letterSpacing = getComputedStyle(el).letterSpacing
    for (const row of el.children) {
      const baseline = (row.lastElementChild.getBoundingClientRect().top - matrix.f) / matrix.d
      for (const run of row.childNodes) {
        if (!run.textContent) continue
        const style = getComputedStyle(run.parentElement === row && run.nodeType === 1 ? run : row)
        ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
        range.selectNodeContents(run)
        const x = (range.getBoundingClientRect().left - matrix.e) / matrix.a
        ctx.fillText(run.textContent, x, baseline)
      }
    }
  }
  ctx.restore()
}
