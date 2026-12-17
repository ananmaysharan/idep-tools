// Reuse the live microphone only while both recording and voice are on.
// Muting or switching engines ends the current segment, never bridges it.
export function audioRecorder(take, at) {
  const pending = []
  let active
  function end() {
    if (!active) return
    const { segment, recorder } = active
    active = null
    segment.endMs = at()
    if (recorder.state !== 'inactive') recorder.stop()
  }
  function start(stream) {
    end()
    const segment = { startMs: at() }
    ;(take.audio ??= []).push(segment)
    try {
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48000 })
      const chunks = []
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = () => {
        segment.error = 'Microphone recording failed.'
      }
      recorder.start(1000)
      active = { recorder, segment }
      pending.push(
        new Promise((resolve) => {
          recorder.onstop = () => {
            segment.endMs ??= at()
            if (!chunks.length) {
              segment.error = 'No microphone samples.'
              return resolve()
            }
            const reader = new FileReader()
            reader.onloadend = () => {
              if (reader.result) segment.src = reader.result
              else segment.error = 'Could not save microphone samples.'
              resolve()
            }
            reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }))
          }
        }),
      )
      return true
    } catch {
      segment.error = 'Audio recording unavailable.'
      return false
    }
  }
  return { start, end, finish: () => Promise.all(pending) }
}
