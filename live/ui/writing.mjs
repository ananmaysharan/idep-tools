import { typesetLayout } from './stacks.mjs'
import { subject } from './voice-targets.mjs'
import { operate, select } from './operations.mjs'
import { rows, blocks, split } from './grouping.mjs'
import {
  describe,
  changeBatch,
  reverseSpeech,
  textId,
  extend,
  rect,
  selection,
  shapeId,
  idsFor,
  matchesShape,
} from './edits.mjs'
import { colors, validEdit } from './actions.mjs'
import { replayPen } from './recording.mjs'
import { frameFrom, orient, possibleEdge } from './frame.mjs'
import { ovalCandidate, diameter, scatter, sticker, paperMap, bounds } from './stickers.mjs'
import { cues, fullName } from './cues.mjs'

export function expandable(texts) {
  return texts.findLastIndex((text) => /^idep$/i.test(text.trim()))
}

function groups(state) {
  const sheets = new Map()
  for (const group of [...state.drawings, state]) {
    if (!group.lines.length) continue
    if (!sheets.has(group.source))
      sheets.set(group.source, { source: group.source, map: group.map, lines: [] })
    sheets.get(group.source).lines.push(...group.lines)
  }
  return Array.from(sheets.values(), split)
}

function textGroups(state, sheets = groups(state)) {
  return sheets
    .filter((group) => group.letters.length)
    .flatMap((group) =>
      state.sketch ? rows(group.letters).map((letters) => ({ ...group, letters })) : [group],
    )
}

// When writing extends past the visible sheet, keep ink, typeset lines and
// original stickers registered to the same paper. Pointer marks stay put.
function fitPaper(state, x, y) {
  const old = state.paper,
    paper = paperMap(x, y, old)
  if (paper === old) return {}
  if (!old) return { paper }
  const ratio = paper.scale / old.scale
  function project(item) {
    if (!item?.paper) return item
    const next = {
      ...item,
      x: paper.tx + (item.x - old.tx) * ratio,
      y: paper.ty + (item.y - old.ty) * ratio,
    }
    if (item.width !== undefined) {
      next.width *= ratio
      next.height *= ratio
      if (item.rows) next.rows = item.rows.map((row) => project({ ...row, paper: true }))
    }
    return next
  }
  return {
    paper,
    positions: state.positions.map(project),
    stickers: state.stickers.map(project),
    drawings: state.drawings.map((g) => (g.map ? { ...g, map: paper } : g)),
    map: state.map ? paper : null,
  }
}

// Retain original stroke references so a conversion and its undo are lossless.
function without(state, removed) {
  function remaining(lines) {
    return lines.filter((line) => !removed.has(line))
  }
  const lines = remaining(state.lines)
  const drawings = state.drawings
    .map((group) => ({ ...group, lines: remaining(group.lines) }))
    .filter((g) => g.lines.length)
  return {
    drawings,
    lines,
    source: lines.length ? state.source : null,
    map: lines.length ? state.map : null,
  }
}

// A follow-up can refer to the changed letters without replaying the
// previous utterance or sending the whole old text to Realtime.
function changedSpan(before, after) {
  if (!before || !after || before === after) return
  let start = 0,
    end = 0
  const limit = Math.min(before.length, after.length)
  while (start < limit && before[start] === after[start]) start++
  while (end < limit - start && before.at(-end - 1) === after.at(-end - 1)) end++
  const inserted = after.slice(start, after.length - end)
  if (inserted && inserted.length <= 32) return { start, inserted }
}

