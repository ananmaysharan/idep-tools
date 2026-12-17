// Local speech grammar. Parse only explicit requests and short stage cues.
// Targets are roles, resolved against the captured slide by the caller.
import { colors } from './actions.mjs'
import { commands, correction } from './cues.mjs'

const units =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
const tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const ordinals = ['first', 'second', 'third', 'fourth', 'fifth']
const indexOf = (s) => ordinals.indexOf(s) + 1 || parseInt(s)
const shape = /\b(stickers?|circles?|dots?|loops?|shapes?|ovals?)\b/
const negation =
  /\b(don'?t|doesn'?t|didn'?t|shouldn'?t|won'?t|can'?t|cannot|not|no more|cancel|never|stop|without|avoid|instead of doing|too early|later|yet)\b/
const hypothetical =
  /\b(if|would happen|would be nice|thinking (?:about|of)|going to|imagine|suppose|eventually|when (?:i|we)|how|why (?:can|could|would)|what (?:if|does|did)|did (?:you|we)|i said that|we could|i could|for example|the command|(?:i|we|you) (?:can |will |might )?say|is what i said)\b/
const deferred =
  /\b(?:tomorrow|next (?:week|month|year|time)|in (?:a|\d+|one|two|three|five|ten|a few) (?:minutes?|seconds?|hours?|days?))\b/
