import { strayOnShape } from './grouping.mjs'
import { amendText, parseLocal } from './local-intent.mjs'
import { correctionIndex, fullName, headingCase } from './cues.mjs'
import { applyHints, spellingHints } from './handwriting.mjs'
import { validEdit } from './actions.mjs'

// Each mic session owns one previous turn. Match only an immediate follow-up
// on an unchanged slide. Never repeat an addition, conversion or deletion.
export function localTurns() {
  let prior
  return {
    begin(turn, text, started) {
      turn.local = true
      const last = prior
      prior = undefined
      if (!last || last.version !== turn.version || last.sequence !== turn.sequence)
        return parseLocal(text)
      const gap = started - last.ended
      if (last.fragment && gap < 2000) return parseLocal(text, last.fragment)
      if (
        last.edit &&
        gap < 6500 &&
        /^(?:(?:um|uh|and|just|okay|ok)\W+)*(?:a |one )?(?:little(?: bit)?|bit|touch|tiny bit) more(?: please)?[.?!]*$/i.test(
          text.trim(),
        )
      ) {
        const { kind, targets, scale, operation, dx, dy } = last.edit
        if (targets?.length === 1 && /^t\d+$/.test(targets[0])) {
          if (kind === 'style' && scale && scale !== 1)
            return [{ kind, targets, scale: scale > 1 ? 1.1 : 0.9 }]
          if (kind === 'layout' && operation === 'move' && !!dx !== !!dy)
            return [{ kind, operation, targets, [dx ? 'dx' : 'dy']: Math.sign(dx || dy) * 16 }]
        }
      }
      return parseLocal(text)
    },
    end(turn, text, ended, status, actions) {
      const { version, sequence } = turn
      if (status === 'No edits' || status === 'No separate circles found.')
        prior = { version, sequence, ended, fragment: text }
      if (status === 'Applied' && actions?.length === 1)
        prior = { version, sequence, ended, edit: actions[0] }
    },
  }
}

