import { speechMeter } from './speech-meter.mjs'
import { targetEdits, normalizeAlignment } from './voice-targets.mjs'
import { validEdit, requestFor, voiceScene } from './actions.mjs'
import { fonts, correction } from './cues.mjs'

export const model = 'gpt-realtime-2.1'
export const actions = [...Object.keys(fonts), 'typeset', 'stickers', 'more', 'expand', 'correct']

export function interpret(response, scene, transcription) {
  if (response.status !== 'completed' || !Array.isArray(response.output)) return
  const calls = response.output.filter((item) => item.type === 'function_call')
  if (
    calls.length !== 1 ||
    !['interpret_slide', 'edit_canvas', 'wait'].includes(calls[0].name) ||
    !calls[0].call_id
  )
    return
  const call = calls[0]
  let args
  try {
    args = JSON.parse(call.arguments)
  } catch {
    return
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return
  if (typeof transcription === 'string') args.transcript = transcription
  if (call.name === 'wait')
    return {
      id: call.call_id,
      text: typeof args.transcript === 'string' ? args.transcript.trim() : '',
      edits: [],
      wait: true,
    }
  if (call.name === 'edit_canvas' && !Array.isArray(args.edits)) return
  if (typeof args?.transcript === 'string' && Array.isArray(args.edits)) {
    if (args.edits.length > 12) return
    args.edits = args.edits.map(normalizeAlignment)
    const text = args.transcript.trim()
    if (!text || narration(text)) return { id: call.call_id, text, edits: [], wait: true }
    if (!args.edits.every(validEdit)) return
    // Undo has one unambiguous meaning here, even when a newer stroke
    // makes the model ask which change the presenter meant.
    if (
      call.name === 'interpret_slide' &&
      /^(?:actually[, ]+)?(?:please )?undo(?: that| it| the last edit)?[.!?]*$/i.test(text)
    )
      return { id: call.call_id, text, edits: [{ kind: 'undo' }] }
    const edits = args.question ? [] : targetEdits(args.edits, text, scene)
    if (edits?.some((e) => e.kind === 'typeset') && !requestsTypesetting(text))
      return { id: call.call_id, text, edits: [], wait: true }
    if (!edits) return
    return { id: call.call_id, text, edits }
  }
  if (typeof args?.transcript !== 'string' || !Array.isArray(args.actions)) return
  if (!args.actions.every((action) => actions.includes(action))) return
  const text = args.transcript.trim()
  const edits = text ? [...new Set(args.actions)] : []
  if (edits.includes('correct')) {
    const edit = correction(args.target, args.replacement)
    if (!edit) return
    edits[edits.indexOf('correct')] = edit
  }
  return { id: call.call_id, text, edits }
}

// GPT-Realtime-2.1 USD per million tokens. Image previews are optional.
export function estimatedUSD(usage) {
  if (!usage) return 0
  const input = usage.input_token_details
  const cached = input.cached_tokens_details
  const images = input.image_tokens || 0,
    cachedImages = cached?.image_tokens || 0
  const audio = input.audio_tokens - (cached?.audio_tokens || 0)
  const text = input.text_tokens - (cached?.text_tokens || 0)
  return (
    (5 * (images - cachedImages) +
      0.1 * cachedImages +
      32 * audio +
      4 * text +
      0.4 * input.cached_tokens +
      24 * usage.output_tokens) /
    1e6
  )
}

// The transcript is an independent veto for clear cancellations, reported
// speech and descriptions. Valid edits still come from the model.
export function narration(text) {
  const s = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/…|\.{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // A direct request can be repeated after a missed turn. Keep quoted speech inert.
  const retry = /^i said[, ]+(?:(?:um|uh)[, ]+)?(?:can|could|would) (?:we|you)\b/.test(s)
  return (
    /\b(never ?mind|cancel (that|this|it)|ignore (that|this)|scratch that|don't|do not|shouldn't|let's not|no need to)\b/.test(
      s,
    ) ||
    /^(?:(?:um|uh|okay|so|and)[, ]+)*(?:(?:we|i) (?:probably |might )?need (?:a|an)|need (?:a|an) |what if |maybe (?:we|i) )/.test(
      s,
    ) ||
    (!retry &&
      /^(?:so[, ]+)?(?:if (?:i|we|you)\b|what (?:would|could) happen|(?:i|we) (?:could|might|would|was|were|said|have)\b|i(?:'m| am) (?:drawing|writing|talking)|(?:the |this |our )?(?:title|heading|slide|page|design|stickers?|dots?) (?:is|are|looks?|feels?)\b|(?:it |this |that )?(?:feels|looks)\b)/.test(
        s,
      ))
  )
}
export function realtimeMic(
  stream,
  { apply, notice, getRecording, charge, fail, capture, scene, early },
) {
  const pc = new RTCPeerConnection()
  const events = pc.createDataChannel('oai-events')
  const abort = new AbortController()
  const meter = speechMeter(stream)
  pc.addTrack(stream.getAudioTracks()[0], stream)
  const turns = new Map(),
    committed = new Set()
  let config = {}
  let previous
  let pending
  let closed = false,
    queue = Promise.resolve(),
    inFlight,
    drained,
    disconnectTimer
  const timeout = setTimeout(() => fail('Realtime timed out.'), 16000)
  const disconnected = () => {
    if (!closed) fail('Realtime disconnected.')
  }
  pc.onconnectionstatechange = () => {
    clearTimeout(disconnectTimer)
    if (pc.connectionState === 'failed') disconnected()
    if (pc.connectionState === 'disconnected') disconnectTimer = setTimeout(disconnected, 2500)
  }
  events.onclose = events.onerror = disconnected
  function cancelPartial() {
    if (!inFlight?.responseId || inFlight.cancelSent || !turns.get(inFlight.id)?.continued) return
    inFlight.cancelSent = true
    events.send(
      JSON.stringify({
        type: 'response.cancel',
        event_id: 'cancel_' + inFlight.id,
        response_id: inFlight.responseId,
      }),
    )
  }
  function start(id, audioStartMs) {
    if (turns.has(id)) return turns.get(id)
    const turn = {
      id,
      audioIds: [id],
      started: performance.now(),
      log: getRecording(),
      snapshot: capture(),
    }
    // Until an edit starts applying, another speech onset can extend the request.
    // Keep the original audio on the server so the final turn hears both parts.
    if (
      config.vad === 'early' &&
      !config.asyncTranscript &&
      pending &&
      pending.snapshot.page === turn.snapshot.page &&
      pending.snapshot.version === turn.snapshot.version
    ) {
      pending.continued = true
      turn.audioIds = [...pending.audioIds, id]
      if (pending.log === turn.log) {
        turn.started = pending.started
        turn.firstMark = pending.record?.started
        audioStartMs = pending.record?.audioStartMs ?? audioStartMs
      }
      pending = null
      cancelPartial()
    }
    if (config.asyncTranscript) turn.transcription = Promise.withResolvers()
    const log = turn.log
    turn.record = log?.begin(turn.started, 'realtime', {
      itemId: id,
      ...(turn.audioIds.length > 1 ? { audioIds: turn.audioIds } : {}),
      model,
      audioStartMs,
      started: turn.firstMark ?? log.mark(),
      page: turn.snapshot.page,
    })
    turns.set(id, turn)
    notice.textContent = 'Listening…'
    return turn
  }
  function finishSpeech(turn, audioEndMs) {
    if (turn.ended) return
    turn.ended = performance.now()
    turn.sound = meter.last()
    turn.ink = capture()
    if (turn.record) {
      const { log, record } = turn
      record.audioEndMs = audioEndMs
      record.ended = log.mark()
      record.before = log.layout()
      turn.ink.record = record
      turn.ink.ready.then(() => {
        record.penReady = log.mark()
      })
    }
    notice.textContent = 'Working…'
  }
  async function handle(turn) {
    const { id, started, ended, log } = turn
    const metrics = { engine: 'realtime', model, ...config }
    const cancelled = () => closed || turn.continued
    turn.ink.cancelled = cancelled
    try {
      if (
        cancelled() ||
        turn.snapshot.page !== turn.ink.page ||
        turn.ink.version !== turn.snapshot.version
      )
        return
      const queued = performance.now()
      const samePage =
        previous && previous.page === turn.ink.page && previous.version === turn.ink.version
      const data = voiceScene(await scene(turn.ink, samePage ? previous.marks : undefined))
      if (cancelled()) return
      const sent = performance.now()
      metrics.queueMs = Math.round(queued - ended)
      metrics.penWaitMs = Math.round(sent - queued)
      metrics.speechDetector = turn.sound > started - 300 ? 'silero' : 'unavailable'
      if (metrics.speechDetector === 'silero')
        metrics.detectionMs = Math.max(0, Math.round(ended - turn.sound))
      const response = await new Promise((resolve, reject) => {
        inFlight = {
          id,
          resolve,
          reject,
          timer: setTimeout(() => reject(Error('Voice took too long. Try again.')), 10000),
        }
        let payload = JSON.stringify(requestFor(id, data, turn.audioIds))
        if (
          data.image &&
          new TextEncoder().encode(payload).length >
            Math.min(pc.sctp?.maxMessageSize || 65535, 65535)
        ) {
          delete data.image
          // Retry the visual check next turn if the transport dropped this image.
          turn.ink.previewMarks = undefined
          payload = JSON.stringify(requestFor(id, data, turn.audioIds))
        }
        if (turn.record) {
          turn.record.sent = log.mark()
          turn.record.scene = structuredClone(data)
        }
        turn.ink.visual = !!data.image
        metrics.slidePreview = turn.ink.visual
        events.send(payload)
      })
      if (closed) return
      const entry = turn.record
      if (entry) {
        entry.received = log.mark()
        entry.response = {
          status: response.status,
          reason: response.status_details?.reason,
          calls: (response.output || [])
            .filter((x) => x.type === 'function_call')
            .map(({ name, call_id, arguments: args }) => ({ name, call_id, arguments: args })),
        }
      }
      metrics.responseMs = Math.round(performance.now() - sent)
      metrics.usage = response.usage
      metrics.estimatedUSD = estimatedUSD(response.usage)
      charge(metrics.estimatedUSD)
      if (turn.continued) return
      const { page, version, previewMarks: marks } = turn.ink
      previous = { page, version, marks }
      // Transcription never proposes or executes a command. Keep the same
      // cancellation and explicit typesetting checks when evaluating async ASR.
      let transcript
      if (turn.transcription) {
        const received = performance.now()
        const timer = setTimeout(() => turn.transcription.resolve(''), 1500)
        transcript = await turn.transcription.promise
        clearTimeout(timer)
        if (cancelled()) return
        metrics.transcriptWaitMs = Math.round(performance.now() - received)
        metrics.transcriptMs = turn.transcriptMs
        if (!transcript.trim() && response.output?.some((item) => item.name === 'edit_canvas'))
          throw Error('No independent transcript')
      }
      if (turn.argsReady) metrics.argumentsMs = Math.round(turn.argsReady - sent)
      const call = interpret(response, data, transcript)
      if (!call) throw Error('Couldn’t interpret that. Try again.')
      metrics.wait =
        !!call.wait ||
        (!call.edits.length && response.output.some((item) => item.name === 'edit_canvas'))
      if (pending === turn) pending = null
      await apply(call.text, log, started, metrics, call.edits, turn.ink)
    } catch (e) {
      if (!cancelled()) {
        let text = turn.record?.transcription?.text || ''
        try {
          const args = JSON.parse(turn.record?.response?.calls[0]?.arguments)
          if (typeof args.transcript === 'string') text = args.transcript
        } catch {}
        log?.speech(text, [], 'error', started, { ...metrics, error: e.message }, turn.record)
        log?.event('voice-error', { engine: 'realtime', message: e.message })
      }
    } finally {
      if (pending === turn) pending = null
      clearTimeout(inFlight?.timer)
      inFlight = null
      if (turn.record?.status === 'Pending')
        log.speech('', [], 'Cancelled', started, metrics, turn.record)
      turns.delete(id)
      if (!closed && !turn.continued && events.readyState === 'open') {
        for (const item_id of turn.audioIds)
          events.send(
            JSON.stringify({ type: 'conversation.item.delete', event_id: 'delete_' + item_id, item_id }),
          )
      }
      if (!closed) notice.textContent = turns.size ? 'Working…' : 'Listening…'
      if (!turns.size) drained?.()
    }
  }
  events.onmessage = ({ data }) => {
    if (closed) return
    const e = JSON.parse(data),
      id = e.item_id
    if (
      e.type === 'conversation.item.input_audio_transcription.completed' ||
      e.type === 'conversation.item.input_audio_transcription.failed'
    ) {
      const turn = turns.get(id)
      if (turn?.transcription) {
        turn.transcriptMs = Math.round(performance.now() - (turn.ended ?? turn.started))
        turn.transcription.resolve(e.transcript || '')
        if (turn.record)
          turn.record.transcription = { text: e.transcript, error: e.error?.code, usage: e.usage }
      }
      return
    }
    if (
      e.type === 'response.function_call_arguments.done' &&
      inFlight &&
      e.response_id === inFlight.responseId
    ) {
      const turn = turns.get(inFlight.id)
      if (turn) turn.argsReady = performance.now()
    }
    if (e.type === 'response.created' && inFlight && e.response.metadata?.turn === inFlight.id) {
      inFlight.responseId = e.response.id
      cancelPartial()
    }
    if (id && committed.has(id) && e.type.startsWith('input_audio_buffer.')) return
    if (e.type === 'error') {
      const err = e.error
      getRecording()?.event('realtime-error', { code: err?.code })
      if (err?.type === 'server_error' || err?.code === 'session_expired') return disconnected()
      if (inFlight && (!err?.event_id || err.event_id === 'edit_' + inFlight.id))
        inFlight.reject(Error('Missed that turn. Please try again.'))
    } else if (e.type === 'input_audio_buffer.speech_started') start(id, e.audio_start_ms)
    else if (e.type === 'input_audio_buffer.speech_stopped')
      finishSpeech(turns.get(id) || start(id), e.audio_end_ms)
    else if (e.type === 'input_audio_buffer.committed') {
      const turn = turns.get(id) || start(id)
      committed.add(id)
      finishSpeech(turn)
      pending = turn
      queue = queue.then(() => handle(turn))
    } else if (e.type === 'response.done' && inFlight && e.response.metadata?.turn === inFlight.id)
      inFlight.resolve(e.response)
  }
  async function connect() {
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    const res = await fetch('/realtime', {
      method: 'POST',
      headers: { 'X-Live': '1', 'X-Live-Timing': early ? 'early' : 'default' },
      body: offer.sdp,
      signal: abort.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw Error(data.error || 'Realtime unavailable. Retry or choose Local.')
    config = { asyncTranscript: !!data.asyncTranscript, vad: data.vad, noise: data.noise }
    await pc.setRemoteDescription({ type: 'answer', sdp: data.answer })
    if (events.readyState !== 'open')
      await new Promise((resolve, reject) => {
        events.onopen = resolve
        abort.signal.onabort = reject
      })
    clearTimeout(timeout)
  }

  return {
    ready: connect(),
    async finish() {
      if (turns.size)
        await new Promise((resolve) => {
          drained = resolve
          setTimeout(resolve, 4000)
        })
      await queue
    },
    close() {
      if (closed) return
      closed = true
      for (const t of turns.values()) {
        t.transcription?.resolve('')
        if (t.record?.status === 'Pending')
          t.log.speech('', [], 'Interrupted', t.started, { engine: 'realtime', model }, t.record)
      }
      meter.stop()
      clearTimeout(disconnectTimer)
      inFlight?.reject(Error('Request cancelled.'))
      clearTimeout(timeout)
      drained?.()
      abort.abort()
      pc.close()
    },
  }
}

// A role label, a pause and a description of a drawing are not conversion
// requests. A named face remains a shortcut even for a one-word turn.
export function requestsTypesetting(text) {
  const s = text
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
  if (
    /\b(?:do not|don t|never|not yet|thinking about|what if|might|going to|i want to write|will be|later|eventually|when i)\b/.test(
      s,
    )
  )
    return false
  if (/^(?:times|a real|a riel)$|\b(?:use|try|font|in|to) (?:times|a real)\b/.test(s)) return true
  return /\b(?:type ?set|typograph(?:y|ic)|transcribe|digitize|make (?:it|this|that) text|convert (?:my |the |this )?handwriting|type (?:it|that|this|these|them)(?: up| out)?|(?:to|into|as) (?:editable |typed |printed )?text|use (?:the )?same font|helvetica|futura|times new roman|courier|georgia|areal|arial|a riel|aerial|ariel)\b/.test(
    s,
  )
}
