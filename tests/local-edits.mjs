import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writing } from '../live/ui/writing.mjs'
import { localEdits, localTurns } from '../live/ui/local-edits.mjs'
import { parseLocal } from '../live/ui/local-intent.mjs'
import { localSegments } from '../live/ui/local-segments.mjs'
import { colors } from '../live/ui/actions.mjs'
import { scatter } from '../live/ui/stickers.mjs'

const scene = {
  texts: [
    { id: 't20', text: 'IDEP', x: 100, y: 910, size: 72 },
    { id: 't6', text: 'Ada + Max', x: 110, y: 810, size: 80 },
    { id: 't8', text: 'Project planning', x: 118, y: 160, size: 95 },
  ],
  ink: [],
  batches: [],
  picked: [],
  selection: [],
  stacks: [],
  loopCenters: [],
}

test('spoken roles follow the measured positions and stable IDs', () => {
  const apply = (s) => localEdits(parseLocal(s), scene)
  assert.deepEqual(apply('make the title bigger'), [
    { kind: 'style', targets: ['t8'], scale: 1.25 },
  ])
  assert.deepEqual(apply('make the second line smaller')[0].targets, ['t6'])
  assert.deepEqual(apply('make the names blue')[0].targets, ['t6'])
  assert.deepEqual(apply('Do not change the title'), [])
  assert.deepEqual(apply('change the title to Building better tools')[0].targets, ['t8'])
  assert.deepEqual(apply('make the bottom two the same size')[0].targets, ['t6', 't20'])
  assert.throws(() => apply('make the fourth line bigger'), /matching/)
  assert.throws(
    () => localEdits(parseLocal('move it up'), { ...scene, selection: ['originals', 'b1'] }),
    /matching/,
  )
})
test('a little more can only repeat a recent, successful, single text adjustment', () => {
  const t = { version: 1, sequence: 2 }
  const scale = { kind: 'style', targets: ['t8'], scale: 1.25 }
  function follow(edit, turn = t, ms = 1200, status = 'Applied') {
    const context = localTurns()
    context.end(t, 'request', 100, status, [edit])
    return context.begin({ ...turn }, 'Um a little bit more.', ms)
  }
  assert.deepEqual(follow(scale), [{ ...scale, scale: 1.1 }])
  const move = { kind: 'layout', operation: 'move', targets: ['t6'], dy: -48 }
  assert.deepEqual(follow(move), [{ ...move, dy: -16 }])
  assert.deepEqual(follow(scale, { ...t, sequence: 3 }), [])
  assert.deepEqual(follow(scale, { ...t, version: 2 }), [])
  assert.deepEqual(follow(scale, t, 8000), [])
  assert.deepEqual(follow(scale, t, 1200, 'No change'), [])
  assert.deepEqual(follow({ kind: 'add' }), [])
  assert.deepEqual(follow({ ...scale, targets: ['stickers'] }), [])
  const ctx = localTurns()
  ctx.end(t, 'Can we make the title', 0, 'No edits', [])
  assert.deepEqual(ctx.begin({ ...t }, 'bigger', 800), [{ ...scale, targets: ['title'] }])
  assert.deepEqual(ctx.begin({ ...t }, 'blue', 1000), [])
})
test('remove an isolated extra stroke only if one shape and one stroke match', () => {
  const targets = parseLocal('remove the extra mark on the orange sticker')
  const ink = [{ id: 'i1', strokes: 1, width: 20, height: 20, x: 490, y: 490 }]
  const originalItems = [{ x: 500, y: 500, size: 86, color: 'orange' }]
  assert.deepEqual(localEdits(targets, { ...scene, ink, originalItems }), [
    { kind: 'delete', targets: ['i1'] },
  ])
  assert.throws(() =>
    localEdits(targets, { ...scene, ink, originalItems: [...originalItems, ...originalItems] }),
  )
  assert.throws(() =>
    localEdits(targets, { ...scene, ink: [{ ...ink[0], oval: 0.8 }], originalItems }),
  )
})
function draw(app, points) {
  app.start(1, ...points[0])
  for (const xy of points.slice(1)) app.move(1, ...xy)
  app.end(1)
}
function circle(app, x) {
  draw(
    app,
    Array.from({ length: 41 }, (_, i) => [
      x + 40 * Math.cos((i * Math.PI) / 20),
      400 + 40 * Math.sin((i * Math.PI) / 20),
    ]),
  )
}
function deck(text = 'Different title') {
  const app = writing({ sketch: true, update() {}, paint() {}, read: async () => ({ text }) })
  async function say(words, turn = app.capture()) {
    const actions = localEdits(parseLocal(words), await app.scene(turn))
    if (!actions.length) return
    await app.applyEdits(actions, { ...turn, local: true, request: words })
  }
  return { app, say }
}
test('a pending Local edit leaves newer ink alone and a muted undo is cancelled', async () => {
  const { app, say } = deck()
  circle(app, 500)
  const waiting = Promise.withResolvers()
  const gate = Promise.withResolvers()
  const edit = say('Make these stickers', {
    ...app.capture(),
    beforeApply: () => {
      waiting.resolve()
      return gate.promise
    },
  })
  await waiting.promise
  circle(app, 710)
  assert.equal(app.state.stickers.length, 0)
  gate.resolve()
  await edit
  assert.equal(app.state.stickers.length, 1)
  assert.equal((await app.scene(app.capture())).loops, 1)

  let muted = false
  const undo = say('Undo that', {
    ...app.capture(),
    beforeApply: () => {
      muted = true
    },
    cancelled: () => muted,
  })
  await assert.rejects(undo, /cancelled/)
  assert.equal(app.state.stickers.length, 1)
})
test('mixed marks typeset independently, target a batch, undo without losing later marks', async () => {
  const { app, say } = deck()
  draw(app, [
    [120, 150],
    [155, 205],
    [191, 150],
  ])
  circle(app, 500)
  circle(app, 710)
  await say('I am adding some stickers later.')
  assert.deepEqual(app.state.texts, [])
  assert.equal(app.state.stickers.length, 0)
  await say('Use Helvetica')
  assert.deepEqual(app.state.texts, ['Different title'])
  await say('Make these stickers')
  const originals = app.state.stickers
  assert.equal(originals.length, 2)
  await say('Add twelve on the right')
  assert.equal(app.state.stickers.length, 14)
  assert.ok(app.state.stickers.slice(2).every((s) => s.x >= 1003))
  await say('Half as many and make those blue')
  assert.deepEqual(app.state.stickers.slice(0, 2), originals)
  assert.equal(app.state.stickers.length, 8)
  assert.ok(app.state.stickers.slice(2).every((s) => colors[s.ink] === 'blue'))
  circle(app, 300)
  await say('Undo that')
  assert.equal(app.state.stickers.length, 14)
  assert.equal((await app.scene(app.capture())).loops, 1)
})
test('conversion affects only ink present when speaking and failed expansion is atomic', async () => {
  const { app, say } = deck()
  draw(app, [
    [120, 150],
    [155, 205],
    [191, 150],
  ])
  const turn = app.capture()
  circle(app, 300)
  await assert.rejects(say('use the full form'), /IDEP/)
  assert.deepEqual(app.state.texts, [])
  await say('use Georgia', turn)
  assert.deepEqual(app.state.texts, ['Different title'])
  assert.equal((await app.scene(app.capture())).loops, 1)
})
test('Local keeps quiet lead-in, pauses inside phrases, removes excess trailing silence and ignores background', () => {
  const clips = []
  const reader = localSegments((c) => clips.push(c))
  const feed = (n, value, p) => {
    for (let i = 0; i < n; i++) reader.push(new Float32Array(512).fill(value), p)
  }
  feed(70, 0.08, 0.04)
  feed(3, 0.4, 0.8)
  feed(22, 0, 0)
  assert.equal(clips.length, 0)
  feed(12, 0.5, 0.95)
  feed(14, 0, 0)
  feed(10, 0.05, 0.5)
  feed(15, 0, 0)
  assert.equal(clips.length, 1)
  assert.equal(clips[0].metrics.voicedMs, 22 * 32)
  assert.equal(clips[0].metrics.silenceMs, 480)
  assert.equal(clips[0].metrics.leadMs, 9 * 32)
  assert.equal(clips[0].data.byteLength, 44 + clips[0].metrics.clipMs * 32)
  feed(20, 0.005, 0.93)
  reader.finish()
  assert.equal(clips.length, 1)
  feed(18, 0.2)
  reader.finish()
  reader.finish()
  assert.equal(clips.length, 2)
})
test('Local dense scatter honors text bounds, count, region and existing marks', () => {
  for (let seed = 1; seed <= 24; seed++) {
    let value = seed
    const random = () => (value = (value * 16807) % 2147483647) / 2147483647
    const original = { x: 200, y: 75, d: 86 }
    const avoid = [{ x: 120, y: 410, width: 1500, height: 108 }]
    const batch = scatter([original], avoid, random, 66, 'right', true)
    assert.equal(batch.length, 66)
    for (const [i, d] of batch.entries()) {
      assert.ok(d.x >= 1003 && d.x <= 1877)
      assert.ok(d.x >= 1663 || d.y <= 367 || d.y >= 561)
      for (const p of batch.slice(0, i))
        assert.ok(Math.hypot(p.x - d.x, p.y - d.y) >= 0.415 * (p.d + d.d))
    }
  }
})
test('question fragments stay separate from narration and unrequested edits', () => {
  assert.deepEqual(parseLocal("Okay. We add a bunch more? That's why."), [{ kind: 'add' }])
  for (const text of [
    'We add a bunch more.',
    'We add twelve dots. Do you like the title?',
    'We should not add stickers.',
    "Don't do that.",
    "No undo, please. Don't do anything.",
  ]) {
    assert.deepEqual(parseLocal(text), [], text)
  }
  assert.deepEqual(parseLocal('make the heading seventy two points'), [
    { kind: 'style', targets: ['title'], size: 72 },
  ])
  assert.deepEqual(parseLocal('make my title 96'), [
    { kind: 'style', targets: ['title'], size: 96 },
  ])
  assert.deepEqual(parseLocal('change my title to Four Wheels'), [
    { kind: 'correct', target: 'title', text: 'Four Wheels' },
  ])
  assert.deepEqual(parseLocal('put the title on the left'), [
    { kind: 'layout', operation: 'place', reference: 'slide', edge: 'left', targets: ['title'] },
  ])
})
test('room chatter stays inert, vague additions may fill a small space and explicit counts are exact', async () => {
  for (const text of ['a lot', 'a whole bunch', 'a ton', 'lots', 'another', 'way too much'])
    assert.deepEqual(parseLocal(text), [], text)
  const { app, say } = deck()
  circle(app, 500)
  await say('make these stickers')
  const turn = app.capture()
  const occupied = [
    { x: 160, y: 0, width: 1760, height: 1080 },
    { x: 0, y: 160, width: 1920, height: 920 },
  ]
  const state = await app.scene(turn)
  const add = (words) =>
    app.applyEdits(localEdits(parseLocal(words), state), { ...turn, local: true }, occupied)
  await assert.rejects(add('add twenty eight more'), /fit here/)
  assert.equal(app.state.stickers.length, 1)
  await add('add a bunch more')
  assert.ok(app.state.stickers.length > 1 && app.state.stickers.length < 29)
})
test('a phonetic font cue must be a font request and quoted text stays literal', () => {
  assert.deepEqual(parseLocal('Change the text to Giorgio.'), [
    { kind: 'style', font: 'Georgia', targets: ['text'] },
  ])
  assert.deepEqual(parseLocal('The title should read “Giorgio”'), [
    { kind: 'correct', text: 'Giorgio', target: 'title' },
  ])
  assert.deepEqual(parseLocal('Giorgio.'), [])
})

import { applyHints } from '../live/ui/handwriting.mjs'
test('a disputed lowercase initial needs independent optical agreement on a unique hint', () => {
  assert.equal(applyHints('Jules + rina', 'Mina', 'Jules + Mina'), 'Jules + Mina')
  assert.equal(applyHints('Jules + rina', 'Mina, Tina', 'Jules + Mina'), 'Jules + rina')
  assert.equal(applyHints('Jules + Rina', 'Mina', 'Jules + Mina'), 'Jules + Rina')
  assert.equal(applyHints('rina', 'Mina', 'Mina'), 'rina')
})
