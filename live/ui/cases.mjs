// Keep human expectations separate from model outputs and app results.
// Older takes can supply transcript-only examples without invented context.
export function proposal(turn) {
  if (turn.response?.calls?.[0]?.name === 'wait') return []
  const args = turn.response?.calls?.[0]?.arguments
  if (!args) return turn.proposed
  try {
    return JSON.parse(args).edits ?? args
  } catch {
    return args
  }
}
export function clipRange(take, turn) {
  const segment = take.audio?.find((s) => s.src && s.startMs <= turn.ms && s.endMs >= turn.ms)
  if (!segment) return null
  const end = turn.ended?.ms ?? turn.ms + (turn.timing?.clipMs || 1000)
  return {
    segment,
    start: Math.max(segment.startMs, turn.ms - 500),
    end: Math.min(segment.endMs, end + 120),
  }
}
export function benchmarkCase(take, file, index, label, audio) {
  const turn = take.transcript[index]
  const { outcome, transcript, notes, edits } = label
  if (!['edit', 'ignore', 'clarify'].includes(outcome)) throw Error('Choose the expected outcome.')
  let expected
  if (outcome === 'edit' && edits?.trim()) {
    try {
      expected = JSON.parse(edits)
    } catch {
      throw Error('Expected edits must be valid JSON.')
    }
    if (
      !Array.isArray(expected) ||
      !expected.length ||
      !expected.every((e) => typeof e?.kind === 'string')
    )
      throw Error('Use a nonempty list of edits, or describe the intended result instead.')
  }
  if (outcome === 'edit' && !expected && !notes?.trim())
    throw Error('Describe the intended edit or use the recorded edits.')
  const strokeIds = new Set()
  for (const state of [turn.before, turn.atApply, turn.after])
    for (const group of state?.ink || []) for (const id of group.strokes) strokeIds.add(id)
  const handwriting =
    turn.applying?.reads == null
      ? undefined
      : take.diagnostics?.handwriting?.slice(turn.applying.reads, turn.completed?.reads)
  for (const read of handwriting || []) for (const id of read.strokeIds || []) strokeIds.add(id)
  return {
    format: 'idep-turn-v1',
    id: (take.id || file) + '/' + (turn.id || index + 1),
    source: {
      file,
      index,
      ms: turn.ms,
      engine: turn.engine || turn.timing?.engine,
      model: turn.model || turn.timing?.model,
      itemId: turn.itemId,
      audioIds: turn.audioIds,
      audioStartMs: turn.audioStartMs,
      audioEndMs: turn.audioEndMs,
      flagged: turn.flagged,
      started: turn.started,
      ended: turn.ended,
      penReady: turn.penReady,
      sent: turn.sent,
      received: turn.received,
      applying: turn.applying,
      completedMs: turn.completedMs,
    },
    input: { audio, scene: turn.scene, before: turn.before },
    expected: {
      transcript: transcript?.trim(),
      outcome,
      edits: outcome === 'edit' ? expected : [],
      notes: notes?.trim(),
    },
    observed: {
      handwriting,
      transcript: turn.text,
      proposal: proposal(turn),
      response: turn.response,
      actions: turn.actions,
      question: turn.question,
      status: turn.status,
      timing: turn.timing,
      atApply: turn.atApply,
      after: turn.after,
    },
    strokes: Object.fromEntries([...strokeIds].map((id) => [id, take.strokes?.[id]])),
  }
}
