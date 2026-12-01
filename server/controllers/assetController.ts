import type { Request, Response } from 'express'
import { creditLines, listCatalog } from '../services/catalog'

// GET /api/assets → every furniture catalog item (sorted by category, name).
export const listAssets = async (_req: Request, res: Response) => {
  res.status(200).json({ assets: await listCatalog() })
}

// GET /api/assets/credits → who made the furniture models, under which licence
// (the attributions page). Public: the models themselves are public files.
export const listCredits = async (_req: Request, res: Response) => {
  res.status(200).json({ credits: creditLines(await listCatalog()) })
}