// Use measured positions for spatial language. A pen can write the footer
// first, and deleting a line leaves gaps in the stable IDs.
export function localEdits(intents, scene, hints = '') {
  if (!intents.length) return []
  const lines = scene.texts.slice().sort((a, b) => a.y - b.y || a.x - b.x)
  const ids = lines.map((t) => t.id)
  const title = lines[0]
  const acronym = lines.find((t) => /^(idep)$/i.test(t.text.trim()) || t.text.trim() === fullName)
  const names =
    lines.find((t) => /\S\s*[+&]\s*\S/u.test(t.text)) ||
    lines.find((t) => t !== title && t !== acronym)
  const bottom = lines.filter((t) => t !== title && t.y >= 540)
  const lastBatch = scene.batches.at(-1)
  const selected = scene.picked.length ? scene.picked : scene.selection
  const editList = []
  const missing = () => {
    throw Error('No matching item on this slide.')
  }
  const single = (list) => (list.length === 1 ? list[0] : missing())
  const replace = (id, text) => ({ kind: 'edit_text', operation: 'replace', targets: [id], text })
  function targets(role) {
    switch (role) {
      case 'result':
        return editList.length ? ['selection'] : missing()
      case 'selection':
        return selected.length ? selected : ids.length === 1 ? ids : missing()
      case 'picked':
        return scene.picked
      case 'title':
        return [title?.id]
      case 'names':
        return [names?.id]
      case 'lastLine':
        return [lines.at(-1)?.id]
      case 'acronym':
        return [acronym?.id]
      case 'bottomText':
        return (bottom.length ? bottom : lines.slice(-1)).map((t) => t.id)
      case 'lastBatch':
        return [lastBatch?.id]
      case 'lastDrawn': {
        const id = scene.lastDrawn
        if (scene.loopCenters.some((l) => l.id === id)) return [id]
        const row = scene.ink.find((t) => t.id === id)
        if (!row || row.strokes !== 1) return missing()
        return [id]
      }
      default:
        return role.startsWith('line:') ? [ids[Number(role.slice(5)) - 1]] : [role]
    }
  }
  function resolve(roles) {
    const found = roles.flatMap((role) => {
      const matches = targets(role)
      if (!matches.length || matches.some((id) => !id)) missing()
      return matches
    })
    return [...new Set(found)]
  }
  function toEdit(intent) {
    const { kind } = intent
    if (kind === 'strayOnShape') {
      const id = strayOnShape(scene, intent.color)
      if (!id) return missing()
      return { kind: 'delete', targets: [id] }
    }
    if (kind === 'correct') {
      let id
      if (intent.target === 'text') {
        const i = correctionIndex({ texts: lines.map((t) => t.text) }, intent)
        id = i >= 0 ? ids[i] : single(selected.filter((id) => ids.includes(id)))
      } else {
        const role =
          intent.target === 'last'
            ? 'lastLine'
            : /^\d+$/.test(intent.target)
              ? 'line:' + intent.target
              : intent.target
        id = single(resolve([role]))
      }
      const text = intent.target === 'title' ? headingCase(intent.text) : intent.text
      return replace(id, applyHints(text, spellingHints(hints)))
    }
    if (kind === 'shorten') {
      if (acronym?.text.trim() !== fullName) return missing()
      return replace(acronym.id, 'IDEP')
    }
    if (
      kind === 'expand' &&
      !acronym &&
      scene.ink.length &&
      !editList.some((e) => e.kind === 'typeset')
    ) {
      // "Use the full form" can be the first request after writing IDEP.
      // Both operations commit together. If the abbreviation isn't there,
      // the failed expansion leaves all original strokes alone.
      editList.push({ kind: 'typeset', targets: ['ink'] })
    }
    if (kind === 'batch') {
      if (!lastBatch) return missing()
      const { factor, ...edit } = intent
      const count = factor ? Math.max(1, Math.round(lastBatch.count * factor)) : edit.count
      return { ...edit, target: lastBatch.id, count }
    }
    if (
      kind === 'typeset' ||
      (kind === 'style' &&
        intent.font &&
        intent.targets?.[0] === 'text' &&
        !lines.length &&
        scene.ink.length)
    ) {
      if (scene.ink.length)
        return intent.font
          ? { kind: 'typeset', targets: ['ink'], font: intent.font }
          : { kind: 'typeset', targets: ['ink'] }
      if (!intent.font || !ids.length) return missing()
      return {
        kind: 'style',
        targets: scene.picked.length ? scene.picked : ['text'],
        font: intent.font,
      }
    }
    if (!intent.targets) return intent
    const edit = { ...intent, targets: resolve(intent.targets) }
    if (
      intent.targets.includes('selection') &&
      !scene.picked.length &&
      (kind === 'layout' || kind === 'delete') &&
      edit.targets.some((id) => ['all', 'stickers', 'originals'].includes(id))
    )
      return missing()
    if (edit.reference) edit.reference = single(resolve([edit.reference]))
    if (
      kind === 'convert' &&
      edit.targets.some((id) => scene.ink.some((t) => t.id === id && !(t.oval > 0)))
    )
      return missing()
    if (kind === 'amend') {
      const candidates = lines.filter(
        (t) => edit.targets.includes('text') || edit.targets.includes(t.id),
      )
      return single(
        candidates.flatMap((t) => {
          const text = amendText(t.text, edit)
          return text ? [replace(t.id, text)] : []
        }),
      )
    }
    if (['equalSize', 'spacing'].includes(kind)) {
      const items = lines.filter(
        (t) => edit.targets.includes('text') || edit.targets.includes(t.id),
      )
      if (items.length < 2) return missing()
      const targets = items.map((t) => t.id)
      if (kind === 'equalSize')
        return { kind: 'style', targets, size: Math.min(...items.map((t) => t.size)) }
      const stack = scene.stacks.find(
        (s) => s.ids.length === targets.length && s.ids.every((id) => targets.includes(id)),
      )
      const gap = stack?.gap ?? items[1].y - items[0].y - items[0].height
      return {
        kind: 'layout',
        operation: 'stack',
        targets,
        gap: Math.max(0, Math.round(gap + edit.delta)),
      }
    }
    if (kind === 'edit_text' && edit.operation === 'one_line') {
      const blocks = lines.filter(
        (t) => edit.targets.includes('text') || edit.targets.includes(t.id),
      )
      if (blocks.length === 1) edit.targets = [blocks[0].id]
      else edit.targets = [single(blocks.filter((t) => t.text.includes('\n'))).id]
    }
    return edit
  }
  for (const intent of intents) editList.push(toEdit(intent))
  if (editList.length > 12 || !editList.every(validEdit)) throw Error('Invalid local edit.')
  return editList
}
