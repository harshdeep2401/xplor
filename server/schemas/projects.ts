import { z } from 'zod'
import { STYLES, type HomeV1 } from '@xplor/home'
import { validateHomeV1 } from '../services/converter'
import { contract } from './common'
import { DXF_UNITS } from '../services/dxf/summary'

// Canvas size: pixels for 2D projects, metres for 3D ones (the room size). The
// column is an integer, so fractional metres are rounded.
const size = z
  .number({ error: 'Size must be a number.' })
  .positive('Size must be greater than 0.')
  .max(100_000, 'Size is too large.')
  .transform(Math.round)
  .pipe(z.number().min(1, 'Size must be at least 1.'))

export const createProjectBody = z.object({
  name: z
    .string()
    .trim()
    .max(120, 'Project name must be at most 120 characters.')
    .optional()
    .transform((n) => n || 'Untitled Floor Plan'),
  canvasWidth: size.optional(),
  canvasHeight: size.optional(),
  type: z.enum(['2d', '3d'], { error: 'Project type must be "2d" or "3d".' }).default('2d'),
})
export type CreateProjectBody = z.infer<typeof createProjectBody>

// The 3D view sends the home as it is now (unsaved edits count).
export const suggestionsBody = z.object({
  home: contract<HomeV1>(validateHomeV1, 'home-v1'),
  roomId: z.string().min(1).max(64).optional(),
  limit: z.number().int().min(1).max(20).optional(),
})
export type SuggestionsBody = z.infer<typeof suggestionsBody>

// POST /api/projects/:id/restyle (P5.5): the home as it is now, the style to
// restyle to, and one room (an id from levelRooms of levelId) or the whole home.
export const restyleBody = z.object({
  home: contract<HomeV1>(validateHomeV1, 'home-v1'),
  style: z.enum(STYLES, { error: `Style must be one of ${STYLES.join(', ')}.` }),
  roomId: z.string().min(1).max(64).optional(),
  levelId: z.string().min(1).max(200).optional(),
})
export type RestyleBody = z.infer<typeof restyleBody>

// POST /api/projects/:id/assistant (P8.2): the home as the editor shows it now,
// what the user typed, and what is selected (so "this" means it).
export const ASSISTANT_MESSAGE_MAX = 500
export const assistantBody = z.object({
  home: contract<HomeV1>(validateHomeV1, 'home-v1'),
  message: z
    .string()
    .trim()
    .min(1, { error: 'Type what you would like to change.' })
    .max(ASSISTANT_MESSAGE_MAX, {
      error: `Keep it under ${ASSISTANT_MESSAGE_MAX} characters.`,
    }),
  selectedItemId: z.string().min(1).max(200).optional(),
  selectedRoomId: z.string().min(1).max(200).optional(),
})
export type AssistantBody = z.infer<typeof assistantBody>

// PUT /api/projects/:id/document: the whole home, and the version it was loaded at.
export const saveDocumentBody = z.object({
  document: contract<HomeV1>(validateHomeV1, 'home-v1'),
  version: z.number().int().min(0),
})
export type SaveDocumentBody = z.infer<typeof saveDocumentBody>

// PUT /api/projects/:id/view: the view the project opens in next time.
export const setViewBody = z.object({ view: z.enum(['2d', '3d']) })
export type SetViewBody = z.infer<typeof setViewBody>

// POST /api/projects/:id/import-dxf (multipart): `mapping`, when sent, is a JSON
// text field saying which layers hold what and the drawing's units. Without it
// the request only reads the file and answers with its layers.
const layerNames = z.array(z.string().min(1).max(255)).max(500)
export const dxfMapping = z.object({
  walls: layerNames.min(1, 'Choose at least one layer the walls are drawn on.'),
  doors: layerNames.default([]),
  windows: layerNames.default([]),
  labels: layerNames.default([]),
  units: z.enum(DXF_UNITS, { error: 'Units must be one of mm, cm, m, in or ft.' }),
})
export const importDxfBody = z
  .object({
    mapping: z
      .string()
      .max(200_000)
      .optional()
      .transform((text, ctx) => {
        if (text === undefined) return undefined
        try {
          return JSON.parse(text) as unknown
        } catch {
          ctx.addIssue({ code: 'custom', message: 'The layer choice could not be read.' })
          return z.NEVER
        }
      })
      .pipe(dxfMapping.optional()),
  })
  // A request with no form at all has no body: the handler then says the file is missing.
  .default({ mapping: undefined })
export type ImportDxfBody = z.infer<typeof importDxfBody>
