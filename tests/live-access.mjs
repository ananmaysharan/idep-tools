import test from 'node:test'
import assert from 'node:assert/strict'
import { allowRequest } from '../live/access.mjs'

const site = 'https://tools.idep.workers.dev'
const host = '127.0.0.1:8766'
function check(origin, method, path, extra = {}) {
  const headers = { origin, host, ...extra }
  const response = {}
  const allowed = allowRequest(
    { headers, method },
    {
      setHeader(name, value) {
        response[name] = value
      },
    },
    path,
  )
  return { allowed, cors: response['Access-Control-Allow-Origin'] }
}

test('only the production site can cross origins to reach the Mac', () => {
  const preflight = { 'access-control-request-method': 'POST' }
  assert.deepEqual(check(site, 'OPTIONS', '/speech', preflight), { allowed: true, cors: site })
  for (const origin of [
    undefined,
    'null',
    'https://example.com',
    site + '.example.com',
    'http://localhost:9000',
  ]) {
    assert.equal(check(origin, 'OPTIONS', '/speech', preflight).allowed, false)
    assert.equal(check(origin, 'POST', '/realtime', { 'x-live': '1' }).allowed, false)
    assert.equal(check(origin, 'GET', '/wire/pen.js').cors, undefined)
  }
})

test('native calls require explicit headers and a known endpoint on both origins', () => {
  for (const origin of [site, 'http://' + host]) {
    for (const endpoint of ['/ink', '/speech/warm', '/speech', '/realtime']) {
      assert.equal(check(origin, 'POST', endpoint).allowed, false)
      assert.equal(check(origin, 'POST', endpoint, { 'x-live': '1' }).allowed, true)
    }
    assert.equal(check(origin, 'POST', '/unknown', { 'x-live': '1' }).allowed, false)
  }
  assert.equal(check(site, 'GET', '/.env.local').allowed, false)
  assert.equal(check(site, 'GET', '/health').cors, site)
  assert.equal(check(site, 'GET', '/wire/paddle.js').cors, site)
  assert.equal(check(site, 'GET', '/slide-1.png').cors, site)
  assert.equal(check(undefined, 'GET', '/').allowed, true)
})
