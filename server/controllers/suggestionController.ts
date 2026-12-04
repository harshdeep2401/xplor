import type { Request, Response } from 'express'
import { homeToSceneV1 } from '@xplor/home'
import { assertOwnsProject, currentUserId } from '../services/access'
import { listCatalog } from '../services/catalog'
import { getRecommender, recommendOffThread } from '../services/recommender'
import type { IdParams } from '../schemas/common'
import type { SuggestionsBody } from '../schemas/projects'

// POST /api/projects/:id/suggestions  Body: { home, roomId?, limit? }
// Furniture suggestions for the home the 3D view is showing right now (sent in
// the body, so unsaved edits count), per room of its first level, each with a
// spot to place it, items of the home's style first (P5.4). Nothing is stored. The body is checked by
// schemas/projects.ts (suggestionsBody): home is a valid home-v1, limit 1–20.
// The recommender runs on its own thread (P6.4), so the API stays responsive.
export const suggestFurniture = async (
  req: Request<IdParams, unknown, SuggestionsBody>,
  res: Response,
) => {
  const { roomId, limit } = req.body
  await assertOwnsProject(req.params.id, currentUserId(req))
  // The recommender reads rooms and furniture in scene-v1 terms (derived).
  const scene = homeToSceneV1(req.body.home)

  const recommender = getRecommender()
  const rooms = await recommendOffThread(recommender.name, {
    scene,
    catalog: await listCatalog(),
    roomId,
    limit,
    style: req.body.home.style,
  })
  res.status(200).json({ recommender: recommender.name, rooms })
}
