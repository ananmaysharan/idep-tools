// Share the same frame transform as typeset bounds. Even crossbars
// drawn later must intersect the original stroke at the same point.
export function projectStroke(line, map) {
  if (!map) return line
  const { scale, scaleX = scale, scaleY = scale, tx, ty } = map
  return line.map(([x, y]) => [x * scaleX + tx, y * scaleY + ty])
}

// Interpolate a pressure ribbon for display only. Each side is a smooth
// sequence of quadratic curves with circular caps at contact and lift.
const fmt = (n) => Math.round(n * 100) / 100
const point = ([x, y]) => fmt(x) + ' ' + fmt(y)
export function inkPath(line, map, weight = 3.9) {
  const p = projectStroke(line, map)
  let pressure = 0.5
  const left = [],
    right = [],
    radii = []
  for (let i = 0; i < p.length; i++) {
    const [x, y] = p[i],
      a = p[i - 1] || p[i],
      b = p[i + 1] || p[i]
    const f = line.samples?.[i]?.[1]
    if (Number.isFinite(f)) pressure = 0.45 * pressure + 0.55 * Math.max(0, Math.min(1, f / 800))
    const r = weight * (0.32 + 0.36 * pressure)
    radii.push(fmt(r))
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    const nx = -Math.sin(angle) * r,
      ny = Math.cos(angle) * r
    left.push([x + nx, y + ny])
    right.push([x - nx, y - ny])
  }
  function side(points) {
    let path = ''
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i],
        [u, v] = points[i + 1]
      path += 'Q' + point(points[i]) + ' ' + point([(x + u) / 2, (y + v) / 2])
    }
    return path + 'L' + point(points.at(-1))
  }
  const cap = (r, end) => 'A' + r + ' ' + r + ' 0 0 0 ' + point(end)
  return (
    'M' +
    point(left[0]) +
    side(left) +
    cap(radii.at(-1), right.at(-1)) +
    side(right.reverse()) +
    cap(radii[0], left[0]) +
    'Z'
  )
}
