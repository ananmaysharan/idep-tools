import { bounds, isolated, ovalCandidate } from './stickers.mjs'

export const strokeTime = (line) => line.time ?? line.samples?.[0]?.[0]

// Estimate the writer's ordinary letter spacing from the smaller gaps.
// A row of evenly spaced capitals should remain a single word. Preserve
// the order in which strokes (including late dots and crosses) were made.
export function words(lines, expected) {
  if (!lines.length) return []
  const height = bounds(lines).height
  const spans = lines.map((line, i) => ({ ...bounds([line]), i })).sort((a, b) => a.x - b.x)
  let right = -Infinity
  const gaps = spans.map((b) => {
    const dx = b.x - right
    right = Math.max(right, b.x + b.width)
    return dx
  })
  const spaces = gaps.filter((g) => g > 0 && Number.isFinite(g)).sort((a, b) => a - b)
  const typical = spaces[Math.floor(spaces.length * 0.3)] || 0
  let threshold = Math.max(height * 0.25, Math.min(height * 0.45, typical * 1.85))
  // A second reader can corroborate smaller breaks, but never split a
  // connected stroke or manufacture a gap to satisfy a word count.
  if (expected && spaces.filter((dx) => dx > height * 0.25).length === expected - 1)
    threshold = height * 0.25
  const bins = []
  spans.forEach((span, i) => {
    if (!i || gaps[i] > threshold) bins.push([])
    bins.at(-1).push(span.i)
  })
  return bins.map((bin) => bin.sort((a, b) => a - b).map((i) => lines[i]))
}

const gap = (a, b) => Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width)

// Compare each stroke with nearby letters. A tall initial, a descender or
// a sloping baseline should not set the vertical center for an entire line.
export function rows(lines) {
  const items = lines.map((line, index) => ({ line, index, ...bounds([line]) }))
  const bands = []
  for (const a of items.sort((a, b) => b.height - a.height)) {
    let best,
      distance = Infinity
    for (const band of bands) {
      if (a.x > band.right + 1.8 * band.height || a.x + a.width < band.left - 1.8 * band.height)
        continue
      for (const b of band.body) {
        const h = b.height || b.width * 0.15 || Number.EPSILON
        const dx = gap(a, b) / h
        const dy = Math.abs(a.y + a.height / 2 - b.y - h / 2) / h
        const accent = a.height < h * 0.33
        const overlap = Math.min(a.y + a.height, b.y + h) - Math.max(a.y, b.y)
        const close =
          Math.abs(a.index - b.index) <= 3 &&
          Math.abs(strokeTime(a.line) - strokeTime(b.line)) < 1300
        if (dx > (close ? 1.8 : 1.38)) continue
        if (accent ? dy > 0.91 : dy > 0.53 && (dx > 0.48 || overlap < 0.29 * a.height)) continue
        const score = dx + dy * (accent ? 0.56 : 1.25) + (close ? 0 : 0.12)
        if (score < distance) {
          best = band
          distance = score
        }
      }
    }
    if (!best) {
      best = {
        left: a.x,
        right: a.x + a.width,
        height: Math.max(a.height, a.width * 0.15),
        items: [],
        body: [],
      }
      bands.push(best)
    }
    best.left = Math.min(best.left, a.x)
    best.right = Math.max(best.right, a.x + a.width)
    best.items.push(a)
    if (!best.body.length || a.height >= best.height * 0.33) best.body.push(a)
  }
  // Shorter letters written between tall ones can bridge two fragments.
  for (let i = 0; i < bands.length; i++) {
    const a = bands[i]
    for (let j = i + 1; j < bands.length; j++) {
      const b = bands[j]
      if (b.left > a.right + 1.4 * a.height || a.left > b.right + 1.4 * a.height) continue
      const linked = a.body.some((p) =>
        b.body.some((q) => {
          const h = Math.max(p.height, q.height)
          const overlap = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y)
          return (
            gap(p, q) < 1.35 * h &&
            overlap > 0.42 * Math.min(p.height, q.height) &&
            Math.abs(p.y + p.height / 2 - q.y - q.height / 2) < 0.55 * h
          )
        }),
      )
      if (!linked) continue
      a.items.push(...b.items)
      a.body.push(...b.body)
      a.left = Math.min(a.left, b.left)
      a.right = Math.max(a.right, b.right)
      bands.splice(j--, 1)
    }
  }
  // Word spaces are larger than gaps within a word. Compare whole words
  // here so that a short final letter does not shrink the allowed gap.
  const joined = []
  for (const band of bands.sort((a, b) => a.left - b.left)) {
    const box = bounds(band.items.map((i) => i.line))
    let match,
      best = Infinity
    for (const other of joined) {
      const prev = other.box,
        h = Math.max(prev.height, box.height)
      const dy = Math.abs(prev.y + prev.height / 2 - box.y - box.height / 2)
      if (dy > 0.53 * h || gap(prev, box) > 1.7 * h || dy >= best) continue
      match = other
      best = dy
    }
    if (!match) joined.push({ ...band, box })
    else {
      match.items.push(...band.items)
      match.box = bounds(match.items.map((i) => i.line))
    }
  }
  return joined
    .map((b) => b.items.sort((a, b) => a.index - b.index))
    .sort((a, b) => a[0].index - b[0].index)
    .map((row) => row.map((a) => a.line))
}

