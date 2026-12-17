import { paperDot, stickerColors } from './wire/stickers.js'

// Reuse a small set of high-resolution sprites across both windows. Each
// image has transparent padding for the paper edge and the contact shadow.
const sprites = new Map()
function sprite(dot) {
  if (dot.plain) {
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="' +
      stickerColors[dot.ink] +
      '"/></svg>'
    return { href: 'data:image/svg+xml,' + encodeURIComponent(source), ratio: 1 }
  }
  const size = dot.d * 2
  const key = [size, dot.ink, dot.seed % 2].join('-')
  if (!sprites.has(key)) {
    const center = size / 2 + 6
    const { w, h, pixels } = paperDot(
      { dotSize: size, dotColor: stickerColors[dot.ink], seed: dot.seed },
      null,
      { x: center, y: center, tilt: 0, thin: 1, wide: 1, light: 1 },
    )
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0)
    sprites.set(key, { href: canvas.toDataURL(), ratio: w / size })
  }
  return sprites.get(key)
}

export function drawStickers(group, before, after, animate, seen) {
  const nodes = new Map(Array.from(group.children, (el) => [el.dataset.id, el]))
  const previous = new Map(before.map((d) => [d.id, d]))
  const count = after.length
  let added = 0
  const keep = new Set(after.map((d) => d.id))
  for (const [id, node] of nodes) if (!keep.has(id)) node.remove()
  for (const [i, dot] of after.entries()) {
    const old = nodes.get(dot.id)
    const image = old || document.createElementNS('http://www.w3.org/2000/svg', 'image')
    if (!old) image.dataset.id = dot.id
    if (group.children[i] !== image) group.insertBefore(image, group.children[i] || null)
    if (previous.get(dot.id) === dot) continue
    const { href, ratio } = sprite(dot)
    const width = dot.d * ratio

    image.setAttribute('href', href)
    image.setAttribute('opacity', dot.opacity ?? 1)
    image.setAttribute('width', width)
    image.setAttribute('height', width)
    image.setAttribute('x', dot.x - width / 2)
    image.setAttribute('y', dot.y - width / 2)
    const fresh = !seen.has(dot.id)
    seen.add(dot.id)
    if (old || !animate || !fresh) continue
    image.style.transformBox = 'fill-box'
    image.style.transformOrigin = 'center'
    image.animate(
      [
        {
          transform: dot.generated ? 'scale(0)' : 'scale(.86)',
          easing: 'cubic-bezier(.2,.75,.3,1)',
        },
        { transform: 'scale(1.035)', offset: 0.62, easing: 'ease-in-out' },
        { transform: 'scale(1)' },
      ],
      {
        duration: 160,
        delay: dot.generated ? added++ * Math.min(24, 720 / count) : 0,
        fill: 'backwards',
      },
    )
  }
}
