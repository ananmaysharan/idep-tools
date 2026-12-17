import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { speechReader } from '../live/speech-reader.mjs'

// Exercise the process boundary on any Unix machine. No permissions or audio.
function stub(t, options) {
  const dir = mkdtempSync(join(tmpdir(), 'idep-reader-test-'))
  const file = join(dir, 'mock')
  writeFileSync(
    file,
    `#!/usr/bin/env node
const readline = require('node:readline')
const fs = require('node:fs')
const marker = __filename + '.tried'
readline.createInterface({input: process.stdin}).on('line', text => {
  if (text === 'hang') return
  if (text === 'broken') return console.log('not a JSON line')
  if (text === 'flaky' && !fs.existsSync(marker)) {
    fs.writeFileSync(marker, '')
    process.exit(1)
  }
  setTimeout(() => console.log(JSON.stringify(text ? { text, pid: process.pid } :
    { ready: true, pid: process.pid })), text === 'slow' ? 75 : 0)
})
`,
    { mode: 0o700 },
  )
  const reader = speechReader(file, options)
  t.after(() => {
    reader.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return (file, signal = new AbortController().signal) => reader.read(file, signal)
}

test('warm-up and simultaneous requests share a worker without crossing replies', async (t) => {
  const read = stub(t)
  const [warm, slow, fast] = await Promise.all([read(''), read('slow'), read('fast')])
  assert.equal(warm.ready, true)
  assert.equal(slow.pid, warm.pid)
  assert.equal(fast.pid, warm.pid)
  assert.deepEqual([slow.text, fast.text], ['slow', 'fast'])
})

test('queued cancellation leaves the active reader alone', async (t) => {
  const read = stub(t)
  const started = read('slow')
  const controller = new AbortController()
  const queued = read('queued', controller.signal)
  controller.abort()
  await assert.rejects(queued, { name: 'AbortError' })
  assert.equal((await started).pid, (await read('next')).pid)
})

test('an idle reader releases the speech process and starts again on demand', async (t) => {
  const read = stub(t, { idleMs: 25 })
  const warm = await read('')
  await wait(75)
  const next = await read('later')
  assert.notEqual(next.pid, warm.pid)
  assert.equal(next.text, 'later')
})

test('interrupting an active request cannot leak it into the next reply', async (t) => {
  const read = stub(t)
  const warm = await read('')
  await assert.rejects(read('hang', AbortSignal.timeout(75)), { name: 'TimeoutError' })
  const retry = await read('next')
  assert.notEqual(retry.pid, warm.pid)
  assert.equal(retry.text, 'next')
})

test(
  'a dropped connection retries once and a stalled reader releases the queue',
  { timeout: 10000 },
  async (t) => {
    const read = stub(t, { timeoutMs: 1200 })
    assert.equal((await read('flaky')).text, 'flaky')
    await assert.rejects(read('hang'), /unavailable/)
    await assert.rejects(read('broken'), SyntaxError)
    assert.equal((await read('recovered')).text, 'recovered')
  },
)

test('an absent helper rejects promptly', { timeout: 2500 }, async (t) => {
  const reader = speechReader('/no-such-idep-helper')
  t.after(reader.close)
  await assert.rejects(reader.read('', new AbortController().signal), /unavailable/)
})
