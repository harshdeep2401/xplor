// The AI editor's answer (P8): one small intent in a fixed shape, never a
// change to the home. The server checks it here, then (P8.1) resolves its
// names to ids and places furniture with the recommender's geometry, so a weak
// model can only propose a wrong but valid change, never a broken document.
//
// One flat object (every field optional except `action` and `reply`) rather
// than one shape per action: small local models and every OpenAI-compatible
// server's JSON-schema mode handle a flat object best. What each action needs
// is checked after parsing (`checkIntent`).
import { z } from 'zod'
import { STYLES } from '@xplor/home'
import { ROLES } from '../recommender/rules'

export const INTENT_VERSION = 'intent-v2'

export const ACTIONS = [
  'add', // a new piece of furniture (`what`), optionally in `room`, `near` / `facing` a `target`;
  // `what: other` = not in the library (`otherWhat` says what): the server refuses it
  'move', // an existing `item` to a `room`, or near / facing a `target`
  'rotate', // an existing `item` by `degrees`, or to face a `target`
  'delete', // an existing `item`
  'recolor', // an existing `item` to `color`
  'restyle', // the home, or one `room`, to `style`
  'renameRoom', // `room` gets `name` (its type follows the name)
  'suggest', // furniture suggestions for `room`
  'none', // anything else: `reply` says why
] as const
export type Action = (typeof ACTIONS)[number]

export const RELATIONS = ['near', 'facing'] as const

// What can be added: the recommender's roles, so placement knows each one,
// and `other` for anything else (intent-v2, the user's answer: refused by name,
// so a weak model needn't pick the nearest role, a piano becoming a table).
export const OTHER = 'other'
const [firstRole, ...otherRoles] = Object.keys(ROLES)
export const WHATS: [string, ...string[]] = [firstRole, ...otherRoles, OTHER]

// Ids are the short ones the home summary hands out (summary.ts).
const ref = z.string().trim().min(1).max(20)
// Providers send null for an unused field as often as they leave it out.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === null || v === '' ? undefined : v), schema.optional())

export const intentSchema = z.object({
  action: z.enum(ACTIONS),
  item: optional(ref),
  what: optional(z.enum(WHATS)),
  // The user's words for a `what: other` ("a piano").
  otherWhat: optional(z.string().trim().min(1).max(60)),
  room: optional(ref),
  target: optional(ref),
  relation: optional(z.enum(RELATIONS)),
  degrees: optional(z.number().min(-360).max(360)),
  style: optional(z.enum(STYLES)),
  color: optional(z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour is #rrggbb.')),
  name: optional(z.string().trim().min(1).max(60)),
  // One short sentence for the user.
  reply: z.string().trim().min(1).max(300),
})
export type Intent = z.infer<typeof intentSchema>

// The same shape as a JSON Schema, for providers that constrain their output
// to one (OpenAI's `response_format: json_schema`, Gemini, Ollama, llama.cpp).
export const INTENT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: [...ACTIONS] },
    item: { type: 'string', description: 'id of an existing item (i1, i2, ...)' },
    what: { type: 'string', enum: [...WHATS], description: 'kind of furniture to add' },
    otherWhat: { type: 'string', description: "with what = other: the user's words for it" },
    room: { type: 'string', description: 'id of a room (r1, r2, ...)' },
    target: { type: 'string', description: 'id of an item or an opening (i…, o…)' },
    relation: { type: 'string', enum: [...RELATIONS] },
    degrees: { type: 'number', description: 'turn, positive = clockwise seen from above' },
    style: { type: 'string', enum: [...STYLES] },
    color: { type: 'string', description: '#rrggbb' },
    name: { type: 'string', description: 'new room name' },
    reply: { type: 'string', description: 'one short sentence for the user' },
  },
  required: ['action', 'reply'],
} as const

// The ids a home summary knows (summary.ts), to refuse invented ones.
export interface KnownRefs {
  items: ReadonlySet<string>
  rooms: ReadonlySet<string>
  openings: ReadonlySet<string>
}

export type IntentCheck = { ok: true; intent: Intent } | { ok: false; problem: string }

// Parse a model's answer and check it is complete and names only things that
// exist. `problem` is a sentence the model can act on when asked to repair.
export function checkIntent(text: string, known: KnownRefs): IntentCheck {
  let json: unknown
  try {
    json = JSON.parse(stripFence(stripThoughts(text)))
  } catch {
    return { ok: false, problem: 'The answer is not valid JSON.' }
  }
  const parsed = intentSchema.safeParse(json)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first.path.length ? `"${first.path.join('.')}": ` : ''
    return { ok: false, problem: `${where}${first.message}` }
  }
  // Only the fields it uses (null and blank ones were read as left out).
  const intent = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined),
  ) as Intent
  const problem = missingField(intent) ?? unknownRef(intent, known)
  return problem ? { ok: false, problem } : { ok: true, intent }
}

// Models that think aloud put it first: <think>…</think> (Qwen, DeepSeek),
// <thought>…</thought> (Gemma through Gemini's endpoint).
const stripThoughts = (text: string) => text.replace(/^\s*<(think|thought)>[\s\S]*?<\/\1>/, '')

// Some models wrap JSON in a ```json fence even when asked not to.
function stripFence(text: string): string {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text)
  return fenced ? fenced[1] : text
}

function missingField(i: Intent): string | null {
  const need = (ok: boolean, what: string) => (ok ? null : `"${i.action}" needs ${what}.`)
  switch (i.action) {
    case 'add':
      return need(Boolean(i.what), '"what"') ?? needsRelation(i)
    case 'move':
      return (
        need(Boolean(i.item), '"item"') ??
        need(Boolean(i.room || i.target), '"room" or "target"') ??
        needsRelation(i)
      )
    case 'rotate':
      return (
        need(Boolean(i.item), '"item"') ??
        need(i.degrees !== undefined || Boolean(i.target), '"degrees" or "target"')
      )
    case 'delete':
      return need(Boolean(i.item), '"item"')
    case 'recolor':
      return need(Boolean(i.item), '"item"') ?? need(Boolean(i.color), '"color"')
    case 'restyle':
      return need(Boolean(i.style), '"style"')
    case 'renameRoom':
      return need(Boolean(i.room), '"room"') ?? need(Boolean(i.name), '"name"')
    case 'suggest':
      return need(Boolean(i.room), '"room"')
    case 'none':
      return null
  }
}

// A target needs to say how the piece relates to it.
const needsRelation = (i: Intent): string | null =>
  i.target && !i.relation ? `"target" needs a "relation" (near or facing).` : null

function unknownRef(i: Intent, known: KnownRefs): string | null {
  if (i.item && !known.items.has(i.item)) return `There is no item "${i.item}" in this home.`
  if (i.room && !known.rooms.has(i.room)) return `There is no room "${i.room}" in this home.`
  if (i.target && !known.items.has(i.target) && !known.openings.has(i.target)) {
    return `There is no item or opening "${i.target}" in this home.`
  }
  return null
}
