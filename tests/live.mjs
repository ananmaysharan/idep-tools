import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { command, cues } from '../live/ui/cues.mjs'
import { penStream } from '../live/ui/pen.mjs'
import { writing } from '../live/ui/writing.mjs'

test('spoken commands and ordinary remarks', () => {
  assert.equal(command('Can we use Helvetica?'), 'Helvetica')
  assert.equal(command('ABC Aerial'), 'ABC Areal')
  assert.equal(command('Actually, use the full form of that.'), 'expand')
  assert.equal(command('Let me start writing.'), undefined)
})

function setup(read) {
  return writing({ update() {}, paint() {}, read })
}
test('Neo contact sentinel, orphan moves, page changes, and line history', () => {
  const app = setup()
  app.setMode('guided')
  const { dot } = penStream(app)
  dot({ dotType: 1, x: 3, y: 3 })
  dot({ dotType: 0, x: -1, y: -1 })
  assert.equal(app.state.lines.length, 0)
  dot({ dotType: 1, x: 4, y: 5, page: 1 })
  dot({ dotType: 1, x: 5, y: 6, page: 1 })
  dot({ dotType: 1, x: 1, y: 1, page: 2 })
  assert.deepEqual(app.state.lines, [
    [
      [4, 5],
      [5, 6],
    ],
  ])
  assert.equal(app.drawing, false)
  app.commit()
  app.undo()
  assert.equal(app.state.texts.length, 0)
  assert.equal(app.state.lines.length, 1)
  app.undo()
  assert.equal(app.state.lines.length, 0)
  for (let i = 0; i < 3; i++) {
    dot({ DotType: 0, x: 20, y: 30 })
    app.commit()
    assert.equal(app.state.texts.length, i)
    dot({ DotType: 2 })
    app.commit()
  }
  app.expand()
  app.font('Georgia')
  app.reset()
  app.undo()
  assert.equal(app.state.texts.length, 3)
  assert.equal(app.state.font, 'Georgia')
  assert.equal(app.state.texts[2], 'Independent Design Engineering Project')
})

test('a late result cannot overwrite the next stroke or a reset', async () => {
  let resolve
  const app = setup(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  app.start(1, 1, 1)
  app.end(1)
  app.font('Georgia')
  app.start(1, 2, 2)
  resolve({ text: cues[0].prompt })
  await wait(160)
  assert.equal(app.state.texts.length, 0)
  app.end(1)
  app.font('Georgia')
  app.reset()
  resolve({ text: cues[0].prompt })
  await wait(160)
  assert.equal(app.state.texts.length, 0)
  assert.deepEqual(app.state.lines, [])
})

test('free writing renders the OCR result using the font selected while reading', async () => {
  let resolve
  const app = setup(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  app.start(1, 2, 3)
  app.end(1)
  app.font('Helvetica')
  resolve({ text: 'Hi', engine: 'paddleocr' })
  await wait(160)
  assert.deepEqual(app.state.texts, ['Hi'])
  assert.equal(app.state.font, 'Helvetica')
  assert.equal(app.state.lines.length, 0)
  app.edit(0, 'Hello')
  app.font('Georgia')
  assert.deepEqual(app.state.texts, ['Hello'])
  app.undo()
  assert.equal(app.state.font, 'Helvetica')
  app.undo()
  assert.deepEqual(app.state.texts, ['Hi'])
})
test('manual free writing reads the actual words and handles more than three lines', async () => {
  const results = ['Hi', 'A sentence', 'IDEP', 'More words', '']
  const app = setup(async () => ({ text: results.shift() }))
  for (let i = 0; i < 5; i++) {
    app.start(1, 2, 3)
    app.end(1)
    app.commit()
    await wait(15)
  }
  assert.deepEqual(app.state.texts, ['Hi', 'A sentence', 'IDEP', 'More words'])
  assert.equal(app.state.lines.length, 1)
  app.commit('Hand correction')
  app.expand()
  assert.deepEqual(app.state.texts, [
    'Hi',
    'A sentence',
    'Independent Design Engineering Project',
    'More words',
    'Hand correction',
  ])
})

import { circle, paperMap, scatter } from '../live/ui/stickers.mjs'

function loop(x, y, r, n = 40) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n
    return [x + r * Math.cos(a) * (1 + 0.04 * Math.sin(a * 3)), y + r * Math.sin(a)]
  })
}
function draw(app, line, id = 1) {
  app.start(id, ...line[0], 1)
  for (const p of line.slice(1)) app.move(id, ...p)
  app.end(id)
}
test('closed loops become stickers at the ink center, arcs and boxes stay ink', () => {
  const dot = circle(loop(360, 200, 46))
  assert.ok(Math.abs(dot.x - 360) < 1 && Math.abs(dot.y - 200) < 1)
  assert.equal(circle(loop(360, 200, 46).slice(0, 26)), null)
  assert.equal(circle(loop(50, 50, 13)), null)
  assert.equal(
    circle([
      [0, 0],
      [45, 0],
      [90, 0],
      [90, 45],
      [90, 90],
      [45, 90],
      [0, 90],
      [0, 45],
      [0, 0],
    ]),
    null,
  )
  const map = paperMap(28, 40)
  const paper = circle(loop(25, 40, 3), map)
  assert.ok(Math.abs(paper.x - (map.tx + 25 * map.scale)) < 1)
  assert.ok(Math.abs(paper.y - (map.ty + 40 * map.scale)) < 1)
})

