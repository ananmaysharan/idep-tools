// Keep 250 ms before speech and 550 ms after it. Only send bounded utterances
// to the loopback server, never an open microphone stream.
class Utterance extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(12 * sampleRate)
    this.at = 0
    this.last = 0
    this.speech = 0
    this.peak = 0
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') {
        this.finish()
        this.port.postMessage('flushed')
      }
    }
  }
  finish() {
    if (this.speech > sampleRate * 0.055) this.send()
    this.at = this.speech = this.last = this.peak = 0
  }
  process(inputs) {
    const samples = inputs[0][0]
    if (!samples) return true
    const b = this.buffer
    b.set(samples, this.at)
    this.at += samples.length
    let energy = 0
    for (const v of samples) energy += v * v
    const power = energy / samples.length
    this.peak = Math.max(this.peak, power)
    if (power > 0.000065) {
      if (!this.speech) this.first = this.at - samples.length
      this.last = this.at
      this.speech += samples.length
    }
    if (!this.last && this.at > sampleRate * 0.3) {
      b.copyWithin(0, this.at - 4000, this.at)
      this.at = 4000
    }
    if (this.at - this.last > sampleRate * 0.55 || this.at + samples.length > b.length) {
      this.finish()
    }
    return true
  }
  send() {
    const data = new ArrayBuffer(44 + 2 * this.at),
      view = new DataView(data)
    const str = (i, s) => [...s].forEach((c, j) => view.setUint8(i + j, c.charCodeAt(0)))
    const u32 = (i, v) => view.setUint32(i, v, true)
    str(0, 'RIFF')
    u32(4, data.byteLength - 8)
    str(8, 'WAVEfmt ')
    u32(16, 16)
    u32(20, 65537)
    u32(24, sampleRate)
    u32(28, 2 * sampleRate)
    u32(32, 2 + 16 * 65536)
    str(36, 'data')
    u32(40, data.byteLength - 44)
    for (let i = 0; i < this.at; i++)
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, this.buffer[i])) * 32767, true)
    this.port.postMessage(
      {
        data,
        metrics: {
          clipMs: Math.round((this.at * 1000) / sampleRate),
          leadMs: Math.round((this.first * 1000) / sampleRate),
          silenceMs: Math.round(((this.at - this.last) * 1000) / sampleRate),
          voicedMs: Math.round((this.speech * 1000) / sampleRate),
          peakDb: Math.round(10 * Math.log10(this.peak)),
        },
      },
      [data],
    )
  }
}
registerProcessor('utterance', Utterance)
