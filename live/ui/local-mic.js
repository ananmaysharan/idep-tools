import { localSegments } from './local-segments.mjs'

// Reuse the 16 kHz microphone frames and bundled speech detector. The audio
// thread only copies samples. If the detector stalls, continue in order with
// the level gate until it catches up.
export async function localMic(context, stream, emit, signal) {
  const waiting = new Map()
  let worker,
    timer,
    node,
    source,
    time = 0,
    stalls = 0,
    useLevel = false
  const segments = localSegments((clip) => {
    clip.metrics.detector = worker && !useLevel ? 'silero' : 'level'
    clip.metrics.captureLagMs = Math.max(0, Math.round((context.currentTime - time) * 1000))
    emit(clip)
  })
  // A busy browser can delay the first inference. Drain pending frames in
  // order and let the worker catch up. Repeated stalls or a worker error disable it.
  function drain() {
    clearTimeout(timer)
    useLevel = waiting.size > 0
    for (const [stamp, samples] of waiting) {
      time = stamp
      segments.push(samples)
    }
    waiting.clear()
    useLevel = false
  }
  function delayed() {
    // Bound the message backlog even if the worker stops responding.
    if (++stalls >= 3) fallback()
    else drain()
  }
  function fallback() {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    drain()
  }
  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    waiting.clear()
    if (node) node.port.onmessage = null
    source?.disconnect()
    node?.disconnect()
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', stop, { once: true })
  try {
    worker = new Worker('./wire/speech-meter.worker.js', { type: 'module' })
    worker.onerror = fallback
    worker.onmessage = ({ data }) => {
      if (data.failed) return fallback()
      const samples = waiting.get(data.time)
      if (!samples) return
      stalls = 0
      waiting.delete(data.time)
      clearTimeout(timer)
      if (waiting.size) timer = setTimeout(delayed, 1200)
      time = data.time
      segments.push(samples, data.probability)
    }
  } catch {
    fallback()
  }
  await context.audioWorklet.addModule('speech-frames.js')
  signal.throwIfAborted()
  node = new AudioWorkletNode(context, 'speech-frames', {
    channelCount: 1,
    channelCountMode: 'explicit',
  })
  node.port.onmessage = ({ data }) => {
    if (!worker) {
      time = data.time
      segments.push(data.samples)
      return
    }
    if (!waiting.size) timer = setTimeout(delayed, 1200)
    waiting.set(data.time, data.samples)
    worker.postMessage({ ...data, score: true })
    if (waiting.size > 36) delayed()
  }
  source = context.createMediaStreamSource(stream)
  source.connect(node)
  node.connect(context.destination)
  return {
    flush() {
      drain()
      segments.finish()
    },
  }
}
