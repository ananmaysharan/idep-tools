import { post } from './companion.mjs'
import { realtimeMic } from './realtime.mjs'
import { localTurns } from './local-edits.mjs'
import { localMic } from './local-mic.js'
import { penStream } from './pen.mjs'
import { connectPen } from './wire/pen.js'

// Pace Local edits from the end of speech, including recognition and queue time.
const localResponseMs = 1000

export async function local(path, body, signal) {
  const result = await post(path, body, signal)
  if (!result.ok)
    throw Error(
      path === '/speech'
        ? 'Couldn’t read speech. Check English dictation on this Mac.'
        : 'Mac handwriting unavailable.',
    )
  return result.json()
}

export function neo(button, notice, input, onChange, capture) {
  let session
  const { dot, up, raw } = penStream(input)
  button.onclick = async () => {
    if (session) {
      session.abort()
      return
    }
    const controller = new AbortController()
    session = controller
    button.textContent = 'Connecting…'
    notice.textContent = ''
    let ready = false
    function close() {
      if (session !== controller) return
      up()
      session = null
      button.textContent = 'Connect pen'
      button.setAttribute('aria-pressed', 'false')
      onChange()
      if (ready) notice.textContent = 'Pen disconnected'
    }
    try {
      await connectPen(
        {
          onRawDot: (d) => {
            if (ready && session === controller) {
              raw(d)
              capture(d, true)
            }
          },
          onDot: (d) => {
            if (ready && session === controller) {
              capture(d, false)
              dot(d)
            }
          },
          onMessage(kind, value) {
            if (kind === 'error') notice.textContent = value
            if (kind === 'ready') {
              ready = true
              button.textContent = 'Disconnect pen'
              button.setAttribute('aria-pressed', 'true')
              onChange()
              notice.textContent = ''
            }
          },
          onClose: close,
        },
        controller.signal,
      )
    } catch (e) {
      close()
      if (!controller.signal.aborted)
        notice.textContent = e.name === 'NotFoundError' ? 'No pen selected' : e.message
    }
  }
  window.addEventListener('pagehide', () => session?.abort())
}

export function pointer(slide, input) {
  const svg = slide.querySelector('svg')
  const point = (e) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
  slide.onpointerdown = (e) => {
    if (slide.classList.contains('still') || !e.isPrimary || e.button !== 0) return
    const { x, y } = point(e)
    if (x < 0 || y < 0 || x > 1920 || y > 1080) return
    slide.setPointerCapture(e.pointerId)
    input.start(e.pointerId, x, y)
  }
  slide.onpointermove = (e) => {
    if (!slide.hasPointerCapture(e.pointerId)) return
    const events = e.getCoalescedEvents?.()
    for (const sample of events?.length ? events : [e]) {
      const { x, y } = point(sample)
      input.move(e.pointerId, x, y)
    }
  }
  slide.onlostpointercapture = (e) => input.end(e.pointerId)
  slide.onpointerup = slide.onpointercancel = (e) => input.end(e.pointerId)
}