// Keep physical lines as separate OCR requests. A quick return to the same
// margin after a long line suggests a wrap. Preserve short labels as peers.
export function blocks(groups) {
  const result = []
  for (const group of groups) {
    const box = bounds(group.letters, group.map)
    const row = { ...group, box, words: words(group.letters) }
    let match,
      nearest = Infinity
    for (const previous of result) {
      if (previous.source !== group.source) continue
      const last = previous.rows.at(-1)
      const b = last.box
      const h = Math.max(box.height, b.height)
      const elapsed = strokeTime(group.letters[0]) - strokeTime(last.letters.at(-1))
      if (
        h &&
        Math.abs(b.x - box.x) < 0.75 * h &&
        b.width >= 6.5 * h &&
        // A short standalone word after a visible gap is usually a
        // label. A tight last line can still finish a paragraph.
        !(
          box.width < 4 * h && box.y - b.y - b.height > (row.words.length === 1 ? 0.12 : 0.35) * h
        ) &&
        Math.min(box.height, b.height) > 0.68 * h &&
        box.y - b.y > 0.62 * h &&
        box.y - b.y < 1.58 * h &&
        box.y - b.y < nearest &&
        !(elapsed > 2400 || elapsed < 0)
      ) {
        match = previous
        nearest = box.y - b.y
      }
    }
    if (match) {
      match.rows.push(row)
      match.letters.push(...group.letters)
    } else result.push({ ...group, letters: [...group.letters], rows: [row] })
  }
  return result
}

// Distance to the chord, relative to its length. A straight side can
// indicate a letter D, or a strike through an existing loop.
function bends(line, fraction) {
  const [x, y] = line[0],
    [u, v] = line.at(-1)
  const threshold = ((x - u) ** 2 + (y - v) ** 2) * fraction
  return line.some(([p, q]) => Math.abs((p - x) * (v - y) - (q - y) * (u - x)) > threshold)
}

// A pen lift can turn one closed shape into two strokes. Only join curved
// segments whose *two* joins meet, allowing the second to run either way.
function joinedOval(first, second, map) {
  if (first.length < 4 || second.length < 4) return
  const { width, height } = bounds([first, second])
  if (!width || !height) return
  const distance = (a, b) => Math.hypot((a[0] - b[0]) / width, (a[1] - b[1]) / height)
  const a = first[0],
    b = first.at(-1)
  const c = second[0],
    d = second.at(-1)
  if (distance(a, b) < 0.57 || distance(c, d) < 0.57) return
  const forward = distance(b, c) + distance(a, d)
  const reverse = distance(b, d) + distance(a, c)
  if (Math.min(forward, reverse) > 0.6) return
  if (!bends(first, 0.12) || !bends(second, 0.12)) return
  const fit = ovalCandidate(first.concat(forward <= reverse ? second : second.toReversed()), map)
  if (fit?.confidence >= 0.7) return fit
}

