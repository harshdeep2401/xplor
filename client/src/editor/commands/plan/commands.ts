// The 2D editor's commands: every change to a drawing is one of these, applied
// by applyPlanCommand (./apply.ts). They are plain JSON and carry every value
// they need (ids, final snapped coordinates), so the same commands always build
// the same drawing, whoever sends them: a mouse tool, a panel, a test, an agent.
import { z } from 'zod'
import type {
  DoorElement,
  EditorElement,
  LabelElement,
  WallElement,
  WindowElement,
} from '../../canvas/elements'

// The drawing: elements in canvas pixels, plus the two numbers that give them a
// real size.
export interface PlanDoc {
  elements: EditorElement[]
  pixelsPerMetre: number
  // Metres; every wall's height in 3D.
  wallHeight: number
}

export type PlanCommand =
  // New elements (a finished wall or window, a door, a label, a paste).
  | { type: 'addElements'; elements: EditorElement[] }
  // Windows attached to a removed wall go with it.
  | { type: 'removeElements'; ids: string[] }
  | { type: 'moveElements'; ids: string[]; dx: number; dy: number }
  // Some fields of one element; its id and type can't change.
  | { type: 'patchElement'; id: string; patch: Record<string, unknown> }
  | { type: 'setScale'; pixelsPerMetre: number }
  | { type: 'setWallHeight'; metres: number }
  // Several commands as one undo step: all apply, or none.
  | { type: 'batch'; commands: PlanCommand[] }

// --- schemas -----------------------------------------------------------------

const id = z.string().min(1).max(200)
const size = z.number().positive()
// z.number() refuses NaN and Infinity.
const coord = z.number()

export const wallSchema = z.strictObject({
  id,
  type: z.literal('wall'),
  startX: coord,
  startY: coord,
  endX: coord,
  endY: coord,
  thickness: size,
  curvature: z.number().optional(),
})
export const doorSchema = z.strictObject({
  id,
  type: z.literal('door'),
  x: coord,
  y: coord,
  width: size,
  height: size,
  rotation: z.number(),
})
export const windowSchema = z.strictObject({
  id,
  type: z.literal('window'),
  x: coord,
  y: coord,
  startX: coord,
  startY: coord,
  width: size,
  height: size,
  rotation: z.number(),
  curvature: z.number(),
  attachedWallId: id.nullable(),
})
export const labelSchema = z.strictObject({
  id,
  type: z.literal('label'),
  x: coord,
  y: coord,
  text: z.string().max(200),
  fontSize: size,
})

export const elementSchema = z.discriminatedUnion('type', [
  wallSchema,
  doorSchema,
  windowSchema,
  labelSchema,
])

// What a patch may change, per element type: any field but id and type.
export const patchSchemas = {
  wall: wallSchema.omit({ id: true, type: true }).partial(),
  door: doorSchema.omit({ id: true, type: true }).partial(),
  window: windowSchema.omit({ id: true, type: true }).partial(),
  label: labelSchema.omit({ id: true, type: true }).partial(),
}

const ids = z.array(id).min(1)

export const planCommandSchema: z.ZodType<PlanCommand> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('addElements'), elements: z.array(elementSchema).min(1) }),
    z.strictObject({ type: z.literal('removeElements'), ids }),
    z.strictObject({ type: z.literal('moveElements'), ids, dx: z.number(), dy: z.number() }),
    z.strictObject({
      type: z.literal('patchElement'),
      id,
      patch: z.record(z.string(), z.unknown()),
    }),
    z.strictObject({ type: z.literal('setScale'), pixelsPerMetre: size }),
    z.strictObject({ type: z.literal('setWallHeight'), metres: size }),
    z.strictObject({ type: z.literal('batch'), commands: z.array(planCommandSchema).min(1) }),
  ]),
)

// A command from outside the editor (an agent, a test fixture, a file): checked,
// or the reason it isn't one.
export function parsePlanCommand(
  input: unknown,
): { ok: true; command: PlanCommand } | { ok: false; reason: string } {
  const parsed = planCommandSchema.safeParse(input)
  if (parsed.success) return { ok: true, command: parsed.data }
  const issue = parsed.error.issues[0]
  const where = issue?.path.length ? ` (${issue.path.join('.')})` : ''
  return {
    ok: false,
    reason: `Not a valid command${where}: ${issue?.message ?? 'unknown problem'}`,
  }
}

// The schemas describe exactly the editor's element types (a compile error
// here means elements.ts and this file have drifted apart).
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const drift: [
  Same<z.infer<typeof wallSchema>, WallElement>,
  Same<z.infer<typeof doorSchema>, DoorElement>,
  Same<z.infer<typeof windowSchema>, WindowElement>,
  Same<z.infer<typeof labelSchema>, LabelElement>,
] = [true, true, true, true]
void drift
