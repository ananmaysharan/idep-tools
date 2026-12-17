export const diameter = 86

// One isotropic transform for the whole sketch. Begin with the top writing
// area of a notebook, leaving room for a sticker at either edge. Grow the
// view in chunks if the pen crosses a boundary, never on pauses or lifts.
export function paperMap(x, y, previous) {
  const top = y < 6 || previous?.ty === 48 ? 0 : 6
  const w = 1920 - 96,
    h = 1080 - 96
  let scale = previous?.scale ?? 22
  if (x * scale > w) scale = w / (x + 5)
  const bottom = Math.max(y, previous ? (1080 - 48 - previous.ty) / previous.scale : 0)
  if ((bottom - top) * scale > h + 1e-6) scale = h / (bottom - top + 5)
  const ty = 48 - top * scale
  if (previous?.scale === scale && previous.ty === ty) return previous
  return { scale, tx: 48, ty }
}
export function bounds(lines, map) {
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const line of lines)
    for (const [x, y] of line) {
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
    }
  const { scale = 1, scaleX = scale, scaleY = scale, tx = 0, ty = 0 } = map || {}
  return {
    x: l * scaleX + tx,
    y: t * scaleY + ty,
    width: (r - l) * scaleX,
    height: (b - t) * scaleY,
  }
}

// Weight by distance rather than pen sample count. A small gap, an elongated
// oval or a second pass across the join can each be offset by a strong fit.
function oval(line, minimum, map) {
  const { x: l, y: t, width: w, height: h } = bounds([line])
  const d = (w + h) / 2
  if (d < minimum || !w || !h) return null
  const ratio = (a, b) => Math.min(a, b) / Math.max(a, b)
  const aspect = Math.max(ratio(w, h), ratio(w * (map?.scaleX ?? 1), h * (map?.scaleY ?? 1)))
  if (aspect < 0.3) return null
  const x = l + w / 2,
    y = t + h / 2
  let length = 0,
    area = 0,
    error = 0,
    turn = 0
  for (let i = 1; i <= line.length; i++) {
    const [a, b] = line[i - 1],
      [c, e] = line[i % line.length]
    const step = Math.hypot(c - a, e - b)
    const radius = Math.hypot((a + c - 2 * x) / w, (b + e - 2 * y) / h)
    const cross = (a - x) * (e - y) - (c - x) * (b - y)
    if (i < line.length)
      turn += Math.atan2(
        cross / (w * h),
        ((a - x) * (c - x)) / (w * w) + ((b - y) * (e - y)) / (h * h),
      )
    error += step * (radius - 1) ** 2
    length += step
    area += cross
  }
  const fill = Math.abs(area) / (2 * w * h)
  const gap = Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) / d
  const coverage = Math.abs(turn) / (2 * Math.PI)
  // Reject open arcs, boxes, crossed paths and multiple revolutions.
  if (
    coverage < 0.74 ||
    coverage > 1.48 ||
    gap > 0.62 ||
    fill < 0.5 ||
    fill > 0.94 ||
    length / d > 4.6
  )
    return null
  const loss =
    (0.28 * Math.sqrt(error / length)) / 0.25 +
    0.2 * gap +
    0.35 * Math.abs(fill - Math.PI / 4) +
    0.24 * Math.abs(coverage - 1) +
    0.42 * Math.max(0, 0.62 - aspect)
  return { x, y, confidence: Math.max(0, 1 - loss) }
}

export function ovalCandidate(line, map = null) {
  if (line.length < 6) return null
  const minimum = map ? 1 : 28
  let fit = oval(line, minimum, map)
  if (line.length >= 9 && (!fit || fit.confidence < 0.76)) {
    const cut = Math.max(1, Math.round(line.length * 0.12))
    for (const part of [line.slice(0, -cut), line.slice(cut)]) {
      const other = oval(part, minimum, map)
      if (other && (!fit || other.confidence > fit.confidence)) fit = other
    }
  }
  if (!fit) return null
  const { scale = 1, scaleX = scale, scaleY = scale, tx = 0, ty = 0 } = map || {}
  return { x: fit.x * scaleX + tx, y: fit.y * scaleY + ty, confidence: fit.confidence }
}
export function circle(line, map = null) {
  const fit = ovalCandidate(line, map)
  return fit && fit.confidence >= 0.6 ? { x: fit.x, y: fit.y } : null
}

