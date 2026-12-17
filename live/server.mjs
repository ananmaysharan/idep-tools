// Local-only companion. Reuse the sibling Wireframe checkout without publishing
// its SDK, models, or Mac helpers as part of the static Cloudflare site.
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { build } from '../../wireframe/node_modules/esbuild/lib/main.js'
import { validStrokes } from '../../wireframe/server/handwriting.mjs'

import { compareInk, closeReaders } from './readers.mjs'
import { readInk } from './ink-reader.mjs'
import { speechReader } from './speech-reader.mjs'
import { realtimeCall } from './realtime.mjs'

const run = promisify(execFile)
const root = fileURLToPath(new URL('.', import.meta.url))
const wire = join(root, '../../wireframe')
const dir = await mkdtemp(join(tmpdir(), 'idep-live-'))
const port = Number(process.env.PORT || 8766)
const host = '127.0.0.1'
const voice = join(dir, 'speech')
const localSpeech = speechReader(voice)
const speech = run('xcrun', ['swiftc', join(root, 'speech.swift'), '-o', voice]).then(
  () => true,
  (e) => {
    console.warn(e.message)
    return false
  },
)
// Keep the sibling Wireframe install unchanged. Reuse its launch protocol.
async function nativeReader() {
  if (process.platform !== 'darwin') return null
  const app = join(dir, 'Live Sketch Handwriting.app')
  const contents = join(app, 'Contents')
  await mkdir(join(contents, 'MacOS'), { recursive: true })
  const plist = await readFile(join(wire, 'server/Handwriting-Info.plist'), 'utf8')
  await writeFile(
    join(contents, 'Info.plist'),
    plist.replaceAll('Wireframe', 'LiveSketch').replace('local.wireframe', 'local.idep'),
  )
  // Start as an agent from the outset, including when the reader restarts.
  await run('/usr/bin/plutil', [
    '-replace',
    'LSUIElement',
    '-bool',
    'YES',
    join(contents, 'Info.plist'),
  ])
  await run('xcrun', [
    'swiftc',
    '-target',
    process.arch === 'arm64' ? 'arm64-apple-macos27' : 'x86_64-apple-macos27',
    join(root, 'handwriting.swift'),
    '-o',
    join(contents, 'MacOS', 'LiveSketchHandwriting'),
  ])
  await run('/usr/bin/codesign', ['--force', '--sign', '-', app])
  return app
}
const pencil = nativeReader().catch((e) => {
  console.warn(e.message)
  return null
})

await build({
  absWorkingDir: wire,
  bundle: true,
  format: 'esm',
  splitting: true,
  entryPoints: {
    pen: 'src/smartpen/bluetooth.js',
    stickers: join(root, 'sticker-art.js'),
    paddle: 'src/handwriting/paddle.js',
    'speech-meter.worker': join(root, 'speech-meter.worker.js'),
    'paddle.worker': 'src/handwriting/paddle.worker.js',
  },
  nodePaths: [join(wire, 'node_modules')],
  alias: { web_pen_sdk: './vendor/neo-web-sdk/src/index.ts' },
  outdir: dir,
  loader: { '.nproj': 'text', '.onnx': 'file' },
  plugins: [
    {
      name: 'runtime-assets',
      setup(builder) {
        builder.onLoad({ filter: /\.(mjs|wasm|onnx)$/ }, async ({ path, suffix }) =>
          suffix !== '?url'
            ? null
            : {
                contents: await readFile(path),
                loader: 'file',
              },
        )
      },
    },
  ],
  define: { 'process.env.NODE_ENV': '"production"' },
})
const mime = {
  '.png': 'image/png',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
}

async function recognize(path, data, signal) {
  if (['/ink', '/medium', '/trocr'].includes(path)) {
    const strokes = JSON.parse(data)
    if (!Array.isArray(strokes) || strokes.length > 256) throw Error('Invalid ink')
    const xy = strokes.map((line) =>
      line.map((p) => {
        if (!Array.isArray(p) || ![2, 4].includes(p.length) || !p.every(Number.isFinite))
          throw Error('Invalid point')
        return p.slice(0, 2)
      }),
    )
    if (!validStrokes(xy)) throw Error('Invalid ink')
    if (path !== '/ink') return compareInk(path.slice(1), xy, signal)
    const bundle = await pencil
    if (!bundle) return { text: '' }
    return readInk(bundle, strokes, signal)
  }
  if (path === '/speech/warm' && (await speech)) return localSpeech.read('', signal)
  if (path !== '/speech' || !(await speech) || data.toString('ascii', 0, 4) !== 'RIFF')
    throw Error('Voice unavailable')
  const file = join(dir, randomUUID() + '.wav')
  try {
    await writeFile(file, data)
    return await localSpeech.read(file, signal)
  } finally {
    await rm(file, { force: true })
  }
}

createServer(async (req, res) => {
  const fail = (code) => {
    res.writeHead(code)
    res.end()
  }
  if (req.headers.host !== host + ':' + port) return fail(403)
  const path = req.url.split('?')[0]
  try {
    if (req.method === 'POST') {
      if (req.headers.origin !== 'http://' + req.headers.host || req.headers['x-live'] !== '1')
        return fail(403)
      let size = 0
      const chunks = []
      for await (const chunk of req) {
        if ((size += chunk.length) > 2000000) return fail(413)
        chunks.push(chunk)
      }
      res.setHeader('Content-Type', 'application/json')
      if (path === '/realtime') {
        const early = req.headers['x-live-timing'] === 'early'
        const { status, ...data } = await realtimeCall(Buffer.concat(chunks).toString(), undefined, fetch, early)
        res.writeHead(status, { 'Cache-Control': 'no-store' })
        return res.end(JSON.stringify(data))
      }
      // Discard requests still queued for the serial Mac reader when the browser stops waiting.
      const reader = new AbortController()
      res.on('close', () => reader.abort())
      return res.end(JSON.stringify(await recognize(path, Buffer.concat(chunks), reader.signal)))
    }
    const asset = path.startsWith('/wire/')
    const name = path === '/' ? 'index.html' : path.slice(asset ? 6 : 1)
    const ext = extname(name)
    if (!/^[\w.-]+$/.test(name) || !(mime[ext] || ext === '.onnx')) return fail(404)
    const data = await readFile(join(asset ? dir : join(root, 'ui'), name))
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Cache-Control': asset ? 'private, max-age=0' : 'no-store',
    })
    res.end(data)
  } catch (e) {
    if (e.code === 'ENOENT') return fail(404)
    console.warn(e.message.slice(0, 160))
    fail(500)
  }
}).listen(port, host, () => console.log('Live → http://' + host + ':' + port))
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    localSpeech.close()
    closeReaders()
    await rm(dir, { recursive: true, force: true })
    process.exit()
  })
