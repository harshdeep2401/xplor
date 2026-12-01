// Every change to a home is one of these commands, applied by applyHomeCommand
// (./apply.ts). Both views (2D and 3D), tests and, later, the AI editor send the
// same commands. They are plain JSON and carry every value they need (ids,
// final positions), so the same commands always build the same home.
import { z } from 'zod'
import type {
  HomeV1,
  Item,
  Label,
  Level,
  Light,
  Opening,
  Placement,
  Point,
  Trace,
  Vec3,
  Wall,
} from '../types'
import { STYLES, type Style } from '../styles'

export type WallPatch = Partial<Pick<Wall, 'start' | 'end' | 'thickness' | 'curvature'>> & {
  height?: number | null // null = use the level's wall height again
}
export type OpeningPatch = Partial<Omit<Opening, 'id'>>
export type LabelPatch = Partial<Omit<Label, 'id'>>
export type ItemPatch = { name?: string | null; color?: string | null; textureUrl?: string | null }
export type LightPatch = Partial<Pick<Light, 'position' | 'color' | 'intensity'>> & {
  target?: Placement | null
}

export type HomeCommand =
  | { type: 'addWalls'; levelId: string; walls: Wall[] }
  | { type: 'updateWall'; levelId: string; id: string; patch: WallPatch }
  | { type: 'addOpenings'; levelId: string; openings: Opening[] }
  | { type: 'updateOpening'; levelId: string; id: string; patch: OpeningPatch }
  | { type: 'addLabels'; levelId: string; labels: Label[] }
  | { type: 'updateLabel'; levelId: string; id: string; patch: LabelPatch }
  | { type: 'addItems'; levelId: string; items: Item[] }
  | {
      type: 'transformItem'
      levelId: string
      id: string
      position?: Placement
      rotation?: Vec3
      scale?: Vec3
    }
  | { type: 'updateItem'; levelId: string; id: string; patch: ItemPatch }
  | { type: 'addLights'; levelId: string; lights: Light[] }
  | { type: 'updateLight'; levelId: string; id: string; patch: LightPatch }
  // Walls, labels, items and lights. Openings move with their wall.
  | { type: 'moveObjects'; levelId: string; ids: string[]; dx: number; dy: number }
  // Any kind. A removed wall takes its openings with it.
  | { type: 'removeObjects'; levelId: string; ids: string[] }
  | { type: 'setWallHeight'; levelId: string; metres: number }
  // Every level for a 3D-only project's editing area.
  | { type: 'setArea'; levelId: string; width: number; length: number }
  // Calibration: the whole plan (and the traced image) grows by `factor`.
  // Furniture keeps its size; its position scales with the plan.
  | { type: 'rescalePlan'; factor: number }
  | { type: 'setTrace'; trace: Trace | null }
  | { type: 'setAmbient'; color: string; intensity: number }
  // The home's style (P5.4); null = no style.
  | { type: 'setStyle'; style: Style | null }
  // Several commands as one undo step: all apply, or none.
  | { type: 'batch'; commands: HomeCommand[] }

// --- schemas -----------------------------------------------------------------

const id = z.string().min(1).max(200)
const levelId = id
const size = z.number().positive() // z.number() refuses NaN and Infinity
const coord = z.number()
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour is #rrggbb.')

export const pointSchema: z.ZodType<Point> = z.strictObject({ x: coord, y: coord })
export const placementSchema: z.ZodType<Placement> = z.strictObject({
  x: coord,
  y: coord,
  elevation: coord,
})
export const vec3Schema: z.ZodType<Vec3> = z.strictObject({ x: coord, y: coord, z: coord })

export const wallSchema: z.ZodType<Wall> = z
  .strictObject({
    id,
    start: pointSchema,
    end: pointSchema,
    thickness: size,
    curvature: coord.optional(),
    height: size.optional(),
  })
  .refine((w) => w.start.x !== w.end.x || w.start.y !== w.end.y, 'A wall needs a length.')

export const openingSchema: z.ZodType<Opening> = z.strictObject({
  id,
  type: z.enum(['door', 'window']),
  wallId: id,
  offset: z.number().min(0).max(1),
  width: size,
  height: size,
  sillHeight: z.number().min(0).optional(),
})

export const labelSchema: z.ZodType<Label> = z.strictObject({
  id,
  position: pointSchema,
  text: z.string().max(200),
  fontSize: size.optional(),
})

export const itemSchema: z.ZodType<Item> = z.strictObject({
  id,
  name: z.string().max(200).optional(),
  kind: z.enum(['model', 'primitive']),
  source: z.string().min(1).max(2000),
  catalogId: z.string().min(1).max(200).optional(),
  baseSize: z.strictObject({ x: size, y: size, z: size }),
  position: placementSchema,
  rotation: vec3Schema,
  scale: z.strictObject({ x: size, y: size, z: size }),
  color: color.optional(),
  textureUrl: z.string().min(1).max(2000).optional(),
})

export const lightSchema: z.ZodType<Light> = z.strictObject({
  id,
  type: z.enum(['point', 'spot']),
  position: placementSchema,
  target: placementSchema.optional(),
  color,
  intensity: z.number().min(0),
})

