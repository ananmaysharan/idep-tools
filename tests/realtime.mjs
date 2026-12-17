import { test } from 'node:test'
import assert from 'node:assert/strict'
import { realtimeCall } from '../live/realtime.mjs'
import { interpret, estimatedUSD } from '../live/ui/realtime.mjs'

const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'
test('only the server sets the voice model and credentials', async () => {
  const result = await realtimeCall(sdp, 'stub', async (url, { headers, body }) => {
    assert.equal(url, 'https://api.openai.com/v1/realtime/calls')
    assert.equal(headers.Authorization, 'Bearer stub')
    const session = JSON.parse(body.get('session'))
    assert.equal(session.model, 'gpt-realtime-2.1')
    assert.deepEqual(session.output_modalities, ['text'])
    assert.deepEqual(
      session.tools.map((t) => t.name),
      ['edit_canvas', 'wait'],
    )
    assert.equal(body.get('sdp'), sdp)
    return new Response('answer')
  })
  assert.deepEqual(result, {
    status: 200,
    answer: 'answer',
    asyncTranscript: false,
    vad: 'high',
    noise: 'far_field',
  })
})

test('short pauses enable manual replies and leave the default session unchanged', async () => {
  const mock = async (_url, { body }) => {
    const session = JSON.parse(body.get('session'))
    assert.deepEqual(session.audio.input.turn_detection, {
      type: 'server_vad',
      silence_duration_ms: 350,
      prefix_padding_ms: 350,
      create_response: false,
      interrupt_response: false,
    })
    assert.ok(session.tools[0].parameters.required.includes('transcript'))
    return new Response('answer')
  }
  assert.equal((await realtimeCall(sdp, 'key', mock, true)).vad, 'early')
  const reply = await realtimeCall(sdp, 'key', async () => new Response('answer'))
  assert.equal(reply.vad, 'high')
})

test('reject invalid offers and keep upstream credentials out of errors', async () => {
  assert.equal((await realtimeCall('not audio', 'stub')).status, 400)
  assert.equal((await realtimeCall(sdp, '')).status, 503)
  const res = await realtimeCall(sdp, 'stub', async () => new Response('stub', { status: 401 }))
  assert.equal(res.status, 401)
  assert.doesNotMatch(res.error, /stub/)
})

const response = (actions, transcript = 'Make stickers and add more') => ({
  status: 'completed',
  output: [
    {
      type: 'function_call',
      name: 'interpret_slide',
      call_id: 'test',
      arguments: JSON.stringify({ transcript, actions }),
    },
  ],
})
test('apply only validated, unique actions in order and keep narration as speech', () => {
  assert.deepEqual(interpret(response(['stickers', 'more', 'more'])).edits, ['stickers', 'more'])
  assert.deepEqual(interpret(response(['Helvetica', 'expand'])).edits, ['Helvetica', 'expand'])
  assert.deepEqual(interpret(response([], 'This is my notebook.')).edits, [])
  assert.deepEqual(interpret(response(['more'], '')).edits, [])
  assert.equal(interpret(response(['more', 'reset'])), undefined)
  assert.equal(interpret({ ...response(['more']), status: 'cancelled' }), undefined)
  const res = response(['more'])
  res.output[0].arguments = '{'
  assert.equal(interpret(res), undefined)
})
test('estimate includes cached audio and text at the discounted rate', () => {
  assert.equal(
    estimatedUSD({
      input_token_details: {
        audio_tokens: 150,
        text_tokens: 320,
        cached_tokens: 120,
        cached_tokens_details: { audio_tokens: 100, text_tokens: 20 },
      },
      output_tokens: 40,
    }),
    (50 * 32 + 300 * 4 + 120 * 0.4 + 40 * 24) / 1e6,
  )
})

test('Realtime validates dictated corrections and ignores malformed targets', () => {
  const res = response(['correct'])
  assert.equal(interpret(res), undefined)
  const args = {
    transcript: 'Fix the title',
    actions: ['correct'],
    target: 'title',
    replacement: 'New ideas.',
  }
  res.output[0].arguments = JSON.stringify(args)
  assert.deepEqual(interpret(res).edits, [{ kind: 'correct', target: 'title', text: 'New ideas' }])
  res.output[0].arguments = JSON.stringify({ ...args, target: 'reset' })
  assert.equal(interpret(res), undefined)
})

import { writing } from '../live/ui/writing.mjs'
import { preparePreview, requestFor, voiceScene } from '../live/ui/actions.mjs'
function setup(page = 'cover', saved) {
  return writing({
    sketch: true,
    page,
    saved,
    read: async () => ({ text: 'A new thought' }),
    update() {},
    paint() {},
  })
}
function loop(app, x = 240) {
  app.start(1, x + 48, 420)
  for (let i = 1; i <= 32; i++)
    app.move(1, x + 48 * Math.cos((Math.PI * i) / 16), 420 + 48 * Math.sin((Math.PI * i) / 16))
  app.end(1)
}