const canceled =
  /\b(?:cancel|stop|never mind|nevermind|(?:don'?t|do not) do (?:that|anything)|no undo$|ignore that|scratch that|hold on|no wait)\b|(?:^| )(?:actually |sorry )?(?:no|wait)$/
const lead =
  /^(?:(?:okay|ok|oh|alright|yeah|yes|yep|please|actually|just|so|and|then|also|or|now|well|maybe|probably|like|instead|no|nice|great|sure|can (?:we|you|i)|could (?:we|you|i)|would you|will you|do (?:we|you)|why don'?t we|let'?s|let us|we should|you should|we need to|i'?d like to|i want to)\s+)+/
const fontPattern =
  /\b((?:a ?b ?c )?(?:areal|arial|aerial|ariel|a real|a riel)|helvetica(?: neue)?|times(?: new roman)?|georgia|courier(?: new)?|futura)\b/
const namedColor = new RegExp(
  '\\b(' +
    [
      ...colors,
      'black',
      'mixed',
      'multicolored',
      'multicoloured',
      'multi colored',
      'different colors',
      'original colors',
      'all the colors',
      'colorful',
    ].join('|') +
    ')\\b',
  'g',
)

function normalize(raw) {
  return (
    raw
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9'%]+/g, ' ')
      .replace(/\b(?:u+m+|u+h+|e+r+m*|h+m+|ah+)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b(?:i d e p|i d ep|i dep|id ep)\b/g, 'idep')
      .replace(/\btype set\b/g, 'typeset')
      // Keep phonetic repairs inside the syntax of a design instruction.
      .replace(/\b(?:hill|hell|hel) ?v(?:e|i)tica\b/g, 'helvetica')
      .replace(/\b(use|in|font|try) hel{1,2} ?v(?:e|i)? ?ti(?:ck|c)et$/, '$1 helvetica')
      .replace(/\btext(?:arial|erial| aerial| area)$/, 'text arial')
      .replace(
        /\b(use|try|font|text to|typeface to|font to|typeset in) g(?:io|eo)rgio$/,
        '$1 georgia',
      )
      .replace(/\bfutur$/, 'futura')
      .replace(/\bsaid the (title|text|heading) in\b/, 'set the $1 in')
      .replace(/\b(stickers|circles|dots|shapes) glue$/, '$1 blue')
      .replace(/\b(2|two) t(?:a|u)cks at the bottom\b/, '$1 texts at the bottom')
      .replace(
        /\b(?:love to|left to) line (?=(?:all|the|those|this|these) (?:the )?text\b)/g,
        'left align ',
      )
      .replace(/\b(?:a stick or two|a stick or)$/, 'a sticker')
      .replace(
        /\b(left|right) (?:(?:a|the) )?line (?=(?:all|the|those|this|these|them|text)\b)/g,
        '$1 align ',
      )
      .replace(/\b(?:center|centre)\b/g, 'center')
      .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (_, n) => ordinals[n - 1] || n)
      .replace(/(?: (?:please|actually|too|as well|instead|for (?:me|us)|again|here|now))+$/, '')
  )
}

function request(raw) {
  const s = normalize(raw)
  if (/\b(?:no more|except|apart from|excluding|besides|other than)\b/.test(s)) return ''
  // A natural aside can precede a request in the same audio chunk.
  const opening = /\b(?:(?:can|could|would|will) (?:you|we)|let'?s|let us|maybe we (?=add ))\b/
  const start = /^(?:the )?(?:bottom (?:two|2)|(?:two|2) \w+ at the bottom)/.test(s)
    ? 0
    : s.match(opening)?.index
  if (
    start &&
    (negation.test(s.slice(0, start)) || hypothetical.test(s.slice(0, start))) &&
    !/\b(?:okay|now|never mind|nevermind|and then) *$/.test(s.slice(0, start))
  )
    return ''
  const body = (start ? s.slice(start) : s)
    .replace(/^maybe we add /, 'add ')
    .replace(/^i want you to /, '')
    .replace(lead, '')
    .replace(/^i want (?:the )?(title|text|font|names|stickers) to (?:look|be) /, 'make $1 ')
    .replace(/^(?:the )?(title|text|font|names|stickers|acronym|idep) should be /, 'make $1 ')
    .replace(
      /^((?:the )?(?:bottom (?:two|2)|(?:two|2) \w+ at the bottom).*) let'?s make them /,
      'make $1 ',
    )
  if (/^have (?:we|you|they|i|to|there|these been|those been)\b/.test(body)) return ''
  if (negation.test(body) || hypothetical.test(body) || deferred.test(body)) return ''
  return body
}

function role(s) {
  if (/\b(?:selected|my selection|the selection|what i selected)\b/.test(s)) return 'picked'
  if (/\b(?:title|heading|headline|top (?:line|text))\b/.test(s)) return 'title'
  if (/\b(?:names?|byline|authors?)\b/.test(s)) return 'names'
  if (/\b(?:idep|acronym|initials|abbreviation)\b/.test(s)) return 'acronym'
  if (
    /\b(?:bottom (?:texts?|lines)|(?:texts?|lines|blocks) (?:at|in|on|near) the bottom|(?:bottom|last|lower) (?:two|2)(?: (?:lines|texts?|blocks))?)\b/.test(
      s,
    )
  )
    return 'bottomText'
  if (/\b(?:last (?:line|block)|bottom line)\b/.test(s)) return 'lastLine'
  const n = s.match(/\b(?:line|block) (one|two|three|four|five|\d+)\b/)?.[1]
  if (n) return 'line:' + (units.indexOf(n) > 0 ? units.indexOf(n) : +n)
  const rank = s.match(/\b(first|second|third|fourth|fifth) (?:line|block|text)\b/)?.[1]
  if (rank) return 'line:' + indexOf(rank)
  if (/\b(?:texts?|lines|paragraphs?|writing|words|blocks)\b/.test(s)) return 'text'
  if (/\boriginals?\b/.test(s)) return 'originals'
  if (/\b(?:batch|new ones|ones (?:you|we) (?:just )?added)\b/.test(s)) return 'lastBatch'
  if (/\bstickers?\b/.test(s)) return 'stickers'
  if (shape.test(s)) return 'shapes'
  if (/\beverything\b/.test(s)) return 'all'
  return 'selection'
}

function fontName(s) {
  const match = s.match(fontPattern)
  if (!match) return
  const name = match[1]
  if (
    /^(?:times|a real)$/.test(name) &&
    s !== name &&
    !/\b(?:font|typeface|try|use|in|to) (?:times|a real)$/.test(s)
  )
    return
  if (/^(?:a real|a riel)$/.test(s)) return
  if (/^a/.test(name)) return 'ABC Areal'
  return name[0].toUpperCase() + name.split(' ')[0].slice(1)
}

function numberIn(s) {
  const words = s.split(' ')
  for (const [i, w] of words.entries()) {
    if (/^\d+$/.test(w)) return +w
    const digit = units.indexOf(w),
      tensPlace = tens.indexOf(w)
    if (digit >= 0 && words[i + 1] !== 'hundred') return digit
    if (tensPlace >= 2)
      return tensPlace * 10 + Math.max(0, units.slice(0, 10).indexOf(words[i + 1]))
    if (w === 'hundred') return 100
    if (w === 'dozen') return 12
    if (w === 'couple') return 2
    if (w === 'few') return 5
  }
}

function colorIn(s) {
  const names = [...new Set(s.match(namedColor))]
  if (names.length > 1) return null
  const [color] = names
  return !color || colors.includes(color) || color === 'black' ? color : 'mixed'
}

// Quoted text stays literal, including embedded conjunctions and commands.
function replacement(raw) {
  raw = raw
    .replace(
      /^(.*?\b(?:change|set|replace|correct|fix|rename)) (?:my|our) (title|heading|text|names)\b/i,
      '$1 the $2',
    )
    .replace(/\bto (?:say|read) (?=['"“])/i, 'to ')
    .replace(/'([^']+)'$/, '“$1”')
  const match =
    raw.match(
      /\b(?:(title|heading|text|names|line (?:one|two|three|\d+)|last line|it|that) should (?:say|read)|(?:have|make) (?:it|this|that) say)[, :]+(.+)$/i,
    ) ||
    raw.match(
      /\b(?:change|set|replace|correct|fix|rename) (?:the )?(title|heading|text|names|line (?:one|two|three|\d+)|last line) (?:to|with) (["“].+["”])$/i,
    )
  if (match) {
    if (!request(raw.slice(0, match.index + match[0].length - match[2].length))) return
    const target = (match[1] || 'text').toLowerCase()
    const aliases = {
      heading: 'title',
      'last line': 'last',
      it: 'text',
      that: 'text',
      'line one': '1',
      'line two': '2',
      'line three': '3',
    }
    return correction(
      aliases[target] || target.replace(/^line /, ''),
      match[2].replace(/[?.!]$/, ''),
    )
  }
  const s = request(raw)
  if (!s) return
  if (
    !/^(?:change|set|replace|correct|fix|rename|(?:the )?(?:title|heading|names|text|last line|line \w+|it|that) should)\b/.test(
      s,
    )
  )
    return
  if (
    /\b(?:instead of|bigger|smaller|larger|size|pixels?|px|points?|pt|bold|opacity|full form|short form|\d+)\b/.test(
      s,
    )
  )
    return
  if (
    !/["“]/.test(raw) &&
    (fontName(s) || colorIn(s)) &&
    (!/\band\b/.test(s) ||
      /\band (?:then |also )?(?:make|set|move|use|align|left|right|try|add|turn)\b/.test(s))
  )
    return
  if (/\b(?:name|line|title|text|names) to (?:be )?(?:an? )?\w$/.test(s)) return
  const edit = commands(raw)[0]
  if (edit?.kind === 'correct') return edit
}

function amendment(s) {
  const key = s.match(/\b(first|second|third|fourth|fifth) (?:name|word)\b/)?.[1]
  const target = role(s)
  const edit = { kind: 'amend', targets: [target === 'selection' ? 'text' : target] }
  if (key) edit.word = indexOf(key)
  const words = s
    .replace(
      /\b(?:in|of) (?:the )?(?:(?:first|second|third|fourth|fifth) )?(?:name|word|title|heading|names|text)\b/,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
  const swap = words.match(
    /^(?:change|turn|replace|fix|correct) (?:the )?(?:letter |word )?(\w+) (?:to(?: be| say)?|into|with) (?:an? )?(\w+)$/,
  )
  if (swap && !/^(?:it|them|this|that|title|names|text|size|font|those|these|idep)$/.test(swap[1]))
    return { ...edit, from: swap[1], to: swap[2] }
  const instead = words.match(
    /\b(?:should be|put|use|type|tap) (?:an? )?(\w+) instead of (?:an? |the )?(\w+)$/,
  )
  if (instead) return { ...edit, from: instead[2], to: instead[1] }
  const remove = words.match(
    /^(remove|delete|capitalize) (?:the )?(?:(first|second|third|fourth|fifth) )?(?:word |letter )?(\w+)$/,
  )
  if (
    !remove ||
    shape.test(remove[3]) ||
    /^(?:it|that|those|this|these|them|selection|text|title|names|everything)$/.test(remove[3])
  )
    return
  const from = /^(dash|hyphen)$/.test(remove[3]) ? '-' : remove[3]
  if (remove[2]) edit.occurrence = indexOf(remove[2])
  if (remove[1] === 'capitalize') edit.capitalize = true
  return { ...edit, from, to: edit.capitalize ? from.toUpperCase() : '' }
}

// Match one letter, one whole word or a named punctuation mark. A repeated
// letter needs an ordinal or a narrower reference rather than a guess.
export function amendText(text, edit) {
  const { from, to, occurrence, word } = edit
  if (!text || !from || typeof to !== 'string' || !/^[-\p{L}\d]+$/u.test(from)) return
  const tokens = [...text.matchAll(/[\p{L}\d]+/gu)]
  const within = word ? tokens[word - 1] : null
  if (word && !within) return
  const source = within ? within[0] : text
  const matches =
    from.length === 1
      ? [...source.matchAll(new RegExp(from === '-' ? '[-–—]' : from, 'giu'))]
      : [...source.matchAll(/[\p{L}\d]+/gu)].filter(
          (m) => m[0].toLowerCase() === from.toLowerCase(),
        )
  const hit = occurrence ? matches[occurrence - 1] : matches.length === 1 ? matches[0] : null
  if (!hit) return
  const i = (within?.index || 0) + hit.index
  const replacement = edit.capitalize
    ? hit[0][0].toUpperCase() + hit[0].slice(1)
    : /^[A-Z]/.test(hit[0])
      ? to.slice(0, 1).toUpperCase() + to.slice(1)
      : to
  const before = text.slice(0, i),
    after = text.slice(i + hit[0].length)
  const next = (before + replacement + after).replace(/ {2,}/g, ' ').trim()
  if (next && next !== text) return next
}

function repeat(s, color) {
  const region = s.match(/\b(right|left|top|bottom|center)\b/)?.[1]
  const attrs = color ? { color } : {}
  if (
    /^(?:make (?:it |that |them |those )?|give (?:us|me) |a little |a few )?(?:half as many|half that many|halve|half of (?:those|them)|cut (?:it|that|those|them) in half|twice as many|double the (?:number|count)|fewer)(?: (?:dots|stickers|circles|shapes|of|them|those|these|that|batch))*$/.test(
      s,
    )
  ) {
    const factor = /\b(?:twice|double)\b/.test(s) ? 2 : s.includes('fewer') ? 0.75 : 0.5
    return { kind: 'batch', target: 'last', factor, ...attrs }
  }
  const count = numberIn(s)
  if (
    /^(?:cut|set|bring|reduce|change|make)\b.*\b(?:down to|count to|group to|batch to|total to)\b/.test(
      s,
    )
  )
    return count != null && count <= 120
      ? { kind: 'batch', target: 'last', count, ...attrs }
      : undefined
  // Only accept a quantity when the object is a known shape or omitted.
  // “add more time” and “more details” should never scatter stickers.
  const amount = s.replace(
    /^(?:add|give (?:us|me)|put|make|draw|place|scatter|sprinkle|generate|create|repeat|duplicate|i'?d like) /,
    '',
  )
  const verb = amount !== s
  const more = /\b(?:more|extra|additional|another|bunch|lots|lot|ton|tons)\b/.test(amount)
  if (/^make .*stickers? more colorful$/.test(s)) return
  // Quantifiers alone also occur in room conversation.
  if (!verb && (!more || !/\bmore\b/.test(amount))) return
  if (
    !more &&
    /^(?:make|draw|create) /.test(s) &&
    (count == null || !shape.test(s) || /\b(?:stickers?|circles?|dots?) \d+/.test(s))
  )
    return
  if (!more && !shape.test(s) && count == null) return
  const rest = amount.replace(namedColor, '').split(' ').filter(Boolean)
  if (
    !rest.every(
      (w) =>
        units.includes(w) ||
        tens.includes(w) ||
        /^\d+$/.test(w) ||
        /^(?:hundred|couple|few|dozen|bunch|extra|additional|another|lot|lots|ton|tons|more|many|much|way|some|a|an|the|of|them|these|those|that|this|it|our|like|all|whole|over|on|onto|to|at|around|across|side|right|left|top|bottom|center|page|slide|canvas|place|everywhere|anywhere|in|there|here|stickers?|dots?|shapes?|circles?)$/.test(
          w,
        ),
    )
  )
    return
  if (count === 0 || count > 120) return
  if (!more && /\b(?:these|those|that|them|this)\b/.test(amount)) return
  const target = amount.includes('sticker') ? { target: 'stickers' } : {}
  return {
    kind: 'add',
    ...(count != null
      ? { count }
      : /\b(?:another|sticker|circle|dot)\b/.test(s)
        ? { count: 1 }
        : {}),
    ...target,
    ...(region ? { region } : {}),
    ...attrs,
  }
}

function layout(s, targets) {
  if (
    /^(?:reduce|decrease|increase|tighten|widen|shrink|expand|close)\b.*\b(?:gap|space|spacing)\b/.test(
      s,
    )
  )
    return {
      kind: 'spacing',
      targets,
      delta: (/^(?:increase|widen|expand)/.test(s) ? 1 : -1) * (numberIn(s) || 8),
    }
  const same = s.match(/^use the same (size|font|color|opacity) as (.+)$/)
  if (same && role(same[2]) !== 'selection')
    return { kind: 'match', targets: ['selection'], reference: role(same[2]), property: same[1] }
  const comparison = s.match(
    /^(?:match|make|set|give|keep) (.+?) (?:to )?(?:the )?same (size|font|color|opacity) as (.+)$/,
  )
  if (comparison) {
    const [, source, property, ref] = comparison
    const reference = role(ref)
    if (reference !== 'selection')
      return { kind: 'match', targets: roles(source), reference, property }
  }
  if (/^(?:match|make|set|give|keep|all (?:the )?text)\b.*\bsame size\b/.test(s))
    return { kind: 'equalSize', targets: targets[0] === 'all' ? ['text'] : targets }
  if (/^match\b.*\bto\b/.test(s)) {
    const [source, ref] = s.split(/\bto\b/)
    const reference = role(ref)
    if (reference !== 'selection')
      return {
        kind: 'match',
        targets: roles(source),
        reference,
        property: /font/.test(source) ? 'font' : 'size',
      }
  }
  const base = { kind: 'layout', targets }
  if (/^(?:align|(?:right|left|center) align|line up)\b/.test(s)) {
    const edge = /\bright\b/.test(s) ? 'right' : /\bcenter\b/.test(s) ? 'centerX' : 'left'
    const relative = s.match(
      /^(.+?) (?:with|to) (?:the )?(?:(?:left|right) edge of (?:the )?)?(.+)$/,
    )
    if (relative && role(relative[2]) !== 'selection')
      return {
        ...base,
        operation: 'align',
        edge,
        targets: roles(relative[1]),
        reference: role(relative[2]),
      }
    return { ...base, operation: 'align', edge }
  }
  if (/^center\b/.test(s)) return { ...base, operation: 'center' }
  if (/^(?:stack|arrange)\b/.test(s) || /^make\b.*\b(?:row|column)$/.test(s)) {
    const gap = numberIn(s.match(/\b(?:with|gap of) (.+)$/)?.[1] || '') ?? 16
    return {
      ...base,
      operation: 'stack',
      direction: s.includes('row') ? 'row' : 'column',
      gap,
      align: 'start',
    }
  }
  if (
    !/^(?:move|shift|nudge|slide|bring|push|put|place|(?:a )?(?:little )?(?:bit )?further)\b/.test(
      s,
    )
  )
    return
  const direction = s.match(/\b(?:up|down|left|right|top|bottom|center)\b/g)?.at(-1)
  if (!direction) return
  if (direction === 'center') return { ...base, operation: 'center' }
  if (
    (/^(?:put|place)\b.*\b(?:on|at|to) (?:the )?(?:left|right)(?: edge| side)?$/.test(s) ||
      /\b(?:left|right) (?:edge|side)$/.test(s)) &&
    !/\b(?:little|bit|further|pixels?|slightly|nudge|\d+)\b/.test(s)
  )
    return { ...base, operation: 'place', reference: 'slide', edge: direction }
  if (direction === 'top' || direction === 'bottom') {
    if (/\b(?:at|on|to) (?:the )?(?:top|bottom)(?: edge)?$/.test(s))
      return { ...base, operation: 'place', reference: 'slide', edge: direction }
    return
  }
  const step =
    numberIn(s.match(/\bby ([\w ]+)$/)?.[1] || '') ??
    numberIn(s.match(/\b(\d+|[a-z]+(?: [a-z]+)?) ?(?:pixels?|px|points?)\b/)?.[1] || '') ??
    (/\b(?:nudge|slightly|bit|little|touch|further)\b/.test(s) ? 16 : 48)
  const axis = direction === 'up' || direction === 'down' ? 'dy' : 'dx'
  return {
    ...base,
    operation: 'move',
    [axis]: step * (direction === 'up' || direction === 'left' ? -1 : 1),
  }
}

function relativeScale(s) {
  const slight = /\b(?:bit|little|slightly|touch)\b/.test(s)
  const percent = s.match(/\b(\d+)(?:%| percent) (bigger|larger|smaller)/)
  if (percent) return 1 + ((percent[2] === 'smaller' ? -1 : 1) * percent[1]) / 100
  if (/\b(?:twice as big|twice as large|double the size|double its size)\b/.test(s)) return 2
  if (/\bhalf (?:the size|as big)\b/.test(s)) return 0.5
  if (/\b(?:bigger|larger|large|big|grow|enlarge)\b/.test(s)) return slight ? 1.1 : 1.25
  if (/\b(?:smaller|small|shrink)\b/.test(s)) return slight ? 0.9 : 0.8
}

function roles(s) {
  const parts = s.split(' and ').map(role)
  return parts.length > 1 &&
    parts.every((id) => /^(?:names|title|acronym|lastLine|line:\d+)$/.test(id))
    ? [...new Set(parts)]
    : [role(s)]
}

function parseClause(s) {
  if (!s) return
  if (
    /^(?:undo(?: it| that| the last (?:edit|change|thing)| the font)?|go back (?:one step|one edit)|change the font back|keep the font as it was)$/.test(
      s,
    )
  )
    return { kind: 'undo' }
  const targets = roles(s)
  const font = fontName(s),
    color = colorIn(s)
  const explicit =
    /^(?:make|keep|use|try|set|turn|type|convert|change|transform|replace|render|clean up|show|see|switch|put|write|choose|pick|give|go with|do|apply|test|have)\b/.test(
      s,
    )
  if (
    /^(?:change|set|use|make|keep|try|write|show|give|spell|expand|full form|short form)\b/.test(s)
  ) {
    if (/\bshort (?:form|name|version)\b/.test(s)) return { kind: 'shorten' }
    if (
      /\b(?:full (?:form|name|title|version)|pull form|spell (?:it |that |this |idep )?out|write (?:it |that |this |idep )?out)\b/.test(
        s,
      ) ||
      /^expand(?: the)?(?: name| acronym| abbreviation| initials| idep| it| that| this)?$/.test(s)
    )
      return { kind: 'expand' }
  }
  if (
    font &&
    (explicit ||
      fontPattern.exec(s)?.[0] === s ||
      /^(?:to|in|font) /.test(s) ||
      /^(?:typeset|transcribe|digitize)\b/.test(s))
  ) {
    if (
      /\b(?:as a|city|state of|travel|visit|york times|times a|how many times|aerial (?:view|photo|shot|image)|real (?:example|thing|project))\b/.test(
        s,
      )
    )
      return
    return targets[0] === 'selection' ||
      /^(?:typeset|transcribe|digitize)\b/.test(s) ||
      /\bhandwriting\b/.test(s)
      ? { kind: 'typeset', font }
      : { kind: 'style', font, targets }
  }
  if (
    /^(?:typeset|transcribe|digitize)\b/.test(s) ||
    (explicit &&
      /\b(?:(?:to|into|as) (?:editable |typed |printed )?text|make (?:it|this|that) text|same font(?! as)|type (?:it|that|this|these|them)(?: up| out)?|convert (?:my |the |this )?handwriting)\b/.test(
        s,
      ))
  )
    return { kind: 'typeset' }
  if (/^(?:take|delete|remove|erase)\b/.test(s)) {
    const stray = s.match(
      /^(?:take|delete|remove|erase) (?:that |the |this )?(?:stray |extra |little |small )?(?:mark|stroke|drawing|scribble|line) (?:on|over|off|on top of) (?:(?:the|that|this|my) )?(?:(\w+) )?(?:sticker|dot|circle)$/,
    )
    if (stray) {
      if (!stray[1]) return { kind: 'strayOnShape' }
      if (colors.includes(stray[1])) return { kind: 'strayOnShape', color: stray[1] }
      return
    }
    if (
      /^(?:remove|erase|delete) (?:that|the) (?:stray |extra )?(?:mark|stroke|drawing)(?: at the bottom)?$/.test(
        s,
      )
    )
      return { kind: 'delete', targets: ['lastDrawn'] }
    if (
      /^(?:take|delete|remove|erase) (?:all (?:of )?)?(?:(?:the|those|these|our) )?(?:stickers|circles|dots|selection|selected text|title|names)(?: out)?$/.test(
        s,
      )
    )
      return { kind: 'delete', targets }
  }
  if (color === null) return
  const repeated = repeat(s, color)
  if (repeated) return repeated
  const placement = layout(s, targets)
  if (placement) return placement
  if (
    (explicit && /\b(?:on|to|in) (?:a |the )?(?:same|one|1|single) line\b/.test(s)) ||
    s === 'on the same line'
  )
    return { kind: 'edit_text', operation: 'one_line', targets }
  const spokenSize = s.match(/\b([a-z]+(?: [a-z]+)?) (?:pixels?|points?|pt|px)$/)
  const exactSize = spokenSize && numberIn(spokenSize[1])
  const size = s.match(
    /\b(?:size |like |to |it |them |that |this |those |these |title |heading |headline |text |names )(\d+)(?: ?(?:px|pt|pixels?|points?))?$/,
  )
  const scale = relativeScale(s)
  const style =
    explicit ||
    /^(?:color|paint|resize|shrink|grow|enlarge|bold|unbold|increase|decrease|the text with)\b/.test(
      s,
    ) ||
    /^(?:even |a (?:little |little bit |bit )|slightly )?(?:bigger|larger|smaller)$/.test(s)
  if (style && (scale || color || size || exactSize || /\b(?:bold|unbold)\b/.test(s))) {
    const edit = { kind: 'style', targets }
    if (scale) edit.scale = scale
    if (exactSize && exactSize >= 12 && exactSize <= 240) edit.size = exactSize
    if (size && +size[1] >= 12 && +size[1] <= 240) edit.size = +size[1]
    if (color) edit.color = color
    if (/\b(?:bold|unbold)\b/.test(s)) edit.bold = s.includes('unbold') ? '' : '*'
    if (
      Object.keys(edit).length > 2 &&
      !(color && /(?:stickers?|circles?|dots?)$/.test(s) && /\b(?:into|these|those|them)\b/.test(s))
    )
      return edit
  }
  if (/^make (?:all )?the (?:stickers|circles|dots)$/.test(s)) return
  if (
    (explicit || /^(?:stickers?|circles?|dots?)$/.test(s)) &&
    /\b(?:stickers?|circles?|dots?)(?: (?:like|from|on|as|we) .+)?$/.test(s)
  ) {
    if (/\b(?:this|that|it|one) (?:into |as |to )?(?:a )?sticker$/.test(s))
      return {
        kind: 'convert',
        object: 'sticker',
        targets: ['lastDrawn'],
        ...(color ? { color } : {}),
      }
    return { kind: 'stickers', ...(color ? { color } : {}) }
  }
  return amendment(s)
}

// Only join adjacent clips for unfinished style requests. A bare color
// cannot change the slide by itself or after narration or cancellation.
function continuation(previous, text) {
  const first = request(
    previous
      .split(/[.!?;]+/)
      .filter((s) => s.trim())
      .at(-1) || '',
  )
  if (
    !/^(?:make|set|change) (?:the|(?:all )?the (?:stickers|circles|dots|text|title|names|font))$/.test(
      first,
    )
  )
    return
  if (negation.test(normalize(previous)) || hypothetical.test(normalize(previous))) return
  const next = request(text)
  if (!next || next.split(' ').length > 10) return
  if (
    /^(?:a |the |to |to be |in )?(?:blue|red|yellow|pink|orange|green|lime|black|multicolored|bold|bigger|smaller|larger)$/.test(
      next,
    ) ||
    fontPattern.exec(next)?.[0] === next
  )
    return parseClause(first + ' ' + next)
  if (first.endsWith(' the') && /^(?:to )?(?:text|name|title|heading|stickers?)\b/.test(next)) {
    const edit = parseClause(first + ' ' + next.replace(/^to /, ''))
    if (edit?.kind === 'style') return edit
  }
}

export function parseLocal(text, previous = '') {
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) return []
  const edits = []
  for (const match of text.matchAll(/(?:["“][^"”]*["”]|[^.!?;"“])+/g)) {
    const sentence = match[0]
    // ASR sometimes drops the modal in a direct question. A declarative
    // "we add ..." stays narration even if it names a valid tool.
    const phrase =
      text[match.index + sentence.length] === '?'
        ? sentence.trim().replace(/^we (?=add\b)/i, 'can we ')
        : sentence.trim()
    if (!phrase) continue
    const normalized = normalize(phrase.replace(/["“][^"”]*["”]/g, ' '))
    if (canceled.test(normalized)) {
      previous = ''
      edits.length = 0
      continue
    }
    const literal = (previous && continuation(previous, phrase)) || replacement(phrase)
    previous = phrase
    if (literal) {
      edits.push(literal)
      continue
    }
    const parts = phrase.split(
      /\b(?:and then|then|and)\s+(?=(?:also |please |just |now |actually |um[, ]+)?(?:can|could|let|add|give|make|put|move|use|try|turn|convert|change|half as many|twice as many|align|center|left align|right align|set|expand|spell|scatter|sprinkle|typeset)\b)|,\s*(?=(?:add|make|turn|then|use|try|change|move|align|center|actually|can we|can you)\b)/i,
    )
    if (
      parts.length > 1 &&
      (negation.test(normalized) || hypothetical.test(normalized) || deferred.test(normalized)) &&
      !/\b(?:and then |if i want(?:ed)? some \w+,\s*)(?:can|could) (?:we|you)\b/i.test(phrase)
    )
      continue
    for (const part of parts) {
      let body = request(part)
      if (!body) continue
      if (edits.at(-1)?.kind === 'add' && /^i (?:had )?like (?:\w+ ){1,2}more$/.test(body))
        body = body.replace(/^i (?:had )?like /, '')
      const quoted = part.match(/\b(?:remove|delete) (?:the )?(?:\w+ )?["“](\w+)["”]$/i)
      const edit = quoted ? amendment(body) : parseClause(body)
      if (!edit) continue
      const prev = edits.at(-1)
      if (JSON.stringify(edit) === JSON.stringify(prev)) continue
      // Corrections inside one breath should apply once.
      if (prev?.kind === 'add' && edit.kind === 'add') edits.pop()
      if (prev?.kind === 'typeset' && edit.kind === 'typeset') edits.pop()
      if (edits.length && edit.targets?.[0] === 'selection')
        edit.targets =
          prev.targets && ['equalSize', 'spacing'].includes(edit.kind) ? prev.targets : ['result']
      edits.push(edit)
    }
  }
  if (edits.length > 12 || (edits.length > 1 && edits.some((e) => e.kind === 'undo'))) return []
  return edits
}
