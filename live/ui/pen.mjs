const typeOf = (d) => d.dotType ?? d.DotType
const positioned = (d) => Number.isFinite(d.x) && Number.isFinite(d.y) && d.x >= 0 && d.y >= 0
function pageOf(d) {
  const p = d.pageInfo || d
  return [p.section, p.owner, p.book ?? p.note, p.page].join('/')
}

// Use the SDK stream as the authority. Only restore an omitted contact
// confirmed by the first filtered sample on the same page, in the same stroke.
export function recoverContact(first, next) {
  if (!first || !positioned(first) || !positioned(next) || pageOf(first) !== pageOf(next))
    return false
  const dt = (next.timeStamp ?? next.ms) - (first.timeStamp ?? first.ms)
  const distance = Math.hypot(next.x - first.x, next.y - first.y)
  return dt > 0 && dt <= 100 && distance > 0 && distance < Math.min(1.5, 0.12 + dt * 0.065)
}

export function penStream(input) {
  let contact = false,
    timeout,
    page,
    rawFirst,
    rawStart
  function raw(sample) {
    if (typeOf(sample) === 0) {
      rawFirst = null
      rawStart = sample.timeStamp
    }
    if (!rawFirst && typeOf(sample) === 1 && positioned(sample)) rawFirst = sample
  }
  let downTime
  function up() {
    clearTimeout(timeout)
    if (contact) input.end('pen')
    contact = false
  }
  function put(d) {
    const key = pageOf(d)
    if (page === null) {
      page = key
      input.start('pen', d.x, d.y, key, d.ms ?? d.timeStamp, d)
    } else if (page === key) input.move('pen', d.x, d.y, d)
    else up()
  }
  function dot(d) {
    const type = typeOf(d)
    if (type === 2 || type === 5) return up()
    if (type === 0) {
      up()
      contact = true
      downTime = d.timeStamp
      page = null
    }
    if (!contact || (type !== 0 && type !== 1)) return
    clearTimeout(timeout)
    timeout = setTimeout(up, 3000)
    if (!positioned(d)) return
    if (page === null && rawStart === downTime && recoverContact(rawFirst, d)) put(rawFirst)
    put(d)
  }
  return { dot, raw, up }
}
