// Mono, 16 kHz. One frame is the same 32 ms window used by Silero.
// Keep a short lead for quiet consonants. Wait for a pause, but omit most
// of that silence from the clip sent to the Mac transcriber.
const frameSize = 512
const frameMs = 32
const lead = 9
const capacity = 250

function wav(samples) {
  const buffer = new ArrayBuffer(44 + 2 * samples.length)
  const view = new DataView(buffer)
  const tag = (i, s) => [...s].forEach((c, j) => view.setUint8(i + j, c.charCodeAt(0)))
  const u32 = (i, v) => view.setUint32(i, v, true)
  tag(0, 'RIFF')
  u32(4, buffer.byteLength - 8)
  tag(8, 'WAVEfmt ')
  u32(16, 16)
  u32(20, 65537)
  u32(24, 16000)
  u32(28, 32000)
  u32(32, 2 + 16 * 65536)
  tag(36, 'data')
  u32(40, buffer.byteLength - 44)
  for (let i = 0; i < samples.length; i++)
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  return buffer
}

export function localSegments(send, { pause = 15, range = 17, floor = -48, limit = -29 } = {}) {
  const buffer = new Float32Array(frameSize * capacity)
  let at = 0,
    first = 0,
    last = 0,
    voiced = 0,
    peak = -100,
    foreground = -100
  function finish() {
    if (voiced >= 4) {
      const end = Math.min(at, last + 8)
      send({
        data: wav(buffer.subarray(0, end * frameSize)),
        metrics: {
          clipMs: end * frameMs,
          trimmedMs: (at - end) * frameMs,
          leadMs: first * frameMs,
          silenceMs: (at - last) * frameMs,
          voicedMs: voiced * frameMs,
          peakDb: Math.round(peak),
        },
      })
    }
    at = first = last = voiced = 0
    peak = -100
  }
  function push(samples, probability) {
    if (samples.length !== frameSize) throw Error('Invalid audio frame')
    let energy = 0
    for (let i = 0; i < frameSize; i++) energy += samples[i] * samples[i]
    const db = 10 * Math.log10(energy / frameSize + 1e-10)
    buffer.set(samples, at * frameSize)
    at++
    // A loud speaker near the laptop can be much louder than other voices.
    // Release this estimate gradually. Never lock out a quieter next sentence.
    foreground = Math.max(-100, foreground - 0.065)
    const fallback = probability == null
    const threshold = Math.min(limit, Math.max(fallback ? -42 : floor, foreground - range))
    const speech = fallback || probability >= (voiced ? 0.32 : 0.6)
    if (speech && db > threshold) {
      if (!voiced) first = at - 1
      foreground = Math.max(foreground, db)
      peak = Math.max(peak, db)
      last = at
      voiced++
    }
    if (!last && at > lead) {
      buffer.copyWithin(0, frameSize, at * frameSize)
      at = lead
    }
    if (at === capacity || (last && at - last >= pause)) {
      // Keep the most recent quiet frames available for a quick second cue.
      const tail = Math.min(lead, at - last)
      const start = at - tail
      finish()
      buffer.copyWithin(0, start * frameSize, (start + tail) * frameSize)
      at = tail
    }
  }
  return { push, finish }
}
