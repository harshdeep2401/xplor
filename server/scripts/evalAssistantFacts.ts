// The AI editor's eval, the pure part (P8.0): how a model's intent is compared
// with the expected one, and the numbers that come out. The script around it
// (evalAssistant.ts) asks the model.
import { levelRooms, type HomeV1 } from '@xplor/home'
import { OTHER, type Intent } from '../services/assistant/intent'
import type { HomeSummary, SummaryOptions } from '../services/assistant/summary'

// An expected value: one, any of a list, or null = must be left out.
type Expected<T> = T | T[] | null

export interface EvalCase {
  id: string
  home: string
  request: string
  // Selected in the editor: an item's document id, a room's name.
  selected?: { item?: string; room?: string }
  expect: {
    action: Expected<Intent['action']>
    item?: Expected<string>
    what?: Expected<string>
    room?: Expected<string>
    target?: Expected<string>
    relation?: Expected<string>
    degrees?: Expected<number>
    style?: Expected<string>
    // A colour family (colorFamily).
    color?: Expected<string>
    name?: Expected<string>
  }
}

export interface CaseResult {
  id: string
  // The intent with document ids and room names (null: no usable answer).
  got: Record<string, unknown> | null
  // Fields that differ from the expected (empty = correct).
  wrong: string[]
  attempts: number
  ms: number
  // A provider error (unreachable, rate-limited) instead of an answer.
  error?: string
  problems: string[]
}

export interface Summary {
  cases: number
  // Every expected field right.
  accuracy: number
  actionAccuracy: number
  // The first answer could not be used (not JSON, missing field, unknown id).
  invalidFirst: number
  // Not even after one repair.
  invalidFinal: number
  errors: number
  p50Ms: number
  p95Ms: number
  // Accuracy per expected action.
  byAction: Record<string, { cases: number; correct: number }>
}

// What the editor's selection means in summary terms (document ids).
export function selectionFor(home: HomeV1, selected: EvalCase['selected']): SummaryOptions {
  const room = selected?.room
    ? levelRooms(home.levels[0]).find((r) => r.name === selected.room)
    : undefined
  return { selectedItemId: selected?.item, selectedRoomId: room?.id }
}

// The model's short ids back to document ids, rooms to their names (as the
// cases name them), colours to their family.
export function inDocumentTerms(
  intent: Intent,
  summary: HomeSummary,
  home: HomeV1,
): Record<string, unknown> {
  // Furniture not in the library (intent-v2) is refused by the server: a refusal.
  if (intent.action === 'add' && intent.what === OTHER) return { action: 'none' }
  const roomNames = new Map(levelRooms(home.levels[0]).map((r) => [r.id, r.name ?? r.id]))
  const out: Record<string, unknown> = { ...intent }
  delete out.reply
  if (intent.item) out.item = summary.refs.items.get(intent.item) ?? intent.item
  if (intent.target) {
    out.target =
      summary.refs.items.get(intent.target) ??
      summary.refs.openings.get(intent.target) ??
      intent.target
  }
  if (intent.room) {
    const id = summary.refs.rooms.get(intent.room)
    out.room = (id && roomNames.get(id)) ?? intent.room
  }
  if (intent.color) out.color = colorFamily(intent.color)
  return out
}

// The fields of `expect` that `got` doesn't match. Only the action counts when
// "none" is expected (a refusal has nothing else to check).
export function compare(expect: EvalCase['expect'], got: Record<string, unknown>): string[] {
  const wrong: string[] = []
  for (const [field, want] of Object.entries(expect)) {
    if (field !== 'action' && expect.action === 'none') continue
    if (!matches(want, got[field])) wrong.push(field)
  }
  return wrong
}

function matches(want: unknown, value: unknown): boolean {
  if (want === null) return value === undefined
  if (value === undefined) return false
  const options = Array.isArray(want) ? want : [want]
  return options.some((option) =>
    typeof option === 'number'
      ? typeof value === 'number' && Math.abs(option - value) < 1e-6
      : typeof value === 'string' && norm(option) === norm(value),
  )
}

const norm = (v: unknown) =>
  String(v).trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ')

// A colour's everyday name from its hue, saturation and lightness.
export function colorFamily(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (l < 0.12) return 'black'
  if (l > 0.9) return 'white'
  if (s < 0.15) return 'grey'
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (h < 15 || h >= 345) return 'red'
  if (h < 45) return l < 0.4 ? 'brown' : 'orange'
  if (h < 70) return 'yellow'
  if (h < 170) return 'green'
  if (h < 260) return 'blue'
  if (h < 320) return 'purple'
  return 'pink'
}

export function summarize(cases: EvalCase[], results: CaseResult[]): Summary {
  const expectedAction = new Map(cases.map((c) => [c.id, c.expect.action]))
  const answered = results.filter((r) => !r.error)
  const ms = answered.map((r) => r.ms).sort((a, b) => a - b)
  const pct = (p: number) =>
    ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : 0
  const share = (n: number) => (results.length ? round(n / results.length) : 0)
  const byAction: Summary['byAction'] = {}
  for (const r of results) {
    const want = expectedAction.get(r.id)
    const key = Array.isArray(want) ? want.join('|') : String(want)
    const entry = (byAction[key] ??= { cases: 0, correct: 0 })
    entry.cases += 1
    if (isCorrect(r)) entry.correct += 1
  }
  return {
    cases: results.length,
    accuracy: share(results.filter(isCorrect).length),
    actionAccuracy: share(results.filter((r) => r.got && !r.wrong.includes('action')).length),
    invalidFirst: share(answered.filter((r) => r.problems.length > 0).length),
    invalidFinal: share(answered.filter((r) => !r.got).length),
    errors: results.length - answered.length,
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    byAction,
  }
}

const isCorrect = (r: CaseResult) => Boolean(r.got) && r.wrong.length === 0
const round = (v: number) => Math.round(v * 1000) / 1000
