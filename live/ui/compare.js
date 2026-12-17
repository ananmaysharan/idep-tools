import { post } from './companion.mjs'
import { readPaddleLabel } from './wire/paddle.js'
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
    const resp = await post(engine === 'pencil' ? '/ink' : '/' + engine, ink, signal)
    if (!resp.ok) throw Error('Reader unavailable')
    return resp.json()
  })()
  return { text: result.text, engine: result.engine, ms: Math.round(performance.now() - start) }
}
