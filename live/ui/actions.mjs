import { fullName, fonts } from './cues.mjs'
export const colors = ['orange', 'blue', 'lime', 'red', 'pink', 'green', 'yellow']
export const regions = ['anywhere', 'right', 'left', 'top', 'bottom', 'center']
const choice = (...values) => ({ type: 'string', enum: values })
const string = { type: 'string' }
const number = (minimum, maximum) => ({ type: 'number', minimum, maximum })
const target = { targets: { type: 'array', items: string, minItems: 1 } }
const color = choice(...colors, 'mixed', 'black')
const type = { font: choice(...Object.keys(fonts)), size: number(12, 240), bold: string, color }
const offset = { dx: number(-1920, 1920), dy: number(-1080, 1080) }
const count = { ...number(0, 120), type: 'integer' }
const region = choice(...regions)
const align = choice('left', 'right', 'center')
const relative = {
  reference: string,
  edge: choice('left', 'right', 'top', 'bottom', 'centerX', 'centerY', 'above', 'below', 'center'),
  gap: number(0, 1920),
}
const specs = {
  typeset: [
    {
      ...target,
      font: type.font,
      readings: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: string, text: string },
          required: ['id', 'text'],
          additionalProperties: false,
        },
      },
    },
  ],
  edit_text: [
    {
      ...target,
      operation: choice('replace', 'append', 'join', 'split', 'one_line'),
      text: string,
      separator: choice('space', 'none', 'newline'),
    },
    'operation',
  ],
  style: [
    {
      ...target,
      ...type,
      scale: number(0.2, 4),
      opacity: number(0, 1),
      align,
      revise: { type: 'boolean' },
    },
  ],
  match: [
    { ...target, reference: string, property: choice('size', 'font', 'color', 'opacity', 'align') },
    'reference',
    'property',
  ],
  layout: [
    {
      ...target,
      ...offset,
      ...relative,
      operation: choice('move', 'align', 'center', 'distribute', 'place', 'stack', 'unstack'),
      direction: choice('row', 'column'),
      align: choice('start', 'center', 'end'),
      axis: choice('x', 'y'),
      revise: { type: 'boolean' },
    },
    'operation',
  ],
  create: [
    {
      object: choice('text', 'sticker', 'circle'),
      text: string,
      x: number(0, 1920),
      y: number(0, 1080),
      ...type,
      ...relative,
    },
    'object',
  ],
  convert: [{ ...target, object: choice('sticker', 'circle'), color }, 'object'],
  repeat: [{ ...target, count, color, region }, 'count'],
  delete: [{ ...target }, 'targets'],
  undo: [{}],
}
// One speech turn can contain several edits. Keep their parameter sets distinct.
const internalSchema = {
  anyOf: Object.entries(specs).map(([kind, [fields, ...required]]) => ({
    type: 'object',
    properties: { kind: choice(kind), ...fields },
    required: ['kind', ...required],
    additionalProperties: false,
  })),
}

// Commands constructed inside the app can use the current selection. The
// model must explicitly name a target, including "ink" and "loops".
export const editSchema = {
  anyOf: internalSchema.anyOf.map((s) =>
    s.properties.targets && !s.required.includes('targets')
      ? { ...s, required: [...s.required, 'targets'] }
      : s,
  ),
}
export function validVoiceEdit(edit) {
  const schema = editSchema.anyOf.find((s) => s.properties.kind.enum.includes(edit?.kind))
  return !!schema && matches(edit, schema)
}

// Private adapters for the Local commands and the offline batch controls.
const local = {
  stickers: { color },
  add: { target: string, count, region, color },
  batch: { target: string, count, color },
  expand: {},
}
function matches(value, spec) {
  if (!spec || value == null) return false
  if (spec.enum) return spec.enum.includes(value)
  if (spec.type === 'array')
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.length <= 80 &&
      value.every((v) => matches(v, spec.items))
    )
  if (spec.type === 'object')
    return (
      typeof value === 'object' &&
      spec.required.every((k) => Object.hasOwn(value, k)) &&
      Object.keys(value).every(
        (k) => Object.hasOwn(spec.properties, k) && matches(value[k], spec.properties[k]),
      )
    )
  if (spec.type === 'boolean') return typeof value === 'boolean'
  if (spec.type === 'string')
    return typeof value === 'string' && value.length <= 1000 && !/[\r\0]/.test(value)
  return (
    Number.isFinite(value) &&
    (spec.type !== 'integer' || Number.isInteger(value)) &&
    value >= spec.minimum &&
    value <= spec.maximum
  )
}
export function validEdit(item) {
  if (typeof item?.kind !== 'string') return false
  const schema = internalSchema.anyOf.find((s) => s.properties.kind.enum.includes(item.kind))
  if (schema) return matches(item, schema)
  if (!Object.hasOwn(local, item.kind)) return false
  return Object.entries(item).every(
    ([key, value]) =>
      key === 'kind' ||
      (Object.hasOwn(local[item.kind], key) && matches(value, local[item.kind][key])),
  )
}
// Old recordings include literal utterances. Keep only action facts on the
// wire so past speech cannot be mistaken for a new instruction.
export function voiceScene(data) {
  const { recent = [], ...page } = data
  const loops = page.loopCenters || []
  const ink = page.ink || []
  const last = page.lastDrawn
  const group = loops.some((x) => x.id === last)
    ? 'loops'
    : ink.some((x) => x.id === last)
      ? 'ink'
      : !ink.length && data.loops
        ? 'loops'
        : !data.loops && ink.length
          ? 'ink'
          : undefined
  const prior = recent
    .filter((r) => r.edits?.length)
    .slice(-2)
    .map(({ subject, edits }) => ({ subject, edits }))
  return {
    ...page,
    activity:
      data.activity ??
      (group
        ? { group, latest: last, count: group === 'loops' ? data.loops : ink.length }
        : undefined),
    vocabulary: page.texts?.some((x) => /\bIDEP\b/i.test(x.text) || x.text.includes(fullName))
      ? { IDEP: fullName }
      : undefined,
    recent: prior,
  }
}

// A changed reading counts even if the stroke count and position stayed the same.
// Only an explicit opt-out withholds the local readings.
export function preparePreview(data, previousMarks, render) {
  const { ink = [], loopCenters = [] } = data
  if (!render) {
    for (const block of ink) for (const row of block.lines) delete row.candidate
    return
  }
  const uncertain = loopCenters.filter((loop) => loop.oval == null || loop.oval < 0.7)
  const marks = [...ink, ...uncertain].map((mark) => JSON.stringify(mark))
  if (marks.some((mark) => !previousMarks?.has(mark))) data.image = render()
  return new Set(marks)
}

export function requestFor(id, { image, ...scene }, audioIds = [id]) {
  return {
    type: 'response.create',
    event_id: 'edit_' + id,
    response: {
      conversation: 'none',
      metadata: { turn: id },
      output_modalities: ['text'],
      input: [
        {
          type: 'message',
          role: 'user',
          content: [
            { type: 'input_text', text: 'Page data only: ' + JSON.stringify(scene) },
            ...(image ? [{ type: 'input_image', image_url: image }] : []),
          ],
        },
        ...audioIds.map((id) => ({ type: 'item_reference', id })),
      ],
    },
  }
}
