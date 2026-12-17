// Compare the same pen strokes with different edits in the real renderer.
// Only the two local readers run. No audio or transcripts leave this machine.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { browserForChecks } from './browser.mjs'
import assert from 'node:assert/strict'

const files = process.argv.slice(2)
if (!files.length) throw Error('Pass one or more pen recordings.')
const browser = await browserForChecks()
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 8766) + '/live.css')
  await page.setContent('<link rel="stylesheet" href="/live.css"><div id="stage"></div>')
  await page.evaluate(async () => {
    await document.fonts.ready
    const { ready } = await import('/recognize.js')
    await ready
  })
  for (const file of files) {
    const {
      dots,
      raw,
      frame,
      format,
      transcript = [],
      diagnostics,
    } = JSON.parse(await readFile(file))
    // Later circles weren't on the page at the first font request.
    const end = transcript.find(
      (t) =>
        t.ended?.dots &&
        (t.actions?.some((a) => a.kind === 'typeset') ||
          (t.scene?.ink?.length && /\b(?:font|georgia|helvetica|typeset)\b/i.test(t.text))),
    )?.ended
    const result = await page.evaluate(
      async (take) => {
        const { writing } = await import('/writing.mjs')
        const { read } = await import('/recognize.js')
        const { preparedReader } = await import('/handwriting.mjs')
        const reader = preparedReader(read, () => take.hints)
        const { compose } = await import('/html-text.js')
        const measure = (s) => compose(s).boxes
        const app = writing({ sketch: true, measure, update() {}, paint() {}, read: reader.read })
        app.replay(take)
        const ink = await app.scene(app.capture())
        if (!ink.ink.length) return { loops: ink.loops }
        await app.applyEdits([{ kind: 'typeset', targets: ['ink'], font: 'Georgia' }])
        const checks = []
        function check() {
          const { layer, boxes } = compose(app.state)
          document.querySelector('#stage').replaceChildren(layer)
          const { ids, stacks, styles } = app.state
          for (const s of stacks) {
            const group = s.ids.map((id) => boxes[ids.indexOf(id)])
            for (const [i, box] of group.entries()) {
              if (i && Math.abs(box.y - group[i - 1].y - group[i - 1].height - s.gap) > 0.1)
                throw Error('Uneven gap')
              if (Math.abs(box.x - group[0].x) > 0.1) throw Error('Lost left edge')
            }
          }
          for (const [i, b] of boxes.entries()) {
            const x = styles[i].anchorX
            if (
              b.x < 0 ||
              b.y < 0 ||
              b.x + b.width > 1920.1 ||
              b.y + b.height > 1080.1 ||
              Math.abs(b.x - x) > 0.1
            )
              throw Error('Unexpected placement')
          }
          checks.push(
            boxes.map(({ x, y, width, height, size }) =>
              [x, y, width, height, size].map(Math.round),
            ),
          )
        }
        check()
        await app.applyEdits([{ kind: 'style', targets: ['text'], font: 'ABC Areal' }])
        check()
        if (app.state.stacks.length) {
          const stack = app.state.stacks[0]
          const i = app.state.ids.indexOf(stack.ids[0])
          app.edit(i, app.state.texts[i] + '\nAnother line')
          check()
          app.undo()
        }
        check()
        return {
          texts: app.state.texts,
          boxes: checks[0],
          sizes: checks.map((c) => [...new Set(c.map((b) => b[4]))]),
          stacks: app.state.stacks.map((s) => s.ids),
        }
      },
      {
        hints: process.env.SPELLINGS,
        dots: dots.slice(0, end?.dots),
        raw: raw?.slice(0, end?.raw),
        frame: diagnostics?.events?.some((e) => e.id === 'reset' && e.ms < dots[0]?.ms)
          ? null
          : frame,
        format,
      },
    )
    console.log(JSON.stringify({ file: basename(file), at: end?.ms ?? 'end', ...result }))
    if (!result.texts) continue
    if (process.env.PREVIEW)
      await page.screenshot({ path: process.env.PREVIEW + '/' + basename(file, '.json') + '.png' })
    assert.ok(result.sizes.every((sizes) => sizes.length === 1))
  }
} finally {
  await browser.close()
}
