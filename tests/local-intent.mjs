import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLocal, amendText } from '../live/ui/local-intent.mjs'

function expect(words, ...edits) {
  for (const text of Array.isArray(words) ? words : [words])
    assert.deepEqual(parseLocal(text), edits, text)
}

test('font requests keep bare cues, pending handwriting and explicit text roles distinct', () => {
  for (const [font, names] of Object.entries({
    Helvetica: ['Helvetica', 'Helvetica Neue', 'Hill Vetica'],
    'ABC Areal': ['ABC Areal', 'Arial', 'aerial', 'Ariel', 'A B C A Real'],
    Times: ['Times New Roman'],
    Futura: ['Futura'],
    Georgia: ['Georgia'],
    Courier: ['Courier New'],
  }))
    for (const name of names) {
      expect(
        [
          name,
          'Use ' + name,
          'Oh, um, could we try this in ' + name + '?',
          'Actually, let’s make the font ' + name + ' instead.',
        ],
        { kind: 'typeset', font },
      )
      expect('Set the title in ' + name, { kind: 'style', targets: ['title'], font })
      expect('Can we change all the text to ' + name + '?', {
        kind: 'style',
        targets: ['text'],
        font,
      })
    }
  expect('Make the texterial', { kind: 'style', targets: ['text'], font: 'ABC Areal' })
  expect(
    [
      'Typeset that',
      'Convert my handwriting into text',
      'Use the same font',
      'Can you type this out?',
      'Transcribe this.',
    ],
    { kind: 'typeset' },
  )
  expect(
    ['Use the full form', 'Spell out I D E P', 'Can we expand the acronym?', 'Write it out please'],
    { kind: 'expand' },
  )
  expect('Change it back to the short form', { kind: 'shorten' })
})

test('conversion keeps hand placement, repetition has an explicit quantity and region', () => {
  expect(
    [
      'Turn these into stickers',
      'Can you turn those loops into our stickers?',
      'Make these stickers',
      'Turn those into dots',
      'Let’s make these into circles like our stickers.',
    ],
    { kind: 'stickers' },
  )
  expect('Turn this into a sticker', { kind: 'convert', object: 'sticker', targets: ['lastDrawn'] })
  expect('Make these into red stickers', { kind: 'stickers', color: 'red' })
  expect(
    ['Add a bunch more', 'Oh, could you sprinkle some more across the page?', 'A bunch more.'],
    { kind: 'add' },
  )
  expect(
    [
      'Forty more',
      'Add some more, actually, I’d like forty more',
      'Add some more, actually add forty more',
    ],
    { kind: 'add', count: 40 },
  )
  expect('Give us twenty-three more on the left', { kind: 'add', count: 23, region: 'left' })
  expect('Add twelve blue stickers at the bottom', {
    kind: 'add',
    target: 'stickers',
    count: 12,
    color: 'blue',
    region: 'bottom',
  })
  expect('Put a blue sticker over on the right', {
    kind: 'add',
    target: 'stickers',
    count: 1,
    color: 'blue',
    region: 'right',
  })
  expect('Can we cut that group down to four?', { kind: 'batch', target: 'last', count: 4 })
  expect(
    'Half as many, and make those blue',
    { kind: 'batch', target: 'last', factor: 0.5 },
    { kind: 'style', targets: ['result'], color: 'blue' },
  )
  expect(['Undo that', 'No, undo that please', 'Go back one step'], { kind: 'undo' })
})

test('one utterance keeps its edit order and dictation stays literal', () => {
  expect(
    'Use Helvetica, turn these into stickers and then add a bunch more.',
    { kind: 'typeset', font: 'Helvetica' },
    { kind: 'stickers' },
    { kind: 'add' },
  )
  expect('Please typeset this and use the full form', { kind: 'typeset' }, { kind: 'expand' })
  expect('Change the title to Georgia and Helvetica.', {
    kind: 'correct',
    target: 'title',
    text: 'Georgia and Helvetica',
  })
  expect('Fix the text, it should say “Never mind, just add circles”.', {
    kind: 'correct',
    target: 'text',
    text: 'Never mind, just add circles',
  })
  expect('The title should read “Use Georgia and add more stickers”.', {
    kind: 'correct',
    target: 'title',
    text: 'Use Georgia and add more stickers',
  })
  expect('Line two should say Alex plus Sam.', { kind: 'correct', target: '2', text: 'Alex + Sam' })
})

