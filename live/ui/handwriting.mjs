import { words } from './grouping.mjs'
import { bounds } from './stickers.mjs'
// A second reading only has value if there is a clear gap around the word.
// Order the boxes horizontally but preserve stroke order within each crop.
function wordCrops(lines, count) {
  const crops = words(lines, count)
  return crops.length === count ? crops : null
}

// Keep PencilKit's sentence reading. For possible proper names, verify
// one-letter disagreements against both the optical line and a word crop.
// This uses no vocabulary, slide metadata, or expected sequence.
export async function chooseReading(lines, pen, optical, readCrop, readNative) {
  if (!pen?.text.trim()) return optical || pen
  // The readers may disagree about spaces within a name or fuse a
  // separator with its neighbors. Isolate both sides using the pen gaps.
  const pair = pen.text.match(/^(\p{L}+)\s*\+\s*(\p{L}+)$/u)
  const otherPair = optical?.text.match(/^(\p{L}+)\s*\+\s*(\p{L}+)$/u)
  if (pair && otherPair) {
    const bins = words(lines, 3)
    const separator =
      bins.length === 3
        ? 1
        : bins.findIndex(
            (bin, i) =>
              i > 0 &&
              i < bins.length - 1 &&
              bin.length === 2 &&
              bounds(bin).width <= bounds(lines).height * 0.75,
          )
    if (separator > 0) {
      const parts = [pair[1], pair[2]]
      for (let i = 0; i < 2; i++) {
        const crop = i ? bins.slice(separator + 1).flat() : bins.slice(0, separator).flat()
        const current = parts[i],
          other = otherPair[i + 1]
        if (readNative && /^\p{Ll}/u.test(current)) {
          const isolated = (await readNative(normalizeInk(crop)))?.text?.replace(/\s/g, '')
          if (isolated?.toLowerCase() === current.toLowerCase() || isolated === other) {
            parts[i] = isolated
            continue
          }
        }
        // Only accept a single disputed letter when a tighter line and
        // an isolated word also agree. Never assume a particular spelling.
        if (
          !readCrop ||
          current === other ||
          !/^\p{Lu}\p{Ll}{2,}$/u.test(other) ||
          current.length !== other.length ||
          [...current.toLowerCase()].filter((c, j) => c !== other[j].toLowerCase()).length > 1
        )
          continue
        const tight = lines.map((line) => line.map(([x, y]) => [x * 0.7, y]))
        const check = (await readCrop(tight))?.text?.split('+')[i]?.trim()
        if (check === other && (await readCrop(normalizeInk(crop)))?.text?.trim() === other)
          parts[i] = other
      }
      return { ...pen, text: parts.join(' + ') }
    }
  }
  if (!optical?.text.trim() || pen.text === optical.text) return pen
  // Resolve spacing only when the letters agree and physical gaps support
  // the optical word boundaries. Keep the original case and punctuation.
  if (
    pen.text.replace(/\s/g, '') === optical.text.replace(/\s/g, '') &&
    wordCrops(lines, optical.text.trim().split(/\s+/).length)
  )
    return optical
  const tokens = [...pen.text.matchAll(/\S+/gu)]
  if (tokens.length < 2) return pen
  const crops = wordCrops(lines, tokens.length)
  if (!crops) return pen
  const alphabetic = /^\p{L}+$/u
  const letters = tokens.filter((t) => alphabetic.test(t[0]))
  const alternatives = optical.text.split(/\s+/).filter((t) => alphabetic.test(t))
  if (letters.length !== alternatives.length) return pen
  let text = pen.text
  for (const [i, token] of letters.entries()) {
    const original = token[0],
      other = alternatives[i]
    if (
      !/^\p{Lu}\p{Ll}{2,}$/u.test(original) ||
      !/^\p{Lu}\p{Ll}{2,}$/u.test(other) ||
      original.length !== other.length
    )
      continue
    const a = original.toLowerCase(),
      b = other.toLowerCase()
    if ([...a].filter((c, j) => c !== b[j]).length !== 1) continue
    const crop = await readCrop(crops[tokens.indexOf(token)])
    if (crop?.text.trim() === other)
      text = text.slice(0, token.index) + other + text.slice(token.index + original.length)
  }
  return text === pen.text ? pen : { text, engine: 'pencilkit+paddleocr' }
}

