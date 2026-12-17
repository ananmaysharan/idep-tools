import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
// Continuous synthetic speech and seeded noise. Replay a real framed cover
// with compressed pen timing to stress grouping. Only synthetic audio is used.
if (!process.argv[2]) throw Error('Pass a framed cover rehearsal with IDEP and circles.')
const { dots, raw, format } = JSON.parse(fs.readFileSync(process.argv[2]))
for (const d of [...dots, ...raw]) d.ms = d.ms / 100
const lines = [
  'Today I am going to draw in front of you.',
  'Can we use Helvetica?',
  'We could make these stickers later.',
  'Turn these circles into stickers.',
  'Please add twelve more on the right.',
  'Half as many.',
  'Can we make those green?',
  'Now undo that.',
  'I would like to tell you about the title.',
  'Make the heading a little bigger.',
  'Move the heading up a little.',
  'Can you spell it out?',
  'Do not change the font.',
  'Change the title to thinking with tools.',
  'Make all the stickers red.',
  'Do not add any more.',
  'We can move things around as we go.',
  'Go back one step.',
  'Use the short form.',
  'Can we change the text to Georgia?',
  'We have time for a few more questions.',
]
// Verify actual edits against independent expectations, including target
// and quantity. Null entries are remarks that must leave the slide alone.
const expected = [
  null,
  (e) => e.kind === 'typeset' && e.font === 'Helvetica',
  null,
  (e) => e.kind === 'stickers',
  (e) => e.kind === 'add' && e.region === 'right' && e.count === 12,
  (e) => e.kind === 'batch' && e.count === 6,
  (e) => e.color === 'green' && e.targets?.[0] === 'b1',
  (e) => e.kind === 'undo',
  null,
  (e) => e.targets?.[0] === 't1' && e.scale === 1.1,
  (e) => e.targets?.[0] === 't1' && e.dy === -16,
  (e) => e.kind === 'expand',
  null,
  (e) => e.kind === 'edit_text' && e.targets?.[0] === 't1' && e.text === 'Thinking with Tools',
  (e) => e.targets?.[0] === 'stickers' && e.color === 'red',
  null,
  null,
  (e) => e.kind === 'undo',
  (e) => e.kind === 'edit_text' && e.text === 'IDEP',
  (e) => e.kind === 'style' && e.font === 'Georgia' && e.targets?.[0] === 'text',
  null,
]
const tmp = fs.mkdtempSync(join(tmpdir(), 'idep-rehearsal-'))
const paths = []
try {
  for (const [voice, speed, noise, amp] of [
    ['Samantha', 177, 0.001, 0.9],
    ['Rishi', 193, 0.006, 0.65],
    ['Daniel', 210, 0.003, 0.4],
  ]) {
    let audio = [Buffer.alloc(48000)],
      events = [],
      file = tmp + '/line.aiff'
    for (const line of lines) {
      execFileSync('say', ['-v', voice, '-r', '' + speed, '-o', file, line])
      const pcm = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        file,
        '-ac',
        '1',
        '-ar',
        '16000',
        '-f',
        's16le',
        '-',
      ])
      events.push(audio.reduce((n, b) => n + b.length, 0) / 32)
      audio.push(pcm, Buffer.alloc(32000))
    }
    const pcm = Buffer.concat(audio)
    let state = 981491
    for (let i = 0; i < pcm.length; i += 2) {
      state = (state * 16807) % 2147483647
      let v = pcm.readInt16LE(i) * amp + (state / 2147483647 - 0.5) * noise * 65534
      pcm.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i)
    }
    const a = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-f',
        's16le',
        '-i',
        'pipe:0',
        '-c:a',
        'libopus',
        '-f',
        'webm',
        '-',
      ],
      { input: pcm, maxBuffer: 1e7 },
    )
    paths.push(tmp + '/stress-' + voice + '.json')
    fs.writeFileSync(
      paths.at(-1),
      JSON.stringify({
        format,
        dots,
        raw,
        events,
        audio: [
          {
            startMs: 0,
            endMs: pcm.length / 32,
            src: 'data:audio/webm;base64,' + a.toString('base64'),
          },
        ],
      }),
    )
  }

  const script = fileURLToPath(new URL('./replay-local.mjs', import.meta.url))
  const data = execFileSync(process.execPath, [script, '--trace', ...paths], { encoding: 'utf8' })
  for (const [i, row] of data.trim().split('\n').entries()) {
    const { file, turns } = JSON.parse(row)
    const { events } = JSON.parse(fs.readFileSync(paths[i]))
    let hits = 0,
      falseEdits = 0
    const missed = []
    expected.forEach((check, index) => {
      const edits = turns
        .filter(
          (t) =>
            t.detected >= events[index] &&
            t.detected < (events[index + 1] ?? Infinity) &&
            ['Applied', 'Undone'].includes(t.status),
        )
        .flatMap((t) => t.edits)
      if (!check) falseEdits += edits.length
      else if (edits.length === 1 && check(edits[0])) hits++
      else missed.push(lines[index])
    })
    console.log(
      JSON.stringify({
        file,
        hits,
        requests: expected.filter(Boolean).length,
        missed,
        falseEdits,
        remarks: expected.filter((x) => !x).length,
      }),
    )
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