// Check the writing band around the loop, leaving room above and below
// for a different row. A connected stem or nearby letter keeps an O in text.
export function isolated(line, others) {
  const { x, y, width: w, height: h } = bounds([line])
  const gap = Math.max(w, h) * 0.68
  return !others.some((stroke) => {
    const box = bounds([stroke])
    if (box.x > x + w + gap || box.x + box.width < x - gap) return false
    const vertical = Math.min(y + h, box.y + box.height) - Math.max(y, box.y)
    if (vertical < -h * 0.12) return false
    return box.height > h * 0.18 || (box.x < x + w && box.x + box.width > x)
  })
}

export function sticker(geometry, index) {
  return {
    id: crypto.randomUUID(),
    ...geometry,
    d: diameter,
    ink: index % 7,
    seed: Math.floor(Math.random() * 4294967296),
  }
}

function overlapsText({ x, y, d }, boxes) {
  const margin = d / 2 + 10
  return boxes.some(
    (b) =>
      x > b.x - margin &&
      x < b.x + b.width + margin &&
      y > b.y - margin &&
      y < b.y + b.height + margin,
  )
}

// Build loose clusters with the hand-drawn originals pinned in place.
// Keep text clear, and fill less densely if the slide is already crowded.
export function scatter(
  existing,
  boxes = [],
  random = Math.random,
  count = 72,
  region = 'anywhere',
  dense = false,
) {
  const origin = existing.findLast((s) => !s.generated) ?? existing.at(-1)
  if (!origin) return []
  const d = diameter
  const batchId =
    'b' + (1 + Math.max(0, ...existing.map((dot) => Number(dot.batch?.slice(1)) || 0)))
  const [left, top, right, bottom] = {
    right: [960, 0, 1920, 1080],
    left: [0, 0, 960, 1080],
    top: [0, 0, 1920, 540],
    bottom: [0, 540, 1920, 1080],
    center: [480, 270, 1440, 810],
  }[region] || [0, 0, 1920, 1080]
  // Prefer space around type for a later resize or nudge. Drop this preference
  // before relaxing the distance between stickers. Actual text is always clear.
  const room = dense
    ? boxes
        .filter((b) => b?.size)
        .map((b) => ({
          x: b.x,
          y: b.y - 48,
          width: b.width * 1.4,
          height: b.height * 1.4 + 48,
        }))
    : []
  const all = existing.slice(),
    batch = []
  for (let i = 0; i < count; i++) {
    const cluster = random() < 0.36
    for (let attempt = 0; attempt < (dense ? 1200 : 90); attempt++) {
      let x = d * (0.56 + random() * (1920 / d - 1.12)),
        y = d * (0.56 + random() * (1080 / d - 1.12))
      // On a crowded slide, search the requested region directly, allowing
      // the same small overlap as the original grouped stickers.
      if (attempt >= 90) {
        x = left + d / 2 + random() * (right - left - d)
        y = top + d / 2 + random() * (bottom - top - d)
      }
      if (cluster && attempt < 5) {
        const base = all[Math.floor(random() * all.length)]
        const angle = random() * Math.PI * 2,
          step = (d + base.d) * (0.423 + random() * 0.07)
        x = base.x + step * Math.cos(angle)
        y = base.y + step * Math.sin(angle)
      }
      const radius = d / 2
      if (x < left + radius || x > right - radius || y < top + radius || y > bottom - radius)
        continue
      if (overlapsText({ x, y, d }, boxes)) continue
      if (attempt < 24 && room.length && overlapsText({ x, y, d }, room)) continue
      const minRatio = (cluster && attempt < 5) || attempt >= 90 ? 0.415 : 0.52
      if (all.some((p) => (x - p.x) ** 2 + (y - p.y) ** 2 < ((d + p.d) * minRatio) ** 2)) continue
      const s = sticker({ x, y, generated: true, batch: batchId, region }, Math.floor(random() * 7))
      batch.push(s)
      all.push(s)
      break
    }
    if (dense && batch.length <= i) break
  }
  return batch.sort(
    (a, b) =>
      Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y),
  )
}