export const defaultSpellings = ['Ananmay', 'Neha', 'IDEP']

// Earlier versions stored every hint in the same comma-separated field.
export function extraSpellings(saved = '') {
  return saved
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !defaultSpellings.some((word) => word.toLowerCase() === s.toLowerCase()))
    .join(', ')
}

export function spellingHints(extra = '') {
  return [...defaultSpellings, extra].join(', ')
}

// Never substitute an ambiguous spelling.
export function applyHints(text, hints, optical) {
  const words = [...new Set(hints.match(/\p{L}+/gu) || [])]
  if (!words.length) return text
  // For long, capitalized labels, check both readers against a supplied
  // term. This also recovers false spaces. Don't correct general prose.
  if (optical) {
    const key = (s) => s.toLowerCase().replace(/\s/g, '')
    const alternatives = (optical.match(/[\p{L} ]+/gu) || []).map(key).filter(Boolean)
    let index = 0
    text = text.replace(/[\p{L} ]+/gu, (label) => {
      const value = label.trim()
      if (!value) return label
      const b = alternatives[index++]
      if (!b) return label
      const a = key(value)
      // A lowercase first letter is easy to misread. In a pair of names,
      // require an exact hint from the other reader and a unique match
      // for the remaining letters before trusting a disputed initial.
      if (
        /^\p{L}+\s*\+\s*\p{L}+$/u.test(text) &&
        /^\p{L}+\s*\+\s*\p{L}+$/u.test(optical) &&
        a.length >= 4 &&
        /^\p{Ll}/u.test(value) &&
        a.slice(1) === b.slice(1)
      ) {
        const candidates = words.filter(
          (w) => /^\p{Lu}\p{Ll}+$/u.test(w) && key(w).slice(1) === a.slice(1),
        )
        if (candidates.length === 1 && key(candidates[0]) === b)
          return label.replace(value, candidates[0])
      }
      if (!/^\p{Lu}\p{L}+(?: +\p{Ll}+)?$/u.test(value)) return label
      const exact = words.find((w) => key(w) === a)
      if (exact && (a === b || !value.includes(' '))) return label.replace(value, exact)
      const near = (b, w) =>
        b.length === w.length &&
        [...w].filter((letter, i) => b[i] !== letter).length <= Math.floor(w.length / 3)
      const matches = words.filter((word) => {
        const w = key(word)
        if (w.length < 6 || !/^\p{Lu}/u.test(word)) return false
        const ends = (v) => v.startsWith(w.slice(0, 2)) && v.endsWith(w.slice(-2))
        return (
          ends(a) &&
          Math.abs(a.length - w.length) <= 1 &&
          b !== a &&
          near(b, w) &&
          (ends(b) || near(a, w))
        )
      })
      return matches.length === 1 ? label.replace(value, matches[0]) : label
    })
  }
  if (optical?.includes('+') && /^\p{L}+\s*\+\s*\p{L}+$/u.test(text))
    text = text.replace(/\s*\+\s*/, ' + ')
  return text.replace(/\p{L}+/gu, (token) => {
    const lower = token.toLowerCase()
    const exact = words.find((word) => word.toLowerCase() === lower)
    if (exact) return exact
    if (token.length < 4 || !/^\p{Lu}/u.test(token)) return token
    const matches = words.filter((word) => {
      // Match acronyms exactly apart from case. "Idea" is a normal word.
      if (token.length !== word.length || word === word.toUpperCase()) return false
      const other = word.toLowerCase()
      return lower[0] === other[0] && [...lower].filter((c, i) => c !== other[i]).length === 1
    })
    return matches.length === 1 ? matches[0] : token
  })
}