function positionFor(state, group) {
  if (!state.sketch) return null
  const box = { ...bounds(group.letters, group.map && state.paper), paper: !!group.map }
  if (group.rows.length > 1)
    box.rows = group.rows.map((r) => bounds(r.letters, group.map && state.paper))
  return box
}
async function readBlock(group, read, signal) {
  const lines = await Promise.all(
    group.rows.map(async (r) => (await read(r.letters, signal)).text?.trim()),
  )
  return lines.every(Boolean) ? lines.join('\n') : ''
}
export function writing({
  read,
  peek,
  corroborated,
  measure,
  update,
  paint,
  sketch = false,
  page = 'cover',
  saved,
}) {
  // Ink ids follow stroke identity, never the current drawing's array index.
  // An explicit conversion keeps that reference on the resulting shape.
  const refs = new WeakMap()
  let serial = saved?.inkSerial || 0
  function ref(line, prefix) {
    if (!refs.has(line)) refs.set(line, prefix + ++serial)
    return refs.get(line)
  }
  let recent = []
  // Track contact order independently of page coordinates, asynchronous
  // speech replies, and the pen's clock. Do not include newer ink in a turn.
  const order = new WeakMap()
  let sequence = 0,
    lastAction = 0
  let generation = 0
  let state = saved?.state || {
    page,
    stacks: [],
    ids: [],
    nextId: 1,
    selection: [],
    lastEdit: null,
    skipFrame: false,
    styles: [],
    focus: null,
    guided: false,
    sketch,
    drawings: [],
    positions: [],
    stickers: [],
    map: null,
    paper: null,
    frame: null,
    checkingFrame: false,
    texts: [],
    lines: [],
    source: null,
    font: 'ABC Areal',
  }
  const history = saved?.history || []
  let active = null,
    pending = null
  const afterLift = []
  function defer(action) {
    return new Promise((resolve) => afterLift.push({ action, resolve }))
  }
  function cancel() {
    pending?.abort()
    pending = null
    for (const item of afterLift.splice(0)) item.resolve(false)
  }
  function change(patch, message, { spoken = false, stroke = false, boundary = false } = {}) {
    if (!spoken && !stroke) {
      lastAction = sequence
      recent = []
      generation++
      if (patch.selection && !patch.lastEdited) patch = { ...patch, lastEdited: patch.selection }
    }
    history.push({ state, spoken, boundary })
    state = { ...state, ...patch }
    update(state, message)
  }
  function makeStickers() {
    if (active !== null) {
      return defer(makeStickers)
    }
    const loops = groups(state).flatMap((group) => group.loops)
    if (!loops.length) {
      update(state, 'No separate circles found.')
      return false
    }
    const removed = new Set(loops.flatMap(({ line, rim }) => (rim ? [line, rim] : [line])))
    const added = loops.map(({ shape }, i) => sticker(shape, state.stickers.length + i))
    change({
      focus: 'originals',
      selection: ['originals'],
      ...without(state, removed),
      stickers: [...state.stickers, ...added],
    })
    return true
  }
  // Leave room for a later expansion even when the user asks for stickers
  // first. Only new stickers are placed. Existing ink and stickers never move.
  function stickerBounds(draft, boxes) {
    const result = boxes.slice()
    const i = expandable(draft.texts)
    if (i >= 0 && measure) {
      const expanded = measure({ ...draft, texts: draft.texts.with(i, fullName) })
      result.push(...expanded)
    }
    return result
  }
  function more(boxes = []) {
    if (active !== null) {
      return defer(() => more(boxes))
    }
    const sheets = groups(state)
    const ink = textGroups(state, sheets).map((group) => bounds(group.letters, group.map))
    const loops = sheets.flatMap((group) =>
      group.loops.map(({ shape }) => ({
        x: shape.x - diameter / 2,
        y: shape.y - diameter / 2,
        width: diameter,
        height: diameter,
      })),
    )
    const batch = scatter(state.stickers, [...stickerBounds(state, boxes), ...ink, ...loops])
    if (!batch.length) return false
    change({
      selection: [batch[0].batch],
      focus: batch[0].batch,
      stickers: [...state.stickers, ...batch],
    })
    return true
  }
  async function typeset(override, acceptCue = false) {
    if (active !== null) return
    const candidates = blocks(textGroups(state))
    if (!candidates.length) return
    cancel()
    const index = state.texts.length
    const cue = state.guided && cues[index]
    if (state.guided && !cue) return
    const job = (pending = new AbortController())

    const selected = override ? candidates.slice(-1) : candidates
    const removed = new Set(),
      texts = [],
      positions = []
    try {
      for (const group of selected) {
        let text = override
        if (cue && acceptCue) text = cue.text || cue.prompt
        if (!text) {
          text = await readBlock(group, read, job.signal)
          if (job.signal.aborted) return
        }
        if (!text) continue
        const box = positionFor(state, group)
        texts.push(text)
        positions.push(box)
        for (const line of group.letters) removed.add(line)
        if (cue) break
      }
      // Finish only the strokes present at the command. A following pen
      // stroke can continue while recognition runs and stays editable ink.
      if (active !== null) await defer(() => true)
      if (job.signal.aborted) return
      if (!texts.length) {
        update(state, 'No text found. Try typing the line.', true)
        return
      }
      const fresh = extend(state, texts.length)
      change(
        typesetLayout(
          {
            ...state,
            ...fresh,
            ...without(state, removed),
            texts: [...state.texts, ...texts],
            focus: texts.length === 1 ? fresh.ids.at(-1) : 'all',
            selection: fresh.ids.slice(-texts.length),
            positions: [...state.positions, ...positions],
          },
          index,
        ),
      )
    } catch {
      if (!job.signal.aborted) update(state, 'Couldn’t read that line. Try typing it.', true)
    } finally {
      if (pending === job) pending = null
    }
  }
  function start(id, x, y, page, time = Date.now(), sample) {
    if (active !== null) return
    const source = id === 'pen' ? 'paper/' + page : 'screen'
    const separate = state.lines.length && state.source !== source
    const framed = id === 'pen' && state.frame
    if (framed) {
      ;[x, y] = orient(framed, x, y)
      if (
        x < framed.x - 0.5 ||
        x > framed.x + framed.width + 0.5 ||
        y < framed.y - 0.5 ||
        y > framed.y + framed.height + 0.5
      ) {
        update(state, 'Write inside the frame or reset to redraw it.')
        return
      }
    }
    active = id
    const patch = id === 'pen' && !framed ? fitPaper(state, x, y) : {}
    const next = { ...state, ...patch }
    const previous = separate ? [] : next.lines
    const drawings = separate
      ? [...next.drawings, { lines: next.lines, map: next.map, source: next.source }]
      : next.drawings
    const checkingFrame =
      id === 'pen' &&
      state.sketch &&
      !state.frame &&
      !state.skipFrame &&
      !state.texts.length &&
      !state.stickers.length &&
      !drawings.length &&
      (!previous.length || state.checkingFrame)
    const stroke = Object.defineProperty([[x, y]], 'time', { value: time })
    order.set(stroke, ++sequence)
    if (sample && Number.isFinite(sample.f)) stroke.samples = [[sample.timeStamp ?? time, sample.f]]
    change(
      {
        ...patch,
        checkingFrame,
        drawings,
        lines: [...previous, stroke],
        source,
        map: id === 'pen' ? next.paper : null,
      },
      undefined,
      { stroke: true },
    )
  }
  function move(id, x, y, sample) {
    if (active !== id) return
    if (id === 'pen' && state.frame) [x, y] = orient(state.frame, x, y)
    const line = state.lines.at(-1)
    if (line.at(-1)[0] === x && line.at(-1)[1] === y) return
    line.push([x, y])
    if (line.samples)
      line.samples.push([sample?.timeStamp ?? sample?.ms ?? Date.now(), sample?.f ?? 400])
    if (id === 'pen' && !state.frame) {
      const patch = fitPaper(state, x, y)
      if (patch.paper) {
        state = { ...state, ...patch }
        update(state)
        return
      }
    }
    paint(state)
  }
  function end(id) {
    if (active !== id) return
    active = null
    const frame = state.checkingFrame && frameFrom(state.lines)
    if (frame) {
      // Each edge started an undo step. Collapse calibration into one step
      // so undo cannot flash a partial outline in either window.
      history.splice(history.length - state.lines.length + 1)
      state = {
        ...state,
        frame,
        paper: frame.map,
        lines: [],
        source: null,
        map: null,
        checkingFrame: false,
      }
      update(state)
    } else {
      if (state.checkingFrame && (state.lines.length >= 4 || !possibleEdge(state.lines.at(-1))))
        state = { ...state, checkingFrame: false }
      update(state)
    }
    for (const { action, resolve } of afterLift.splice(0)) resolve(action())
  }
  // Keep the actual stroke references at speech end. Queued turns may see
  // earlier edits, but cannot inadvertently consume newer writing.
  function capture() {
    const version = generation
    const eligible = () => new Set([...state.drawings, state].flatMap((g) => g.lines))
    const ready = active === null ? Promise.resolve(eligible()) : defer(eligible)
    return { version, ready, sequence }
  }
  function check(turn) {
    if (turn.version !== generation || turn.cancelled?.()) throw Error('Request cancelled.')
  }
  function inkFor(turn, eligible) {
    check(turn)
    const ignore = new Set(
      [...state.drawings, state].flatMap((g) => g.lines).filter((l) => !eligible.has(l)),
    )
    const sheets = groups({ ...state, ...without(state, ignore) })
    const rows = blocks(textGroups(state, sheets)).map((g) => ({
      ...g,
      id: ref(g.letters[0], 'i'),
    }))
    const loops = sheets.flatMap((g) =>
      g.loops.map((loop) => ({ ...loop, id: ref(loop.line, 'l') })),
    )
    return { rows, loops }
  }
  async function scene(turn, boxes = []) {
    const eligible = await turn.ready
    const { rows, loops } = inkFor(turn, eligible)
    const newest = Array.from(eligible).at(-1)
    const lastDrawn =
      loops.find((l) => l.line === newest || l.rim === newest) ||
      rows.find((g) => g.letters.includes(newest))
    return {
      ...describe(state, boxes),
      recent,
      conversationFocus: recent.at(-1)?.subject || state.lastEdited || [],
      lastEdit: state.lastEdit,
      activity: lastDrawn
        ? {
            group: lastDrawn.line ? 'loops' : 'ink',
            latest: lastDrawn.id,
            count: lastDrawn.line ? loops.length : rows.length,
            newerThanEdit: (order.get(newest) || 0) > lastAction,
          }
        : undefined,
      lastDrawn: lastDrawn?.id,
      lastEdited: state.lastEdited || [],
      ink: rows.map(({ id, letters, map, rows }) => ({
        id,
        strokes: letters.length,
        oval:
          letters.length === 1
            ? Math.round((ovalCandidate(letters[0], map)?.confidence || 0) * 100) / 100 || undefined
            : undefined,
        ...rect(bounds(letters, map)),
        lines: rows.map((r) => ({ ...rect(r.box), candidate: peek?.(r.letters) })),
      })),
      loopCenters: loops.map(({ id, shape, confidence }) => ({
        id,
        x: Math.round(shape.x),
        y: Math.round(shape.y),
        oval: Math.round(confidence * 100) / 100,
      })),
      loops: loops.length,
    }
  }
  function undoSpeech(force = false) {
    const i = history.findLastIndex((entry) => entry.spoken || entry.boundary)
    if (i < 0 || !history[i].spoken) throw Error('No spoken edit to undo on this page.')
    const before = history[i].state,
      after = history[i + 1]?.state || state
    const reverse = (s) => reverseSpeech(before, after, s, force)
    const next = reverse(state)
    const revised = history.slice(i + 1).map((entry) => ({ ...entry, state: reverse(entry.state) }))
    history.splice(i, history.length - i, ...revised)
    generation++
    state = next
    update(state)
  }
  async function applyEdits(edits, turn = capture(), boxes = [], spoken = true, force = false) {
    if (!edits.length) return
    if (edits.length > 12 || !edits.every(validEdit)) throw Error('Couldn’t apply those edits.')
    const eligible = await turn.ready
    check(turn)
    const undo = edits.some((e) => e.kind === 'undo')
    if (undo && edits.length !== 1) throw Error('Undo separately.')
    const ink = !undo && eligible.size ? inkFor(turn, eligible) : { rows: [], loops: [] }
    const type = edits.find((e) => e.kind === 'typeset')
    let readings = []
    if (type && ink.rows.length) {
      if (edits.filter((e) => e.kind === 'typeset').length > 1)
        throw Error('Typeset the selected blocks together.')
      const selected = ink.rows
        .map((group) => ({ id: group.id, group }))
        .filter(
          ({ id }) => !type.targets || type.targets.includes('ink') || type.targets.includes(id),
        )
      if (
        !selected.length ||
        type.targets?.some((id) => id !== 'ink' && !selected.some((s) => s.id === id))
      )
        throw Error('Which handwriting?')
      const job = new AbortController()
      pending?.abort()
      pending = job
      try {
        readings = await Promise.all(
          selected.map(async ({ id, group }) => {
            const visual = turn.visual && type.readings?.find((r) => r.id === id)?.text.trim()
            // A slide preview loses detail. Keep a full-resolution reading
            // when the pen and the optical reader independently agree.
            const trusted = visual && group.rows.every((row) => corroborated?.(row.letters))
            const text = visual && !trusted ? visual : await readBlock(group, read, job.signal)
            if (!text) throw Error('Couldn’t read that line. Enter it manually.')
            return { group, text }
          }),
        )
        job.signal.throwIfAborted()
      } finally {
        if (pending === job) pending = null
      }
    }
    if (turn.beforeApply) await turn.beforeApply()
    if (active !== null) await defer(() => true)
    check(turn)
    if (undo) return undoSpeech(force)
    // Reject stale requests if the speaker has continued that same row
    // during interpretation or OCR. Unrelated new rows remain untouched.
    if (type && turn.request && readings.length) {
      const selected = new Set(readings.flatMap((r) => r.group.letters))
      if (
        textGroups(state).some(
          (row) =>
            row.letters.some((l) => selected.has(l)) && row.letters.some((l) => !eligible.has(l)),
        )
      )
        throw Error('Still writing. Ask to typeset when ready.')
    }
    let draft = state
    const geometry = (s) => {
      if (s === state && boxes.length >= s.texts.length) return boxes
      if (measure) return measure(s)
      return s.texts.map((text, i) => {
        const b = s.positions[i] || boxes[i] || { x: 0, y: 0, height: 60, width: text.length * 30 }
        const st = s.styles[i] || {}
        return {
          ...b,
          x: (st.anchorX ?? b.x) + (st.dx || 0),
          y: b.y + (st.dy || 0),
          size: st.size || b.height,
        }
      })
    }
    if (edits[0].revise) {
      const i = history.findLastIndex((h) => h.spoken || h.boundary)
      if (
        i < 0 ||
        !history[i].spoken ||
        state.lastEdit?.length !== 1 ||
        state.lastEdit[0] !== edits[0].kind
      )
        throw Error('Which edit should change?')
      draft = reverseSpeech(history[i].state, history[i + 1]?.state || state, state)
    }
    const groupEdit =
      edits.length > 1 && edits.every((e) => ['layout', 'style', 'match'].includes(e.kind))
    const affected = new Set()
    for (const edit of edits) {
      const convert = edit.kind === 'stickers' || edit.kind === 'convert'
      const targets = edit.targets || ['loops']
      const matches = ink.loops.filter((l) => targets.includes('loops') || targets.includes(l.id))
      const marks = ink.rows.filter((g) => targets.includes(g.id))
      if (convert || (edit.kind === 'delete' && (matches.length || marks.length))) {
        if (
          targets.some(
            (id) => id !== 'loops' && ![...matches, ...marks].some((item) => item.id === id),
          )
        )
          throw Error('Unknown ink target.')
        // Overriding the detector requires naming the actual ink. A broad
        // conversion only ever touches recognized loops, never a text block.
        if (convert && marks.some((g) => g.letters.length !== 1))
          throw Error('Choose a single stroke.')
        const removed = new Set([
          ...matches.flatMap((l) => (l.rim ? [l.line, l.rim] : [l.line])),
          ...marks.flatMap((g) => g.letters),
        ])
        if (!removed.size) throw Error('No separate circles found.')
        const present = new Set([...draft.drawings, draft].flatMap((g) => g.lines))
        if ([...removed].some((l) => !present.has(l))) throw Error('Ink already changed.')
        draft = { ...draft, ...without(draft, removed) }
        if (!convert) {
          draft = select(draft, [])
          continue
        }
        const items = [
          ...matches,
          ...marks.map((g) => {
            const b = bounds(g.letters, g.map)
            return {
              id: g.id,
              shape: { x: b.x + b.width / 2, y: b.y + b.height / 2, paper: !!g.map },
            }
          }),
        ]
        const added = items.map(({ id, shape }, i) => {
          const color = colors.indexOf(edit.color)
          return sticker(
            { ...shape, ref: id, plain: edit.object === 'circle' },
            color >= 0 ? color : draft.stickers.length + i,
          )
        })
        const firstBatch = !draft.stickers.some((d) => !d.generated)
        draft = select(
          { ...draft, stickers: [...draft.stickers, ...added] },
          firstBatch && targets.includes('loops') ? ['originals'] : added.map(shapeId),
        )
        ink.loops = ink.loops.filter((l) => !removed.has(l.line))
        ink.rows = ink.rows.filter((g) => !removed.has(g.letters[0]))
      } else if (edit.kind === 'add' || edit.kind === 'batch' || edit.kind === 'repeat') {
        const occupied = groups(draft).flatMap((g) => g.lines.map((l) => bounds([l], g.map)))
        const obstacles = [...geometry(draft), ...boxes.slice(state.texts.length), ...occupied]
        if (edit.kind === 'repeat') draft = operate(draft, edit, obstacles, geometry)
        else {
          const adding = edit.kind === 'add' || edit.count > 0
          const avoid = turn.local && adding ? stickerBounds(draft, obstacles) : obstacles
          const next = changeBatch(draft, edit, avoid, turn.local)
          draft = select(next, next.focus ? [next.focus] : [])
        }
      } else if (edit.kind === 'typeset') {
        if (!readings.length) {
          if (!edit.font || !draft.texts.length) throw Error('No handwriting to typeset.')
          draft = operate(
            draft,
            { kind: 'style', targets: edit.targets || ['text'], font: edit.font },
            geometry(draft),
            geometry,
          )
          continue
        }
        const fresh = extend(draft, readings.length)
        const styles = draft.texts.map((_, i) => draft.styles[i])
        const font = edit.font || draft.font
        draft = select(
          typesetLayout(
            {
              ...draft,
              ...fresh,
              ...without(draft, new Set(readings.flatMap((r) => r.group.letters))),
              font: draft.texts.length ? draft.font : font,
              texts: [...draft.texts, ...readings.map((r) => r.text)],
              positions: [...draft.positions, ...readings.map((r) => positionFor(draft, r.group))],
              styles: [...styles, ...readings.map(() => ({ font }))],
            },
            draft.texts.length,
          ),
          fresh.ids.slice(-readings.length),
        )
      } else if (edit.kind === 'expand') {
        const i = expandable(draft.texts)
        if (i < 0) throw Error('Typeset IDEP first.')
        draft = operate(
          draft,
          { kind: 'edit_text', targets: [textId(i, draft)], operation: 'replace', text: fullName },
          geometry(draft),
          geometry,
        )
      } else draft = operate(draft, edit, geometry(draft), geometry)
      if (groupEdit) for (const id of selection(draft)) affected.add(id)
    }
    // Separate edits for two blocks in one request still have one subject.
    if (affected.size) draft = select(draft, [...affected])
    if (
      ['texts', 'styles', 'positions', 'stickers', 'font', 'stacks', 'lines', 'drawings'].every(
        (key) =>
          state[key] === draft[key] || JSON.stringify(state[key]) === JSON.stringify(draft[key]),
      )
    )
      return false
    lastAction = turn.sequence ?? sequence
    const liveIds = idsFor(draft)
    const exists = (id) => liveIds.includes(id) || draft.stickers.some((d) => matchesShape(d, id))
    const oldIds = new Set(idsFor(state))
    const created = liveIds.filter((id) => !oldIds.has(id))
    const prior = new Set(state.stickers.map((d) => d.id))
    for (const d of draft.stickers) if (!prior.has(d.id)) created.push(d.batch || shapeId(d))
    const lastCreated = created.length
      ? [...new Set(created)]
      : (state.lastCreated || []).filter(exists)
    const picked = (state.picked || []).filter(exists)
    change(
      {
        ...draft,
        picked,
        lastCreated,
        lastEdited: selection(draft),
        lastEdit: edits.map((e) => e.kind),
      },
      undefined,
      { spoken },
    )
    return true
  }

  function edit(index, text) {
    if (!text.trim() || !state.texts[index] || state.texts[index] === text.trim()) return
    const styles = state.styles.slice()
    styles[index] = { ...styles[index], reflow: true }
    const id = textId(index, state)
    const targets = selection(state).includes(id) ? selection(state) : [id]
    change({
      texts: state.texts.with(index, text.trim()),
      styles,
      focus: targets.length === 1 ? id : 'all',
      selection: targets,
    })
  }
  return {
    capture,
    handwriting() {
      return blocks(textGroups(state))
    },
    scene,
    applyEdits,
    choose(ids) {
      if (active !== null) return
      generation++
      lastAction = sequence
      state = { ...state, picked: ids.slice() }
      recent = []
      update(state)
    },
    remember(request, edits, status) {
      if (!request) return
      const ids = status === 'Applied' || status === 'Undone' ? selection(state) : subject(request)
      if (!ids) return
      if (status === 'Undone') recent = []
      const operations =
        status === 'Applied'
          ? edits.map((edit) => {
              // Only describe the actual operation. Never replay historical speech or OCR.
              const {
                kind,
                operation,
                reference,
                property,
                edge,
                direction,
                gap,
                dx,
                dy,
                count,
                scale,
                font,
                size,
                opacity,
                color,
                align,
                object,
              } = edit
              const before = history.at(-1)?.state
              const changed =
                kind === 'edit_text' && ids.length === 1 && before
                  ? changedSpan(
                      before.texts[idsFor(before).indexOf(ids[0])],
                      state.texts[idsFor(state).indexOf(ids[0])],
                    )
                  : undefined
              return {
                changed,
                kind,
                operation,
                reference,
                property: property ?? (scale || size ? 'size' : undefined),
                edge,
                direction,
                gap,
                dx,
                dy,
                count,
                scale,
                font,
                size,
                opacity,
                color,
                align,
                object,
              }
            })
          : undefined
      recent = [
        ...recent.slice(-1),
        { request: request.slice(0, 140), subject: ids, edits: operations },
      ]
    },
    get version() {
      return generation
    },
    invalidate() {
      recent = []
      generation++
      cancel()
    },
    save() {
      return { state, history, inkSerial: serial }
    },
    skipFrame() {
      if (active === null && !state.frame) change({ skipFrame: true, checkingFrame: false })
    },
    start,
    move,
    end,
    makeStickers,
    more,
    edit,
    async prepare(prepareLine) {
      if (active !== null || pending || state.checkingFrame) return
      const snapshot = state
      for (const { letters } of textGroups(state).slice(0, 16)) {
        if (state !== snapshot || pending || active !== null) break
        await prepareLine(letters)
      }
    },
    commit(override) {
      return typeset(typeof override === 'string' ? override.trim() : '', true)
    },
    setMode(mode) {
      if (state.frame || state.texts.length || state.lines.length || state.drawings.length) return
      generation++
      state = { ...state, guided: mode === 'guided', sketch: mode === 'sketch' }
      update(state)
    },
    font(font) {
      if (active !== null) {
        return defer(() => this.font(font))
      }
      if (state.font !== font || state.styles.some((s) => s?.font))
        change({ font, styles: state.styles.map((s) => ({ ...s, font: undefined })) })
      return typeset()
    },
    expand() {
      const i = expandable(state.texts)
      if (i >= 0) edit(i, fullName)
    },
    replay(take, stream) {
      if (active !== null) throw Error('Lift the pen before replaying.')
      const copy = writing({ page, sketch: true, update() {}, paint() {} })
      recent = []
      replayPen(take, copy, stream)
      cancel()
      change(
        { ...copy.state, font: state.font },
        'Pen strokes restored. Undo to return to your slide.',
        { boundary: true },
      )
    },
    reset() {
      recent = []
      cancel()
      active = null
      change(
        {
          stacks: [],
          ids: [],
          nextId: 1,
          picked: [],
          lastCreated: [],
          lastEdited: [],
          selection: [],
          texts: [],
          styles: [],
          focus: null,
          lastEdit: null,
          skipFrame: false,
          lines: [],
          source: null,
          stickers: [],
          paper: null,
          frame: null,
          checkingFrame: false,
          map: null,
          drawings: [],
          positions: [],
        },
        undefined,
        { boundary: true },
      )
    },
    undo() {
      if (active !== null || !history.length) return
      cancel()
      generation++
      recent = []
      state = history.pop().state
      update(state)
    },
    get state() {
      return state
    },
    get canUndo() {
      return history.length > 0
    },
    get drawing() {
      return active !== null
    },
  }
}
