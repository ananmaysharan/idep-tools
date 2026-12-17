import { readPaddleLabel } from '/wire/paddle.js'
import { normalizeInk } from './handwriting.mjs'
export const readers = {
  small: 'Paddle Small',
  medium: 'Paddle Medium',
  pencil: 'PencilKit',
  trocr: 'TrOCR Base',
}
export async function recognizeRow(lines, engine, signal) {
  const start = performance.now()
  const ink = JSON.stringify(normalizeInk(lines, engine === 'pencil'))
  if (ink === '[]') return { text: '', ms: 0 }
  const result = await (async () => {
    if (engine === 'small') return readPaddleLabel(ink, signal)
    const resp = await fetch(engine === 'pencil' ? '/ink' : '/' + engine, {
      method: 'POST',
      body: ink,
      headers: { 'X-Live': '1' },
      signal,
    })
    if (!resp.ok) throw Error('Reader unavailable')
    return resp.json()
  })()
  return { text: result.text, engine: result.engine, ms: Math.round(performance.now() - start) }
}
