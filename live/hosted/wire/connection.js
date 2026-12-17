import { companion, checkCompanion } from '../companion.mjs'

// Request local network permission in the document before starting workers.
const connected = await checkCompanion()
export async function driver(name) {
  if (!connected) return null
  return import(companion + '/wire/' + name + '.js').catch(() => null)
}
