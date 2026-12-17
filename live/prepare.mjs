// Compile the native readers and bundle the browser runtimes on this Mac.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../../wireframe/node_modules/esbuild/lib/main.js'

const run = promisify(execFile)
const root = fileURLToPath(new URL('.', import.meta.url))
const wire = join(root, '../../wireframe')

export async function prepare(dir, port) {
  const voice = join(dir, 'speech')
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
    outdir: join(dir, 'wire'),
    // The hosted page starts same-origin worker stubs. Chunks, WASM and
    // model URLs still resolve to the companion, including inside workers.
    publicPath: 'http://127.0.0.1:' + port + '/wire',
    loader: { '.nproj': 'text', '.onnx': 'file' },
    plugins: [
      {
        name: 'runtime-assets',
        setup(builder) {
          // The worker entry must be on the page's origin in both modes.
          builder.onLoad({ filter: /handwriting\/paddle\.js$/ }, async ({ path }) => {
            const src = await readFile(path, 'utf8')
            const worker = "new URL('./paddle.worker.js', import.meta.url)"
            if (!src.includes(worker)) throw Error('Check the Wireframe paddle worker URL')
            return {
              contents: src.replace(worker, "new URL('wire/paddle.worker.js', location.href)"),
            }
          })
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

  return { pencil: await pencil, speech: await speech }
}
