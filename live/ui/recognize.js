import { readPaddleLabel } from './wire/paddle.js'
import { connectPen } from './wire/pen.js'
import { local } from './inputs.js'
import { chooseReading, verifyOptical, normalizeInk } from './handwriting.mjs'

// Initialize both local readers with synthetic ink, before the first command.
const warmup = '[[[0,0],[0,32],[12,32]]]'
readPaddleLabel(warmup).catch(() => {})
export const ready = connectPen ? local('/ink', warmup).catch(() => null) : Promise.resolve(null)

export async function read(lines, signal, report, offer) {
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  let nativeReady = false,
    nativeResult,
    verifiedReading
  async function measure(name, task) {
    try {
      const result = await task
      if (report) report[name] = { ...result, ms: elapsed() }
      if (result?.text?.trim()) {
        if (name === 'native') {
          nativeReady = true
          nativeResult = result
        }
        if (name === 'native' || !nativeReady) offer?.(result, true)
      }
      return result
    } catch (error) {
      if (report) report[name] = { error: error.name, ms: elapsed() }
      return null
    }
  }
  try {
    const normalized = normalizeInk(lines)
    if (!normalized.length) return { text: '' }
    const nativeInk = JSON.stringify(normalizeInk(lines, true))
    const ink = JSON.stringify(normalized)
    // Bound the remaining wait as soon as either reader has usable text.
    const jobs = [
      measure(
        'native',
        local('/ink', nativeInk, AbortSignal.any([signal, AbortSignal.timeout(4500)])),
      ),
      measure('optical', readPaddleLabel(ink, signal)),
    ]
    const readCrop = (crop) => readPaddleLabel(JSON.stringify(crop), signal).catch(() => null)
    const checked = jobs[1]
      .then(async (first) => {
        if (!first?.text || nativeReady) return first
        // The optical worker serializes all rows. Avoid queuing a second
        // full-width scan when PencilKit is about to supply the wording.
        await Promise.race([jobs[0], new Promise((resolve) => setTimeout(resolve, 90))])
        if (nativeReady) return first
        const verified = await verifyOptical(normalized, first, readCrop)
        if (verified !== first) {
          verifiedReading = verified
          if (report) report.verified = { ...verified, ms: elapsed() }
          if (!nativeReady) offer?.(verified, true)
        }
        return verified
      })
      .catch(() => null)
    let timer
    const fast = Promise.any(
      jobs.map(async (job) => {
        const answer = await job
        if (!answer?.text?.trim()) throw Error()
        return answer
      }),
    )
      .then(
        (answer) =>
          new Promise((resolve) => {
            if (offer) resolve(answer)
            else timer = setTimeout(() => resolve(nativeResult || verifiedReading || answer), 1000)
          }),
      )
      .catch(() => null)
    const combined = Promise.all(jobs).then(async ([pen, optical]) => {
      if (!pen && !optical) throw Error('Recognition unavailable')
      if (!pen?.text?.trim()) return (await checked) || optical || pen
      const result = await chooseReading(normalized, pen, optical, readCrop, (crop) =>
        local(
          '/ink',
          JSON.stringify(crop),
          AbortSignal.any([signal, AbortSignal.timeout(900)]),
        ).catch(() => null),
      )
      signal.throwIfAborted()
      return result
    })
    // Background work can improve the cached candidate until conversion.
    // Only foreground requests put a deadline on using the faster reader.
    if (offer) {
      combined.then(
        (result) => offer(result),
        () => offer(null),
      )
    }
    try {
      const answer = await Promise.race([combined, fast])
      signal.throwIfAborted()
      if (report) report.result = answer
      return answer || { text: '' }
    } finally {
      clearTimeout(timer)
    }
  } finally {
    if (report) {
      report.durationMs = elapsed()
      report.status = signal.aborted
        ? 'cancelled'
        : report.result?.text
          ? 'ok'
          : report.result
            ? 'empty'
            : 'failed'
    }
  }
}
