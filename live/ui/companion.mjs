// The offline app can run on a custom development port. Every other page
// must send ink and audio directly to the Mac, even on a failed connection.
const url = new URL(import.meta.url)
export const hosted = url.protocol === 'https:' || url.pathname.startsWith('/live/')
export const companion = hosted ? 'http://127.0.0.1:8766' : ''

export async function checkCompanion() {
  try {
    const response = await fetch(companion + '/health', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    })
    const status = await response.json()
    return status.service === 'idep-live' && status.version === 1 && status.pencil && status.speech
  } catch {
    return false
  }
}

export function post(path, body, signal, headers = {}) {
  return fetch(companion + path, {
    method: 'POST',
    headers: { 'X-Live': '1', ...headers },
    credentials: 'omit',
    redirect: 'error',
    body,
    signal,
  })
}
