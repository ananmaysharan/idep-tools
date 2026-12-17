import { browserForChecks } from './browser.mjs'
import assert from 'node:assert/strict'
import { checkRecording } from './check-recording.mjs'
const b = await browserForChecks([
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
])
try {
  const p = await b.newPage({ viewport: { width: 1230, height: 830 } })
  p.setDefaultTimeout(4500)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await p.route('**/realtime', (r) => r.fulfill({ json: { answer: 'ok' } }))
  await p.addInitScript(() => {
    window.requests = []
    window.controlEvents = []
    window.RTCPeerConnection = class {
      createDataChannel() {
        return (window.bus = {
          readyState: 'open',
          send(data) {
            const ev = JSON.parse(data)
            if (ev.type === 'response.create') requests.push(ev.response)
            else controlEvents.push(ev)
          },
        })
      }
      addTrack(track) {
        window.voiceTrack = track
        window.peerClosed = false
      }
      createOffer() {
        return { sdp: 'ok' }
      }
      setLocalDescription() {}
      setRemoteDescription() {}
      close() {
        window.peerClosed = true
      }
    }
    window.msg = (event) => bus.onmessage({ data: JSON.stringify(event) })
    window.turn = (id) =>
      ['speech_started', 'speech_stopped', 'committed'].forEach((type) =>
        msg({ type: 'input_audio_buffer.' + type, item_id: id }),
      )
    window.reply = (id, edits) =>
      msg({
        type: 'response.done',
        response: {
          metadata: { turn: id },
          status: 'completed',
          output: [
            {
              type: 'function_call',
              name: 'edit_canvas',
              call_id: 'reply-' + id,
              arguments: JSON.stringify({ transcript: 'Can we try this?', edits }),
            },
          ],
        },
      })
  })
  await p.goto('http://127.0.0.1:' + (process.env.PORT || '8766') + '/')
  await p.waitForSelector('#skip')
  assert.equal(await p.locator('#back, #next, #page').count(), 0)
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('#backup').isVisible(), false)
  await p.click('#commands')
  assert.equal(await p.textContent('#defaults'), 'Ananmay, Neha, IDEP')
  await p.fill('#spellings', 'Neha, Mira, IDEP')
  await p.click('#guide button')
  assert.equal(await p.getAttribute('[value=local]', 'aria-pressed'), 'true')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  await p.click('[value=realtime]')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  await p.evaluate(() => {
    turn('quiet')
    turn('a')
    turn('b')
    turn('b')
  })
  await p.waitForFunction(() => requests.length === 1)
  await p.evaluate(() =>
    msg({
      type: 'response.done',
      response: {
        metadata: { turn: 'quiet' },
        status: 'completed',
        output: [
          {
            type: 'function_call',
            name: 'wait',
            call_id: 'q',
            arguments: JSON.stringify({ transcript: 'Hmm' }),
          },
        ],
      },
    }),
  )
  await p.waitForFunction(() => requests.length === 2)
  await p.evaluate(() => requests.shift())
  assert.equal(await p.locator('#type .text-block').count(), 0)
  await p.evaluate(() =>
    reply('a', [{ kind: 'create', object: 'text', text: 'A different title' }]),
  )
  await p.waitForFunction(() => requests.length === 2)
  assert.ok(
    (await p.evaluate(() => requests[1].input[0].content[0].text)).includes('A different title'),
  )
  await p.click('#prepared')
  await p.waitForSelector('#backup')
  assert.equal(await p.getAttribute('#backup', 'src'), '/slide-1.png')
  assert.equal(await p.locator('#tools').isVisible(), false)
  await p.evaluate(() =>
    reply('b', [{ kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Stale' }]),
  )
  await p.click('#prepared')
  assert.equal(await p.locator('#type .text-block').textContent(), 'A different title')
  await p.evaluate(() => turn('c'))
  await p.waitForFunction(() => requests.length === 3)
  await p.evaluate(() =>
    msg({ type: 'error', error: { type: 'invalid_request_error', event_id: 'edit_c' } }),
  )
  await p.waitForFunction(() => document.getElementById('heard').textContent === 'Listening…')
  await p.evaluate(() => turn('d'))
  await p.waitForFunction(() => requests.length === 4)
  await p.evaluate(() => reply('d', [{ kind: 'style', targets: ['t1'], color: 'blue' }]))
  await p.waitForFunction(
    () => document.querySelector('#type .text-block').style.color === 'rgb(41, 190, 255)',
  )
  await p.evaluate(() => turn('e'))
  await p.waitForFunction(() => requests.length === 5)
  await p.keyboard.press('m')
  await p.evaluate(() =>
    reply('e', [{ kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Stale' }]),
  )
  assert.equal(await p.locator('#type .text-block').textContent(), 'A different title')
  await p.reload()
  await p.waitForSelector('#type .text-block')
  assert.equal(await p.textContent('#defaults'), 'Ananmay, Neha, IDEP')
  assert.equal(await p.inputValue('#spellings'), 'Mira')
  assert.equal(
    await p.locator('#type .text-block').evaluate((el) => el.style.color),
    'rgb(41, 190, 255)',
  )
  assert.equal(await p.locator('#type .text-block').textContent(), 'A different title')
  assert.equal(await p.getAttribute('[value=local]', 'aria-pressed'), 'true')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  await p.click('[value=realtime]')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  async function edit(id, edits) {
    const n = await p.evaluate(() => requests.length)
    await p.evaluate((id) => turn(id), id)
    await p.waitForFunction((n) => requests.length === n + 1, n)
    const content = await p.evaluate(() => requests.at(-1).input[0].content)
    await p.evaluate(([id, edits]) => reply(id, edits), [id, edits])
    await p.waitForFunction(() => document.querySelector('#heard').textContent === 'Listening…')
    return content
  }
  const boxes = (page = p) =>
    page.locator('#type .text-block').evaluateAll((els) =>
      els.map((el) => {
        const b = el.getBoundingClientRect()
        const m = el.closest('svg').getScreenCTM()
        const units = (v) => Math.round((100 * v) / m.a) / 100
        return {
          x: units(b.x - m.e),
          y: units(b.y - m.f),
          width: units(b.width),
          height: units(b.height),
        }
      }),
    )
  const initial = await edit('f', [
    { kind: 'create', object: 'text', text: 'Low tide', x: 290, y: 780, size: 54 },
  ])
  assert.equal(initial.length, 1, 'No preview needed when only structured text is present')
  await p.click('#commands')
  await p.uncheck('#visual')
  await p.click('#guide button')
  const before = await boxes()
  const preview = await edit('g', [
    { kind: 'layout', targets: ['text'], operation: 'align', edge: 'left' },
  ])
  assert.equal(preview.length, 1)
  assert.match(preview[0].text, /Low tide/)
  assert.doesNotMatch(preview[0].text, /Can we try this/)
  assert.match(preview[0].text, /"kind":"create"/)
  const aligned = await boxes()
  assert.ok(Math.abs(aligned[0].x - aligned[1].x) < 1)
  assert.deepEqual(
    before.map((b) => b.y),
    aligned.map((b) => b.y),
  )
  await edit('match', [{ kind: 'match', targets: ['t1'], property: 'size', reference: 't2' }])
  const matched = await boxes()
  assert.ok(Math.abs(matched[0].height - matched[1].height) < 1)
  assert.equal(await p.locator('#type .text-block').first().textContent(), 'A different title')
  await edit('edge', [
    { kind: 'layout', operation: 'place', targets: ['t1'], edge: 'top', reference: 'canvas' },
  ])
  assert.ok(Math.abs((await boxes())[0].y) < 1)
  await edit('restore', [{ kind: 'undo' }])
  await edit('restore2', [{ kind: 'undo' }])
  await edit('h', [{ kind: 'layout', operation: 'center', targets: ['text'] }])
  const centered = await boxes()
  assert.ok(Math.abs((centered[0].y + centered[1].y + centered[1].height) / 2 - 540) < 1)
  assert.ok(Math.abs(centered[1].y - centered[0].y - (aligned[1].y - aligned[0].y)) < 1)
  await edit('i', [
    {
      kind: 'layout',
      operation: 'place',
      targets: ['t2'],
      reference: 't1',
      edge: 'below',
      gap: 25,
    },
  ])
  const placed = await boxes()
  assert.ok(Math.abs(placed[1].y - placed[0].y - placed[0].height - 25) < 1)
  await edit('j', [
    { kind: 'edit_text', operation: 'join', targets: ['t1', 't2'], separator: 'newline' },
  ])
  assert.equal(await p.locator('#type .text-block > .text-row').count(), 2)
  await edit('k', [{ kind: 'edit_text', operation: 'one_line', targets: ['t1'] }])
  assert.equal(await p.locator('#type .text-block > .text-row').count(), 1)
  assert.equal(await p.locator('#type .text-block').textContent(), 'A different title Low tide')
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.2, a + ' vs ' + b)
  await edit('l', [
    { kind: 'create', object: 'text', x: 420, y: 410, size: 46, text: 'High water' },
    {
      kind: 'layout',
      operation: 'stack',
      direction: 'column',
      targets: ['t1', 't3'],
      gap: 27,
      align: 'end',
    },
    { kind: 'layout', operation: 'center', targets: ['text'] },
  ])
  const checkColumn = async (page, gap) => {
    const [top, bottom] = await boxes(page)
    near(top.x + top.width, bottom.x + bottom.width)
    near(bottom.y - top.y - top.height, gap)
    near((top.y + bottom.y + bottom.height) / 2, 540)
  }
  await checkColumn(p, 27)
  const [context] = await edit('m', [
    {
      kind: 'edit_text',
      operation: 'replace',
      targets: ['t3'],
      text: 'High water on the far side',
    },
    { kind: 'style', targets: ['t3'], size: 72, bold: 'water' },
  ])
  assert.match(context.text, /"direction":"column"/)
  await checkColumn(p, 27)
  assert.equal(await p.locator('#type strong').textContent(), 'water')
  await p.click('#present')
  await p.click('#full')
  await p.waitForFunction(() => document.fullscreenElement?.id === 'slide')
  await p.evaluate(() => document.exitFullscreen())
  await p.click('#present')
  await p.click('#fillTab')
  assert.deepEqual(await p.locator('#slide').boundingBox(), { x: 0, y: 0, ...p.viewportSize() })
  assert.equal(await p.locator('header:visible, .toolbar:visible, .status:visible').count(), 0)
  await checkColumn(p, 27)
  // Headless Playwright keeps pages visible. Reproduce the browser's hidden/visible events.
  const previous = await p.locator('#type .text-block').allTextContents()
  const seen = await p.evaluate(() => requests.length)
  await p.evaluate(() => turn('handoff'))
  await p.waitForFunction((n) => requests.length > n, seen)
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    reply('handoff', [{ kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Late' }])
  })
  assert.equal(await p.evaluate(() => peerClosed && voiceTrack.readyState === 'ended'), true)
  assert.deepEqual(await p.locator('#type .text-block').allTextContents(), previous)
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#present')
  await p.click('#present')
  const popupWait = p.waitForEvent('popup')
  await p.click('#openAudience')
  const popup = await popupWait
  await popup.waitForSelector('#type .text-stack')
  await checkColumn(popup, 27)
  assert.equal(await popup.locator('button, header, .toolbar').count(), 0)
  await p.click('#edit')
  await p.waitForSelector('#inspector')
  await checkColumn(p, 27)
  assert.equal(await p.locator('#steps input:checked').count(), 0)
  await p.check('#steps input >> nth=0')
  assert.equal(await p.locator('#steps input:checked').count(), 1)
  assert.ok(await p.isEnabled('#selectAll'))
  await p.click('#selectAll')
  await p.fill('#gap', '40')
  await p.press('#gap', 'Enter')
  await checkColumn(p, 40)
  await checkColumn(popup, 40)
  await p.click('[data-flow="row"]')
  await p.click('[data-align="center"]')
  const [first, second] = await boxes()
  near(first.x + first.width + 40, second.x)
  near(first.y + first.height / 2, second.y + second.height / 2)
  await popup.close()
  await p.reload()
  await p.waitForSelector('#type .text-stack')
  await p.click('#edit')
  assert.equal(await p.locator('#gap').inputValue(), '40')
  const stacked = await boxes()
  await p.click('[data-flow="free"]')
  assert.equal(await p.locator('#type .text-stack').count(), 0)
  const released = await boxes()
  for (const [i, box] of released.entries())
    for (const key of ['x', 'y', 'width', 'height']) near(box[key], stacked[i][key])
  await p.click('#closeEdit')
  await p.click('#undo')
  assert.equal(await p.locator('#type .text-stack').count(), 1)
  await p.reload()
  await p.waitForSelector('#type .text-block')
  assert.equal(await p.isChecked('#visual'), false)
  await checkRecording(p)
  // Exercise the actual voice channel with delayed and out-of-order replies.
  await p.route('**/realtime', (r) => r.fulfill({
    json: { answer: 'ok', vad: r.request().headers()['x-live-timing'] },
  }))
  await p.goto(new URL('/', p.url()).href)
  await p.waitForSelector('#type .text-block')
  await p.click('#commands')
  await p.check('#early')
  await p.click('#guide button')
  await p.reload()
  await p.waitForSelector('#type .text-block')
  assert.equal(await p.isChecked('#early'), true)
  assert.equal(await p.getAttribute('[value=local]', 'aria-pressed'), 'true')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  await p.click('[value=realtime]')
  await p.waitForFunction(() => document.querySelector('#mic').textContent === 'Stop listening')
  const original = await p.locator('#type .text-block').allTextContents()
  await p.evaluate(() => turn('part1'))
  await p.waitForFunction(() => requests.length === 1)
  await p.evaluate(() => {
    const created = (id) => msg({
      type: 'response.created',
      response: { id: 'response-' + id, metadata: { turn: id } },
    })
    created('part1')
    turn('part2')
    // The old edit arrives even though we tried to cancel it.
    reply('part1', [{ kind: 'delete', targets: ['text'] }])
  })
  await p.waitForFunction(() => requests.length === 2)
  assert.deepEqual(await p.locator('#type .text-block').allTextContents(), original)
  assert.deepEqual(await p.evaluate(() => controlEvents.map((e) => e.response_id)), [
    'response-part1',
  ])
  await p.evaluate(() => {
    // This time the user resumes before the response has an ID.
    turn('part3')
    msg({
      type: 'response.created',
      response: { id: 'response-part2', metadata: { turn: 'part2' } },
    })
    msg({
      type: 'response.done',
      response: { status: 'cancelled', metadata: { turn: 'part2' } },
    })
  })
  await p.waitForFunction(() => requests.length === 3)
  assert.deepEqual(await p.evaluate(() => requests[2].input.slice(1).map((e) => e.id)), [
    'part1', 'part2', 'part3',
  ])
  assert.deepEqual(await p.evaluate(() => controlEvents.map((e) => e.response_id)), [
    'response-part1', 'response-part2',
  ])
  await p.evaluate(() => reply('part3', [
    { kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Final wording' },
  ]))
  await p.waitForFunction(() => controlEvents.length === 5)
  assert.deepEqual(await p.evaluate(() => controlEvents.slice(2).map((e) => e.item_id)), [
    'part1', 'part2', 'part3',
  ])
  assert.match(await p.locator('#type').textContent(), /Final wording/)
  await p.click('#undo')
  assert.deepEqual(await p.locator('#type .text-block').allTextContents(), original)
  assert.deepEqual(errors, [])
  console.log(
    'passed full screen, tab handoff, microphone shutdown, queue, duplicate, cover toggle, error, mute, refresh, image, alignment, center, placement, reflow, CSS stacks, audience view, release, undo, voice recording and labeled audio export',
  )
} finally {
  await b.close()
}