test('roles and relative adjustments survive disfluencies', () => {
  expect('Make the title a little bigger please', { kind: 'style', targets: ['title'], scale: 1.1 })
  expect('Even bigger!', { kind: 'style', targets: ['selection'], scale: 1.25 })
  expect('Make all the stickers blue', { kind: 'style', targets: ['stickers'], color: 'blue' })
  expect('Make those multicolored', { kind: 'style', targets: ['selection'], color: 'mixed' })
  expect('Move the text at the bottom down a bit', {
    kind: 'layout',
    operation: 'move',
    targets: ['bottomText'],
    dy: 16,
  })
  expect('Move the names 45 pixels up', {
    kind: 'layout',
    operation: 'move',
    targets: ['names'],
    dy: -45,
  })
  expect('Shift the selected text right', {
    kind: 'layout',
    operation: 'move',
    targets: ['picked'],
    dx: 48,
  })
  expect('Center the title', { kind: 'layout', operation: 'center', targets: ['title'] })
  expect('Decrease the space between them', { kind: 'spacing', targets: ['selection'], delta: -8 })
  expect('Stack the last two lines with a 24 pixel gap', {
    kind: 'layout',
    targets: ['bottomText'],
    operation: 'stack',
    direction: 'column',
    gap: 24,
    align: 'start',
  })
  expect('Can we make the bottom two lines the same size?', {
    kind: 'equalSize',
    targets: ['bottomText'],
  })
  expect(
    'Make all the text the same size and left align it',
    { kind: 'equalSize', targets: ['text'] },
    { kind: 'layout', targets: ['result'], operation: 'align', edge: 'left' },
  )
  expect(
    'Left align all the text and make it the same size',
    { kind: 'layout', targets: ['text'], operation: 'align', edge: 'left' },
    { kind: 'equalSize', targets: ['text'] },
  )
  expect('Make the names the same size as the heading', {
    kind: 'match',
    targets: ['names'],
    property: 'size',
    reference: 'title',
  })
  expect('Align the bottom text with the left edge of the title', {
    kind: 'layout',
    targets: ['bottomText'],
    operation: 'align',
    edge: 'left',
    reference: 'title',
  })
  expect('Move line 2 up by 35 pixels', {
    kind: 'layout',
    targets: ['line:2'],
    operation: 'move',
    dy: -35,
  })
  expect('Set the title to 104 pixels', { kind: 'style', targets: ['title'], size: 104 })
  expect('Make the heading 15 percent smaller', { kind: 'style', targets: ['title'], scale: 0.85 })
  for (const edge of ['left', 'right'])
    expect(
      [
        edge + ' align the text',
        edge + ' line the text',
        'Can you align all the text on the ' + edge + '?',
      ],
      { kind: 'layout', operation: 'align', targets: ['text'], edge },
    )
})

test('stray ink on a sticker is distinct from the last stroke and the sticker itself', () => {
  expect('Remove the extra mark on that orange sticker', { kind: 'strayOnShape', color: 'orange' })
  expect('Can we erase this little stroke on the blue dot?', {
    kind: 'strayOnShape',
    color: 'blue',
  })
  expect('Delete the stray line on top of this circle', { kind: 'strayOnShape' })
  expect('Remove that stray drawing at the bottom', { kind: 'delete', targets: ['lastDrawn'] })
  expect([
    'Remove the stroke on the purple sticker',
    'Delete that orange sticker',
    'Remove the mark on these stickers',
    'Don’t erase the mark on the red sticker.',
  ])
})

test('amendments edit a single occurrence or make no change', () => {
  const patch = (text, words) => amendText(text, parseLocal(words)[0])
  assert.equal(patch('Taylor + Lena', 'Change the L in the second name to be a K'), 'Taylor + Kena')
  assert.equal(patch('Kite kite kite', 'Remove the second kite'), 'Kite kite')
  assert.equal(patch('Blue-sky', 'Remove the dash'), 'Bluesky')
  assert.equal(patch('Live demo', 'Capitalize the first d'), 'Live Demo')
  assert.equal(patch('Mornings', 'Change the n to a t'), undefined)
  assert.equal(patch('Mornings', 'Change the x to a t'), undefined)
})

test('split style requests require an immediately preceding explicit subject', () => {
  const blue = [{ kind: 'style', targets: ['stickers'], color: 'blue' }]
  const phrase = 'Um can we make all the stickers?'
  expect(phrase)
  assert.deepEqual(parseLocal('Blue.', phrase), blue)
  assert.deepEqual(parseLocal('Helvetica.', 'Can we set the title?'), [
    { kind: 'style', targets: ['title'], font: 'Helvetica' },
  ])
  for (const prefix of [
    'We have stickers.',
    'Do not make all the stickers.',
    'Make all the stickers. Cancel.',
    'Add some stickers.',
    'Never mind.',
  ])
    assert.deepEqual(parseLocal('Blue.', prefix), [])
})

