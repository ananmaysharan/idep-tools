// Exercise hosted UI, native calls and workers without using a mic, pen or API key.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { browserForChecks } from './browser.mjs'

const preview = process.argv.includes('--preview')
const offline = process.argv.includes('--local')
const denied = process.argv.includes('--denied')
const site = 'https://tools.idep.workers.dev'
const mac = 'http://127.0.0.1:8766'
const browser = await browserForChecks()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  if (!offline && !denied)
    await page.context().grantPermissions(['local-network-access'], { origin: site })
  page.setDefaultTimeout(12000)
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text().slice(0, 300))
  })
  page.on('requestfailed', (r) => console.warn(r.url().slice(0, 100), r.failure()))
  const policy = (await readFile(new URL('../public/_headers', import.meta.url), 'utf8')).match(
    /Content-Security-Policy: (.*)/,
  )[1]
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === mac && denied) return route.abort()
    if (url.origin === mac && url.pathname !== '/realtime') return route.continue()
    if (offline || url.origin !== site || req.method() !== 'GET') {
      failures.push('unexpected ' + req.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (!preview) return route.continue()
    const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname
    return route.fulfill({
      path: new URL('../public' + path, import.meta.url).pathname,
      headers: { 'Content-Security-Policy': policy },
    })
  })
  await page.goto(offline ? mac : site + '/live/')
  await page.waitForFunction(() => !!document.querySelector('#mic').onclick)
  if (denied) {
    await page.waitForSelector('#companionHelp')
    assert.ok((await page.isDisabled('#pen')) && (await page.isDisabled('#mic')))
    console.log('Unavailable companion shown')
  } else {
    await page.waitForFunction(() => document.querySelector('#warming').textContent === '')
    assert.ok(await page.isHidden('#companionHelp'))
    const result = await page.evaluate(async () => {
      const { post } = await import('./companion.mjs')
      const ink = '[[[0,0],[0,32],[12,32]]]'
      const { readPaddleLabel } = await import('./wire/paddle.js')
      const meter = new Promise((resolve, reject) => {
        const worker = new Worker('./wire/speech-meter.worker.js', { type: 'module' })
        worker.onerror = () => reject(Error('Speech detector failed'))
        worker.onmessage = (e) => {
          worker.terminate()
          resolve(e.data.probability)
        }
        worker.postMessage({ samples: new Float32Array(512), time: 0, score: true })
      })
      const [pen, optical, voice, probability] = await Promise.all([
        post('/ink', ink).then((r) => r.json()),
        readPaddleLabel(ink),
        post('/speech/warm', '').then((r) => r.json()),
        meter,
      ])
      return { pen, optical, voice, probability }
    })
    console.log(result)
    assert.equal(result.pen.engine, 'pencilkit')
    assert.equal(result.pen.text, 'L')
    assert.equal(typeof result.optical.text, 'string')
    assert.equal(result.voice.ready, true)
    assert.ok(Number.isFinite(result.probability))
    await page.click('#prepared')
    await page.waitForFunction(() => document.querySelector('#backup').naturalWidth > 0)
    await page.click('#prepared')
    await page.click('#skip')
    const box = await page.locator('#slide').boundingBox()
    await page.mouse.move(box.x + 140, box.y + 160)
    await page.mouse.down()
    await page.mouse.move(box.x + 140, box.y + 210, { steps: 20 })
    await page.mouse.move(box.x + 170, box.y + 210, { steps: 10 })
    await page.mouse.up()
    await page.waitForSelector('#commit')
    await page.click('#commit')
    await page.waitForSelector('#type .text-block')
    console.log('Typeset', await page.locator('#type .text-block').allTextContents())
  }
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
