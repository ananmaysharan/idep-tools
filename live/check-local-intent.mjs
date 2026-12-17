// Offline transcript test. Cases were hand-labeled from non-empty utterances
// and nearby conversation, without treating observed edits as ground truth.
// Keys are UTC times in the filenames and zero-based turn indices. Unlisted
// nonempty turns are narration, filler, canceled, or unfinished. Empty
// transcripts and files without transcripts are counted separately. A '?' is
// an actual request beyond the grammar and counts as a miss, even on silence.
// This development set measures the parser, not hardware or final rendering.
import { readFileSync } from 'node:fs'
import { commands } from './ui/cues.mjs'
import { parseLocal } from './ui/local-intent.mjs'

const labels = {
  'T05-08': {
    9: 'Helvetica',
    13: 'Georgia',
    15: 'ABC Areal',
    21: 'stickers',
    23: 'stickers',
    25: 'add',
    27: 'expand',
  },
  'T05-11': {
    0: 'Georgia',
    1: 'Helvetica',
    2: 'ABC Areal',
    3: 'correct:text',
    4: 'add',
    6: 'stickers',
    7: 'add',
  },
  'T05-18': {
    10: 'Georgia',
    11: 'Courier',
    12: 'ABC Areal',
    20: 'stickers',
    22: 'add',
    25: 'expand',
  },
  'T16-31': {
    1: 'Georgia',
    3: 'Helvetica',
    4: 'scale:selection:2',
    6: 'color:selection:red',
    7: 'smaller:title',
    10: 'align:text:left',
    11: 'undo',
    12: 'one_line',
    13: 'amend:ing:',
    14: 'amend:muking:making',
    15: '?',
    17: 'one_line',
    18: '?',
    19: 'undo',
    21: 'undo',
    22: 'undo',
    23: 'amend:u:a',
    24: '?',
    26: 'expand',
    27: 'amend:thinking::2',
    32: 'stickers',
    33: 'add',
    34: 'undo',
    36: 'color:selection:red',
    37: 'undo',
    39: 'add',
    40: 'add',
    41: 'add',
  },
  'T17-01': {
    4: 'Helvetica',
    5: 'amend:l:k',
    6: 'amend:-:',
    7: 'one_line',
    9: 'amend:u:a',
    10: 'equalSize:text',
    11: '?',
    12: '?',
    13: '?',
    14: 'size:selection:132',
    15: 'amend:1:',
    16: 'Georgia',
    17: 'ABC Areal',
    18: 'ABC Areal:title',
    22: 'stickers',
    25: 'stickers',
    26: 'add',
    27: 'add:40',
    28: 'align:text:left',
    29: 'amend:mark:',
    30: 'correct:text',
    31: '?',
    32: 'capitalize:m',
    33: 'left:selection',
    36: 'left:bottomText',
  },
  'T17-54': {
    4: 'Georgia',
    7: 'align:text:left',
    8: 'smaller:title',
    9: 'Helvetica',
    11: 'Helvetica:bottomText',
    16: 'stickers',
    17: 'sticker:lastDrawn',
    19: 'add',
    20: 'add:40',
    21: '?',
    22: 'up:title',
    23: 'up:selection',
    25: 'equalSize:bottomText',
    27: 'expand',
    28: 'delete:lastDrawn',
    32: 'down:bottomText',
    34: 'down:selection',
    35: 'tighter:selection',
    36: 'down:selection',
    37: 'up:title',
    42: 'add',
    43: 'add',
    44: 'add:40',
    45: 'add:12',
    46: 'undo',
    48: 'add',
    49: '?',
    50: 'undo',
    51: 'color:stickers:blue',
    52: 'undo',
    53: '?',
  },
  'T18-27': {
    7: 'Georgia',
    9: '?',
    11: 'amend:h:n',
    13: 'align:text:left',
    16: 'smaller:names',
    17: 'match:selection:acronym',
    18: 'undo',
    19: 'smaller:title',
    20: 'undo',
    22: 'smaller:selection',
    24: 'smaller:title',
    25: 'ABC Areal',
    26: 'ABC Areal:text',
    29: 'undo',
    35: 'delete:stickers',
    37: 'stickers',
    38: 'stickers',
    39: 'stickers',
    40: 'strayOnShape:orange',
    41: 'add',
    42: 'add',
    44: 'ABC Areal:bottomText',
    46: 'expand',
    47: 'shorten',
    48: 'expand',
    49: 'color:stickers:blue',
    50: 'color:selection:mixed',
    51: '?',
    53: 'color:selection:pink',
    54: 'undo',
    55: 'center:title',
    56: 'up:selection',
    57: 'undo',
  },
  'T18-57': { 5: 'Georgia', 6: 'Georgia', 8: 'Helvetica', 10: 'stickers' },
  'T19-01': {
    3: 'Georgia:text',
    4: 'ABC Areal',
    5: 'amend:w:m',
    6: 'align:text:left',
    9: 'align:text:left',
    11: 'smaller:title',
    16: 'stickers',
    17: 'stickers',
    18: 'add',
    19: 'smaller:title',
  },
  'T19-04': {
    1: 'Georgia',
    2: 'amend:r:n',
    3: '?',
    4: 'align:text:left',
    5: 'smaller:title',
    6: 'ABC Areal:text',
    7: 'ABC Areal:text',
    8: 'stickers',
    9: 'add',
    10: 'add',
    11: 'color:stickers:blue',
    12: 'undo',
    13: 'align:text:left',
    15: 'expand',
    17: 'smaller:bottomText',
    18: 'bigger:selection',
    19: 'left:selection',
  },
  'T20-04': {
    7: 'ABC Areal',
    8: 'stickers',
    9: 'add',
    10: 'add',
    11: 'bigger:title',
    12: 'up:selection',
    13: 'expand',
    14: 'bigger:title',
    15: 'bigger:selection',
    16: 'color:stickers:blue',
    17: 'undo',
    18: 'down:title',
  },
}

