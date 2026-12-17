import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writing } from '../live/ui/writing.mjs'
import { preparedReader } from '../live/ui/handwriting.mjs'
import { split, strayOnShape } from '../live/ui/grouping.mjs'

const arc = (x, y, start = 0, end = 1, n = 32) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (start + (i * (end - start)) / n) * Math.PI * 2
    return [x + 40 * Math.cos(a), y + 50 * Math.sin(a)]
  })
function draw(app, line, time = 1000) {
  app.start(1, ...line[0], null, time)
  for (const p of line.slice(1)) app.move(1, ...p)
  app.end(1)
}
function setup(read) {
  return writing({ sketch: true, read, update() {}, paint() {} })
}

test('joining two separate arcs keeps both strokes attached through selection, conversion and undo', async () => {
  for (const reverse of [true, false]) {
    const app = setup()
    const top = arc(200, 200, 0.52, 0.99)
    const bottom = arc(200, 200, 0.03, 0.5)
    draw(app, top)
    draw(app, reverse ? bottom.reverse() : bottom, 1650)
    const lines = app.state.lines
    const scene = await app.scene(app.capture())
    assert.equal(scene.loops, 1)
    assert.equal(scene.activity.group, 'loops')
    assert.equal(scene.ink.length, 0)
    assert.equal(app.state.stickers.length, 0)
    await app.applyEdits([{ kind: 'convert', object: 'sticker', targets: [scene.lastDrawn] }])
    assert.equal(app.state.lines.length, 0)
    assert.equal(app.state.stickers.length, 1)
    assert.ok(Math.abs(app.state.stickers[0].x - 200) < 2)
    app.undo()
    assert.deepEqual(app.state.lines, lines)
  }
})

test('returning to an earlier rim consumes only that arc and its original when selected', async () => {
  const app = setup()
  draw(app, arc(250, 300))
  draw(app, arc(700, 260), 1800)
  const other = app.state.lines[1]
  draw(app, arc(250, 300, 0.4, 0.69, 9), 11000)
  const scene = await app.scene(app.capture())
  assert.equal(scene.loops, 2)
  assert.equal(scene.lastDrawn, scene.loopCenters[0].id)
  assert.equal(scene.ink.length, 0)
  await app.applyEdits([{ kind: 'convert', object: 'sticker', targets: [scene.lastDrawn] }])
  assert.deepEqual(app.state.lines, [other])
  assert.equal(app.state.stickers[0].x, 250)
})

test('crosses, letter stems and open marks are preserved as handwriting', () => {
  const circle = arc(400, 300)
  const variants = [
    [
      circle,
      [
        [400, 240],
        [400, 260],
        [400, 280],
        [400, 300],
        [400, 340],
      ],
    ],
    [
      circle,
      [
        [378, 260],
        [391, 260],
        [407, 260],
        [420, 260],
      ],
    ],
    [
      arc(400, 300, -0.25, 0.25),
      [
        [400, 250],
        [400, 273],
        [400, 315],
        [400, 350],
      ],
    ],
    [arc(400, 300, 0.05, 0.43), arc(400, 300, 0.62, 0.83)],
  ]
  for (const lines of variants) {
    lines.forEach((line, i) => (line.time = i * 500))
    const result = split({ lines })
    assert.equal(result.loops.length, 0)
    assert.deepEqual(result.letters, lines)
  }
})

test('a voice request made mid-circle waits for the lift and preserves subsequent strokes', async () => {
  const app = setup()
  const line = arc(460, 270)
  app.start(1, ...line[0])
  for (const p of line.slice(1, 15)) app.move(1, ...p)
  const turn = app.capture()
  const request = app.applyEdits([{ kind: 'stickers' }], turn)
  for (const p of line.slice(15)) app.move(1, ...p)
  app.end(1)
  draw(app, arc(740, 500))
  await request
  assert.equal(app.state.stickers.length, 1)
  assert.equal(app.state.stickers[0].x, 460)
  assert.equal(app.state.lines.length, 1)
})

test('a voice request cannot freeze a word while its remaining letters arrive', async () => {
  const gate = Promise.withResolvers()
  const app = setup(() => gate.promise)
  draw(app, [
    [320, 120],
    [320, 180],
  ])
  const turn = { ...app.capture(), request: 'Try Georgia' }
  const result = app.applyEdits([{ kind: 'typeset', font: 'Georgia' }], turn)
  draw(app, [
    [339, 120],
    [339, 180],
  ])
  gate.resolve({ text: 'I' })
  await assert.rejects(result, /Still writing/)
  assert.equal(app.state.texts.length, 0)
  assert.equal(app.state.lines.length, 2)
})

test('a cached draft remains a preview until a pending handwriting check finishes', async () => {
  let offer
  const lines = [arc(320, 120)]
  const reader = preparedReader(async (_lines, _signal, report, send) => {
    offer = send
    report.native = { text: 'Helio' }
    report.optical = { text: 'Hello' }
    send(report.native, true)
    return report.native
  })
  await reader.prepare(lines)
  assert.equal(reader.peek(lines), 'Helio')
  const result = reader.read(lines, new AbortController().signal)
  offer({ text: 'Hello' })
  assert.equal((await result).text, 'Hello')
  assert.equal(reader.peek(lines), 'Hello')
})

test('a stray stroke added after conversion needs an explicit delete and leaves the sticker intact', async () => {
  const app = setup()
  draw(app, arc(300, 300))
  await app.applyEdits([{ kind: 'stickers' }])
  const original = app.state.stickers[0]
  draw(app, arc(300, 300, 0.53, 0.76, 10), 23000)
  await assert.rejects(app.applyEdits([{ kind: 'stickers' }]), /No separate circles/)
  const scene = await app.scene(app.capture())
  assert.equal(scene.ink.length, 1)
  assert.equal(strayOnShape(scene, 'lime'), undefined)
  const id = strayOnShape(scene, scene.originalItems[0].color)
  assert.equal(id, scene.ink[0].id)
  await app.applyEdits([{ kind: 'delete', targets: [id] }])
  assert.deepEqual(app.state.stickers, [original])
  assert.equal(app.state.lines.length, 0)
  app.undo()
  assert.equal(app.state.lines.length, 1)
})

test('stray clean-up leaves words, loops, distant marks and ambiguous targets alone', () => {
  const item = { id: 'o1', x: 100, y: 100, size: 100, color: 'red' }
  const mark = { id: 'i1', strokes: 1, x: 74, y: 65, width: 20, height: 25 }
  const match = (ink, originalItems = [item]) => strayOnShape({ ink, originalItems })
  assert.equal(match([mark]), 'i1')
  assert.equal(match([{ ...mark, strokes: 2 }]), undefined)
  assert.equal(match([{ ...mark, oval: 0.55 }]), undefined)
  assert.equal(match([{ ...mark, lines: [{ candidate: 'hi' }] }]), undefined)
  assert.equal(match([{ ...mark, x: 200 }]), undefined)
  assert.equal(match([mark, { ...mark, id: 'i2' }]), undefined)
  assert.equal(match([mark], [item, { ...item, id: 'o2' }]), undefined)
})