test('quick circles, add more, undo and reset work in one take', async () => {
  const app = setup()
  draw(app, loop(500, 400, 50))
  draw(app, loop(405, 400, 36))
  await wait(600)
  assert.equal(app.state.stickers.length, 0)
  assert.equal(app.state.lines.length, 2)
  app.makeStickers()
  assert.equal(app.state.stickers.length, 2)
  assert.equal(app.state.lines.length, 0)
  const originals = app.state.stickers
  assert.equal(command('Oh, add a bunch more.'), 'more')
  assert.equal(command('add a few more circles'), 'more')
  assert.notEqual(command('no more circles'), 'more')
  assert.ok(app.more())
  assert.ok(app.state.stickers.length > 20)
  assert.ok(app.state.stickers.every((dot) => dot.d === 86))
  assert.deepEqual(app.state.stickers.slice(0, 2), originals)
  app.undo()
  assert.equal(app.state.stickers, originals)
  app.undo()
  assert.equal(app.state.stickers.length, 0)
  assert.equal(app.state.lines.length, 2)
  app.makeStickers()
  app.reset()
  assert.equal(app.state.stickers.length, 0)
  app.undo()
  assert.equal(app.state.stickers.length, 2)
})

test('sketch keeps writing and an adjacent O until asked to typeset', async () => {
  const app = setup(async () => ({ text: 'On' }))
  app.setMode('sketch')
  draw(app, loop(210, 310, 33))
  draw(app, [
    [250, 350],
    [250, 300],
    [260, 310],
    [270, 350],
  ])
  await wait(750)
  assert.equal(app.state.stickers.length, 0)
  assert.equal(app.state.lines.length, 2)
  app.font('Helvetica')
  await wait(30)
  assert.deepEqual(app.state.texts, ['On'])
  assert.equal(app.state.font, 'Helvetica')
})
test('scatter stays in the slide, clears the text and leaves hand-placed marks alone', () => {
  const original = { x: 100, y: 100, d: 86 }
  const batch = scatter([original], [{ x: 150, y: 800, width: 1500, height: 120 }])
  assert.ok(batch.length > 20)
  for (const { x, y, d } of batch) {
    assert.ok(x >= d / 2 && x <= 1920 - d / 2 && y >= d / 2 && y <= 1080 - d / 2)
    assert.ok(x < 150 - d / 2 || x > 1650 + d / 2 || y < 800 - d / 2 || y > 920 + d / 2)
    assert.ok(Math.hypot(x - 100, y - 100) > 65)
  }
  assert.deepEqual(original, { x: 100, y: 100, d: 86 })
})

test('the voice gesture converts only existing loops, separately from adding more', () => {
  for (const words of [
    "Let's make these into circles like our stickers.",
    'Turn those into stickers',
    'Make these stickers',
    'Convert them to dots',
    'make these into circles',
  ])
    assert.equal(command(words), 'stickers')
  assert.equal(command("Don't make these stickers."), undefined)
  assert.equal(command('Make a bunch more stickers.'), 'more')
})

for (const order of ['ink first', 'circles first'])
  test('independent selective conversions: ' + order, async () => {
    const reads = []
    const app = setup(async (lines) => {
      reads.push(lines)
      return { text: 'Hi' }
    })
    app.setMode('sketch')
    draw(app, loop(100, 400, 44))
    draw(app, [
      [190, 35],
      [190, 88],
      [200, 70],
    ])
    draw(app, loop(410, 100, 50))
    draw(app, loop(950, 450, 70))
    await wait(750)
    assert.equal(reads.length, 0)
    assert.equal(app.state.stickers.length, 0)
    assert.equal(app.state.texts.length, 0)
    if (order === 'ink first') {
      await app.font('Helvetica')
      assert.equal(app.state.stickers.length, 0)
      app.makeStickers()
    } else {
      app.makeStickers()
      assert.equal(app.state.stickers.length, 3)
      assert.equal(app.state.texts.length, 0)
      await app.font('Helvetica')
    }
    assert.deepEqual(reads, [
      [
        [
          [190, 35],
          [190, 88],
          [200, 70],
        ],
      ],
    ])
    assert.equal(app.state.stickers.length, 3)
    assert.deepEqual(app.state.texts, ['Hi'])
    assert.equal(app.state.lines.length + app.state.drawings.length, 0)
    app.makeStickers()
    assert.equal(app.state.stickers.length, 3)
  })

