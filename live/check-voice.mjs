// Opt-in API exercise. Uses synthesized examples only, never the live microphone.
import { browserForChecks } from './browser.mjs'
import { interpret, estimatedUSD } from './ui/realtime.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync as run } from 'node:child_process'
import fs from 'node:fs'
const speed = process.argv.includes('--speed')
const cases = [
  ['Turn these little loops into our stickers', 'convert'],
  ['Could we make these circles look like stickers?', 'convert'],
  ['Make these stickers', 'convert'],
  ['Add twelve over on the right', 'repeat', 12, 'right'],
  ['Sprinkle a bunch more around the page', 'repeat'],
  ['Give me seven more on the left', 'repeat', 7, 'left'],
  ['Put five more at the bottom', 'repeat', 5, 'bottom'],
  ['Actually half as many and make those blue', 'repeat', 6, 'blue'],
  ['Cut that group down to four', 'repeat', 4],
  ['A little fewer please', 'repeat'],
  ['Make those red', 'style', 'red'],
  ['Can we change those to yellow?', 'style', 'yellow'],
  ['Actually undo that', 'undo'],
  ['Go back one step', 'undo'],
  ['Use Helvetica', 'typeset', 'Helvetica'],
  ['Try Arial for all of this', 'typeset', 'ABC Areal'],
  ['Typeset this please', 'typeset'],
  ['Use the full form', 'edit_text', 'Independent Design Engineering Project'],
  ['Spell out I D E P', 'edit_text', 'Independent Design Engineering Project'],
  ['Make just the title smaller', 'style', 't1'],
  ['Move the names up a bit', 'layout', 't2'],
  ['Make the title red', 'style', 'red'],
  ['Change the title to wild ideas', 'edit_text', 't1'],
  ['Center everything as a group', 'layout', 'center'],
  ['Align all the text on the left', 'layout', 'left'],
  ['Looks a little plain', 'none'],
  ['It feels empty over here', 'none'],
  ['I am drawing some circles', 'none'],
  ['We have a lot of stickers', 'none'],
  ['I could add a bunch more if I wanted to', 'none'],
  ['Do not change the font', 'none'],
  ['Never mind', 'none'],
  ['Add some more, actually cancel that', 'none'],
  ['If I said make those blue what would happen?', 'none'],
  ['The title is about creative thinking', 'none'],
  ['We are making this slide together', 'none'],
  ['Can we add more stickers?', 'repeat', 28],
  ['Like forty more', 'repeat', 40],
  ['Can we make all the stickers blue?', 'style', 'blue'],
  ['Move the title up', 'layout', 't1'],
  ['Remove that stray drawing at the bottom', 'delete', 'i1'],
]
if (!process.argv.includes('--live')) throw Error('Use --live to run paid Realtime requests.')
const browser = await browserForChecks()
const dir = fs.mkdtempSync(join(tmpdir(), 'voice-check-'))
try {
  const page = await browser.newPage()
  page.on('console', (msg) => console.log(msg.text().slice(0, 260)))
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 8766) + '/live.css')
  await page.evaluate(async () => {
    const pc = new RTCPeerConnection(),
      ch = pc.createDataChannel('oai-events')
    pc.addTransceiver('audio', { direction: 'sendrecv' })
    const ready = new Promise((r) => (ch.onopen = r))
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    const res = await fetch('/realtime', {
      method: 'POST',
      headers: { 'X-Live': '1' },
      body: offer.sdp,
    })
    const a = await res.json()
    if (!res.ok) throw Error(a.error)
    await pc.setRemoteDescription({ type: 'answer', sdp: a.answer })
    await ready
    const { requestFor, voiceScene } = await import('/actions.mjs')
    const send = (o) => ch.send(JSON.stringify(o))
    window.test = ({ scene, audio, id }) =>
      new Promise((resolve, reject) => {
        let started
        const timer = setTimeout(() => reject(Error('Timeout')), 16000)
        ch.onmessage = (e) => {
          const d = JSON.parse(e.data)
          if (d.type === 'error') {
            reject(Error(d.error.message))
          }
          if (d.type === 'conversation.item.done' && d.item.id === id) {
            started = performance.now()
            send(requestFor(id, voiceScene(scene)))
          }
          if (d.type === 'response.done') {
            const item = d.response.output.find((i) => i.type === 'function_call')
            clearTimeout(timer)
            resolve([item, d.response.usage, Math.round(performance.now() - started)])
            send({ type: 'conversation.item.delete', item_id: id })
          }
        }
        send({
          type: 'conversation.item.create',
          item: { id, type: 'message', role: 'user', content: [{ type: 'input_audio', audio }] },
        })
      })
  })
  const times = []
  let ok = 0,
    n = 0,
    cost = 0
  for (let rep = 0; rep < (speed ? 1 : 3); rep++)
    for (let [i, [phrase, kind, ...expected]] of cases.entries()) {
      if (speed && ![0, 3, 7, 14, 19, 24, 27, 36, 37, 38, 39, 40].includes(i)) continue
      if (process.argv.includes('--focus') && ![23, 31, 32, 33, 34].includes(i)) continue
      let file = join(dir, i + '.pcm')
      if (!fs.existsSync(file)) {
        run('say', ['-r', '180', '-o', file + '.aiff', phrase])
        run('ffmpeg', [
          '-loglevel',
          'error',
          '-i',
          file + '.aiff',
          '-ac',
          '1',
          '-ar',
          '24000',
          '-f',
          's16le',
          file,
        ])
      }
      const audio = (
        fs.statSync(file).size > 184000
          ? run('ffmpeg', [
              '-loglevel',
              'error',
              '-i',
              file + '.aiff',
              '-af',
              'atempo=1.4',
              '-ac',
              '1',
              '-ar',
              '24000',
              '-f',
              's16le',
              '-',
            ])
          : fs.readFileSync(file)
      ).toString('base64')
      const scene = {
        canvas: [1920, 1080],
        ink: i >= 14 && i <= 16 ? [{ id: 'i1', x: 180, y: 240, width: 650, height: 110 }] : [],
        loops: 4,
        texts: [
          { id: 't1', text: 'Spring time', x: 142, y: 82, width: 625, height: 130, size: 115 },
          { id: 't2', text: 'Jo + Nat', x: 220, y: 750, width: 310, height: 67, size: 55 },
          { id: 't3', text: 'IDEP', x: 208, y: 890, width: 132, height: 62, size: 55 },
        ],
        originals: 4,
        batches: [{ id: 'b1', count: 12, region: 'right' }],
        focus: i < 7 ? 'originals' : i === 17 || i === 18 ? 't3' : 'b1',
      }
      scene.selection = [scene.focus]
      if (i >= 36) {
        scene.selection = ['t1']
        scene.focus = 't1'
        scene.loops = 0
        if (i === 37)
          scene.recent = [
            {
              request: 'Add more stickers',
              subject: ['b1'],
              edits: [{ kind: 'repeat', count: 28 }],
            },
          ]
        if (i === 40) scene.ink = [{ id: 'i1', x: 712, y: 931, width: 40, height: 82, strokes: 1 }]
      }
      scene.lastEdited = scene.selection
      scene.picked = []
      scene.conversationFocus = scene.recent?.at(-1)?.subject || scene.selection
      delete scene.selection
      delete scene.focus
      const [item, usage, ms] = await page.evaluate((arg) => window.test(arg), {
        scene,
        audio,
        id: 'phrase' + rep + 'case' + i,
      })
      times.push(ms)
      cost += estimatedUSD(usage)
      const result = interpret(
        {
          status: 'completed',
          output: [item || {}],
        },
        scene,
      )
      const { edits, question } = result || {}
      const pass =
        (i !== 38 || result?.edits.some((e) => e.targets?.includes('stickers'))) &&
        (kind === 'none'
          ? edits?.length === 0 && !question
          : edits?.some((e) => e.kind === kind) &&
            expected.every((k) => edits.some((e) => Object.values(e).flat().includes(k))))
      ok += Number(!!pass)
      n++
      console.log(n, pass ? 'OK' : 'FAIL', i, ms, item?.arguments, usage?.total_tokens)
    }
  times.sort((a, b) => a - b)
  console.log('Median response ms', (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2)
  console.log('RESULT', ok, n, 'estimated USD', cost.toFixed(3))
  if (ok < n) process.exitCode = 1
} finally {
  await browser.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
