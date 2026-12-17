import { bounds } from './stickers.mjs'

export function orient({ cos, sin }, x, y) {
  return [cos * x + sin * y, cos * y - sin * x]
}

// The initial outline can be drawn in either direction, with a lift at
// each corner. Fit the page axes before testing the four edges.
export function frameFrom(lines) {
  if (!lines.length || lines.length > 4) return null
  const box = bounds(lines)
  if (box.width < 12 || box.height < 7) return null
  let best
  for (let degrees = -25; degrees <= 25; degrees++) {
    const angle = (degrees * Math.PI) / 180
    const axes = { cos: Math.cos(angle), sin: Math.sin(angle) }
    const rotated = lines.map((line) => line.map(([x, y]) => orient(axes, x, y)))
    const rect = bounds(rotated)
    if (!best || rect.width + rect.height < best.width + best.height)
      best = { ...rect, ...axes, rotated }
  }
  const { width: w, height: h, x, y, cos, sin, rotated } = best
  if (w < 12 || h < 7 || w / h < 1.15 || w / h > 3.4) return null

  // Count covered sections, not samples. Dwelling at one corner or
  // repeatedly going over a single side can't stand in for a missing edge.
  const edges = Array.from({ length: 4 }, () => new Set())
  let total = 0,
    outside = 0
  for (const line of rotated) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        [c, d] = line[i]
      const n = Math.ceil(40 * Math.hypot((c - a) / w, (d - b) / h))
      for (let j = 0; j < n; j++) {
        const u = (a + ((c - a) * (j + 0.5)) / n - x) / w,
          v = (b + ((d - b) * (j + 0.5)) / n - y) / h
        total++
        if (v < 0.115) edges[0].add(Math.floor(u * 20))
        if (v > 0.885) edges[1].add(Math.floor(u * 20))
        if (u < 0.09) edges[2].add(Math.floor(v * 20))
        if (u > 0.91) edges[3].add(Math.floor(v * 20))
        if (Math.min(u, 1 - u, v, 1 - v) > 0.12) outside++
      }
    }
  }
  if (outside > total * 0.08 || edges.some((edge) => edge.size < 15)) return null
  // Estimate sides using only their central spans. A protruding corner
  // or a retraced edge must not add a margin to the slide.
  const sides = [[], [], [], []]
  for (const line of rotated)
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        [c, d] = line[i]
      const n = Math.ceil(80 * Math.hypot((c - a) / w, (d - b) / h))
      for (let j = 0; j < n; j++) {
        const px = a + ((c - a) * (j + 0.5)) / n,
          py = b + ((d - b) * (j + 0.5)) / n
        const u = (px - x) / w,
          v = (py - y) / h
        if (v > 0.18 && v < 0.82 && (u < 0.14 || u > 0.86)) sides[u < 0.5 ? 0 : 1].push(px)
        if (u > 0.18 && u < 0.82 && (v < 0.14 || v > 0.86)) sides[v < 0.5 ? 2 : 3].push(py)
      }
    }
  const [left, right, top, bottom] = sides.map((side, i) => {
    side.sort((a, b) => a - b)
    return side[Math.floor(side.length / 2)] ?? [x, x + w, y, y + h][i]
  })
  const width = right - left,
    height = bottom - top
  const scaleX = 1920 / width,
    scaleY = 1080 / height
  const scale = Math.min(scaleX, scaleY)
  const map = { scale, scaleX, scaleY, tx: -left * scaleX, ty: -top * scaleY }
  return { cos, sin, map, lines, x: left, y: top, width, height }
}

// Keep an unfinished large edge off the slide between corner lifts. Once
// the pen makes a small mark or closes a loop it is ordinary drawing ink.
export function possibleEdge(line) {
  const [x, y] = line[0]
  const [a, b] = line.at(-1)
  const span = Math.hypot(a - x, b - y)
  if (span < 6) return false
  const box = bounds([line])
  if (Math.min(box.width, box.height) < Math.max(box.width, box.height) * 0.5) return true
  const inset = Math.min(box.width, box.height) * 0.2
  return line.every(
    ([u, v]) =>
      Math.min(u - box.x, box.x + box.width - u, v - box.y, box.y + box.height - v) < inset,
  )
}