test('new turns explicitly pair the committed audio with page context', async () => {
  await realtimeCall(sdp, 'key', async (url, { body }) => {
    const settings = JSON.parse(body.get('session'))
    assert.equal(settings.audio.input.turn_detection.create_response, false)
    return new Response('answer')
  })
  const { response } = requestFor('speech2', { focus: 'b1' })
  assert.equal(response.conversation, 'none')
  assert.equal(response.input[1].id, 'speech2')
  assert.match(response.input[0].content[0].text, /b1/)
})
test('speech undo restores positions and texture while preserving fresh ink across reload', async () => {
  const a = setup()
  loop(a)
  await a.applyEdits([{ kind: 'stickers' }])
  const queued = a.capture()
  await a.applyEdits([{ kind: 'add', count: 12, region: 'right' }])
  const scene = await a.scene(queued, [])
  assert.equal(scene.batches[0].count, 12)
  const before = a.state.stickers
  assert.ok(before.slice(1).every((d) => d.x > 960))
  await a.applyEdits([{ kind: 'batch', target: scene.focus, count: 6, color: 'blue' }], queued)
  assert.equal(a.state.stickers.length, 7)
  assert.deepEqual(
    a.state.stickers.slice(1),
    before.slice(1, 7).map((d) => ({ ...d, ink: 1 })),
  )
  assert.equal(a.state.stickers[0], before[0])
  loop(a, 550)
  const b = setup('cover', structuredClone(a.save()))
  await b.applyEdits([{ kind: 'undo' }])
  assert.deepEqual(b.state.stickers, before)
  assert.equal(b.state.lines.length, 1)
  b.undo()
  assert.equal(b.state.lines.length, 0)
  assert.deepEqual(b.state.stickers, before)
  b.undo()
  assert.equal(b.state.stickers.length, 1)
})
test('a captured stroke finishes on lift and the next loop stays ink', async () => {
  const a = setup()
  a.start(1, 350, 240)
  const t = a.capture()
  for (let i = 1; i <= 32; i++)
    a.move(1, 300 + 50 * Math.cos((Math.PI * i) / 16), 240 + 50 * Math.sin((Math.PI * i) / 16))
  a.end(1)
  loop(a, 530)
  await a.applyEdits([{ kind: 'stickers' }], t)
  assert.equal(a.state.lines.length, 1)
  assert.equal(a.state.stickers.length, 1)
  loop(a, 820)
  await a.applyEdits([{ kind: 'undo' }])
  assert.equal((await a.scene(a.capture(), [])).loops, 3)
  assert.equal(a.state.stickers.length, 0)
})
test('manual correction requires a private choice before spoken undo can overwrite it', async () => {
  const a = setup()
  await a.applyEdits([{ kind: 'create', object: 'text', text: 'First' }])
  await a.applyEdits([{ kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Second' }])
  a.edit(0, 'Third')
  await assert.rejects(a.applyEdits([{ kind: 'undo' }]), /manual/)
  assert.equal(a.state.texts[0], 'Third')
  await a.applyEdits([{ kind: 'undo' }], a.capture(), [], true, true)
  assert.equal(a.state.texts[0], 'First')
})
test('text blocks are editable, independently styled and undone together', async () => {
  const a = setup('questions')
  a.start(1, 320, 250)
  a.move(1, 400, 300)
  a.end(1)
  await a.applyEdits([{ kind: 'typeset', font: 'Georgia' }])
  assert.deepEqual(a.state.texts, ['A new thought'])
  await a.applyEdits([
    { kind: 'style', targets: ['t1'], align: 'center', bold: 'new' },
    {
      kind: 'create',
      object: 'text',
      reference: 't1',
      edge: 'above',
      text: 'An old thought',
      bold: 'old',
    },
    {
      kind: 'create',
      object: 'text',
      reference: 't1',
      edge: 'below',
      text: 'Another thought',
      bold: 'Another',
    },
  ])
  assert.deepEqual(
    a.state.styles.map((s) => s.bold),
    ['new', 'old', 'Another'],
  )
  assert.ok(a.state.styles[1].dy < 0 && a.state.styles[2].dy > 0)
  await a.applyEdits([{ kind: 'undo' }])
  assert.deepEqual(a.state.texts, ['A new thought'])
  await a.applyEdits([{ kind: 'undo' }])
  assert.equal(a.state.lines.length, 1)
  assert.equal(a.state.font, 'ABC Areal')
})
test('reset, navigation, manual edits and undo cancel pending turns', async () => {
  const a = setup()
  for (const cancel of [a.reset, a.invalidate, a.undo]) {
    loop(a)
    const turn = a.capture()
    cancel()
    await assert.rejects(a.applyEdits([{ kind: 'stickers' }], turn), /cancelled/)
  }
})
test('cancelled, hypothetical and descriptive speech cannot edit the slide', () => {
  for (const transcript of [
    'Never mind.',
    'Add some more. Actually, cancel that.',
    'If I said make those blue what would happen?',
    'The title is about creative thinking.',
  ]) {
    const r = response([])
    r.output[0].arguments = JSON.stringify({ transcript, edits: [{ kind: 'undo' }] })
    assert.deepEqual(interpret(r).edits, [])
  }
})
test('reject invalid or impossible edits without applying earlier edits', async () => {
  const a = setup()
  loop(a)
  for (const edit of [
    { kind: 'add', count: 800 },
    { kind: 'add', count: 12 },
    { kind: 'batch', count: 6, target: 'b7' },
  ]) {
    await assert.rejects(
      a.applyEdits([{ kind: 'stickers' }, edit], a.capture(), [
        { x: 0, y: 0, width: 1920, height: 1080 },
      ]),
    )
    assert.equal(a.state.lines.length, 1)
    assert.equal(a.state.stickers.length, 0)
  }
})

test('skip frame shows first contact and questions never use cover slots', async () => {
  const a = setup('questions')
  a.skipFrame()
  a.start('pen', 10, 10, 'page')
  assert.equal(a.state.checkingFrame, false)
  a.end('pen')
  a.reset()
  a.start('pen', 10, 10, 'page')
  for (const [x, y] of [
    [170, 10],
    [170, 100],
    [10, 100],
    [10, 10],
  ])
    a.move('pen', x, y)
  a.end('pen')
  assert.ok(a.state.frame)
  a.start('pen', 20, 24, 'page')
  a.move('pen', 110, 29)
  a.end('pen')
  await a.applyEdits([{ kind: 'typeset' }])
  assert.equal(a.state.positions[0].slot, undefined)
})
test('spoken undo remains unambiguous even with new ink', () => {
  const r = response([])
  r.output[0].arguments = JSON.stringify({
    transcript: 'Actually, undo that.',
    edits: [],
    question: 'Which earlier change?',
  })
  assert.deepEqual(interpret(r).edits, [{ kind: 'undo' }])
})
test('converting a new colored loop preserves earlier originals', async () => {
  const a = setup()
  loop(a)
  await a.applyEdits([{ kind: 'stickers' }])
  const first = a.state.stickers[0]
  loop(a, 740)
  await a.applyEdits([{ kind: 'stickers', color: 'red' }])
  assert.equal(a.state.stickers[0], first)
  assert.equal(a.state.stickers[1].ink, 3)
})
const create = (text, x, y, size = 40) => ({ kind: 'create', object: 'text', text, x, y, size })
const edit = (operation, targets, extra = {}) => ({
  kind: 'edit_text',
  operation,
  targets,
  ...extra,
})
function stroke(a, x, y, w, h, time = 100) {
  a.start(1, x, y, null, time)
  a.move(1, x + w, y + h)
  a.end(1)
}

test('three columns, spaced labels and a single centered word retain their locations', async () => {
  for (const coords of [
    [
      [80, 210],
      [720, 210],
      [1430, 210],
      [80, 320],
      [720, 320],
      [1430, 320],
    ],
    [
      [920, 540],
      [60, 740],
      [1440, 215],
      [375, 92],
      [1600, 820],
    ],
    [[860, 500]],
  ]) {
    const a = setup()
    for (const [x, y] of coords) stroke(a, x, y, 140, 44)
    const data = await a.scene(a.capture())
    assert.deepEqual(
      data.ink.map((b) => [b.x, b.y]),
      coords,
    )
    await a.applyEdits([{ kind: 'typeset' }])
    assert.deepEqual(
      a.state.positions.map((b) => [b.x, b.y]),
      coords,
    )
    assert.equal((await a.scene(a.capture())).selection.length, coords.length)
  }
})

test('a quick wrap keeps line breaks, while an independent subtitle and later labels stay separate', async () => {
  const a = setup()
  stroke(a, 210, 80, 880, 85, 100)
  stroke(a, 210, 187, 490, 38, 800)
  stroke(a, 213, 235, 410, 40, 1350)
  stroke(a, 209, 283, 200, 39, 2300)
  stroke(a, 210, 338, 240, 40, 7000)
  const scene = await a.scene(a.capture())
  assert.deepEqual(
    scene.ink.map((o) => o.lines.length),
    [1, 3, 1],
  )
  await a.applyEdits([{ kind: 'typeset', targets: ['i2'] }])
  assert.equal(a.state.lines.length, 2)
  assert.equal(a.state.texts[0].split('\n').length, 3)
  await a.applyEdits([edit('one_line', ['t1'])])
  assert.equal(a.state.texts[0], 'A new thought A new thought A new thought')
  await a.applyEdits([{ kind: 'undo' }])
  assert.equal(a.state.texts[0].split('\n').length, 3)
})

test('slope, ascenders, detached dots and a descender stay together at different scales', async () => {
  for (const scale of [0.5, 1, 2]) {
    const a = setup()
    for (const [x, y, w, h] of [
      [10, 10, 11, 71],
      [35, 29, 20, 47],
      [65, 41, 3, 27],
      [65, 18, 1, 1],
      [84, 44, 24, 27],
      [130, 37, 9, 32],
      [170, 56, 1, 13],
      [168, 30, 1, 1],
      [189, 48, 18, 20],
      [215, 47, 44, 66],
    ])
      stroke(a, 200 + x * scale, 100 + y * scale, w * scale, h * scale)
    assert.equal((await a.scene(a.capture())).ink.length, 1)
  }
})
test('an early reader can be improved until conversion without editing committed text', async () => {
  const { preparedReader } = await import('../live/ui/handwriting.mjs')
  let offer
  const reader = preparedReader(async (_, signal, report, update) => {
    offer = update
    return { text: 'Wmter' }
  })
  const a = writing({ sketch: true, read: reader.read, peek: reader.peek, update() {}, paint() {} })
  stroke(a, 250, 240, 290, 44)
  await a.prepare(reader.prepare)
  offer({ text: 'Winter' })
  assert.equal((await a.scene(a.capture())).ink[0].lines[0].candidate, 'Winter')
  await a.font('Georgia')
  offer({ text: 'Late change' })
  assert.deepEqual(a.state.texts, ['Winter'])
})
test('join, delete, split and undo preserve surviving ids and later ink', async () => {
  const a = setup()
  await a.applyEdits([create('rain', 100, 130), create('bow', 280, 130), create('oak', 510, 200)])
  await a.applyEdits([edit('join', ['t1', 't2'], { separator: 'none' })])
  assert.deepEqual(a.state.texts, ['rainbow', 'oak'])
  await a.applyEdits([edit('split', ['t1'], { text: 'rain\nbow' })])
  assert.deepEqual(a.state.ids, ['t1', 't3', 't4'])
  await a.applyEdits([{ kind: 'delete', targets: ['t1'] }])
  stroke(a, 300, 640, 50, 32)
  await a.applyEdits([{ kind: 'undo' }])
  assert.deepEqual(a.state.ids, ['t1', 't3', 't4'])
  assert.deepEqual(a.state.texts, ['rain', 'oak', 'bow'])
  assert.equal(a.state.lines.length, 1)
  await a.applyEdits([{ kind: 'undo' }])
  await a.applyEdits([{ kind: 'undo' }])
  assert.deepEqual(a.state.texts, ['rain', 'bow', 'oak'])
  assert.equal(a.state.lines.length, 1)
})

test('style changes keep the multi-selection and can be narrowed on the next turn', async () => {
  const a = setup()
  await a.applyEdits([create('Tides', 120, 100), create('Moon', 410, 310)])
  const actions = [{ kind: 'style', targets: ['text'], scale: 2 }]
  await a.applyEdits(actions)
  a.remember('Twice as big', actions, 'Applied')
  assert.deepEqual(
    a.state.styles.map((s) => s.size),
    [80, 80],
  )
  assert.deepEqual((await a.scene(a.capture())).selection, ['t1', 't2'])
  assert.equal((await a.scene(a.capture())).recent[0].request, 'Twice as big')
  await a.applyEdits([{ kind: 'style', targets: ['t1'], revise: true, scale: 2 }])
  assert.deepEqual(
    a.state.styles.map((s) => s.size),
    [80, 40],
  )
  await a.applyEdits([{ kind: 'style', color: 'red' }])
  assert.deepEqual(
    a.state.styles.map((s) => s.color),
    ['red', undefined],
  )
  assert.equal(await a.applyEdits([{ kind: 'style', color: 'red' }]), false)
  await assert.rejects(a.applyEdits([{ kind: 'style', targets: ['b1'], color: 'blue' }]))
})
test('a real deletion is explicit, malformed fields and duplicate revisions cannot erase text', async () => {
  const a = setup()
  await a.applyEdits([create('Unexpected phrase', 90, 90)])
  for (const invalid of [
    { kind: 'style', scale: 9, count: 4 },
    { kind: 'variants', target: 't1' },
    { kind: 'layout', operation: 'move', targets: ['t55'] },
    edit('replace', ['t1'], { text: '' }),
  ])
    await assert.rejects(a.applyEdits([invalid]))
  assert.deepEqual(a.state.texts, ['Unexpected phrase'])
})
test('only new or changed handwriting and uncertain circles trigger a preview', () => {
  let previous
  const check = (ink, loopCenters, expected) => {
    const data = structuredClone({ ink, loopCenters })
    let renders = 0
    previous = preparePreview(data, previous, () => {
      renders++
      return 'jpeg'
    })
    assert.equal(renders, Number(expected))
    assert.equal(data.image, expected ? 'jpeg' : undefined)
    assert.deepEqual(data.ink, ink)
  }
  const line = { id: 'i1', strokes: 2, lines: [{ candidate: 'Moon' }] }
  const clear = { id: 'l1', oval: 0.7 }
  const uncertain = { id: 'l2', oval: 0.69 }
  check([], [], false)
  check([], [clear], false)
  check([line], [clear], true)
  check([line], [], false)
  line.lines[0].candidate = 'Noon'
  check([line], [], true)
  line.strokes++
  check([line], [], true)
  check([line], [uncertain], true)
  check([line], [clear, uncertain], false)
  check([], [uncertain], false)
  check([], [{ id: 'l3' }], true)
  check([], [], false)
  check([line], [], true)
})

test('skipping the image preserves provisional text unless sharing is disabled', () => {
  const ink = [{ id: 'i1', lines: [{ candidate: 'North star' }] }]
  const prior = preparePreview({ ink }, undefined, () => 'jpeg')
  const request = (render) => {
    const data = { ink: structuredClone(ink) }
    preparePreview(data, prior, render)
    return requestFor('turn', data).response.input[0].content
  }
  const followUp = request(() => assert.fail('Unchanged ink should skip rendering'))
  assert.equal(followUp.length, 1)
  assert.match(followUp[0].text, /North star/)
  const privateTurn = request(null)
  assert.equal(privateTurn.length, 1)
  assert.doesNotMatch(privateTurn[0].text, /candidate|North star/)
})

test('optional slide image travels once, local ink remains authoritative without it', async () => {
  const a = setup()
  stroke(a, 18, 40, 90, 30)
  const data = await a.scene(a.capture())
  const image = 'data:image/jpeg;base64,AA'
  const { content } = requestFor('a', { ...data, image }).response.input[0]
  assert.equal(content[1].image_url, image)
  assert.ok(!content[0].text.includes('base64'))
  const e = { kind: 'typeset', readings: [{ id: 'i1', text: 'A different thought' }] }
  await a.applyEdits([e])
  assert.equal(a.state.texts[0], 'A new thought')
  a.undo()
  await a.applyEdits([e], { ...a.capture(), visual: true })
  assert.equal(a.state.texts[0], 'A different thought')
})
test('convert, repeat and restyle use the same selection as layout and deletion', async () => {
  const a = setup()
  loop(a)
  await a.applyEdits([
    { kind: 'convert', object: 'sticker' },
    { kind: 'repeat', count: 12, region: 'right' },
  ])
  await a.applyEdits([{ kind: 'repeat', count: 6, color: 'blue' }])
  assert.equal(a.state.stickers.length, 7)
  assert.ok(a.state.stickers.slice(1).every((s) => s.ink === 1 && s.x > 960))
  await a.applyEdits([{ kind: 'style', opacity: 0.4 }])
  assert.equal(a.state.stickers[0].opacity, undefined)
  assert.equal(a.state.stickers[1].opacity, 0.4)
  await a.applyEdits([{ kind: 'delete', targets: ['selection'] }])
  assert.equal(a.state.stickers.length, 1)
})

import { requestsTypesetting } from '../live/ui/realtime.mjs'
test('naming a role or narrating leaves ink alone, explicit conversion and font requests work', () => {
  for (const s of [
    'Title.',
    'a real question',
    'three times',
    'Do not use Helvetica',
    'I might typeset this later',
  ])
    assert.equal(requestsTypesetting(s), false, s)
  for (const s of [
    'Helvetica',
    'Try Times',
    'Type set that',
    'Make this text',
    'Use the same font',
    'Can you turn that into editable text?',
  ])
    assert.equal(requestsTypesetting(s), true, s)
})
test('continued handwriting invalidates a spoken conversion but a new line is preserved', async () => {
  for (const same of [true, false]) {
    const a = setup()
    stroke(a, 150, 140, 60, 36)
    const turn = { ...a.capture(), request: 'Use Georgia' }
    stroke(a, 220, same ? 140 : 350, 60, 36)
    const action = a.applyEdits([{ kind: 'typeset' }], turn)
    if (same) await assert.rejects(action, /Still writing/)
    else await action
    assert.equal(a.state.lines.length, same ? 2 : 1)
    assert.equal(a.state.texts.length, same ? 0 : 1)
  }
})
test('a paragraph can resume after a mark in another column, but short labels remain separate', async () => {
  const a = setup()
  stroke(a, 100, 80, 440, 48, 100)
  stroke(a, 1200, 81, 200, 40, 200)
  stroke(a, 110, 135, 310, 48, 560)
  stroke(a, 115, 195, 160, 44, 960)
  assert.deepEqual(
    a.handwriting().map((g) => g.rows.length),
    [2, 1, 1],
  )
})
test('the image can fill a missing reading but cannot replace two agreeing local readers', async () => {
  const a = writing({
    sketch: true,
    update() {},
    paint() {},
    read: async () => ({ text: 'Kiran' }),
    corroborated: () => true,
  })
  stroke(a, 100, 90, 250, 44)
  await a.applyEdits([{ kind: 'typeset', readings: [{ id: 'i1', text: 'Karen' }] }], {
    ...a.capture(),
    visual: true,
  })
  assert.deepEqual(a.state.texts, ['Kiran'])
})

test('a layout retains ordered text ids, gap and alignment across turns, reload and spoken undo', async () => {
  const a = setup()
  await a.applyEdits([
    create('Lower', 80, 600),
    create('Upper', 290, 100),
    create('Middle', 400, 315),
  ])
  const stack = { kind: 'layout', operation: 'stack', targets: ['text'], gap: 24, align: 'end' }
  const r = response([])
  r.output[0].arguments = JSON.stringify({
    transcript: 'Can we make that a column?',
    edits: [stack],
  })
  assert.deepEqual(interpret(r).edits, [stack])
  await a.applyEdits([stack])
  const before = (await a.scene(a.capture())).stacks
  assert.deepEqual(before, [
    { ids: ['t2', 't3', 't1'], gap: 24, align: 'end', direction: 'column' },
  ])
  await a.applyEdits([{ kind: 'layout', operation: 'stack', direction: 'row', gap: 0 }])
  assert.equal(a.state.stacks[0].direction, 'row')
  assert.equal(a.state.stacks[0].gap, 0)
  stroke(a, 50, 400, 50, 30)
  const b = setup('cover', structuredClone(a.save()))
  await b.applyEdits([{ kind: 'undo' }])
  assert.deepEqual((await b.scene(b.capture())).stacks, before)
  assert.equal(b.state.lines.length, 1)
  await b.applyEdits([{ kind: 'delete', targets: ['t3'] }])
  assert.deepEqual(b.state.stacks[0].ids, ['t2', 't1'])
  await b.applyEdits([{ kind: 'delete', targets: ['t1'] }])
  assert.deepEqual(b.state.stacks, [])
  assert.deepEqual(b.state.texts, ['Upper'])
})
test('stack layout targets text only, validates spacing and keeps later edits independent', async () => {
  const a = setup()
  await a.applyEdits([
    create('Pine', 120, 330),
    create('Oak', 150, 530),
    create('Fir', 150, 660),
    { kind: 'create', object: 'circle' },
  ])
  const stack = { kind: 'layout', operation: 'stack', direction: 'column', targets: ['all'] }
  const original = a.state
  await assert.rejects(a.applyEdits([stack]), /text blocks/)
  await assert.rejects(a.applyEdits([{ ...stack, targets: ['text'], gap: 650 }]), /smaller gap/)
  assert.equal(a.state, original)
  await a.applyEdits([{ ...stack, targets: ['t3', 't1'], gap: 12 }])
  const ids = ['t3', 't1']
  assert.deepEqual(a.state.stacks[0].ids, ids)
  await a.applyEdits([edit('replace', ['t1'], { text: 'Longer name' })])
  await a.applyEdits([{ kind: 'layout', operation: 'stack', gap: 40 }])
  assert.equal(a.state.stacks[0].gap, 40)
  assert.deepEqual(a.state.stacks[0].ids, ids)
  assert.equal(a.state.stickers, original.stickers)
  await a.applyEdits([{ kind: 'layout', operation: 'unstack' }])
  assert.equal(a.state.stacks.length, 0)
  assert.deepEqual(a.state.texts, ['Longer name', 'Oak', 'Fir'])
})

test('moving a mixed composition keeps whole stacks intact and moving one child releases it', async () => {
  const a = setup()
  await a.applyEdits([create('One', 200, 100), create('Two', 300, 200), create('Three', 420, 630)])
  await a.applyEdits([{ kind: 'layout', operation: 'stack', targets: ['t1', 't2'], gap: 30 }])
  await a.applyEdits([{ kind: 'layout', operation: 'move', targets: ['all'], dx: 10, dy: 20 }])
  const [stack] = a.state.stacks
  assert.equal(stack.x, 210)
  assert.equal(stack.y, 120)
  assert.equal(stack.gap, 30)
  assert.equal(a.state.styles[2].dx, 10)
  await a.applyEdits([{ kind: 'layout', operation: 'move', targets: ['t1'], dx: 15 }])
  assert.equal(a.state.stacks.length, 0)
})

function spoken(transcript, edits, scene = {}, extra = {}) {
  const r = response([])
  r.output[0].arguments = JSON.stringify({ transcript, edits, ...extra })
  return interpret(r, scene)?.edits
}

test('speech has no question field and the published actions require targets', async () => {
  await realtimeCall(sdp, 'key', async (url, { body }) => {
    const session = JSON.parse(body.get('session'))
    const fields = session.tools[0].parameters.properties
    assert.equal(fields.question, undefined)
    assert.equal(session.audio.input.turn_detection.type, 'semantic_vad')
    assert.equal(session.audio.input.turn_detection.eagerness, 'high')
    assert.equal(session.audio.input.turn_detection.create_response, false)
    assert.equal(session.audio.input.noise_reduction.type, 'far_field')
    for (const s of fields.edits.items.anyOf)
      if (!['create', 'undo'].includes(s.properties.kind.enum[0]))
        assert.ok(s.required.includes('targets'))
    return new Response('answer')
  })
  assert.deepEqual(spoken('Maybe', [], {}, { question: 'How much?' }), [])
  assert.equal(spoken('Move up', [{ kind: 'layout', operation: 'move', dy: -32 }]), undefined)
})

test('manual selection, conversation, recent creation and drawing stay independent', async () => {
  const app = setup('questions')
  await app.applyEdits([create('North', 50, 52), create('West', 490, 520)])
  app.choose(['t1'])
  const move = [{ kind: 'layout', targets: ['t2'], operation: 'move', dx: 16 }]
  await app.applyEdits(move)
  app.remember('Move West right', move, 'Applied')
  loop(app)
  const s = await app.scene(app.capture())
  assert.deepEqual(s.picked, ['t1'])
  assert.deepEqual(s.lastCreated, ['t1', 't2'])
  assert.deepEqual(s.lastEdited, ['t2'])
  assert.deepEqual(s.conversationFocus, ['t2'])
  assert.equal(s.lastDrawn, s.loopCenters[0].id)
  const color = spoken(
    'Color my selection red',
    [{ kind: 'style', color: 'red', targets: ['selection'] }],
    s,
  )
  await app.applyEdits(color)
  assert.deepEqual(
    app.state.styles.map((x) => x.color),
    ['red', undefined],
  )
  assert.equal(
    spoken(
      'Move the selection',
      [{ kind: 'layout', operation: 'move', dx: 16, targets: ['selection'] }],
      { picked: [] },
    ),
    undefined,
  )
})

test('a missing target cannot repeat a stale text selection after discussing shapes', async () => {
  const a = setup()
  loop(a)
  await a.applyEdits([{ kind: 'convert', object: 'sticker', targets: ['loops'] }])
  await a.applyEdits([create('Jasmine', 114, 208)])
  a.choose(['t1'])
  const old = { kind: 'repeat', region: 'anywhere', count: 12 }
  assert.equal(spoken('Twelve more', [old], await a.scene(a.capture())), undefined)
  a.remember('Can we add more stickers?', [], 'No edits')
  const scene = await a.scene(a.capture())
  assert.deepEqual(scene.conversationFocus, ['stickers'])
  for (const bad of [old, { ...old, targets: ['t1'] }]) {
    const edits = spoken('Twelve more', [bad], scene)
    await a.applyEdits(edits)
    assert.equal(a.state.stickers.length, 13)
    assert.deepEqual(a.state.texts, ['Jasmine'])
    await a.applyEdits([{ kind: 'undo' }])
  }
  assert.equal(
    spoken('Add some more stickers', [{ ...old, targets: ['stickers'] }], scene)[0].count,
    28,
  )
  const explicit = spoken(
    'Duplicate Jasmine',
    [{ kind: 'repeat', targets: ['t1'], count: 1 }],
    scene,
  )
  await a.applyEdits(explicit)
  assert.deepEqual(a.state.texts, ['Jasmine', 'Jasmine'])
})

test('a targeted shape, its class and everything have different scopes', async () => {
  const a = setup()
  loop(a)
  loop(a, 670)
  const initial = await a.scene(a.capture())
  const [first, second] = initial.loopCenters
  await a.applyEdits([{ kind: 'convert', object: 'circle', targets: [first.id] }])
  assert.equal((await a.scene(a.capture())).loopCenters[0].id, second.id)
  await a.applyEdits([{ kind: 'convert', object: 'sticker', targets: [second.id] }])
  const single = { kind: 'style', targets: [first.id], size: 40 }
  await a.applyEdits([single])
  assert.deepEqual(
    a.state.stickers.map((d) => d.d),
    [40, 86],
  )
  await a.applyEdits([create('River', 123, 78)])
  await a.applyEdits([{ kind: 'repeat', targets: ['stickers'], count: 3 }])
  const s = await a.scene(a.capture())
  const broad = [{ kind: 'style', targets: ['all'], color: 'red' }]
  await a.applyEdits(spoken('Make all the stickers red', broad, s))
  assert.equal(a.state.styles[0].color, undefined)
  assert.equal(a.state.stickers[0].ink, 0)
  assert.ok(a.state.stickers.slice(1).every((d) => d.ink === 3))
  await a.applyEdits(spoken('Make everything red', broad, s))
  assert.equal(a.state.styles[0].color, 'red')
  assert.equal(a.state.stickers[0].ink, 3)
})

test('name an unrecognized mark to convert or delete it without touching later writing', async () => {
  const a = setup()
  stroke(a, 340, 870, 56, 106)
  const turn = a.capture()
  const s = await a.scene(turn)
  assert.equal(s.loops, 0)
  const targets = [s.ink[0].id]
  stroke(a, 500, 100, 200, 60)
  await a.applyEdits([{ kind: 'convert', object: 'sticker', targets }], turn)
  assert.equal(a.state.lines.length, 1)
  assert.equal(a.state.stickers[0].x, 368)
  assert.equal(a.state.stickers[0].y, 923)
  await a.applyEdits([{ kind: 'undo' }])
  await a.applyEdits([{ kind: 'delete', targets }])
  assert.equal(a.state.lines.length, 1)
  assert.deepEqual(a.state.lines[0][0], [500, 100])
  await a.applyEdits([{ kind: 'undo' }])
  assert.equal(a.state.lines.length, 2)
})

test('a narrow ellipse with a retraced join works while a letter beside a stem stays ink', async () => {
  const a = setup()
  const oval = (x, y) => {
    a.start(1, x + 23, y)
    for (let n = 1; n <= 37; n++) {
      const angle = (n * 2 * Math.PI) / 32
      a.move(1, x + 23 * Math.cos(angle), y + 53 * Math.sin(angle))
    }
    a.end(1)
  }
  oval(300, 650)
  oval(700, 325)
  stroke(a, 732, 271, 5, 106, Date.now())
  const s = await a.scene(a.capture())
  assert.equal(s.loops, 1)
  assert.equal(s.loopCenters[0].x, 300)
  assert.equal(s.ink[0].strokes, 2)
  await a.applyEdits([{ kind: 'convert', object: 'circle', targets: ['loops'] }])
  assert.equal(a.state.lines.length, 2)
})

test('typesetting a font request with ink ignores a stale shape focus', () => {
  const s = { ink: [{ id: 'i9' }], lastEdited: ['b1'] }
  const edits = spoken('Use Georgia', [{ kind: 'style', targets: ['b1'], font: 'Georgia' }], s)
  assert.deepEqual(edits, [{ kind: 'typeset', targets: ['ink'], font: 'Georgia' }])
  assert.deepEqual(
    spoken('I am drawing circles', [{ kind: 'repeat', targets: ['stickers'], count: 12 }], s),
    [],
  )
})

test('both Realtime variants for lining up boxes keep paragraph alignment separate', async () => {
  const a = setup()
  await a.applyEdits([create('East', 90, 120), create('West', 490, 330)])
  const scene = await a.scene(a.capture())
  const targets = ['text']
  const style = { kind: 'style', targets, align: 'left' }
  for (const variant of [
    style,
    { kind: 'layout', operation: 'align', axis: 'x', align: 'left', targets },
  ]) {
    const [edit] = spoken('Align all the text on the left', [variant], scene)
    assert.equal(edit.kind, 'layout')
    assert.equal(edit.edge, 'left')
    await a.applyEdits([edit])
    assert.deepEqual(
      a.state.positions.map((b, i) => b.x + a.state.styles[i].dx),
      [90, 90],
    )
  }
  assert.deepEqual(spoken('Left align the paragraphs', [style], scene), [style])
})
test('narrow requests stay narrow even when they include all', () => {
  const remove = { kind: 'delete', targets: ['b2'] }
  assert.deepEqual(spoken('Remove all the red stickers', [remove]), [remove])
  assert.equal(spoken('Remove all the red stickers', [{ ...remove, targets: ['all'] }]), undefined)
  assert.deepEqual(
    spoken(
      'Make all the stickers blue',
      [{ kind: 'style', color: 'blue', targets: ['selection'] }],
      { picked: ['t1'] },
    ),
    [{ kind: 'style', color: 'blue', targets: ['stickers'] }],
  )
})

test('a follow-up still refers to both blocks when a turn used two style actions', async () => {
  const a = setup()
  await a.applyEdits([create('North', 50, 52), create('West', 490, 520), create('East', 700, 750)])
  const style = ['t2', 't3'].map((id) => ({ kind: 'style', targets: [id], size: 80 }))
  await a.applyEdits(style)
  a.remember('Make the bottom two larger', style, 'Applied')
  const scene = await a.scene(a.capture())
  const move = spoken(
    'Move them down',
    [{ kind: 'layout', operation: 'move', dy: 32, targets: ['conversationFocus'] }],
    scene,
  )
  await a.applyEdits(move)
  assert.deepEqual(
    a.state.styles.map((s) => s.dy),
    [undefined, 32, 32],
  )
})

function callTool(name, args) {
  return {
    status: 'completed',
    output: [{ type: 'function_call', name, call_id: 'voice', arguments: JSON.stringify(args) }],
  }
}

test('wait never edits or replays the last command, even with an undo transcript', () => {
  const wait = interpret(callTool('wait', { transcript: 'Undo that.' }))
  assert.equal(wait.wait, true)
  assert.deepEqual(wait.edits, [])
  const undo = callTool('edit_canvas', { edits: [{ kind: 'undo' }] })
  assert.equal(interpret(undo), undefined)
  assert.deepEqual(interpret(undo, {}, 'Never mind.').edits, [])
  assert.deepEqual(interpret(undo, {}, 'Undo that.').edits, [{ kind: 'undo' }])
  for (const transcript of [
    'We probably need a title',
    'Need a title.',
    'What if we added this?',
    'I said I could change it.',
  ]) {
    assert.deepEqual(
      interpret(callTool('edit_canvas', { transcript, edits: [create('Title', 81, 301)] })).edits,
      [],
    )
  }
})

test('direct requests can be repeated without enabling quoted commands', async () => {
  const edit = { kind: 'convert', targets: ['loops'], object: 'circle' }
  const app = setup()
  loop(app)
  const s = await app.scene(app.capture())
  assert.equal(s.activity.newerThanEdit, true)
  assert.equal(s.activity.group, 'loops')
  const repeat = interpret(
    callTool('edit_canvas', {
      transcript: 'I said, uh, can we make these circles?',
      edits: [edit],
    }),
    s,
  )
  await app.applyEdits(repeat.edits)
  assert.equal(app.state.stickers.length, 1)
  assert.deepEqual(spoken('I said “make circles” yesterday.', [edit], s), [])
  assert.deepEqual(spoken('I said, can we make these circles? Actually never mind.', [edit], s), [])
})

test('wire context preserves style properties without sending previous utterances or stale undo text', async () => {
  const a = setup()
  await a.applyEdits([create('Oak', 90, 104)])
  const actions = [{ kind: 'style', targets: ['t1'], scale: 0.85 }]
  await a.applyEdits(actions)
  a.remember('A little bit smaller please', actions, 'Applied')
  const get = async () =>
    JSON.parse(
      requestFor(
        'sample',
        voiceScene(await a.scene(a.capture())),
      ).response.input[0].content[0].text.slice('Page data only: '.length),
    )
  const s = await get()
  assert.equal(s.recent[0].edits[0].property, 'size')
  assert.equal(s.recent[0].edits[0].scale, 0.85)
  assert.equal(s.recent[0].request, undefined)
  await a.applyEdits([{ kind: 'undo' }])
  a.remember('Undo that', [], 'Undone')
  assert.deepEqual((await get()).recent, [])
})

test('match takes one property from the measured reference and leaves content and other styles intact', async () => {
  const a = setup()
  await a.applyEdits([create('Orchid', 188, 405), create('Copper', 709, 202)])
  const match = { kind: 'match', property: 'size', reference: 't2', targets: ['t1'] }
  const boxes = [
    { x: 188, y: 405, size: 40, width: 140, height: 60 },
    { x: 709, y: 202, size: 65.5, width: 310, height: 83 },
  ]
  await a.applyEdits([match], a.capture(), boxes)
  assert.equal(a.state.styles[0].size, 65.5)
  assert.deepEqual(a.state.texts, ['Orchid', 'Copper'])
  assert.equal(
    spoken('Match it to Copper', [
      { kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Copper' },
    ]),
    undefined,
  )
  await a.applyEdits([{ kind: 'undo' }])
  assert.equal(a.state.styles[0].size, 40)
  await assert.rejects(a.applyEdits([{ ...match, reference: 't500' }]))
  await a.applyEdits([{ kind: 'create', object: 'circle', color: 'blue', x: 400, y: 400 }])
  await a.applyEdits([{ ...match, property: 'color', reference: 'originals' }])
  assert.equal(a.state.styles[0].color, 'blue')
})

test('canvas placement keeps the perpendicular position and can move a stack intact', async () => {
  const a = setup()
  await a.applyEdits([create('Spring', 145, 480), create('Fall', 672, 812)])
  const top = { kind: 'layout', operation: 'place', edge: 'top', targets: ['t1'] }
  await a.applyEdits([top])
  assert.equal(a.state.styles[0].dy, -480)
  assert.equal(a.state.styles[0].dx, 0)
  await a.applyEdits([{ kind: 'undo' }])
  await a.applyEdits([
    { kind: 'layout', operation: 'stack', targets: ['text'], direction: 'column', gap: 28 },
  ])
  const prior = a.state.stacks[0]
  await a.applyEdits([{ ...top, reference: 'slide', targets: ['text'] }])
  assert.equal(a.state.stacks[0].y, 0)
  assert.equal(a.state.stacks[0].x, prior.x)
  assert.equal(a.state.stacks[0].gap, 28)
})

test('only a single isolated stray mark resolves to the broad ink alias', () => {
  const action = { kind: 'delete', targets: ['ink'] }
  const phrase = 'Remove that extra mark'
  assert.deepEqual(spoken(phrase, [action], { ink: [{ id: 'i8', strokes: 1 }] }), [
    { kind: 'delete', targets: ['i8'] },
  ])
  assert.equal(spoken(phrase, [action], { ink: [{ id: 'i8', strokes: 11 }] }), undefined)
})

test('ink drawn after a queued request takes priority and old ink cannot redirect a font edit', async () => {
  const a = setup()
  const turn = a.capture()
  stroke(a, 500, 610, 100, 40)
  await a.applyEdits([create('Welcome', 80, 101)], turn)
  const fresh = await a.scene(a.capture())
  assert.equal(fresh.activity.newerThanEdit, true)
  await a.applyEdits([{ kind: 'style', targets: ['t1'], color: 'red' }])
  const old = await a.scene(a.capture())
  assert.equal(old.activity.newerThanEdit, false)
  const font = { kind: 'style', targets: ['t1'], font: 'Georgia' }
  assert.deepEqual(spoken('Try Georgia', [font], old), [font])
})

test('a repeated subject may supply a missing shape target but not an entire slide', () => {
  const edit = { kind: 'repeat', targets: ['all'], count: 12 }
  assert.deepEqual(spoken('Add twelve more', [edit], { conversationFocus: ['stickers'] }), [
    { ...edit, targets: ['stickers'] },
  ])
  assert.equal(spoken('Add twelve more', [edit], { conversationFocus: ['t7'] }), undefined)
})

test('new sketch lines share type and retain intentional blank space across conversions', async () => {
  for (const method of ['manual', 'voice']) {
    const a = setup('questions')
    const convert = () =>
      method === 'manual' ? a.commit() : a.applyEdits([{ kind: 'typeset', targets: ['ink'] }])
    stroke(a, 92, 110, 1180, 131)
    stroke(a, 176, 647, 726, 68)
    await convert()
    stroke(a, 207, 755, 196, 72)
    await convert()
    const { styles, stacks } = a.state
    assert.deepEqual(
      styles.map((s) => [s.anchorX, s.size]),
      [
        [120, 72],
        [120, 72],
        [120, 72],
      ],
    )
    assert.deepEqual(
      stacks.map((s) => [s.ids, s.gap, s.align]),
      [[['t2', 't3'], 16, 'start']],
    )
    assert.ok(stacks[0].y > 600)
    a.undo()
    assert.equal(a.state.stacks.length, 0)
    assert.equal(a.state.lines.length, 1)
  }
})

test('short labels stay separate from paragraphs and columns remain independent', async () => {
  const a = setup()
  for (const x of [124, 940]) {
    stroke(a, x, 450, 625, 80)
    stroke(a, x + 24, 565, 150, 75)
  }
  await a.applyEdits([{ kind: 'typeset' }])
  assert.equal(a.state.texts.length, 4)
  assert.deepEqual(
    a.state.stacks.map((s) => s.x),
    [120, 940],
  )
  await a.applyEdits([{ kind: 'layout', operation: 'stack', targets: ['t1', 't2'], gap: 42 }])
  stroke(a, 140, 673, 110, 40)
  await a.commit()
  assert.equal(a.state.stacks.find((s) => s.x === 120)?.gap, 42)
})

test('an explicit class overrides stale batch focus and a broad text font skips shapes', async () => {
  const a = setup()
  loop(a)
  await a.applyEdits([
    { kind: 'convert', targets: ['loops'], object: 'sticker' },
    create('Balance', 450, 110),
  ])
  const run = async (text, action) => {
    const scene = await a.scene(a.capture())
    const call = interpret(callTool('edit_canvas', { transcript: text, edits: [action] }), scene)
    await a.applyEdits(call.edits)
  }
  await run('Can we make the text Arial?', { kind: 'style', targets: ['all'], font: 'ABC Areal' })
  assert.equal(a.state.styles[0].font, 'ABC Areal')
  await run('Can we add, like, way more stickers?', {
    kind: 'repeat',
    targets: ['stickers'],
    count: 120,
  })
  assert.equal(a.state.stickers.length, 29)
  const batch = a.state.stickers.at(-1).batch
  await run('Make all the stickers blue', { kind: 'style', targets: [batch], color: 'blue' })
  assert.ok(a.state.stickers.every((d) => d.ink === 1))
  await run('Make all the stickers in this batch red', {
    kind: 'style',
    targets: [batch],
    color: 'red',
  })
  assert.equal(a.state.stickers[0].ink, 1)
  assert.equal(a.state.stickers.at(-1).ink, 3)
})

test('correction follow-ups see the changed span without including prior speech', async () => {
  const a = setup()
  await a.applyEdits([create('Anna + tina', 70, 120)])
  const edits = [{ kind: 'edit_text', operation: 'replace', targets: ['t1'], text: 'Anna + lina' }]
  await a.applyEdits(edits)
  a.remember('replace the first letter of the last word', edits, 'Applied')
  const scene = voiceScene(await a.scene(a.capture()))
  assert.deepEqual(scene.recent[0].edits[0].changed, { start: 7, inserted: 'l' })
  assert.equal(scene.recent[0].request, undefined)
  assert.ok(voiceScene({ texts: [{ text: 'Project\nIDEP' }] }).vocabulary.IDEP)
})