test('no mode typesets a line on pause, and a pen-down command waits for lift', async () => {
  for (const mode of ['sketch', 'free', 'guided']) {
    let calls = 0
    const app = setup(async () => {
      calls++
      return { text: cues[0].prompt }
    })
    app.setMode(mode)
    draw(app, [
      [0, 0],
      [10, 22],
      [20, 14],
    ])
    await wait(710)
    assert.equal(calls, 0)
    assert.equal(app.state.texts.length, 0)
    app.start(1, 16, 7)
    app.font('ABC Areal')
    assert.equal(calls, 0)
    app.end(1)
    await wait(10)
    assert.equal(calls, 1)
    assert.deepEqual(app.state.texts, [cues[0].prompt])
  }
})
// Approximate traces of the eight loops in the notebook photo, including
// small open joins, pen overlap and the tall, leaning ovals.
const contours = [
  [
    [345, 128],
    [341, 123],
    [335, 123],
    [328, 127],
    [323, 135],
    [323, 144],
    [328, 154],
    [337, 161],
    [347, 163],
    [355, 161],
    [363, 154],
    [366, 145],
    [364, 136],
    [359, 129],
    [351, 123],
    [345, 122],
    [345, 127],
  ],
  [
    [462, 116],
    [455, 118],
    [447, 127],
    [443, 136],
    [444, 145],
    [447, 150],
    [455, 152],
    [463, 150],
    [470, 144],
    [475, 135],
    [476, 129],
    [473, 125],
    [467, 122],
    [456, 119],
  ],
  [
    [225, 265],
    [219, 266],
    [213, 272],
    [212, 280],
    [214, 287],
    [219, 291],
    [225, 291],
    [231, 285],
    [233, 276],
    [231, 270],
    [228, 268],
    [223, 271],
  ],
  [
    [329, 292],
    [323, 290],
    [318, 294],
    [315, 301],
    [315, 309],
    [319, 315],
    [325, 318],
    [334, 318],
    [341, 315],
    [344, 309],
    [343, 302],
    [339, 297],
    [330, 292],
    [322, 290],
  ],
  [
    [431, 300],
    [426, 304],
    [423, 313],
    [424, 325],
    [429, 334],
    [437, 338],
    [443, 338],
    [449, 332],
    [450, 323],
    [446, 316],
    [439, 312],
    [429, 309],
  ],
  [
    [619, 269],
    [611, 271],
    [605, 277],
    [602, 286],
    [603, 295],
    [608, 304],
    [618, 310],
    [627, 310],
    [635, 304],
    [640, 294],
    [640, 280],
    [636, 271],
    [627, 266],
    [617, 265],
    [607, 267],
  ],
  [
    [749, 249],
    [740, 250],
    [734, 256],
    [732, 266],
    [733, 277],
    [738, 285],
    [747, 292],
    [758, 297],
    [765, 297],
    [770, 292],
    [772, 284],
    [769, 272],
    [764, 262],
    [756, 252],
    [748, 249],
  ],
  [
    [632, 408],
    [625, 405],
    [615, 408],
    [606, 415],
    [601, 427],
    [599, 444],
    [601, 460],
    [607, 471],
    [619, 479],
    [631, 481],
    [644, 477],
    [654, 468],
    [660, 456],
    [659, 444],
    [653, 429],
    [645, 417],
    [636, 410],
    [626, 407],
  ],
]

test('the eight notebook loops stay out of OCR and convert in place', async () => {
  for (const density of [12, 15, 18]) {
    const reads = []
    const app = setup(async (lines) => {
      reads.push(lines.length)
      return { text: 'writing' }
    })
    app.setMode('sketch')
    const pen = (line) => line.map(([x, y]) => [6 + x / density, 6 + y / density])
    const ink = (line) => draw(app, pen(line), 'pen')
    ink([
      [201, 105],
      [203, 137],
    ])
    ink([
      [216, 105],
      [218, 136],
    ])
    ink([
      [201, 121],
      [218, 120],
    ])
    ink([
      [228, 114],
      [228, 128],
      [236, 131],
    ])
    ink([
      [234, 101],
      [235, 99],
    ])
    for (const line of contours) ink(line)
    ink([
      [205, 409],
      [211, 386],
      [225, 409],
      [327, 409],
    ])
    ink([
      [363, 395],
      [379, 395],
    ])
    ink([
      [370, 386],
      [374, 406],
    ])
    ink([
      [416, 408],
      [416, 384],
      [434, 406],
      [434, 383],
      [504, 405],
    ])
    ink([
      [217, 432],
      [221, 460],
    ])
    await app.font('Helvetica')
    assert.deepEqual(reads, [5, 4, 1])
    assert.equal(app.state.lines.length, 8)
    app.makeStickers()
    assert.equal(app.state.stickers.length, 8)
    const { scale, tx, ty } = app.state.paper
    for (const [i, dot] of app.state.stickers.entries()) {
      const [x, y] = [
        [344, 142],
        [459, 135],
        [222, 278],
        [330, 304],
        [436, 320],
        [621, 288],
        [752, 273],
        [629, 443],
      ][i]
      assert.ok(Math.abs(dot.x - (tx + (6 + x / density) * scale)) < 6)
      assert.ok(Math.abs(dot.y - (ty + (6 + y / density) * scale)) < 6)
    }
  }
})

import { frameFrom } from '../live/ui/frame.mjs'
import { recordPen } from '../live/ui/recording.mjs'

