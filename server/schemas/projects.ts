import { z } from 'zod'
import type { HomeV1 } from '@xplor/home'
import { validateHomeV1 } from '../services/converter'
import { contract } from './common'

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

// PUT /api/projects/:id/document: the whole home, and the version it was loaded at.
export const saveDocumentBody = z.object({
  document: contract<HomeV1>(validateHomeV1, 'home-v1'),
  version: z.number().int().min(0),
})
export type SaveDocumentBody = z.infer<typeof saveDocumentBody>

// PUT /api/projects/:id/view: the view the project opens in next time.
export const setViewBody = z.object({ view: z.enum(['2d', '3d']) })
export type SetViewBody = z.infer<typeof setViewBody>