export function listen(
  button,
  notice,
  apply,
  getRecording,
  engines,
  cost,
  { capture, scene, invalidate, mute, early },
) {
  let engine = engines.querySelector('[aria-pressed="true"]').value
  let usd = 0
  let current,
    muted = false,
    resumeOwner,
    resumeOnShow = true
  function stop() {
    if (!current) return
    getRecording()?.endAudio()
    getRecording()?.event('voice-stopped', { engine })
    invalidate()
    clearTimeout(current.retry)
    current.remote?.close()
    current.abort?.abort()
    current?.stream?.getTracks().forEach((t) => t.stop())
    current?.context?.close()
    current = null
    mute.disabled = true
    button.setAttribute('aria-pressed', 'false')
    button.textContent = 'Enable voice'
    notice.textContent = ''
  }
  async function start(owner) {
    if (current || document.hidden || button.disabled) return
    resumeOnShow = false
    resumeOwner = undefined
    const session = { owner, attempts: 0 }
    const fail = (message, error = engine === 'local' ? 'LocalVoiceError' : 'RealtimeError') => {
      if (current !== session || session.retry) return
      getRecording()?.event('voice-error', { engine, error, message })
      if (
        engine === 'realtime' &&
        session.stream &&
        !session.closing &&
        session.attempts < 3 &&
        !/key|billing|limit|access/i.test(message)
      ) {
        session.remote?.close()
        session.remote = null
        invalidate()
        notice.textContent = 'Reconnecting… Manual controls are available.'
        session.retry = setTimeout(
          () => {
            session.retry = null
            connectRemote().catch((e) => fail(e.message))
          },
          700 * 2 ** session.attempts++,
        )
        return
      }
      stop()
      notice.textContent = message
    }
    async function connectRemote() {
      if (current !== session) return
      session.remote = realtimeMic(session.stream, {
        early: early.checked,
        capture,
        scene,
        apply,
        getRecording,
        notice,
        fail,
        charge(amount) {
          usd += amount
          cost.textContent = '≈ $' + usd.toFixed(3)
        },
      })
      await session.remote.ready
      if (!session.remote) return
      session.attempts = 0
      if (current !== session) return
      button.textContent = 'Stop listening'
      button.setAttribute('aria-pressed', 'true')
      notice.textContent = 'Listening…'
      getRecording()?.event('voice-ready', { engine })
    }
    muted = false
    mute.textContent = 'Mute'
    mute.disabled = false
    current = session
    button.textContent = 'Cancel'
    try {
      // Capture first. On a fresh navigation the browser can suspend Web
      // Audio until it has granted the microphone request.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      })
      if (current !== session) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      session.stream = stream
      if (getRecording()?.startAudio(stream) === false)
        notice.textContent = 'Audio capture unavailable. Recording transcripts.'
      stream.getAudioTracks()[0].onended = () => {
        if (current === session) stop()
      }
      if (engine === 'realtime') {
        notice.textContent = 'Connecting to OpenAI…'
        await connectRemote()
        return
      }
      session.abort = new AbortController()
      local('/speech/warm', '', session.abort.signal).catch(() => {})
      session.context = new AudioContext({ sampleRate: 16000 })
      const resumeAudio = () => session.context.resume().catch(() => {})
      if (session.context.state === 'suspended') {
        notice.textContent = 'Click to start listening.'
        const options = { signal: session.abort.signal }
        window.addEventListener('pointerdown', resumeAudio, options)
        window.addEventListener('keydown', resumeAudio, options)
      }
      await session.context.resume()
      window.removeEventListener('pointerdown', resumeAudio)
      window.removeEventListener('keydown', resumeAudio)
      if (current !== session) return
      const turns = localTurns()
      session.queue = Promise.resolve()
      const signal = session.abort.signal
      const receive = (data) => {
        if (current !== session) return
        const received = performance.now()
        const metrics = { ...data.metrics, engine: 'local' }
        metrics.detectionMs = metrics.silenceMs + metrics.captureLagMs
        const started =
          received - metrics.captureLagMs - metrics.clipMs - metrics.trimmedMs + metrics.leadMs
        const log = getRecording(),
          turn = capture()
        if (log) {
          const row = log.begin(started, 'local', {
            page: turn.page,
            ended: log.mark(),
            before: log.layout(),
          })
          if (row) {
            turn.record = row
            turn.ready.then(() => {
              row.penReady = log.mark()
            })
          }
        }
        notice.textContent = 'Working…'
        // Start transcription now. Apply edits in order so a quick follow-up
        // can refer to the batch created by a still-running conversion.
        const response = local(
          '/speech',
          data.data,
          AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        ).then(
          ({ text }) => {
            metrics.transcribeMs = Math.round(performance.now() - received)
            if (turn.record) turn.record.received = log.mark()
            return { text }
          },
          (error) => ({ error }),
        )
        if (turn.record) turn.record.sent = log.mark()
        session.queue = session.queue
          .then(async () => {
            if (current !== session) return
            const { text, error } = await response
            if (error) throw error
            if (current !== session) return
            metrics.queueMs = Math.max(
              0,
              Math.round(performance.now() - received - metrics.transcribeMs),
            )
            if (turn.record && log) turn.record.interpreting = log.mark()
            turn.intents = turns.begin(turn, text, started)
            turn.cancelled = () => current !== session
            turn.beforeApply = async () => {
              signal.throwIfAborted()
              const start = performance.now()
              const remaining = received - metrics.detectionMs + localResponseMs - start
              if (remaining <= 0) return
              await new Promise((resolve) => {
                const timer = setTimeout(done, remaining)
                function done() {
                  clearTimeout(timer)
                  signal.removeEventListener('abort', done)
                  resolve()
                }
                signal.addEventListener('abort', done, { once: true })
              })
              metrics.delayMs = Math.round(performance.now() - start)
              signal.throwIfAborted()
            }
            const status = await apply(text, log, started, metrics, undefined, turn)
            turns.end(turn, text, received - metrics.detectionMs, status, turn.localActions)
          })
          .catch((e) => {
            if (current === session) {
              log?.speech('', [], 'error', started, { ...metrics, error: e.name }, turn.record)
              notice.textContent = 'Couldn’t hear that. Still listening…'
            }
          })
      }
      session.node = await localMic(session.context, stream, receive, signal)
      if (current !== session) return
      button.textContent = 'Stop listening'
      button.setAttribute('aria-pressed', 'true')
      notice.textContent = 'Listening…'
      getRecording()?.event('voice-ready', { engine, sampleRate: session.context.sampleRate })
    } catch (e) {
      fail(
        e.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser to use voice.'
          : e.message,
        e.name,
      )
    }
  }
  // Stop the microphone started by this take and finish its last buffered utterance.
  async function finish(owner) {
    const session = current
    if (!session) return
    const close = !owner || session.owner === owner
    if (!session.node && !session.remote) {
      if (close) stop()
      return
    }
    if (close) {
      session.closing = true
      button.textContent = 'Stopping…'
    }
    if (close && session.remote) session.stream.getAudioTracks()[0].enabled = false
    if (!session.finishing) {
      session.finishing = session.remote ? session.remote.finish() : flushLocal(session, close)
    }
    await session.finishing
    if (close && current === session) stop()
    session.finishing = null
  }
  async function flushLocal(session, close) {
    if (close) session.stream.getTracks().forEach((track) => track.stop())
    session.node.flush()
    await session.queue
  }
  for (const option of engines.children) {
    option.onclick = () => {
      if (engine === option.value) return
      const active = current
      stop()
      engine = option.value
      getRecording()?.event('voice-engine', { engine })
      for (const item of engines.children)
        item.setAttribute('aria-pressed', String(item === option))
      cost.hidden = engine === 'local'
      notice.textContent =
        engine === 'local' ? '' : 'Realtime sends audio and slide content to OpenAI.'
      if (active && !active.closing) start(active.owner)
    }
  }
  function pause() {
    if (!current) return
    resumeOwner = current.owner
    stop()
    muted = true
    mute.disabled = false
    mute.textContent = 'Unmute'
    notice.textContent = 'Muted'
  }
  mute.onclick = () => {
    if (current) pause()
    else if (muted) start(resumeOwner === getRecording() ? resumeOwner : undefined)
  }
  // Tab changes release the device and cancel pending edits. Only resume
  // a live session, never an explicit mute, stop or failed permission request.
  function suspend() {
    if (!current) return
    resumeOnShow = !current.closing
    resumeOwner = current.owner
    stop()
  }
  function activate() {
    if (resumeOnShow && !document.hidden)
      start(resumeOwner === getRecording() ? resumeOwner : undefined)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) suspend()
    else activate()
  })
  window.addEventListener('pagehide', suspend)
  window.addEventListener('pageshow', activate)
  button.onclick = () => (current ? finish() : start())
  activate()
  return {
    record(log) {
      log.event('voice-requested', { engine, alreadyListening: !!current })
      if (current?.stream) log.startAudio(current.stream)
      if (!current && !muted) start(log)
    },
    finish,
  }
}
