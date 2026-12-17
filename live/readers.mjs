import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const dir = process.env.IDEP_READERS ? process.env.IDEP_READERS + '/' : fileURLToPath(new URL('.', import.meta.url))
// Launch once on demand. Close after the experiment to reclaim model memory.
let processHandle, replies, timer
let queue = Promise.resolve()
export function closeReaders() {
  clearTimeout(timer)
  processHandle?.kill()
  processHandle = null
}
export function compareInk(engine, strokes, signal) {
  let active
  const task = queue
    .then(async () => {
      signal.throwIfAborted()
      clearTimeout(timer)
      if (!processHandle) {
        if (!existsSync(dir + '.readers/env/bin/python'))
          throw Error('Install the comparison readers with sh live/setup-readers.sh')
        const child = spawn('.readers/env/bin/python', ['readers.py'], {
          cwd: dir,
          stdio: ['pipe', 'pipe', 'inherit'],
        })
        processHandle = child
        child.on('error', () => child.stdout.destroy())
        child.stdin.on('error', () => child.stdout.destroy())
        child.once('close', () => {
          if (processHandle === child) processHandle = null
        })
        replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
      }
      active = setTimeout(closeReaders, 30000)
      processHandle.stdin.write(JSON.stringify([engine, strokes]) + '\n')
      const { value, done } = await replies.next()
      if (done) throw Error('Install the comparison readers with sh live/setup-readers.sh')
      timer = setTimeout(closeReaders, 120000).unref()
      const result = JSON.parse(value)
      if (result.error) throw Error(result.error)
      return result
    })
    .finally(() => clearTimeout(active))
  // Individual readers run serially, so an interrupted line cannot steal the next result.
  queue = task.catch(() => {})
  return task
}