const outline = [
  [7, 11],
  [55, 11],
  [55, 38],
  [7, 38],
  [7, 11],
]
test('an optional first rectangle sets the axes, ignores pen lifts and survives conversion', async () => {
  const rotate = ([x, y]) => [
    10 + x * Math.cos(0.14) - y * Math.sin(0.14),
    y * Math.cos(0.14) + x * Math.sin(0.14),
  ]
  for (const lines of [[outline], outline.slice(1).map((point, i) => [outline[i], point])]) {
    const app = setup(async () => ({ text: 'Hi' }))
    app.setMode('sketch')
    for (const line of lines) draw(app, line.map(rotate), 'pen')
    assert.ok(app.state.frame)
    assert.equal(app.state.lines.length, 0)
    draw(app, loop(31, 24.5, 1).map(rotate), 'pen')
    draw(
      app,
      [
        [10, 14],
        [10, 17],
      ].map(rotate),
      'pen',
    )
    app.makeStickers()
    const [dot] = app.state.stickers
    assert.ok(Math.abs(dot.x - 960) < 2 && Math.abs(dot.y - 540) < 2)
    await app.font('Georgia')
    assert.ok(Math.abs(app.state.positions[0].x - 120) < 4)
    assert.ok(Math.abs(app.state.positions[0].y - 120) < 4)
    app.reset()
    assert.equal(app.state.frame, null)
    app.undo()
    assert.ok(app.state.frame)
  }
  assert.equal(frameFrom([outline.slice(0, -1)]), null)
  assert.equal(frameFrom([loop(30, 30, 12).map(([x, y]) => [x * 1.7, y])]), null)
  assert.ok(
    frameFrom([
      [
        [7, 11],
        [18, 11.2],
        [40, 10.5],
        [55, 11.4],
        [54, 26],
        [55, 37.5],
        [25, 38],
        [7, 37.7],
        [7.5, 12.5],
      ],
    ]),
  )
})

test('recorded filtered dots replay with their calibration and undo as one operation', () => {
  const app = setup()
  app.setMode('sketch')
  draw(app, outline, 'pen')
  const rec = recordPen(app.state)
  const stream = penStream(app)
  const send = (d) => {
    rec.sample(d, true)
    rec.sample(d)
    stream.dot(d)
  }
  send({ dotType: 0, x: -1, y: -1 })
  for (const [x, y] of loop(32, 28, 1)) send({ dotType: 1, x, y, f: 100, pageInfo: { page: 1 } })
  send({ dotType: 2 })
  const snapshot = JSON.parse(JSON.stringify(rec.take))
  assert.equal(snapshot.raw[1].f, 100)
  app.makeStickers()
  const original = app.state
  app.replay(snapshot)
  assert.equal(app.state.lines.length, 1)
  assert.ok(app.state.frame)
  app.makeStickers()
  assert.equal(original.stickers[0].x, app.state.stickers[0].x)
  app.undo()
  app.undo()
  assert.equal(app.state, original)
  assert.throws(() => app.replay({}))
  assert.equal(app.state, original)
})

test('writing outside a frame cannot disturb the slide or become stray text', async () => {
  const app = setup(async () => ({ text: 'ink' }))
  app.setMode('sketch')
  draw(app, outline, 'pen')
  const framed = app.state
  draw(
    app,
    [
      [14, 62],
      [16, 62],
    ],
    'pen',
  )
  await app.commit()
  assert.equal(app.state, framed)
  draw(
    app,
    [
      [14, 25],
      [16, 26],
    ],
    'pen',
  )
  await app.commit()
  assert.deepEqual(app.state.texts, ['ink'])
})
test('extending an unframed page keeps paper marks in register and pointer marks fixed', async () => {
  const app = setup(async () => ({ text: 'Hi' }))
  app.setMode('sketch')
  draw(app, loop(20, 20, 1), 'pen')
  draw(app, loop(1200, 500, 36))
  app.makeStickers()
  draw(
    app,
    [
      [20, 30],
      [20, 33],
    ],
    'pen',
  )
  await app.commit()
  const before = app.state
  draw(
    app,
    [
      [20, 83],
      [20, 86],
    ],
    'pen',
  )
  const [paper, pointer] = app.state.stickers
  assert.equal(pointer, before.stickers[1])
  assert.ok(Math.abs(paper.x - app.state.positions[0].x) < 1)
  assert.ok(Math.abs(app.state.positions[0].y - paper.y - 10 * app.state.map.scale) < 1)
  assert.ok(app.state.map.ty + 86 * app.state.map.scale < 1080)
  app.undo()
  assert.equal(app.state, before)
})

import { chooseReading } from '../live/ui/handwriting.mjs'

