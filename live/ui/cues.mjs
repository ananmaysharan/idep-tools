export const cues = [
  { prompt: 'Mark-making for creative thinking', x: 121, y: 126, size: 96, spacing: -0.02 },
  {
    prompt: 'Neha + Ananmay',
    text: 'Neha Sajja + Ananmay Sharan',
    x: 121,
    y: 812,
    size: 60,
    spacing: -0.022,
  },
  { prompt: 'IDEP', x: 123, y: 899, size: 60, spacing: -0.022 },
]
export const fullName = 'Independent Design Engineering Project'
export const fonts = {
  'ABC Areal': 'Areal, Arial, sans-serif',
  Helvetica: 'Helvetica, "Helvetica Neue", Arial, sans-serif',
  Georgia: 'Georgia, serif',
  Times: '"Times New Roman", serif',
  Courier: '"Courier New", monospace',
  Futura: 'Futura, "Century Gothic", sans-serif',
}
export function command(phrase) {
  const s = phrase
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
  if (/\b(don t|dont|do not|stop|no more|never|not now|cancel)\b/.test(s)) return
  // Converting the marks in front of us is distinct from generating more.
  if (/^(?:actually )?undo(?: that| it| the last edit)?$/.test(s.trim())) return 'undo'
  if (
    /\b(more|another bunch|a few extra|a bunch of|lots of)\b/.test(s) &&
    /\b(add|give|make|put|draw|place|scatter|generate|create)\b|^(more|a bunch more)\b/.test(s)
  )
    return 'more'
  if (
    /\b(stickers?|circles?|dots?)\b/.test(s) &&
    /\b(make|turn|convert|change|transform|replace|like our|use|render|(?:can|could) (?:we|you) (?:see|try)|show me|add some|create|into|clean up)\b|^(stickers?|circles?|dots?)( please)?$/.test(
      s,
    )
  )
    return 'stickers'
  if (/\b(full (form|name|version|title)|expand|spell (it|that) out|write (it|that) out)\b/.test(s))
    return 'expand'
  if (/\b(areal|arial|aerial|a real|a riel|abc aerial|a b c arial|ariel)\b/.test(s))
    return 'ABC Areal'
  if (/\b(times new roman|times)\b/.test(s)) return 'Times'
  const font = Object.keys(fonts).find((name) => s.split(' ').includes(name.toLowerCase()))
  if (font) return font
  if (
    /\b(typeset|type set|convert to text|into text|make (this|that|it) text|use the same font)\b/.test(
      s,
    )
  )
    return 'typeset'
}

// One speech clip can contain several instructions. Keep their spoken order.
export function commands(phrase) {
  const edit = spokenCorrection(phrase)
  if (edit) return [edit]
  const parts = phrase.split(/(?:[.!?;,]+|\b(?:and then|then|and)\b)/i)
  const actions = parts.map(command).filter(Boolean)
  return [...new Set(actions.length ? actions : [command(phrase)].filter(Boolean))]
}

// Keep dictated replacement text intact, even if it includes another command.
export function correction(target, replacement) {
  if (typeof target !== 'string' || typeof replacement !== 'string') return
  const text = replacement
    .trim()
    .replace(/(?<!\.)\.$/u, '')
    .replace(/^["“](.+)["”]$/, '$1')
    .replace(/\s+hyphen\s+/gi, '-')
    .replace(/^(\p{Lu}\p{L}*) plus (\p{Lu}\p{L}*)$/u, '$1 + $2')
  if (!text || text.length > 500 || /[\r\n]/.test(text)) return
  if (!/^(title|names|last|text|[1-9]\d?)$/.test(target)) return
  return { kind: 'correct', target, text }
}

function spokenCorrection(phrase) {
  if (/\b(don['’]?t|do not|never|cancel|shouldn['’]?t)\b/i.test(phrase)) return
  const match = phrase.match(
    /\b(?:(?:change|set|replace|correct|fix|rename) (?:the )?(title|heading|names|text|last line|line (?:one|two|three|\d+)) (?:to|with)|(?:the )?(title|heading|names|text|last line|line (?:one|two|three|\d+)|it|that) should (?:say|read|be))[, :]+(.+)$/i,
  )
  if (!match) return
  const key = (match[1] || match[2]).toLowerCase().replace(/^line /, '')
  const targets = {
    one: '1',
    two: '2',
    three: '3',
    heading: 'title',
    'last line': 'last',
    it: 'text',
    that: 'text',
  }
  const text = match[3].replace(/[?.!]$/, '').replace(/^["“](.+)["”]$/, '$1')
  return correction(targets[key] || key, text)
}

export function correctionIndex({ texts, positions }, { target, text }) {
  if (target === 'last') return texts.length - 1
  if (/^\d+$/.test(target)) return Number(target) - 1
  if (target === 'title' || target === 'names') {
    const slot = target === 'title' ? 0 : 1
    const i = positions.findIndex((box) => box?.slot === slot)
    if (i !== -1) return i
    return positions.some((p) => p?.slot !== undefined) ? -1 : slot
  }
  if (texts.length === 1) return 0
  // Resolve “it should say…” by matching the spoken words to an existing line.
  // If two lines fit equally well, ask for a line number instead of guessing.
  const words = (s) => s.toLowerCase().match(/[\p{L}\d]+/gu) || []
  const replacement = new Set(words(text))
  const scores = texts.map((s) => {
    const row = new Set(words(s))
    return (
      [...row].filter((word) => replacement.has(word)).length /
      Math.max(1, row.size, replacement.size)
    )
  })
  const best = Math.max(...scores)
  return best >= 0.4 && scores.indexOf(best) === scores.lastIndexOf(best)
    ? scores.indexOf(best)
    : -1
}

// Dictation often lowercases the words after “should say”. Only supply
// missing capitalization on a heading, preserving any explicit mixed case.
export function headingCase(text) {
  if (/\p{Lu}/u.test(text)) return text
  return text.replace(/\p{L}+/gu, (word, index) => {
    if (index && /^(a|an|and|as|at|by|for|in|of|on|or|the|to|with)$/.test(word)) return word
    return word[0].toUpperCase() + word.slice(1)
  })
}
