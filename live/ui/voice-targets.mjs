// The spoken subject is independent of the last thing the presenter checked.
// These guards only narrow a model action or resolve an explicit reference.
// They never create an action from narration.
import { validVoiceEdit } from './actions.mjs'

function category(words) {
  const kinds = [
    [/\bstickers?\b/i, 'stickers'],
    [/\b(?:circles?|ovals?)\b/i, 'circles'],
    [/\b(?:shapes?|dots?)\b/i, 'shapes'],
    [/\b(?:texts?|headings?|titles?|paragraphs?|subtitles?|words?)\b/i, 'text'],
  ].filter(([match]) => match.test(words))
  return kinds.length === 1 ? kinds[0][1] : undefined
}

export function subject(words) {
  // A declined request can still supply the subject of the next turn.
  if (!/\b(?:add|make|change|move|turn|color|resize|duplicate)\b/i.test(words)) return
  const kind = category(words)
  if (kind) return [kind]
}

// A model may describe the same alignment as an edge or an alignment
// property. Keep paragraph formatting distinct from lining up boxes.
export function normalizeAlignment(edit) {
  if (
    edit?.kind !== 'layout' ||
    edit.operation !== 'align' ||
    edit.edge ||
    !['left', 'right', 'center'].includes(edit.align)
  )
    return edit
  const { align, ...rest } = edit
  return { ...rest, edge: align === 'center' ? (edit.axis === 'y' ? 'centerY' : 'centerX') : align }
}

