// Play saved room audio and Neo SDK events at their original pace through a
// separate Chromium profile. Audio goes only into a virtual mic. No speakers,
// presenter storage, Bluetooth device, Realtime or external service involved.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import assert from 'node:assert/strict'
import { browserForChecks } from './browser.mjs'

const origin = 'http://127.0.0.1:' + Number(process.env.PORT || 8766)
const args = process.argv.slice(2)
const files = args.filter((s) => !s.startsWith('--'))
if (!files.length) throw Error('Pass recordings with embedded microphone audio.')
const b = await browserForChecks(['--autoplay-policy=no-user-gesture-required'])
try {
  for (const path of files) {
    const { audio, dots, raw, frame, diagnostics } = JSON.parse(await readFile(path))
    if (!audio?.length) continue
    if (frame && !diagnostics?.events?.some((e) => e.id === 'reset' && e.ms < dots[0].ms))
      throw Error('Start from an empty slide or reset before the first stroke.')
    const page = await b.newPage({ viewport: { width: 1600, height: 960 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (url.origin !== origin || url.pathname === '/realtime') {
        errors.push('Unexpected network request')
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
        window.sound = new AudioContext()
        await sound.resume()
        window.micInput = sound.createMediaStreamDestination()
        return micInput.stream
      }
    })
    await page.goto(origin)
    await page.click('#pen')
    assert.equal(await page.getAttribute('[value=local]', 'aria-pressed'), 'true')
    await page.click('#record')
    await page.waitForFunction(
      () => document.querySelector('#mic').textContent === 'Stop listening',
    )
    await page.click('#present')
    await page.click('#fillTab')
    await page.evaluate(
      async ({ audio, dots, raw }) => {
        const parts = await Promise.all(
          audio.map(async ({ src, startMs }) => {
            if (!src.startsWith('data:audio/')) throw Error('Unsupported audio')
            const source = sound.createBufferSource()
            source.buffer = await sound.decodeAudioData(await (await fetch(src)).arrayBuffer())
            source.connect(micInput)
            return { source, startMs }
          }),
        )
        const start = sound.currentTime + 0.25
        for (const { source, startMs } of parts) source.start(start + startMs / 1000)
        const events = [
          ...raw.map((dot) => ({ dot, f: penEvents.onRawDot })),
          ...dots.map((dot) => ({ dot, f: penEvents.onDot })),
        ].sort((a, b) => a.dot.ms - b.dot.ms)
        let i = 0
        await new Promise((resolve) => {
          const timer = setInterval(() => {
            const now = (sound.currentTime - start) * 1000
            while (i < events.length && events[i].dot.ms <= now) {
              events[i].f(events[i].dot)
              i++
            }
            if (now > audio.at(-1).endMs + 1800) {
              clearInterval(timer)
              resolve()
            }
          }, 8)
        })
      },
      { audio, dots, raw },
    )
    if (process.env.PREVIEW)
      await page.screenshot({ path: process.env.PREVIEW + '/' + basename(path) + '.png' })
    await page.keyboard.press('Escape')
    const saved = page.waitForEvent('download')
    await page.click('#record')
    const run = JSON.parse(await readFile(await (await saved).path()))
    assert.deepEqual(errors, [])
    assert.equal(run.dots.length, dots.length)
    assert.equal(run.raw.length, raw.length)
    assert.ok(run.transcript.length)
    assert.ok(run.transcript.every((t) => t.engine === 'local'))
    const turns = run.transcript.map(({ ms, text, actions, status, timing }) => ({
      ms,
      status,
      edits: actions.map((a) => a.kind),
      msToPaint: timing?.estimatedVisibleMs,
      ...(args.includes('--trace') ? { text, actions, timing } : {}),
    }))
    const result = {
      file: basename(path),
      turns,
      strokes: run.diagnostics.pen.strokes,
      elements: await page.locator('#type .text-block').count(),
      stickers: await page.locator('#stickers image').count(),
      ink: await page.locator('#ink path, #drawings path').count(),
      ...(args.includes('--trace')
        ? { texts: await page.locator('#type .text-block').allTextContents() }
        : {}),
      render: run.diagnostics.render,
    }
    console.log(JSON.stringify(result))
    assert.ok(
      run.transcript.every((t) => t.timing?.detector === 'silero'),
      'Check for detector fallback or interrupted turns',
    )
    await page.close()
  }
} finally {
  await b.close()
}