// A quick correction can run along part of the rim. Reject slashes,
// interior marks and detached letters, even when the circle is large.
function tracesRim(line, extra) {
  const b = bounds([line]),
    q = bounds([extra])
  if (q.width > b.width * 0.86 || q.height > b.height * 0.86) return false
  const tiny = q.width < b.width * 0.22 && q.height < b.height * 0.22
  let angle,
    turn = 0,
    travel = 0
  for (const [x, y] of extra) {
    const u = (x - b.x) / b.width - 0.5,
      v = (y - b.y) / b.height - 0.5
    const radius = Math.hypot(u, v)
    if (radius < (tiny ? 0.37 : 0.27) || radius > 0.64) return false
    const next = Math.atan2(v, u)
    if (angle !== undefined) {
      const delta = Math.atan2(Math.sin(next - angle), Math.cos(next - angle))
      travel += Math.abs(delta)
      turn += delta
    }
    angle = next
  }
  return (
    tiny ||
    (extra.length >= 4 &&
      travel > 0.48 &&
      travel < 3.4 &&
      Math.abs(turn) > 0.75 * travel &&
      bends(extra, 0.04))
  )
}

// Classify only on request. Keep the original stroke references for undo,
// timing, and exact OCR crops when a possible loop is actually a letter.
export function split(group) {
  const { lines, map } = group
  const fits = lines.map((line) => {
    const fit = ovalCandidate(line, map)
    return fit?.confidence >= 0.6 ? fit : null
  })
  const rims = new Map(),
    second = new Set()
  for (let i = 1; i < lines.length; i++) {
    if (fits[i]) continue
    const stroke = lines[i],
      prev = lines[i - 1]
    if (!fits[i - 1] && !second.has(prev) && strokeTime(stroke) - strokeTime(prev) <= 2200) {
      const fit = joinedOval(prev, stroke, map)
      if (fit) {
        fits[i - 1] = fit
        rims.set(i - 1, stroke)
        second.add(stroke)
        continue
      }
    }
    // A later return can also complete a circle in a run. Never search
    // back through intervening handwriting.
    for (let j = i - 1; j >= 0 && fits[j]; j--) {
      if (rims.has(j) || (j === i - 1 && strokeTime(stroke) - strokeTime(prev) > 2200)) continue
      if (tracesRim(lines[j], stroke)) {
        rims.set(j, stroke)
        second.add(stroke)
        break
      }
    }
  }
  const neighbors = lines.filter((line, i) => !fits[i] && !second.has(line))
  const loops = [],
    used = new Set()
  for (const [i, fit] of fits.entries()) {
    if (!fit || fit.x < 0 || fit.x > 1920 || fit.y < 0 || fit.y > 1080) continue
    const line = lines[i],
      rim = rims.get(i)
    const nearby =
      fits[i - 1] || fits[i + 1]
        ? neighbors.filter((other) => !(Math.abs(strokeTime(other) - strokeTime(line)) > 4000))
        : neighbors
    const strokes = rim ? line.concat(rim) : line
    if (!isolated(strokes, nearby)) continue
    const shape = { x: fit.x, y: fit.y }
    loops.push({
      line,
      confidence: fit.confidence,
      rim,
      shape: map ? { ...shape, paper: true } : shape,
    })
    used.add(line)
    if (rim) used.add(rim)
  }
  return { ...group, loops, letters: lines.filter((line) => !used.has(line)) }
}

// Explicit clean-up after conversion. A later mark is still separate ink,
// so resolve the mark's own ID. Never return a sticker or a text ID.
export function strayOnShape(scene, color) {
  let match
  for (const mark of scene.ink || []) {
    if (mark.strokes !== 1 || mark.oval || mark.lines?.length > 1) continue
    const reading = mark.lines?.[0]?.candidate
    if (reading && /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(reading)) continue
    const x = mark.x + mark.width / 2,
      y = mark.y + mark.height / 2
    for (const shape of scene.originalItems || []) {
      if (color && shape.color !== color) continue
      if (!(shape.size > 0 && Math.max(mark.width, mark.height) < shape.size * 0.8)) continue
      if (!(Math.hypot(x - shape.x, y - shape.y) <= shape.size / 2)) continue
      if (match) return
      match = mark.id
    }
  }
  return match
}