// Match the intended operation, named target, direction and explicit numbers.
// Exact correction text, context resolution and styling defaults are separately
// tested. The old Local shortcut delegates a bare font to typeset.
function describe(e) {
  if (typeof e === 'string') return e === 'more' ? 'add' : e
  const id = e.targets?.join('+') || 'selection'
  if (e.kind === 'typeset') return e.font || 'typeset'
  if (e.kind === 'add') return 'add' + ((e.count ?? 28) === 28 ? '' : ':' + e.count)
  if (e.kind === 'correct') return 'correct:' + e.target
  if (e.kind === 'amend')
    return e.capitalize
      ? 'capitalize:' + e.from.toLowerCase()
      : ('amend:' + e.from + ':' + e.to + (e.occurrence ? ':' + e.occurrence : '')).toLowerCase()
  if (e.kind === 'edit_text') return e.operation
  if (e.kind === 'convert') return e.object + ':' + id
  if (e.kind === 'strayOnShape') return e.kind + ':' + e.color
  if (e.kind === 'style') {
    if (e.font) return e.font + ':' + id
    if (e.color) return 'color:' + id + ':' + e.color
    if (e.scale === 2) return 'scale:' + id + ':2'
    if (e.scale) return (e.scale > 1 ? 'bigger:' : 'smaller:') + id
    if (e.size) return 'size:' + id + ':' + e.size
  }
  if (e.kind === 'spacing') return (e.delta > 0 ? 'looser:' : 'tighter:') + id
  if (e.kind === 'match') return 'match:' + id + ':' + e.reference
  if (e.kind === 'layout') {
    if (e.operation === 'align') return 'align:' + id + ':' + e.edge
    if (e.operation === 'center') return 'center:' + id
    const direction =
      e.edge === 'top'
        ? 'up'
        : e.edge === 'bottom'
          ? 'down'
          : e.edge || (e.dx ? (e.dx > 0 ? 'right' : 'left') : e.dy > 0 ? 'down' : 'up')
    return direction + ':' + id
  }
  return e.kind + (e.targets ? ':' + id : '')
}

const args = process.argv.slice(2),
  overrides = new Map()
let external = false
if (args.includes('--asr')) {
  external = true
  const [, path] = args.splice(args.indexOf('--asr'), 2)
  for (const line of readFileSync(path, 'utf8').split('\n').filter(Boolean)) {
    const { recording, index, text } = JSON.parse(line)
    const key = recording.match(/T\d\d-\d\d/)[0] + '/' + index
    if (overrides.has(key)) throw Error('duplicate ASR row ' + key)
    overrides.set(key, text || '')
  }
}
const verbose = args.includes('--misses')
const files = args.filter((a) => !a.startsWith('--'))
if (!files.length)
  throw Error('Supply idep-pen recording paths. Optional --asr file.jsonl --misses')
const total = {
  files: 0,
  withoutTranscript: 0,
  unlabeledFiles: 0,
  empty: 0,
  omitted: 0,
  positive: 0,
  negative: 0,
  unsupported: 0,
  legacyHits: 0,
  legacyFalse: 0,
  hits: 0,
  false: 0,
}
for (const file of files) {
  const recording = file.match(/T\d\d-\d\d/)?.[0]
  const expected = labels[recording]
  if (!expected && !/T04-(38|51)/.test(recording)) {
    total.unlabeledFiles++
    continue
  }
  const take = JSON.parse(readFileSync(file, 'utf8'))
  total.files++
  if (!take.transcript?.length) {
    total.withoutTranscript++
    continue
  }
  let hits = 0,
    n = 0,
    fp = 0,
    neg = 0
  for (const [i, row] of take.transcript.entries()) {
    if (!row.text?.trim()) {
      total.empty++
      continue
    }
    const key = recording + '/' + i
    if (external && !overrides.has(key)) {
      total.omitted++
      continue
    }
    const text = overrides.get(key) ?? row.text
    const label = expected[i] || ''
    const before = commands(text).map(describe).join(',')
    const got = parseLocal(text).map(describe).join(',')
    if (label) {
      n++
      total.positive++
      if (label === '?') total.unsupported++
      if (before === label) total.legacyHits++
      if (got === label) {
        hits++
        total.hits++
      }
    } else {
      neg++
      total.negative++
      if (before) total.legacyFalse++
      if (got) {
        fp++
        total.false++
      }
    }
    if (verbose && label !== got) console.log(key, label || 'no-op', 'got', got || '-', text)
  }
  if (n + neg) console.log(recording, 'hits', hits + '/' + n, 'false actions', fp + '/' + neg)
}
console.log(total)
