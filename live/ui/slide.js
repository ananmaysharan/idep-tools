import { inkPath } from './ink.mjs'
import { layout, compose } from './html-text.js'
import { drawStickers } from './sticker-layer.js'

const ns = 'http://www.w3.org/2000/svg'
function element(tag, attrs) {
  const el = document.createElementNS(ns, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function fade(el, enter) {
  const frames = [
    { opacity: 0, filter: 'blur(3px)' },
    { opacity: 1, filter: 'blur(0px)' },
  ]
  if (!enter) frames.reverse()
  if (!enter) el.dataset.ghost = 'true'
  const animation = el.animate(frames, {
    duration: reduced.matches ? 0 : 340,
    easing: 'cubic-bezier(.22,.65,.3,1)',
  })
  if (!enter) animation.onfinish = () => el.remove()
}

function path(line, map, weight) {
  return element('path', { fill: '#111', stroke: 'none', d: inkPath(line, map, weight) })
}

// Display the same vector paths on the operator and audience screens.
// Only the line being written is redrawn between pen down and pen up.
export function view(svg) {
  const type = svg.querySelector('#type'),
    ink = svg.querySelector('#ink')
  const stickers = svg.querySelector('#stickers')
  const drawings = svg.querySelector('#drawings')
  const seenDots = new Set()
  let last, lastLines, lastMap, current
  let boxes = []
  const textBounds = () => boxes
  const measure = (state) => compose(state).boxes
  function paint(state) {
    const { lines, texts, map } = state
    if (!lines.length || state.checkingFrame) return
    const size = state.sketch ? 65 : layout(state, texts.length)?.size || 60
    const changed = lastLines !== lines || lastMap !== map
    const append =
      changed &&
      lastMap === map &&
      lastLines &&
      lines.length === lastLines.length + 1 &&
      lines.at(-2) === lastLines.at(-1)
    const rebuild = changed && !append
    lastLines = lines
    lastMap = map
    if (rebuild) ink.replaceChildren()
    for (let i = rebuild ? 0 : lines.length - 1; i < lines.length; i++) {
      const line = lines[i]
      if (changed) {
        current = element('path', { fill: '#111', stroke: 'none' })
        ink.append(current)
      }
      current.setAttribute('d', inkPath(line, map, size * 0.06))
    }
  }
  function render(state, animate = true) {
    if (last?.page !== state.page || !animate) {
      for (const ghost of svg.querySelectorAll('[data-ghost]')) ghost.remove()
      last = null
      type.replaceChildren()
      stickers.replaceChildren()
      ink.replaceChildren()
      lastLines = null
    }
    if (last?.stickers !== state.stickers)
      drawStickers(
        stickers,
        last?.stickers || [],
        state.stickers,
        !!last && last.paper === state.paper && !reduced.matches,
        seenDots,
      )
    if (last?.drawings !== state.drawings) {
      drawings.replaceChildren()
      for (const drawing of state.drawings) {
        const group = element('g', {})

        for (const line of drawing.lines) group.append(path(line, drawing.map, 3.9))
        drawings.append(group)
      }
    }
    // Handwritten loops disappear as soon as their stickers land.
    // Only typesetting keeps a fading copy of the original strokes.
    if (last && state.texts.length > last.texts.length) {
      const retained = new Set([...state.lines, ...state.drawings.flatMap((g) => g.lines)])
      for (const group of [...last.drawings, last]) {
        const removed = group.lines.filter((line) => !retained.has(line))
        if (!removed.length) continue
        const ghost = ink.cloneNode(false)
        ghost.removeAttribute('id')
        const weight = last.sketch ? 3.9 : (layout(last, last.texts.length)?.size || 60) * 0.06
        for (const line of removed) ghost.append(path(line, group.map, weight))
        svg.insertBefore(ghost, type.parentNode)
        fade(ghost, false)
      }
    }
    const typeChanged =
      !last ||
      last.styles !== state.styles ||
      last.texts !== state.texts ||
      last.font !== state.font ||
      last.positions !== state.positions ||
      last.stacks !== state.stacks
    if (typeChanged) {
      const result = compose(state)
      boxes = result.boxes
      type.replaceChildren(result.layer)
      if (last && animate) {
        for (const el of result.blocks) {
          const i = Number(el.dataset.line)
          if (last.texts[i] !== state.texts[i]) fade(el, true)
        }
      }
    }
    if (!state.lines.length || state.checkingFrame) {
      ink.replaceChildren()
      lastLines = null
    } else paint(state)
    last = state
  }
  return { render, paint, textBounds, measure }
}