export function targetEdits(edits, words, scene = {}) {
  const result = []
  const named = edits.length === 1 ? category(words) : undefined
  const wholeClass =
    named &&
    /\b(?:all|every|each) (?:of )?(?:the |these |those |our )?(?:stickers?|circles?|ovals?|shapes?|dots?|text)\b/i.test(
      words,
    ) &&
    !/\b(?:except|but|only|on the|at the|above|below|near|within|inside|that are|which are|selected|from|in the|in this|in that|group|batch|leftmost|rightmost)\b/i.test(
      words,
    )
  // Limit "all" to the named object class. A bare font or alignment
  // request about the text addresses the page's type, never its shapes.
  const plainText =
    named === 'text' &&
    /\bthe text\b/i.test(words) &&
    !/\b(?:only|first|second|last|above|below|within|inside|paragraph|that|which|selected|at|on|top|bottom|near|except|under|over|next to|in|with|between)\b/i.test(
      words,
    )
  const focus = scene.conversationFocus || []
  for (const original of edits) {
    let edit = { ...original }
    // Changing formatting to match an example must not overwrite the target's text.
    if (
      edit.kind === 'edit_text' &&
      edit.operation === 'replace' &&
      /\bmatch(?:es|ing)?\b/i.test(words) &&
      !/\b(?:wording|replace|say|read|spell|rename|rewrite)\b/i.test(words)
    )
      return
    if (edit.kind === 'undo' || edit.kind === 'create') {
      if (!validVoiceEdit(edit)) return
      result.push(edit)
      continue
    }
    // An explicit category or an unambiguous preceding shape request can
    // recover a dropped repeat target. Never infer a text duplication.
    if (!edit.targets && edit.kind === 'repeat') {
      if (named && named !== 'text') edit.targets = [named]
      else if (
        !named &&
        focus.length === 1 &&
        /^(stickers|circles|shapes|originals|b\d+)$/.test(focus[0])
      )
        edit.targets = focus
    }
    if (
      edits.length === 1 &&
      /\b(?:the selection|my selection|selected (?:text|blocks?|items?)|what I selected)\b/i.test(
        words,
      ) &&
      ['style', 'match', 'layout', 'delete', 'edit_text'].includes(edit.kind)
    ) {
      if (!scene.picked?.length) return
      edit.targets = scene.picked
    }
    if (
      edit.kind === 'style' &&
      (wholeClass ||
        (plainText &&
          (edit.font || edit.align) &&
          Object.keys(edit).every((k) => ['kind', 'targets', 'font', 'align'].includes(k))))
    )
      edit.targets = [named]
    if (
      wholeClass &&
      ['layout', 'delete'].includes(edit.kind) &&
      edit.targets?.length === 1 &&
      ['selection', 'shapes', 'all', named?.replace(/s$/, '')].includes(edit.targets[0])
    )
      edit.targets = [named]
    if (!Array.isArray(edit.targets) || !edit.targets.length) return
    if (
      edit.kind === 'style' &&
      edit.font &&
      scene.ink?.length &&
      scene.activity?.newerThanEdit !== false &&
      (!named || (plainText && !scene.texts?.length)) &&
      Object.keys(edit).every((k) => ['kind', 'targets', 'font'].includes(k)) &&
      !/\b(selection|selected|existing|typed|typeset text|first|second|third|bottom|top|last)\b/i.test(
        words,
      )
    ) {
      edit = { kind: 'typeset', targets: ['ink'], font: edit.font }
    }
    const resolveId = (id) => {
      if (id === 'selection' || id === 'picked') return scene.picked || []
      if (id === 'result') return result.length ? ['selection'] : []
      if (id === 'conversationFocus') return focus
      if (id === 'lastDrawn') return scene.lastDrawn ? [scene.lastDrawn] : []
      if (id === 'lastEdited' || id === 'lastCreated') return scene[id] || []
      return [id]
    }
    if (
      edit.kind === 'layout' &&
      edit.operation === 'place' &&
      ['canvas', 'page', 'all'].includes(edit.reference)
    )
      edit.reference = 'slide'
    if (edit.reference) {
      const refs = resolveId(edit.reference)
      if (refs.length !== 1 || refs[0] === 'selection') return
      edit.reference = refs[0]
    }
    // A group alias is only a valid override for one isolated mark.
    if (
      ['delete', 'convert'].includes(edit.kind) &&
      edit.targets.length === 1 &&
      edit.targets[0] === 'ink'
    ) {
      if (scene.ink?.length !== 1 || scene.ink[0].strokes !== 1) return
      edit.targets = [scene.ink[0].id]
    }
    const targets = edit.targets.map(resolveId)
    if (targets.some((ids) => !ids.length)) return
    edit.targets = [...new Set(targets.flat())]
    if (
      edit.kind === 'style' &&
      edit.align &&
      Object.keys(edit).every((k) => ['kind', 'align', 'targets'].includes(k)) &&
      !/\b(?:paragraphs?|inside|within)\b/i.test(words) &&
      ((edit.targets.includes('text') && scene.texts?.length > 1) ||
        (edit.targets.length > 1 && edit.targets.every((id) => /^t\d+$/.test(id))))
    )
      edit = {
        kind: 'layout',
        operation: 'align',
        edge: edit.align === 'center' ? 'centerX' : edit.align,
        targets: edit.targets,
      }
    if (
      edit.kind === 'repeat' &&
      edit.color &&
      wholeClass &&
      named !== 'text' &&
      !/\b(?:add|repeat|more|half|fewer|copies)\b/i.test(words)
    ) {
      result.push({ kind: 'style', color: edit.color, targets: [named] })
      continue
    }
    if (edit.kind === 'repeat') {
      const vague =
        /\b(?:add|give (?:us|me)|put)(?:[ ,]+(?:like|way|some|more|a|bunch|lot|of|extra|additional))*[ ,]+(?:stickers|circles|shapes|dots)\b/i
      if (
        vague.test(words) &&
        !/\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|dozen|couple|few|actually)\b/i.test(
          words,
        )
      )
        edit.count = 28
      // Adding new objects and resizing an existing batch have different
      // count semantics. A previous text edit cannot supply a shape source.
      const textSource = edit.targets.some((id) => /^t\d+$/.test(id) || id === 'text')
      const shapeKind = named && named !== 'text' ? named : undefined
      const recentShape = focus.find(
        (id) => ['stickers', 'circles', 'shapes', 'originals'].includes(id) || /^b\d+$/.test(id),
      )
      if (edit.targets.some((id) => ['all', 'batches'].includes(id))) {
        if (!shapeKind && !recentShape) return
        edit.targets = [shapeKind || recentShape]
      }
      if (shapeKind && textSource) edit.targets = [shapeKind]
      else if (textSource && !named && !/\b(copy|copies|duplicate|repeat)\b/i.test(words)) {
        if (!recentShape) return
        edit.targets = [recentShape]
      }
      if (
        edit.targets.length === 1 &&
        /^b\d+$/.test(edit.targets[0]) &&
        /\b(add|another|more|extra)\b/i.test(words)
      ) {
        const batch = scene.batches?.find((b) => b.id === edit.targets[0])
        if (batch) {
          edit.targets = [batch.object === 'circle' ? 'circles' : 'stickers']
          // A model may return the final count for an additive request.
          const n = words.match(/\b(\d+)\b/g)
          if (n?.length === 1 && edit.count === batch.count + Number(n[0]))
            edit.count = Number(n[0])
        }
      }
    } else if (['style', 'layout', 'delete'].includes(edit.kind) && named) {
      // "All the stickers" is one category. "Everything" remains global.
      if (edit.targets.includes('all')) {
        if (!wholeClass) return
        edit.targets = [named]
      }
      if (named !== 'text' && edit.targets.some((id) => id === 'text' || /^t\d+$/.test(id))) return
    }
    if (
      edit.kind === 'delete' &&
      edit.targets.some((id) =>
        ['all', 'shapes', 'circles', 'stickers', 'originals', 'text'].includes(id),
      ) &&
      /\b(?:red|green|pink|lime|orange|yellow|blue|except|only the one|on the (?:right|left)|at the (?:bottom|top))\b/i.test(
        words,
      )
    )
      return
    if (!validVoiceEdit(edit)) return
    result.push(edit)
  }
  return result
}
