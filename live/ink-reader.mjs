import { Worker, parentPort, workerData } from 'node:worker_threads'
import { readLabel } from '../../wireframe/server/handwriting.mjs'

// PencilKit can keep replying with blank strings after idle. A blank sketch
// alone is legitimate. Check a known legible stroke before retiring the helper.
const probe = [
  [
    [0, 0],
    [0, 32],
    [12, 32],
  ],
]
if (parentPort) {
  parentPort.on('message', async (strokes) => {
    try {
      const result = await readLabel(workerData, strokes)
      if (!result.text && !(await readLabel(workerData, probe)).text)
        return parentPort.postMessage(null)
      parentPort.postMessage(result)
    } catch {
      parentPort.postMessage(null)
    }
  })
}

let reader,
  queue = Promise.resolve()
function attempt(bundle, strokes) {
  const worker = (reader ??= new Worker(new URL(import.meta.url), { workerData: bundle }))
  return new Promise((resolve) => {
    const timer = setTimeout(failed, 6000)
    function done(result) {
      clearTimeout(timer)
      worker.off('message', done)
      worker.off('error', failed)
      worker.off('exit', failed)
      if (!result) {
        reader = undefined
        worker.terminate()
      }
      resolve(result)
    }
    function failed() {
      done(null)
    }
    worker.once('message', done)
    worker.once('error', failed)
    worker.once('exit', failed)
    worker.postMessage(strokes)
  })
}

// Releasing the worker closes the Mac reader's socket. Keep the retry in
// the same serial slot so later handwriting cannot receive the earlier reply.
export function readInk(bundle, strokes, signal) {
  const job = queue.then(async () => {
    for (let i = 0; i < 2; i++) {
      signal.throwIfAborted()
      const result = await attempt(bundle, strokes)
      if (result) return result
    }
    throw Error('Mac handwriting reader unavailable')
  })
  queue = job.catch(() => {})
  return job
}