test('handwriting reads all text without substituting slide vocabulary', async () => {
  const results = ['Mark - Making for creltie thinkiny', 'Ananmeyt Neha', '1DEP']
  const answers = results.slice()
  const app = setup(async (lines, signal) => {
    assert.ok(signal instanceof AbortSignal)
    return { text: answers.shift() }
  })
  app.setMode('sketch')
  draw(app, outline, 'pen')
  for (const [x, y, w] of [
    [10, 14, 34],
    [12, 28, 16],
    [12, 32, 6],
  ])
    draw(
      app,
      [
        [x, y],
        [x + w, y + 2],
      ],
      'pen',
    )
  await app.font('Helvetica')
  assert.deepEqual(app.state.texts, results)
  assert.deepEqual(
    app.state.positions.map((p) => p.slot),
    [undefined, undefined, undefined],
  )
  const before = app.state.positions[0]
  app.edit(0, 'A different heading')
  assert.equal(app.state.positions[0], before)
  app.undo()
  assert.deepEqual(app.state.texts, results)
})
test('framed placement keeps every block in its original writing area', async () => {
  const answers = ['Team A', '2026', 'Summer project notes', 'Buy milk', 'Test']
  const app = setup(async () => ({ text: answers.shift() }))
  app.setMode('sketch')
  draw(app, outline, 'pen')
  for (const [x, y, w] of [
    [12, 28, 15],
    [12, 32, 6],
    [10, 14, 30],
    [29, 20, 6],
    [13, 36, 4],
  ])
    draw(
      app,
      [
        [x, y],
        [x + w, y + 1.5],
      ],
      'pen',
    )
  await app.font('Helvetica')
  assert.deepEqual(app.state.texts, ['Team A', '2026', 'Summer project notes', 'Buy milk', 'Test'])
  assert.deepEqual(
    app.state.positions.map((p) => p.slot),
    Array(5).fill(undefined),
  )
  const { scale, tx, ty } = app.state.paper
  for (const [i, [x, y]] of [
    [12, 28],
    [12, 32],
    [10, 14],
    [29, 20],
    [13, 36],
  ].entries()) {
    assert.equal(app.state.positions[i].x, x * scale + tx)
    assert.equal(app.state.positions[i].y, y * scale + ty)
  }
})
test('the pen reading wins unless optical readings agree on an isolated word', async () => {
  const lines = [
    [
      [0, 0],
      [40, 40],
    ],
    [
      [70, 10],
      [72, 28],
    ],
    [
      [90, 0],
      [130, 40],
    ],
  ]
  const pen = { text: 'Alex + Kira' },
    optical = { text: 'Alext Mira' }
  const word = await chooseReading(lines, pen, optical, async (crop) => {
    assert.deepEqual(crop, [lines[2]])
    return { text: 'Mira' }
  })
  assert.equal(word.text, 'Alex + Mira')
  assert.equal(await chooseReading(lines, pen, optical, async () => ({ text: 'Mina' })), pen)
  assert.equal(await chooseReading(lines, null, optical), optical)
  assert.equal(await chooseReading(lines, pen, null), pen)
  const sentence = { text: 'writing is hard' }
  assert.equal(await chooseReading(lines, sentence, { text: 'writing is hand' }), sentence)
  assert.equal(await chooseReading(lines.slice(0, 2), pen, optical), pen)
})
test('font commands in guided mode transcribe what was written', async () => {
  const app = setup(async () => ({ text: 'Brand new title' }))
  app.setMode('guided')
  draw(app, [
    [1, 1],
    [20, 20],
  ])
  await app.font('Helvetica')
  assert.deepEqual(app.state.texts, ['Brand new title'])
})

test('first rectangle stays buffered through lifts and undoes as one setup action', () => {
  const app = setup()
  app.setMode('sketch')
  for (let i = 0; i < 4; i++) {
    app.start('pen', ...outline[i], 1)
    app.move('pen', ...outline[i + 1])
    assert.equal(app.state.checkingFrame, true)
    app.end('pen')
    if (i < 3) assert.equal(app.state.checkingFrame, true)
  }
  assert.equal(app.state.checkingFrame, false)
  assert.ok(app.state.frame)
  app.undo()
  assert.equal(app.state.lines.length, 0)
  assert.equal(app.state.frame, null)
  draw(app, loop(20, 20, 1), 'pen')
  assert.equal(app.state.checkingFrame, false)
  assert.equal(app.state.lines.length, 1)
})

import { commands } from '../live/ui/cues.mjs'

test('voice keeps multiple instructions in order and suppresses negations', () => {
  assert.deepEqual(commands('Use Helvetica, turn these into stickers and then add a bunch more.'), [
    'Helvetica',
    'stickers',
    'more',
  ])
  assert.deepEqual(commands('Make these stickers and add more'), ['stickers', 'more'])
  assert.deepEqual(commands('Typeset this and use the full name.'), ['typeset', 'expand'])
  assert.deepEqual(commands('Please use the same font.'), ['typeset'])
  assert.deepEqual(commands('Do not make those stickers.'), [])
  assert.deepEqual(commands('Hello there.'), [])
})
test('recordings include matched and unmatched speech by default and omit audio', () => {
  const log = recordPen({}, 500)
  log.speech('before', [], 'unmatched', 499)
  log.speech('Try this', [], 'unmatched', 1000)
  log.speech('More', ['more'], 'Added stickers', 1800)
  assert.deepEqual(log.take.transcript, [
    { ms: 500, text: 'Try this', actions: [], status: 'unmatched' },
    { ms: 1300, text: 'More', actions: ['more'], status: 'Added stickers' },
  ])
  assert.equal('audio' in log.take, false)
})

