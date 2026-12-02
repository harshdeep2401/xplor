import type { Request, Response } from 'express'
import { levelRooms } from '@xplor/home'
import { NotFoundError } from '../errors'
import { assertOwnsProject, currentUserId } from '../services/access'
import { listCatalog } from '../services/catalog'
import { planRestyle } from '../services/restyle'
import type { IdParams } from '../schemas/common'
import type { RestyleBody } from '../schemas/projects'

// POST /api/projects/:id/restyle  Body: { home, style, roomId?, levelId? }
// The plan for swapping the home's (or one room's) furniture for pieces of
// `style` (services/restyle.ts): one command for the editor to apply as one
// undo step, the pieces swapped and the pieces kept (with why). Nothing is
// stored: the editor applies the command and autosaves, like any edit.
export const restyleFurniture = async (
  req: Request<IdParams, unknown, RestyleBody>,
  res: Response,
) => {
  const { home, style, roomId, levelId } = req.body
  await assertOwnsProject(req.params.id, currentUserId(req))
  const level = levelId ? home.levels.find((l) => l.id === levelId) : home.levels[0]
  if (!level) throw new NotFoundError('That level is not in the home.', 'LEVEL_NOT_FOUND')
  if (roomId && !levelRooms(level).some((r) => r.id === roomId)) {
    throw new NotFoundError('That room is not in the home.', 'ROOM_NOT_FOUND')
  }
  const plan = planRestyle({
    home,
    catalog: await listCatalog(),
    style,
    roomId,
    levelId: level.id,
  })
  res.status(200).json(plan)
}
