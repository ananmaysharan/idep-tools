// Diagnostic only. The meter runs locally and never gates a Realtime edit.
export function speechMeter(stream) {
  let context, worker, frames, last
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    frames?.disconnect()
    worker?.terminate()
    context?.close().catch(() => {})
    last = undefined
  }
  async function start() {
    context = new AudioContext({ sampleRate: 16000 })
    worker = new Worker('./wire/speech-meter.worker.js', { type: 'module' })
    worker.onerror = stop
    worker.onmessage = ({ data }) => {
      if (data.failed) return stop()
      if (!stopped) last = data.time
    }
    await context.audioWorklet.addModule('./speech-frames.js')
    if (stopped) return
    frames = new AudioWorkletNode(context, 'speech-frames', {
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    frames.port.onmessage = ({ data }) => {
      if (!stopped) worker.postMessage(data, [data.samples.buffer])
    }
    context.createMediaStreamSource(stream).connect(frames)
    frames.connect(context.destination)
  }
  start().catch(stop)
  return {
    // Timestamp the samples, not the worker response.
    last: () =>
      last === undefined ? undefined : performance.now() - (context.currentTime - last) * 1000,
    stop,
  }
}
