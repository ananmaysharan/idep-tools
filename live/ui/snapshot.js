import { drawTextPreview } from './html-text.js'
import { inkPath } from './ink.mjs'
import { stickerColors } from './wire/stickers.js'

// Rasterize only the presentation surface, excluding controls, outgoing
// animation ghosts and ink written after the end of this utterance.
export function snapshot(svg, state, eligible) {
  const canvas = document.createElement('canvas')
  canvas.width = 1152
  canvas.height = 648
  const c = canvas.getContext('2d')
  c.scale(0.6, 0.6)
  c.fillStyle = 'white'
  c.fillRect(0, 0, 1920, 1080)
  drawTextPreview(svg, c)
  for (const d of state.stickers) {
    c.globalAlpha = d.opacity ?? 1
    c.fillStyle = stickerColors[d.ink]
    c.beginPath()
    c.arc(d.x, d.y, d.d / 2, 0, 2 * Math.PI)
    c.fill()
  }
  c.globalAlpha = 1
  c.fillStyle = '#111'
  for (const { lines, map } of [...state.drawings, state]) {
    for (const l of lines) if (eligible.has(l)) c.fill(new Path2D(inkPath(l, map)))
  }
  for (const quality of [0.84, 0.6, 0.38]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length < 51000) return url
  }
  const small = document.createElement('canvas')
  small.width = 768
  small.height = 432
  small.getContext('2d').drawImage(canvas, 0, 0, 768, 432)
  return small.toDataURL('image/jpeg', 0.55)
}