test('narration, cancellation and unsupported subsets are silent', () => {
  const actions = [
    'add a bunch more stickers',
    'make them blue',
    'typeset this',
    'make the title smaller',
    'use Georgia',
    'turn these circles into stickers',
    'expand the acronym',
    'move the title up',
    'undo that',
    'delete all the stickers',
  ]
  for (const phrase of actions) {
    expect([
      'Please do not ' + phrase,
      'Don’t ' + phrase,
      'Never ' + phrase,
      'Let’s ' + phrase + ' later.',
      'If I said ' + phrase + ' what would happen?',
      'I could ' + phrase + ' if I wanted to.',
      'We might ' + phrase,
      'I am going to ' + phrase,
      'Maybe we could ' + phrase + ' later.',
      'What if I say, ' + phrase + '?',
      'Can we ' + phrase + '? Actually, never mind.',
      'Can we ' + phrase + ', actually cancel that.',
      'Can we ' + phrase + ', no wait.',
      'Can we ' + phrase + '? Actually, no.',
      'Can we ' + phrase + ' in a few minutes?',
      'Let’s ' + phrase + ' tomorrow.',
      'Let’s ' + phrase + ' next time.',
      'In a minute we will ' + phrase,
      'I said ' + phrase,
      'When I say ' + phrase + ', listen carefully.',
    ])
  }
  expect([
    'Under that',
    'And do that',
    'There are fewer people here.',
    'No more stickers.',
    'Looks a little plain',
    'I am drawing some circles',
    'I’m going to draw some circles now.',
    'The title is about creative thinking',
    'I like those circles on the poster.',
    'The New York Times',
    'I thought about Georgia.',
    'Use an aerial photo.',
    'Try a real example',
    'I have visited Georgia many times.',
    'Add more time.',
    'Make the red sticker blue',
    'Remove the sticker on the left',
    'Make all the stickers blue except for those at the bottom.',
    'Remove only the selected blue stickers',
    'Make the stickers pink and blue',
    'Add 999 more',
    'Turn those into',
    'Can we make the…',
  ])
})

test('short requests outside the rehearsal sequence keep subject, count and size distinct', () => {
  expect('Can we transcribe it into ABC Areal?', { kind: 'typeset', font: 'ABC Areal' })
  expect('Use the same font as the title', {
    kind: 'match',
    targets: ['selection'],
    property: 'font',
    reference: 'title',
  })
  expect('Make the title and names the same size', {
    kind: 'equalSize',
    targets: ['title', 'names'],
  })
  expect('Make it 72', { kind: 'style', targets: ['selection'], size: 72 })
  expect('Can you add twenty five more onto the slide?', { kind: 'add', count: 25 })
  expect('Make all the stickers? Blue.', { kind: 'style', targets: ['stickers'], color: 'blue' })
  expect(
    'Change the title to Georgia and make it smaller',
    { kind: 'style', targets: ['title'], font: 'Georgia' },
    { kind: 'style', targets: ['result'], scale: 0.8 },
  )
  expect('Set the heading to read “Hello! How are you?”', {
    kind: 'correct',
    target: 'title',
    text: 'Hello! How are you?',
  })
  expect('Move the second line down by 24', {
    kind: 'layout',
    operation: 'move',
    targets: ['line:2'],
    dy: 24,
  })
  expect('Can we add a whole bunch more?', { kind: 'add' })
})

test('the same words in a question about the demo or a canceled cue stay silent', () => {
  const cues = [
    'use Arial',
    'make this Helvetica',
    'add a bunch more',
    'turn these into stickers',
    'add twelve on the right',
    'undo that',
    'make them all blue',
    'move the title up',
    'use the full form',
    'make the title bigger',
    'turn the circles into stickers',
    'make these stickers',
    'typeset this',
  ]
  const narration = [
    'What if we ',
    'We can ',
    'We could ',
    'I might ',
    'Maybe later we could ',
    'I wonder if we can ',
    'Imagine we ',
    'Here is how to ',
    'I would never ',
    'We should not ',
    'We are going to ',
    'Today we will ',
    'Please do not ',
    'Do we have to ',
    'I was going to ',
    'Eventually we can ',
    'The software can ',
    'I just said ',
    'We shouldn’t ',
    'Never ',
    'I love how we can ',
    'They can ',
    'I wanted to show you how to ',
    'Please don’t ',
    'Would it be possible to tell the system to ',
    'If I say, can we ',
    'Tomorrow we will ',
  ]
  const requests = [
    'Please ',
    'Can we ',
    'Could you ',
    'Okay, now ',
    'Can you please ',
    'Let’s ',
    'Will you ',
    'I want you to ',
    'Now ',
    'Actually, can we ',
  ]
  for (const cue of cues) {
    const expected = parseLocal(cue)
    assert.ok(expected.length, cue)
    for (const phrase of [
      ...narration.map((p) => p + cue),
      cue + ' later',
      cue + ' actually never mind',
      'I can say “' + cue + '”',
    ])
      assert.deepEqual(parseLocal(phrase), [], phrase)
    for (const p of requests) assert.deepEqual(parseLocal(p + cue), expected, p + cue)
  }
  for (const phrase of [
    'Have we tried Georgia?',
    'Have you used Helvetica?',
    'Do you have to use Georgia?',
  ])
    assert.deepEqual(parseLocal(phrase), [], phrase)
})