// A stroke stops changing on pen-up. Share work only for exactly the same
// stroke objects in the same order, including a read already in progress.
export function preparedReader(recognize, hints = () => '') {
  function hinted(result, details) {
    if (!result?.text) return result
    const text = applyHints(result.text, spellingHints(hints()), details.optical?.text)
    return text === result.text ? result : { ...result, text, hints: true }
  }
  const cache = new WeakMap()
  function entryFor(lines) {
    const entry = cache.get(lines[0])
    if (entry?.lines.length === lines.length && lines.every((line, i) => entry.lines[i] === line))
      return entry
  }
  async function prepare(lines) {
    if (!lines.length || entryFor(lines)) return
    const details = {}
    const entry = { lines, details, start: performance.now() }
    entry.verified = new Promise((resolve) => {
      entry.ready = resolve
    })
    cache.set(lines[0], entry)
    const offer = (candidate, provisional = false) => {
      if (candidate?.text?.trim()) entry.result = candidate
      entry.provisional = provisional
      if (!provisional) entry.ready()
    }
    entry.task = recognize(lines, new AbortController().signal, details, offer).catch(() => null)
    const result = await entry.task
    details.preparedMs = Math.round(performance.now() - entry.start)
    entry.result ??= result
    if (!entry.result?.text && cache.get(lines[0]) === entry) cache.delete(lines[0])
  }
  async function cached(lines, signal, report) {
    const entry = entryFor(lines)
    if (!entry) return recognize(lines, signal, report)
    const start = performance.now()
    const first = entry.result || (await entry.task)
    // A native preview can also be provisional, e.g. while an isolated
    // word is checked. Don't freeze the first spelling during that race.
    if (entry.provisional) {
      let timer
      await Promise.race([
        entry.verified,
        new Promise((resolve) => {
          // With only optical text available, give the pen reader the
          // same deadline it gets on an unprepared foreground read.
          timer = setTimeout(resolve, entry.details.native?.text ? 500 : 1000)
        }),
      ])
      clearTimeout(timer)
    }
    signal.throwIfAborted()
    const result = entry.result || first
    if (!result?.text) return recognize(lines, signal, report)
    if (report)
      Object.assign(report, entry.details, {
        preparedMs: entry.details.preparedMs ?? entry.details.durationMs,
        result,
        durationMs: Math.round(performance.now() - start),
      })
    return result
  }
  async function read(lines, signal, report = {}) {
    const answer = hinted(await cached(lines, signal, report), report)
    if (answer?.hints) report.result = answer
    return answer
  }
  function candidate(lines) {
    const entry = entryFor(lines)
    return hinted(entry?.result, entry?.details)
  }
  function corroborated(lines) {
    if (candidate(lines)?.hints) return true
    const entry = entryFor(lines)
    const norm = (s) => s?.toLowerCase().replace(/\s+/g, '')
    const first = norm(entry?.details.native?.text)
    return !!first && first === norm(entry.details.optical?.text)
  }
  return { prepare, read, corroborated, peek: (lines) => candidate(lines)?.text }
}

// Two independent crops must agree before changing a single letter of
// a provisional optical reading. Never alter case, symbols or word breaks.
export async function verifyOptical(lines, first, readCrop) {
  const tokens = [...first.text.matchAll(/\S+/gu)]
  if (tokens.length < 2 || tokens.length > 16) return first
  const crops = wordCrops(lines, tokens.length)
  if (!crops) return first
  const compact = lines.map((l) => l.map(([x, y]) => [x * 0.85, y]))
  const other = await readCrop(compact)
  const words = other?.text?.trim().split(/\s+/)
  if (words?.length !== tokens.length) return first
  let text = first.text
  for (const [i, t] of tokens.entries()) {
    const a = t[0],
      b = words[i]
    if (a === b || a.length !== b.length || !/^\p{Ll}{3,}$/u.test(a) || !/^\p{Ll}+$/u.test(b))
      continue
    if ([...a].filter((c, k) => c !== b[k]).length !== 1) continue
    if ((await readCrop(crops[i]))?.text === b)
      text = text.slice(0, t.index) + b + text.slice(t.index + a.length)
  }
  return text === first.text ? first : { text, engine: 'paddleocr+crop' }
}

// Coordinates shared by the OCR readers; display calibration stays out of recognition.
export function normalizeInk(lines, withSamples = false) {
  const { x, y, height } = bounds(lines)
  if (!height) return []
  const origin = lines[0].samples?.[0]?.[0] ?? 0
  return lines.map((line) =>
    line.map(([a, b], i) => {
      const point = [((a - x) * 40) / height, ((b - y) * 40) / height]
      const sample = line.samples?.[i]
      if (withSamples && sample && sample.every(Number.isFinite)) {
        point.push((sample[0] - origin) / 1000, Math.min(1, Math.max(0.01, sample[1] / 1024)))
      }
      return point
    }),
  )
}
