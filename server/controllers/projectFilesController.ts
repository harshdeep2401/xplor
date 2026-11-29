import type { Request, Response } from 'express'
import { prisma } from '../config/db'
import { env } from '../config/env'
import { BadRequestError, NotFoundError } from '../errors'
import { assertOwnsProject, currentUserId } from '../services/access'
import {
  putObject,
  glbKey,
  projectFileKey,
  deleteObject,
  keyFromRef,
  signUrl,
} from '../services/storage'
import type { IdParams } from '../schemas/common'

// A project's files: GLB snapshots of its 3D view, and the models and textures
// imported into it. Ids are checked by schemas/ before these run; failures are
// thrown and answered by middleware/errorHandler.ts.

// How many most-recent GLB exports to keep per project (older ones are pruned).
const GLB_KEEP = env.GLB_KEEP

// POST /api/projects/:id/glb  (multipart field 'glb')
// Store an exported GLB as a derived VrOutput, then prune to the newest GLB_KEEP.
// The GLB is a large regenerable artifact — unlike scene JSON, we don't keep every
// version. Called automatically by the 3D editor on save.
export const storeGlb = async (req: Request<IdParams>, res: Response) => {
  if (!req.file) throw new BadRequestError('No GLB uploaded. Expected field "glb".', 'NO_FILE')
  const projectId = req.params.id
  await assertOwnsProject(projectId, currentUserId(req))

  const url = await putObject({
    key: glbKey(projectId),
    body: req.file.buffer,
    contentType: 'model/gltf-binary',
  })

  await prisma.vrOutput.create({
    data: {
      projectId,
      outputUrl: url,
      format: 'glb',
      fileSizeMb: req.file.size / (1024 * 1024),
    },
  })

  // Prune: keep the newest GLB_KEEP, delete older rows + their stored objects.
  const glbs = await prisma.vrOutput.findMany({
    where: { projectId, format: 'glb' },
    orderBy: { createdAt: 'desc' },
  })
  for (const stale of glbs.slice(GLB_KEEP)) {
    const key = keyFromRef(stale.outputUrl)
    if (key) await deleteObject(key)
    await prisma.vrOutput.delete({ where: { id: stale.id } })
  }

  res.status(201).json({ url: await signUrl(url), kept: Math.min(glbs.length, GLB_KEEP) })
}

// GET /api/projects/:id/glb → the latest stored GLB URL for this project.
export const getLatestGlb = async (req: Request<IdParams>, res: Response) => {
  const projectId = req.params.id
  await assertOwnsProject(projectId, currentUserId(req))

  const latest = await prisma.vrOutput.findFirst({
    where: { projectId, format: 'glb' },
    orderBy: { createdAt: 'desc' },
  })
  if (!latest) throw new NotFoundError('No GLB exported yet.', 'GLB_NOT_FOUND')

  res.status(200).json({ url: await signUrl(latest.outputUrl), createdAt: latest.createdAt })
}

// POST /api/projects/:id/files  (multipart field 'file')
// Store a GLB model or texture image the 3D editor imported from the user's disk,
// so the home document can refer to it by URL and reload it later.
export const uploadProjectFile = async (req: Request<IdParams>, res: Response) => {
  if (!req.file) throw new BadRequestError('No file uploaded. Expected field "file".', 'NO_FILE')
  const projectId = req.params.id
  await assertOwnsProject(projectId, currentUserId(req))

  const url = await putObject({
    key: projectFileKey(projectId, req.file.originalname),
    body: req.file.buffer,
    contentType: req.file.mimetype,
  })
  res.status(201).json({ url: await signUrl(url) })
}
