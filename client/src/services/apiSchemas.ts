import { z } from 'zod'
import { homeCommandSchema, homeSchema } from '@xplor/home'
import type { Vec3 } from '@xplor/home'

// Shapes of the API responses the editors depend on, checked when they arrive.
// A server that sends something else (an old build, a proxy error page) then
// fails with a clear message here instead of somewhere deep in the 3D editor.
// Each mirrors a server type; keep them in step. Where a shape is part of a
// contract, `satisfies` ties it to the generated contract type (types/contracts.ts),
// so a contract change that breaks it fails the typecheck.

// One item of the furniture catalog. Mirrors server/services/recommender/types.ts
// (CatalogItem), as listed by GET /api/assets.
export const catalogAssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  fileUrl: z.string(),
  thumbnailUrl: z.string().nullable(),
  // Real-world size in metres (x = width, y = height, z = depth).
  dimensions: z.object({ x: z.number(), y: z.number(), z: z.number() }).nullable(),
  roomTypes: z.array(z.string()),
  tags: z.array(z.string()),
  placement: z.enum(['floor', 'wall', 'surface', 'ceiling']),
  // Furniture styles (P5): 'simple' (the Kenney kit), 'modern', 'scandinavian', 'classic'.
  styles: z.array(z.string()),
  // Who made the model and under which licence (null for rows seeded before P5.1).
  credit: z
    .object({
      title: z.string().optional(),
      author: z.string(),
      license: z.string(),
      url: z.string(),
    })
    .nullable(),
})
export type CatalogAsset = z.infer<typeof catalogAssetSchema>

export const assetsResponse = z.object({ assets: z.array(catalogAssetSchema) })

// GET /api/assets/credits. Mirrors server/services/catalog.ts (CreditLine).
export const creditsResponse = z.object({
  credits: z.array(
    z.object({
      title: z.string().optional(),
      author: z.string(),
      license: z.string(),
      licenseName: z.string(),
      licenseUrl: z.string(),
      url: z.string(),
      // Names of the catalog items made from this work.
      items: z.array(z.string()),
    }),
  ),
})
export type CreditLine = z.infer<typeof creditsResponse>['credits'][number]

// POST /api/projects/:id/suggestions. Mirrors server/services/recommender/types.ts.
const vec3 = z.object({ x: z.number(), y: z.number(), z: z.number() }) satisfies z.ZodType<Vec3>

export const furnitureSuggestionSchema = z.object({
  item: catalogAssetSchema,
  score: z.number(),
  role: z.string(),
  reason: z.string(),
  // Absolute scene-v1 position of the item's bottom-centre (metres).
  placement: z.object({ position: vec3, rotationY: z.number() }),
  alternatives: z.array(z.string()),
})
export type FurnitureSuggestion = z.infer<typeof furnitureSuggestionSchema>

// A set of pieces that go together (P6.2), added with one click as one undo step.
export const suggestionGroupSchema = z.object({
  id: z.string(),
  label: z.string(),
  reason: z.string(),
  score: z.number(),
  pieces: z.array(furnitureSuggestionSchema).min(1),
})
export type SuggestionGroup = z.infer<typeof suggestionGroupSchema>

export const roomSuggestionsSchema = z.object({
  roomId: z.string(),
  name: z.string().optional(),
  type: z.string(),
  area: z.number(),
  // Groups first in the panel, best first (P6.3).
  groups: z.array(suggestionGroupSchema).default([]),
  suggestions: z.array(furnitureSuggestionSchema),
})
export type RoomSuggestions = z.infer<typeof roomSuggestionsSchema>

export const suggestionsResponse = z.object({
  recommender: z.string(),
  rooms: z.array(roomSuggestionsSchema),
})

// POST /api/projects/:id/restyle (P5.5). Mirrors server/services/restyle.ts
// (RestylePlan): the whole restyle as one command (one undo step), or null.
export const restyleResponse = z.object({
  command: homeCommandSchema.nullable(),
  swapped: z.array(
    z.object({ itemId: z.string(), from: z.string(), to: z.string(), role: z.string() }),
  ),
  kept: z.array(
    z.object({
      itemId: z.string(),
      name: z.string(),
      role: z.string().nullable(),
      reason: z.enum(['noMatch', 'noRoom']),
    }),
  ),
  alreadyInStyle: z.number(),
})
export type RestylePlan = z.infer<typeof restyleResponse>

// POST /api/projects/:id/assistant (P8.2). Mirrors server/services/assistant
// (AssistantAnswer): one checked change to preview and apply as one undo step
// (`select` = the piece to select after), a room to show suggestions for, or a
// refusal in the server's (or, for `none`, the model's) words. `reason` is
// open: the server may add new ones.
export const assistantAnswer = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('change'),
    command: homeCommandSchema,
    reply: z.string(),
    select: z.string().optional(),
  }),
  z.object({ kind: z.literal('suggest'), roomId: z.string(), reply: z.string() }),
  z.object({ kind: z.literal('refuse'), reason: z.string(), reply: z.string() }),
])
export type AssistantAnswer = z.infer<typeof assistantAnswer>

// GET /api/projects/:id/document: the project's home-v1 (F9), the version to
// save against, the view it opens in, and whether it was built from the old
// 2D/3D data (with what couldn't be carried over).
export const documentResponse = z.object({
  document: homeSchema,
  version: z.number().int().min(0),
  lastView: z.enum(['2d', '3d']),
  derived: z.boolean(),
  notes: z.array(z.string()),
})
export type DocumentResponse = z.infer<typeof documentResponse>

// PUT /api/projects/:id/document
export const documentSavedResponse = z.object({ version: z.number().int().min(1) })

// Thrown when a response doesn't have the expected shape.
export class UnexpectedResponseError extends Error {
  constructor(what: string, error: z.ZodError) {
    super(`The server sent an unexpected ${what}. Try reloading the page.`)
    this.name = 'UnexpectedResponseError'
    this.cause = error
  }
}

// Check a response body; `what` names it in the error ("furniture list").
export function parseResponse<S extends z.ZodType>(
  schema: S,
  data: unknown,
  what: string,
): z.infer<S> {
  const result = schema.safeParse(data)
  if (!result.success) {
    // Details for whoever opens the browser console; the user gets the message.
    // eslint-disable-next-line no-console
    console.error(`Unexpected ${what}:`, z.prettifyError(result.error))
    throw new UnexpectedResponseError(what, result.error)
  }
  return result.data
}

// POST /api/projects/:id/import-dxf without a layer choice (P1.4/P1.5): what a
// CAD drawing holds, so the user can say which layers are walls, doors...
export const DXF_UNITS = ['mm', 'cm', 'm', 'in', 'ft'] as const
export const DXF_ROLES = ['walls', 'doors', 'windows', 'labels'] as const
export const dxfSummaryResponse = z.object({
  layers: z.array(
    z.object({
      name: z.string(),
      segments: z.number().int().min(0),
      inserts: z.number().int().min(0),
      texts: z.number().int().min(0),
      guess: z.enum(DXF_ROLES).nullable(),
    }),
  ),
  units: z.object({ header: z.enum(DXF_UNITS).nullable(), guess: z.enum(DXF_UNITS) }),
  size: z.object({ width: z.number(), height: z.number() }),
})
export type DxfSummary = z.infer<typeof dxfSummaryResponse>
export type DxfUnit = (typeof DXF_UNITS)[number]
export type DxfRole = (typeof DXF_ROLES)[number]

// ...and with one: the stored home and what the import had to leave out.
export const dxfImportedResponse = z.object({
  document: homeSchema,
  version: z.number().int().min(1),
  notes: z.array(z.string()),
})
