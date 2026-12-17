// The audio thread only collects samples. Inference runs in a separate worker.
class SpeechFrames extends AudioWorkletProcessor {
  samples = new Float32Array(512)
  offset = 0
  process(inputs) {
    const channel = inputs[0][0]
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) {
      this.samples[this.offset++] = channel[i]
      if (this.offset === this.samples.length) {
        this.port.postMessage({ samples: this.samples, time: (currentFrame + i + 1) / sampleRate })
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('speech-frames', SpeechFrames)
