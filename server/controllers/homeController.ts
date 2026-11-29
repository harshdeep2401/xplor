import type { Request, Response } from 'express'
import { prisma } from '../config/db'
import { currentUserId, getOwnedProject } from '../services/access'
import { loadHome, saveHome, signHome } from '../services/home'
import type { IdParams } from '../schemas/common'
import type { SaveDocumentBody, SetViewBody } from '../schemas/projects'

// The project's home-v1 document (F9): the one document the 2D and 3D views
// edit. Bodies and ids are checked by schemas/ first; errors are thrown.

// GET /api/projects/:id/document
// → { document, version, lastView, derived, notes }. `derived` means it isn't
// stored yet and was built from the project's 2D drawing and 3D scene; `notes`
// then list what couldn't be carried over as is.
export const getDocument = async (req: Request<IdParams>, res: Response) => {
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  const loaded = await loadHome(project)
  res.status(200).json({
    document: await signHome(loaded.home, project.id),
    version: loaded.version,
    lastView: project.lastView,
    derived: loaded.derived,
    notes: loaded.notes,
  })
}

// PUT /api/projects/:id/document  Body: { document, version }
// → { version } (the new one). 409 DOCUMENT_CONFLICT when someone saved since
// `version`; 422 INVALID_DOCUMENT when it breaks a rule the schema can't say.
export const saveDocument = async (
  req: Request<IdParams, unknown, SaveDocumentBody>,
  res: Response,
) => {
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  const version = await saveHome(project.id, req.body.document, req.body.version)
  res.status(200).json({ version })
}

// PUT /api/projects/:id/view  Body: { view: '2d' | '3d' } → { lastView }
export const setView = async (req: Request<IdParams, unknown, SetViewBody>, res: Response) => {
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  const updated = await prisma.project.update({
    where: { id: project.id },
    data: { lastView: req.body.view },
    select: { lastView: true },
  })
  res.status(200).json({ lastView: updated.lastView })
}
