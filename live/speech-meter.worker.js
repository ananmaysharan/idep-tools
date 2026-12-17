// Silero VAD 6.3, 16 kHz model from the silero-vad package (see vendor/silero/LICENSE).
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import moduleUrl from '../../wireframe/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'
import wasmUrl from '../../wireframe/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import model from './vendor/silero/silero_vad_16k_op15.onnx?url'

env.wasm.numThreads = 1
env.wasm.wasmPaths = {
  mjs: new URL(moduleUrl, self.location.href).href,
  wasm: new URL(wasmUrl, self.location.href).href,
}
const sr = new Tensor('int64', BigInt64Array.of(16000n), [])
let state = new Tensor('float32', new Float32Array(256), [2, 1, 128])
// Each call takes 32 ms of mono audio plus the previous 4 ms of context.
const samplesWithContext = new Float32Array(64 + 512)
const input = new Tensor('float32', samplesWithContext, [1, samplesWithContext.length])
const session = InferenceSession.create(new URL(model, self.location.href).href, {
  executionProviders: ['wasm'],
})
let queue = session
let frames = 0
self.onmessage = ({ data: { samples, time, score } }) => {
  queue = queue.then(async (detector) => {
    samplesWithContext.copyWithin(0, 512)
    samplesWithContext.set(samples, 64)
    const { output, stateN } = await detector.run({ input, state, sr })
    state = stateN
    const probability = output.data[0]
    if (score) {
      self.postMessage({ time, probability })
      return detector
    }
    // Require 96 ms of confident speech to start, then include quieter trailing syllables.
    if (probability < 0.35) frames = 0
    else if (probability >= 0.7) frames++
    if (frames >= 3) self.postMessage({ time })
    return detector
  })
}
self.onunhandledrejection = () => {
  self.postMessage({ failed: true })
  self.close()
}
