import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

// A blank line preheats recognition. Other lines are server-generated paths
// to completed clips. Never share a reply queue across process restarts.
export function speechReader(executable, { idleMs = 300000, timeoutMs = 4500 } = {}) {
  let worker, idle
  let queue = Promise.resolve()
  function close() {
    clearTimeout(idle)
    worker?.lines.close()
    worker?.child.kill()
    worker = null
  }
  function start() {
    const child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'ignore'] })
    const lines = createInterface({ input: child.stdout })
    const replies = lines[Symbol.asyncIterator]()
    // Spawn and broken pipe errors do not necessarily deliver EOF on stdout.
    const failed = () => lines.close()
    child.on('error', failed)
    child.stdin.on('error', failed)
    lines.on('error', failed)
    child.once('close', () => {
      lines.close()
      if (worker?.child === child) worker = null
    })
    return { child, lines, replies }
  }
  async function send(file, signal) {
    signal.throwIfAborted()
    clearTimeout(idle)
    const { child, replies } = (worker ??= start())
    const timer = setTimeout(close, timeoutMs)
    signal.addEventListener('abort', close, { once: true })
    try {
      child.stdin.write(file + '\n')
      const { value, done } = await replies.next()
      if (done || worker?.child !== child) throw Error('Mac speech reader unavailable')
      const response = JSON.parse(value)
      if (file ? typeof response.text !== 'string' : response.ready !== true)
        throw Error('Invalid speech response')
      idle = setTimeout(close, idleMs).unref()
      return response
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', close)
    }
  }
  function read(file, signal) {
    const task = queue.then(async () => {
      // One bounded retry for a failed or interrupted speech service.
      for (let attempt = 0; ; attempt++) {
        signal.throwIfAborted()
        try {
          return await send(file, signal)
        } catch (error) {
          close()
          if (attempt) throw error
        }
      }
    })
    queue = task.catch(() => {})
    return task
  }
  return { read, close }
}
