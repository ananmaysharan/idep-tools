import { browserForChecks } from './browser.mjs'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { compareVision } from './vision-benchmark.mjs'
const vision = process.argv.includes('--vision')
const files = process.argv.slice(2).filter((f) => f !== '--vision')
if (!files.length) throw Error('Pass one or more pen recording paths.')
const browser = await browserForChecks()
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 8766) + '/live.css')
  for (const file of files) {
    const take = JSON.parse(await readFile(file))
    const result = await page.evaluate(
      async ({ take, vision }) => {
        const { writing } = await import('/writing.mjs')
        const { recognizeRow, readers } = await import('/compare.js')
        const app = writing({ sketch: true, update() {}, paint() {} })
        app.replay(take)
        const blocks = app.handwriting()
        const rows = blocks.flatMap((b) => b.rows)
        const results = rows.map(({ letters }) => ({ strokes: letters.length }))
        const summary = {
          loops: (await app.scene(app.capture())).loops,
          blocks: blocks.map((b) => b.rows.length),
        }
        if (vision) {
          if (!rows.length) return summary
          const { normalizeInk } = await import('/handwriting.mjs')
          const { inkPath } = await import('/ink.mjs')
          const canvas = document.createElement('canvas')
          const lines = rows.map((r) => normalizeInk(r.letters))
          const width = (row) => Math.max(1, ...row.flat().map((p) => p[0]))
          canvas.width = Math.min(1600, Math.ceil(2 * Math.max(...lines.map(width))) + 60)
          canvas.height = rows.length * 128
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = '#111'
          lines.forEach((row, i) => {
            const scale = Math.min(2, (canvas.width - 60) / width(row))
            ctx.setTransform(scale, 0, 0, scale, 30, i * 128 + 64 - 20 * scale)
            for (const stroke of row) ctx.fill(new Path2D(inkPath(stroke, null, 2.4)))
          })
          return { ...summary, image: canvas.toDataURL() }
        }
        for (const [i, { letters }] of rows.entries()) {
          for (const engine of Object.keys(readers)) {
            try {
              results[i][engine] = await recognizeRow(letters, engine, AbortSignal.timeout(30000))
            } catch (e) {
              results[i][engine] = { error: e.message }
            }
          }
        }
        return { ...summary, results }
      },
      { take, vision },
    )
    if (result.image) {
      result.vision = await compareVision(result.image)
      delete result.image
    }
    console.log(JSON.stringify({ file: basename(file), ...result }))
  }
} finally {
  await browser.close()
}
