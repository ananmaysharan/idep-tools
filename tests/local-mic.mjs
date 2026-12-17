import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localMic } from '../live/ui/local-mic.js'

async function microphone(t) {
  const ctrl = new AbortController()
  let worklet,
    detector,
    terminated = 0,
    disconnected = 0,
    stamp = 0
  const packets = []
  const prior = { Worker: globalThis.Worker, AudioWorkletNode: globalThis.AudioWorkletNode }
  globalThis.Worker = class {
    constructor() {
      detector = this
    }
    terminate() {
      terminated++
    }
    postMessage() {}
  }
  globalThis.AudioWorkletNode = class {
    constructor() {
      worklet = this
      this.port = {}
    }
    connect() {}
    disconnect() {
      disconnected++
    }
  }
  const context = {
    audioWorklet: { async addModule() {} },
    get currentTime() {
      return stamp
    },
    createMediaStreamSource() {
      return {
        connect() {},
        disconnect() {
          disconnected++
        },
      }
    },
  }
  t.after(() => {
    ctrl.abort()
    for (const [k, v] of Object.entries(prior)) {
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
    }
  })
  const mic = await localMic(context, {}, (clip) => packets.push(clip), ctrl.signal)
  function reply(time, probability = 0.99) {
    detector.onmessage({ data: { time, probability } })
  }
  function send(n, amplitude, probability) {
    for (let i = 0; i < n; i++) {
      stamp += 0.032
      worklet.port.onmessage?.({
        data: { samples: new Float32Array(512).fill(amplitude), time: stamp },
      })
      if (probability !== undefined) reply(stamp, probability)
    }
    return stamp
  }
  return { send, reply, packets, ctrl, mic, detector, closed: () => [terminated, disconnected] }
}

test('a slow detector can rejoin a live session without duplicating the buffered cue', async (t) => {
  const { send, reply, packets, closed } = await microphone(t)
  const late = send(10, 0.2)
  send(27, 0)
  assert.deepEqual(
    packets.map((p) => p.metrics.detector),
    ['level'],
  )
  reply(late)
  send(12, 0.2, 0.85)
  send(15, 0, 0.01)
  assert.deepEqual(
    packets.map((p) => p.metrics.detector),
    ['level', 'silero'],
  )
  assert.equal(packets[1].metrics.voicedMs, 384)
  assert.deepEqual(closed(), [0, 0])
})

test('permanent hangs bound the backlog and leave the fallback listening', async (t) => {
  const { send, closed, packets } = await microphone(t)
  send(37 * 3, 0)
  assert.deepEqual(closed(), [1, 0])
  send(10, 0.2)
  send(16, 0)
  assert.deepEqual(
    packets.map((p) => p.metrics.detector),
    ['level'],
  )
})
test('stopping a take flushes once and muting discards all queued audio', async (t) => {
  const { send, reply, packets, closed, ctrl, mic } = await microphone(t)
  const late = send(12, 0.3)
  mic.flush()
  mic.flush()
  reply(late)
  assert.equal(packets.length, 1)
  const later = send(17, 0.3)
  ctrl.abort()
  reply(later)
  send(22, 0)
  mic.flush()
  assert.equal(packets.length, 1)
  assert.deepEqual(closed(), [1, 2])
})