export const traceSchema: z.ZodType<Trace> = z.strictObject({
  pixelsPerMetre: size,
  offset: pointSchema,
})

export const levelSchema: z.ZodType<Level> = z.strictObject({
  id,
  name: z.string().optional(),
  elevation: coord,
  wallHeight: size,
  area: z.strictObject({ width: size, length: size }).optional(),
  walls: z.array(wallSchema),
  openings: z.array(openingSchema),
  labels: z.array(labelSchema),
  items: z.array(itemSchema),
  lights: z.array(lightSchema),
})

// A whole home-v1 document (the JSON Schema contract is the source of truth;
// this mirrors it for clients, and server tests check the two agree).
export const homeSchema: z.ZodType<HomeV1> = z.strictObject({
  version: z.literal('home-v1'),
  levels: z.array(levelSchema).min(1),
  environment: z
    .strictObject({
      ambient: z.strictObject({ color, intensity: z.number().min(0) }).optional(),
    })
    .optional(),
  trace: traceSchema.optional(),
  style: z.enum(STYLES).optional(),
})

const nonEmpty = <T extends z.ZodType>(schema: T) => z.array(schema).min(1).max(5000)

export const homeCommandSchema: z.ZodType<HomeCommand> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('addWalls'), levelId, walls: nonEmpty(wallSchema) }),
    z.strictObject({
      type: z.literal('updateWall'),
      levelId,
      id,
      patch: z.strictObject({
        start: pointSchema.optional(),
        end: pointSchema.optional(),
        thickness: size.optional(),
        curvature: coord.optional(),
        height: size.nullable().optional(),
      }),
    }),
    z.strictObject({
      type: z.literal('addOpenings'),
      levelId,
      openings: nonEmpty(openingSchema),
    }),
    z.strictObject({
      type: z.literal('updateOpening'),
      levelId,
      id,
      patch: z.strictObject({
        type: z.enum(['door', 'window']).optional(),
        wallId: id.optional(),
        offset: z.number().min(0).max(1).optional(),
        width: size.optional(),
        height: size.optional(),
        sillHeight: z.number().min(0).optional(),
      }),
    }),
    z.strictObject({ type: z.literal('addLabels'), levelId, labels: nonEmpty(labelSchema) }),
    z.strictObject({
      type: z.literal('updateLabel'),
      levelId,
      id,
      patch: z.strictObject({
        position: pointSchema.optional(),
        text: z.string().max(200).optional(),
        fontSize: size.optional(),
      }),
    }),
    z.strictObject({ type: z.literal('addItems'), levelId, items: nonEmpty(itemSchema) }),
    z.strictObject({
      type: z.literal('transformItem'),
      levelId,
      id,
      position: placementSchema.optional(),
      rotation: vec3Schema.optional(),
      scale: z.strictObject({ x: size, y: size, z: size }).optional(),
    }),
    z.strictObject({
      type: z.literal('updateItem'),
      levelId,
      id,
      patch: z.strictObject({
        name: z.string().max(200).nullable().optional(),
        color: color.nullable().optional(),
        textureUrl: z.string().min(1).max(2000).nullable().optional(),
      }),
    }),
    z.strictObject({ type: z.literal('addLights'), levelId, lights: nonEmpty(lightSchema) }),
    z.strictObject({
      type: z.literal('updateLight'),
      levelId,
      id,
      patch: z.strictObject({
        position: placementSchema.optional(),
        target: placementSchema.nullable().optional(),
        color: color.optional(),
        intensity: z.number().min(0).optional(),
      }),
    }),
    z.strictObject({
      type: z.literal('moveObjects'),
      levelId,
      ids: nonEmpty(id),
      dx: coord,
      dy: coord,
    }),
    z.strictObject({ type: z.literal('removeObjects'), levelId, ids: nonEmpty(id) }),
    z.strictObject({ type: z.literal('setWallHeight'), levelId, metres: size }),
    z.strictObject({ type: z.literal('setArea'), levelId, width: size, length: size }),
    z.strictObject({ type: z.literal('rescalePlan'), factor: size }),
    z.strictObject({ type: z.literal('setTrace'), trace: traceSchema.nullable() }),
    z.strictObject({
      type: z.literal('setAmbient'),
      color,
      intensity: z.number().min(0),
    }),
    z.strictObject({ type: z.literal('setStyle'), style: z.enum(STYLES).nullable() }),
    z.strictObject({
      type: z.literal('batch'),
      commands: z.array(homeCommandSchema).min(1).max(1000),
    }),
  ]),
)

// For commands from outside (an agent, the network): the command, or why not.
export function parseHomeCommand(
  raw: unknown,
): { ok: true; command: HomeCommand } | { ok: false; reason: string } {
  const parsed = homeCommandSchema.safeParse(raw)
  if (parsed.success) return { ok: true, command: parsed.data }
  const issue = parsed.error.issues[0]
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : ''
  return { ok: false, reason: `Not a valid command: ${where}${issue?.message ?? 'unknown'}` }
}
