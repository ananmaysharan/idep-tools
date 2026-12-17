// Test the presenter controls with a real cover rehearsal in a fresh browser.
// Reads pen samples only. No physical pen, microphone or remote connection.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { browserForChecks } from './browser.mjs'
import { fullName } from './ui/cues.mjs'
const path = process.argv[2]
if (!path) throw Error('Pass a recording with a frame, handwriting, IDEP and circles.')
const { dots, raw } = JSON.parse(await readFile(path))
const server = 'http://127.0.0.1:' + Number(process.env.PORT || 8766)
const browser = await browserForChecks()
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 960 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (
      url.origin !== server ||
      url.pathname === '/realtime' ||
      url.pathname === '/speech' ||
      url.pathname === '/speech/warm'
    ) {
      errors.push('Unexpected request ' + url.pathname)
      return r.abort()
    }
    if (url.pathname === '/wire/pen.js')
      return r.fulfill({
        contentType: 'text/javascript',
        body: "export function connectPen(events){window.penEvents=events;events.onMessage('ready')}",
      })
    return r.continue()
  })
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Pen-only test', 'NotAllowedError')
    }
  })
  await page.goto(server)
  assert.equal(await page.getAttribute('[value=local]', 'aria-pressed'), 'true')
  assert.equal(await page.getAttribute('#mic', 'aria-pressed'), 'false')
  await page.click('#pen')
  assert.deepEqual(errors, [])
  assert.equal(await page.textContent('#pen'), 'Disconnect pen')
  await page.click('#present')
  await page.click('#fillTab')
  const key = (s) => page.keyboard.press(s)
  await page.evaluate(
    ({ dots, raw }) => {
      for (const { dot, f } of [
        ...raw.map((dot) => ({ dot, f: penEvents.onRawDot })),
        ...dots.map((dot) => ({ dot, f: penEvents.onDot })),
      ].sort((a, b) => a.dot.ms - b.dot.ms))
        f(dot)
    },
    { dots, raw },
  )
  const text = page.locator('#type .text-block')
  const stickers = page.locator('#stickers image')
  await page.waitForTimeout(1000)
  assert.equal(await text.count(), 0)
  assert.equal(await stickers.count(), 0)
  await key('t')
  await page.waitForFunction(() => document.querySelectorAll('#type .text-block').length === 3)
  assert.ok((await text.allTextContents()).includes('IDEP'))
  await key('s')
  await stickers.first().waitFor()
  const n = await stickers.count()
  assert.ok(n > 0)
  await key('=')
  const ids = () =>
    stickers.evaluateAll((list) =>
      list.map((el) => [el.dataset.id, el.getAttribute('x'), el.getAttribute('y')]),
    )
  const before = await ids()
  assert.ok(before.length > n)
  await key('e')
  assert.ok((await text.allTextContents()).includes(fullName))
  assert.deepEqual(await ids(), before)
  await page.waitForTimeout(1100)
  const overlap = await page.evaluate((n) => {
    const names = [...document.querySelectorAll('#type .text-block')]
      .find((el) => el.textContent.startsWith('Independent'))
      .getBoundingClientRect()
    return [...document.querySelectorAll('#stickers image')].slice(n).filter((el) => {
      const b = el.getBoundingClientRect()
      return (
        b.left < names.right && b.right > names.left && b.top < names.bottom && b.bottom > names.top
      )
    }).length
  }, n)
  assert.equal(overlap, 0)
  if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + '/controls.png' })
  await key('Meta+z')
  assert.ok((await text.allTextContents()).includes('IDEP'))
  await key('Escape')
  assert.equal(await page.isVisible('#present'), true)
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('#type .text-block').length === 3)
  assert.deepEqual(await ids(), before)
  assert.deepEqual(errors, [])
  console.log(
    'Passed ink hold, offline shortcuts, expanded text clearance, undo, Escape and saved slide. Stickers:',
    before.length,
  )
} finally {
  await browser.close()
}
