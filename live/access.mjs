// The server also checks the literal loopback Host before calling this function.
const site = 'https://tools.idep.workers.dev'
const endpoints = new Set(['/ink', '/speech', '/speech/warm', '/realtime', '/medium', '/trocr'])

export function allowRequest({ headers, method }, res, path) {
  const origin = headers.origin
  const hosted = origin === site
  const local = origin === 'http://' + headers.host
  if (origin && !hosted && !local) return false
  const preflight = method === 'OPTIONS'
  const verb = preflight ? headers['access-control-request-method'] : method
  if (verb === 'POST') {
    if ((!hosted && !local) || !endpoints.has(path)) return false
    if (!preflight && headers['x-live'] !== '1') return false
  } else if (verb === 'GET' || verb === 'HEAD') {
    if (hosted && path !== '/health' && path !== '/slide-1.png' && !path.startsWith('/wire/'))
      return false
  } else return false
  res.setHeader('Vary', 'Origin')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  if (hosted) {
    res.setHeader('Access-Control-Allow-Origin', site)
    if (preflight) {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Live, X-Live-Timing')
      res.setHeader('Access-Control-Max-Age', '600')
    }
  }
  return !preflight || hosted
}
