// Local ASR only. No microphone, external requests, editor or scene changes.
// PORT=8766 node live/check-local-speech.mjs recording.json ... > "$privateDir/asr.jsonl"
// The JSONL contains speech transcripts. Keep it private.
import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { speechReader } from './speech-reader.mjs'

const args = process.argv.slice(2)
const compare = args.includes('--compare')
if (compare) args.splice(args.indexOf('--compare'), 1)
if (!args.length) throw Error('Supply pen recordings or --synthetic')
const origin = 'http://127.0.0.1:' + Number(process.env.PORT || 8766)
const times = [],
  freshTimes = []
let dir,
  differences = 0

// Reproduce the per-utterance launch cost with the current Swift source.
// The helper exits after each result, so no state survives between clips.
async function freshWorker(wav) {
  const reader = speechReader(join(dir, 'speech'))
  const file = join(dir, 'clip.wav')
  const start = performance.now()
  try {
    writeFileSync(file, wav)
    const { text } = await reader.read(file, AbortSignal.timeout(12000))
    freshTimes.push(Math.round(performance.now() - start))
    return text
  } finally {
    reader.close()
    rmSync(file, { force: true })
  }
}

async function recognize(path, body) {
  const start = performance.now()
  const result = await fetch(origin + path, {
    method: 'POST',
    headers: { Origin: origin, 'X-Live': '1' },
    redirect: 'error',
    signal: AbortSignal.timeout(13000),
    body,
  })
  if (!result.ok) throw Error('Local speech failed (' + result.status + ')')
  const reply = await result.json()
  return { ...reply, ms: Math.round(performance.now() - start) }
}

function decode(input) {
  return execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'pipe',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-f',
      's16le',
      '-',
    ],
    { input, maxBuffer: 64 * 1024 * 1024 },
  )
}

async function check(recording, index, pcm, expected) {
  const wav = Buffer.alloc(44 + pcm.length)
  wav.write('RIFF')
  wav.writeUInt32LE(36 + pcm.length, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt32LE(65537, 20)
  wav.writeUInt32LE(16000, 24)
  wav.writeUInt32LE(32000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(pcm.length, 40)
  pcm.copy(wav, 44)
  // Alternate the order to limit bias from competing workloads.
  const first = compare && times.length % 2 === 0
  const earlier = first ? await freshWorker(wav) : undefined
  const { text, ms } = await recognize('/speech', wav)
  if (compare && (earlier ?? (await freshWorker(wav))) !== text) differences++
  times.push(ms)
  console.log(JSON.stringify({ recording, index, text, ms, clipMs: pcm.length / 32, expected }))
  return text
}

async function replay(path) {
  const take = JSON.parse(readFileSync(path))
  const recording = basename(path).match(/T\d\d-\d\d/)?.[0] || basename(path)
  const previous = times.length
  for (const { startMs, endMs, src } of take.audio ?? []) {
    if (!src) continue
    const pcm = decode(Buffer.from(src.split(',')[1], 'base64'))
    for (const [index, turn] of take.transcript.entries()) {
      const at = turn.started?.ms ?? turn.ms
      const end = turn.ended?.ms
      if (at < startMs || at >= endMs || !(end > at)) continue
      // The recording contains compressed room audio, not the original ASR
      // buffers. A little pre/post roll approximates each recorded turn.
      const from = Math.max(0, Math.floor((at - 400 - startMs) * 16) * 2)
      const to = Math.floor((end + 120 - startMs) * 16) * 2
      if (to > from && from < pcm.length) await check(recording, index, pcm.subarray(from, to))
    }
  }
  console.error(recording, times.length - previous, 'recorded speech windows')
}

async function synthetic() {
  const phrases = [
    'Can we try that in Georgia?',
    'Use Helvetica.',
    'Make the text Arial.',
    'Set the title in Times New Roman.',
    'Try Futura.',
    'Make these stickers.',
    'Turn the circles into stickers.',
    'Add twelve more on the right.',
    'Can we add a bunch more?',
    'Make all the stickers blue.',
    'Make the title smaller.',
    'Move it up a bit.',
    'Left align the text.',
    'Use the full form of I D E P.',
    'Undo that.',
  ]
  const remarks = [
    'Do not change the font.',
    'I am drawing some circles now.',
    'We could make these stickers later.',
  ]
  const { parseLocal } = await import('./ui/local-intent.mjs')
  const results = { matches: 0, requests: 0, falseEdits: 0, remarks: 0 }
  const dir = mkdtempSync(join(tmpdir(), 'idep-synthetic-'))
  try {
    const file = join(dir, 'voice.aiff')
    for (const [voice, speed] of [
      ['Samantha', '175'],
      ['Rishi', '195'],
      ['Daniel', '210'],
    ]) {
      for (const [index, phrase] of [...phrases, ...remarks].entries()) {
        execFileSync('say', ['-v', voice, '-r', speed, '-o', file, phrase])
        const pcm = decode(readFileSync(file))
        const text = await check(
          voice,
          index,
          Buffer.concat([Buffer.alloc(8000), pcm, Buffer.alloc(12800)]),
          phrase,
        )
        const actual = parseLocal(text)
        if (index < phrases.length) {
          results.requests++
          if (actual.length && isDeepStrictEqual(actual, parseLocal(phrase))) results.matches++
        } else {
          results.remarks++
          if (actual.length) results.falseEdits++
        }
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.error('Synthetic speech compared with clean text', results)
}

function summary(values) {
  values.sort((a, b) => a - b)
  const percentile = (q) => values[Math.ceil(values.length * q) - 1]
  return {
    count: values.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    max: values.at(-1),
  }
}
try {
  if (compare) {
    dir = mkdtempSync(join(tmpdir(), 'idep-asr-'))
    const source = fileURLToPath(new URL('./speech.swift', import.meta.url))
    execFileSync('xcrun', ['swiftc', source, '-o', join(dir, 'speech')])
  }
  const warm = await recognize('/speech/warm', '')
  console.error('Warm-up', warm.ms, 'ms')
  for (const arg of args) {
    if (arg === '--synthetic') await synthetic()
    else await replay(arg)
  }
  if (times.length) console.error('ASR HTTP latency in ms', summary(times))
  if (freshTimes.length)
    console.error('Fresh helper latency in ms', summary(freshTimes), { differences })
} finally {
  if (dir) rmSync(dir, { recursive: true, force: true })
}