test('diagnostics summarize drawing work, track recognition, and reject later input', () => {
  const app = setup()
  const start = performance.now() - 1000
  const log = recordPen(app.state, start)
  log.sample({ dotType: 0, x: -1, y: -1 })
  log.sample({ dotType: 1, x: 3, y: 8 }, true)
  log.sample({ dotType: 1, x: 3, y: 8 })
  log.timing('paint', 2)
  log.timing('paint', 19)
  log.handwriting([
    [
      [0, 5],
      [5, 5],
    ],
    [[4, 6]],
  ])
  log.observe({ ...app.state, font: 'Georgia' })
  log.stop()
  log.speech('final', ['more'], 'Added stickers', start + 500, { queueMs: 23 })
  log.speech('later', [], 'unmatched', performance.now() + 1)
  log.sample({ dotType: 1, x: 10, y: 10 })
  log.event('after')
  const { diagnostics, transcript, dots } = log.take
  assert.equal(transcript.length, 1)
  assert.equal(transcript[0].timing.queueMs, 23)
  assert.equal(dots.length, 2)
  assert.deepEqual(diagnostics.pen, {
    strokes: 1,
    rawPoints: 1,
    filteredPoints: 1,
    recoveredPoints: 0,
  })
  assert.equal(diagnostics.handwriting[0].points, 3)
  assert.deepEqual(diagnostics.render.paint, {
    count: 2,
    meanMs: 10.5,
    maxMs: 19,
    p95Ms: 19,
    over16Ms: 1,
  })
  assert.deepEqual(
    diagnostics.events.map((e) => e.type),
    ['font'],
  )
})
test('a font command finishes after the next stroke without consuming new ink', async () => {
  let finish
  const app = setup(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  app.setMode('sketch')
  draw(app, [
    [100, 100],
    [100, 120],
  ])
  const job = app.font('Helvetica')
  app.start(1, 300, 300)
  finish({ text: 'First line' })
  await wait(5)
  assert.equal(app.state.texts.length, 0)
  app.move(1, 310, 325)
  app.end(1)
  await job
  assert.deepEqual(app.state.texts, ['First line'])
  assert.deepEqual(app.state.lines, [
    [
      [300, 300],
      [310, 325],
    ],
  ])
})
test('resolve a disputed space only when stroke gaps agree', async () => {
  const pen = { text: 'Green house + plants' }
  const optical = { text: 'Greenhouse + plants' }
  const combined = [
    [
      [0, 0],
      [50, 40],
    ],
    [
      [54, 0],
      [125, 40],
    ],
    [
      [160, 15],
      [170, 25],
    ],
    [
      [213, 10],
      [290, 40],
    ],
  ]
  assert.equal(await chooseReading(combined, pen, optical), optical)
  const separate = [
    combined[0],
    [
      [71, 0],
      [125, 40],
    ],
    ...combined.slice(2),
  ]
  assert.equal(await chooseReading(separate, pen, optical), pen)
})
test('two short labels retain their own positions in either order', async () => {
  for (const ys of [
    [30.5, 34],
    [34, 30.5],
  ]) {
    const app = setup(async () => ({ text: 'Some text' }))
    app.setMode('sketch')
    draw(app, outline, 'pen')
    for (const y of ys) {
      draw(
        app,
        [
          [12, y],
          [17, y + 2],
        ],
        'pen',
      )
      await app.font('Helvetica')
    }
    const ordered = app.state.positions.slice().sort((a, b) => a.y - b.y)
    assert.deepEqual(
      ordered.map((p) => p.slot),
      [undefined, undefined],
    )
    assert.ok(ordered[1].y > ordered[0].y + ordered[0].height)
  }
})
test('expanding IDEP and undoing preserves both drawn and scattered stickers', async () => {
  const app = setup(async () => ({ text: 'IDEP' }))
  draw(app, [
    [121, 126],
    [220, 195],
  ])
  await app.font('Helvetica')
  draw(app, loop(520, 175, 42))
  app.makeStickers()
  app.more()
  const stickers = app.state.stickers
  assert.ok(stickers.length > 1 && stickers.some((dot) => dot.generated))
  const before = structuredClone(stickers)
  app.expand()
  assert.deepEqual(app.state.texts, ['Independent Design Engineering Project'])
  assert.equal(app.state.stickers, stickers)
  assert.deepEqual(app.state.stickers, before)
  app.undo()
  assert.deepEqual(app.state.texts, ['IDEP'])
  assert.deepEqual(app.state.stickers, before)
})

import { applyHints, preparedReader } from '../live/ui/handwriting.mjs'
import { correctionIndex, headingCase } from '../live/ui/cues.mjs'

test('dictated titles and line corrections take priority over embedded commands', () => {
  const [edit] = commands(
    'And can we fix the text, it should say “Mark-Making for Creative Thinking”.',
  )
  const state = {
    texts: ['A + B', 'Mark making for creative thinking', 'IDEP'],
    positions: [{ slot: 1 }, { slot: 0 }, { slot: 2 }],
  }
  assert.equal(edit.text, 'Mark-Making for Creative Thinking')
  assert.equal(correctionIndex(state, edit), 1)
  assert.equal(correctionIndex(state, { target: 'names' }), 0)
  assert.equal(correctionIndex(state, { target: 'title' }), 1)
  assert.equal(correctionIndex(state, { target: 'text', text: 'No matching row' }), -1)
  assert.deepEqual(commands('Change the title to Georgia and Helvetica.'), [
    { kind: 'correct', target: 'title', text: 'Georgia and Helvetica' },
  ])
  assert.deepEqual(commands('Line two should say Alex plus Sam.'), [
    { kind: 'correct', target: '2', text: 'Alex + Sam' },
  ])
  assert.deepEqual(commands('Can we see what those like stickers?'), ['stickers'])
  assert.deepEqual(commands('I like those circles on the poster.'), [])
  assert.deepEqual(commands('Never change the title to something else.'), [])
})

test('pair spacing uses ink gaps, spelling hints are optional and unambiguous', async () => {
  const lines = [
    [
      [0, 0],
      [30, 40],
    ],
    [
      [45, 12],
      [53, 23],
    ],
    [
      [70, 5],
      [108, 30],
    ],
  ]
  const result = await chooseReading(
    lines,
    { text: 'Anunmay+neha' },
    { text: 'Anunmay+ Nena' },
    null,
    async () => ({ text: 'Neha' }),
  )
  assert.equal(result.text, 'Anunmay + Neha')
  assert.equal(applyHints(result.text, ''), result.text)
  assert.equal(applyHints(result.text, 'Ananmay, Neha'), 'Ananmay + Neha')
  assert.equal(applyHints('Sara', 'Sana, Sada'), 'Sara')
  assert.equal(applyHints('word', 'Ward'), 'word')
})

test('preparing ink never converts it or reuses a stale row after a pen change', async () => {
  let calls = 0
  const reader = preparedReader(async (lines) => {
    calls++
    return { text: 'Row ' + lines.length }
  })
  const app = setup(reader.read)
  draw(app, [
    [10, 10],
    [11, 30],
  ])
  await app.prepare(reader.prepare)
  assert.deepEqual(app.state.texts, [])
  assert.equal(calls, 1)
  draw(app, [
    [15, 10],
    [16, 30],
  ])
  await app.prepare(reader.prepare)
  await app.font('Helvetica')
  assert.deepEqual(app.state.texts, ['Row 2'])
  assert.equal(calls, 2)
})

test('in-flight OCR is shared, and empty background results can be retried', async () => {
  let finish,
    calls = 0
  const reader = preparedReader(async () => {
    calls++
    return new Promise((resolve) => {
      finish = resolve
    })
  })
  const lines = [
    [
      [0, 0],
      [10, 10],
    ],
  ]
  const prepare = reader.prepare(lines)
  const read = reader.read(lines, new AbortController().signal)
  assert.equal(calls, 1)
  finish({ text: 'ok' })
  await prepare
  assert.equal((await read).text, 'ok')
  const next = [
    [
      [1, 1],
      [2, 2],
    ],
  ]
  const second = reader.prepare(next)
  finish({ text: '' })
  await second
  const retry = reader.read(next, new AbortController().signal)
  finish({ text: 'now' })
  assert.equal((await retry).text, 'now')
  assert.equal(calls, 3)
})

test('fully lowercase dictated headings gain case while mixed case is preserved', () => {
  assert.equal(headingCase('new ideas for making'), 'New Ideas for Making')
  assert.equal(headingCase('how iPhone works'), 'how iPhone works')
})

test('the optical fallback checks both a narrower line and an isolated crop before changing a letter', async () => {
  const { verifyOptical } = await import('../live/ui/handwriting.mjs')
  const ink = [
    [
      [0, 0],
      [48, 40],
    ],
    [
      [78, 0],
      [138, 40],
    ],
  ]
  const first = { text: 'green bot' }
  for (const cropped of ['bag', 'box']) {
    const verified = await verifyOptical(ink, first, async (lines) => ({
      text: lines.length === 2 ? 'green box' : cropped,
    }))
    assert.equal(verified.text, cropped === 'box' ? 'green box' : 'green bot')
  }
})

import { restoredDots } from '../live/ui/recording.mjs'
import { normalizeInk } from '../live/ui/handwriting.mjs'
import { projectStroke, inkPath } from '../live/ui/ink.mjs'
import { words } from '../live/ui/grouping.mjs'

test('replay and live pen recover the same missing contact and retain sample timing', () => {
  const down = { dotType: 0, timeStamp: 40, x: -1, y: -1 }
  const first = { dotType: 1, timeStamp: 50, x: 12, y: 8, f: 256, page: 4 }
  const next = { ...first, timeStamp: 60, x: 12.3, y: 8.2, f: 512 }
  const dots = [down, next, { dotType: 2, timeStamp: 70 }]
  const take = { format: 'idep-pen-v1', dots, raw: [down, first, ...dots.slice(1)] }
  const a = setup(),
    b = setup()
  a.setMode('sketch')
  const live = penStream(a)
  for (const event of take.raw) {
    live.raw(event)
    if (event !== first) live.dot(event)
  }
  b.replay(take)
  assert.deepEqual(a.state.lines, b.state.lines)
  assert.equal(a.state.lines[0].length, 2)
  const points = normalizeInk(a.state.lines, true)[0]
  assert.deepEqual(
    points.map((p) => p.slice(2)),
    [
      [0, 0.25],
      [0.01, 0.5],
    ],
  )
  assert.equal(normalizeInk(a.state.lines)[0][0].length, 2)
  for (const bad of [{ x: 32 }, { page: 5 }, { timeStamp: -500 }, { timeStamp: 60 }]) {
    assert.deepEqual(restoredDots({ ...take, raw: [down, { ...first, ...bad }] }), dots)
  }
})
test('a protruding corner does not translate the frame and crossbars stay attached', () => {
  const frame = frameFrom([[[4, 11], ...outline]])
  assert.ok(frame)
  const [a, b] = projectStroke(
    [
      [7, 11],
      [55, 38],
    ],
    frame.map,
  )
  assert.ok(Math.hypot(...a) < 1)
  assert.ok(Math.hypot(b[0] - 1920, b[1] - 1080) < 1)
  const map = { scale: 20, scaleX: 30, scaleY: 20, tx: -100, ty: -30 }
  assert.deepEqual(
    projectStroke(
      [
        [4, 4],
        [4, 8],
      ],
      map,
    )[0],
    projectStroke(
      [
        [3, 4],
        [4, 4],
        [7, 4],
      ],
      map,
    )[1],
  )
  assert.doesNotMatch(inkPath([[4, 4]], map), /NaN|undefined/)
  assert.notEqual(
    inkPath(Object.assign([[4, 4]], { samples: [[0, 30]] }), map),
    inkPath([[4, 4]], map),
  )
})
test('word spacing follows writing size, including uniform widely spaced letters and late dots', () => {
  const strokes = [
    [
      [0, 0],
      [12, 40],
    ],
    [
      [19, 0],
      [23, 40],
    ],
    [
      [49, 0],
      [66, 40],
    ],
    [[19, 0]],
  ]
  assert.deepEqual(words(strokes), [[strokes[0], strokes[1], strokes[3]], [strokes[2]]])
  const spaced = [0, 29, 58, 87].map((x) => [
    [x, 0],
    [x + 15, 40],
  ])
  assert.equal(words(spaced).length, 1)
})

import { benchmarkCase, clipRange } from '../live/ui/cases.mjs'

test('recorded turns link frozen ink and handwriting evidence to an independent expected result', async () => {
  const app = setup()
  const rec = recordPen(app.state, performance.now(), {
    view: () => ({ state: app.state, boxes: [] }),
  })
  app.start(1, 50, 40)
  const started = performance.now()
  const row = rec.begin(started, 'realtime')
  row.before = rec.layout()
  rec.flag()
  app.move(1, 60, 40)
  app.end(1)
  row.atApply = rec.layout()
  row.applying = rec.mark()
  rec.handwriting(app.state.lines).result = { text: 'Hi' }
  row.response = { calls: [{ arguments: JSON.stringify({ edits: [{ kind: 'typeset' }] }) }] }
  rec.speech('Hi', [], 'No edits', started, {}, row)
  rec.handwriting(app.state.lines)
  const dropped = rec.begin(performance.now(), 'local')
  rec.stop()
  await rec.finish()
  const take = JSON.parse(JSON.stringify(rec.take))
  const sample = benchmarkCase(take, 'test', 0, { outcome: 'ignore', transcript: 'Hey' })
  assert.equal(dropped.status, 'Interrupted')
  assert.equal(take.audio, undefined)
  assert.equal(sample.source.flagged, true)
  assert.equal(sample.expected.transcript, 'Hey')
  assert.equal(sample.observed.transcript, 'Hi')
  assert.equal(sample.observed.proposal[0].kind, 'typeset')
  assert.deepEqual(sample.observed.actions, [])
  assert.equal(sample.observed.handwriting.length, 1)
  assert.equal(sample.strokes[sample.input.before.ink[0].strokes[0]].points.length, 1)
  assert.equal(sample.strokes[sample.observed.handwriting[0].strokeIds[0]].points.length, 2)
  assert.equal(take.strokes.length, 2)
})

test('benchmark audio cannot cross mute boundaries and old recordings do not invent a model proposal', () => {
  const segment = { startMs: 50, endMs: 710, src: 'audio' }
  const take = {
    audio: [segment, { startMs: 900, endMs: 1500, src: 'audio' }],
    transcript: [{ ms: 300, actions: [{ kind: 'typeset' }] }],
  }
  assert.deepEqual(clipRange(take, take.transcript[0]), { segment, start: 50, end: 710 })
  assert.equal(clipRange(take, { ms: 800 }), null)
  assert.throws(() => benchmarkCase(take, 'test', 0, { outcome: 'edit' }), /Describe/)
  const sample = benchmarkCase(take, 'test', 0, { outcome: 'edit', notes: 'Typeset this line' })
  assert.equal(sample.observed.proposal, undefined)
  assert.equal(sample.expected.edits, undefined)
  assert.deepEqual(sample.observed.actions, take.transcript[0].actions)
})

test('spelling hints can reconcile split names but cannot choose between similar hints', async () => {
  assert.equal(applyHints('Mar cel + June', 'Marcel', 'Marcel + June'), 'Marcel + June')
  assert.equal(applyHints('Jul iat + Rin', 'Juliet', 'Juliat + Rin'), 'Jul iat + Rin')
  assert.equal(applyHints('Catr in', 'Catrin, Irene', 'Catrin'), 'Catrin')
  assert.equal(applyHints('Mar cal', 'Marcel, Marcil', 'Marcol'), 'Mar cal')
  assert.equal(applyHints('Project plans', 'Projects', 'Project plans'), 'Project plans')
  let hints = ''
  const r = preparedReader(
    async (lines, signal, report) => {
      report.optical = { text: 'Alison' }
      return { text: 'Ali son' }
    },
    () => hints,
  )
  const lines = [
    [
      [1, 1],
      [2, 2],
    ],
  ]
  await r.prepare(lines)
  assert.equal(r.peek(lines), 'Ali son')
  hints = 'Alison'
  assert.equal(r.peek(lines), 'Alison')
  assert.equal((await r.read(lines, new AbortController().signal)).text, 'Alison')
})

test('built-in spellings survive empty hints and leave ordinary words alone', async () => {
  const reader = preparedReader(async () => ({ text: 'ananmay + neha\nidep\nIdea' }))
  const result = await reader.read([[[1, 1], [2, 2]]], new AbortController().signal)
  assert.equal(result.text, 'Ananmay + Neha\nIDEP\nIdea')
})
