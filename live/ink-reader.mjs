import { Worker, parentPort, workerData } from 'node:worker_threads'
import { readLabel } from '../../wireframe/server/handwriting.mjs'

// The native helper serializes all requests on one socket. If it stops
// replying, release that connection so the next line can start fresh.
if (parentPort) {
  parentPort.on('message', async (strokes) => {
    try {
      parentPort.postMessage(await readLabel(workerData, strokes))
    } catch {
      parentPort.postMessage(null)
    }
  })
}

let reader,
  queue = Promise.resolve()
export function readInk(bundle, strokes, signal) {
  const job = queue.then(() => {
    signal.throwIfAborted()
    const worker = (reader ??= new Worker(new URL(import.meta.url), { workerData: bundle }))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(failed, 6000)
      function done(result) {
        clearTimeout(timer)
        worker.off('message', done)
        worker.off('error', failed)
        worker.off('exit', failed)
        if (result) resolve(result)
        else {
          reader = undefined
          worker.terminate()
          reject(Error('Mac handwriting reader unavailable'))
        }
      }
      function failed() {
        done(null)
      }
      worker.once('message', done)
      worker.once('error', failed)
      worker.once('exit', failed)
      worker.postMessage(strokes)
    })
  })
  queue = job.catch(() => {})
  return job
}
