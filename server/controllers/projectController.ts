import type { Request, Response } from 'express'
import { type Prisma } from '@prisma/client'
import { prisma } from '../config/db'
import { BadRequestError, ConflictError } from '../errors'
import { currentUserId, getOwnedProject } from '../services/access'
import { putObject, floorPlanKey, signUrl } from '../services/storage'
import { emptyCanvas } from '../services/converter'
import { FLOOR_PLAN_JOB, hasDrawing } from '../services/jobs/floorPlanJob'
import { LEGACY_WRITE } from '../services/home'
import type { IdParams } from '../schemas/common'
import type { CreateProjectBody, SaveProjectBody } from '../schemas/projects'

// Bodies and ids are checked by schemas/ before these run; failures are thrown
// and answered by middleware/errorHandler.ts. Projects that belong to someone
// else are "not found" (services/access.ts).

// The project as sent to the client: its floor-plan image is stored as a
// reference, which becomes a short-lived signed link here (services/storage).
// The home document has its own endpoint (GET /:id/document) and is left out,
// so the project list stays small.
const present = async <P extends { floorPlanUrl: string | null; document?: unknown }>(
  project: P,
): Promise<Omit<P, 'document'>> => {
  const { document: _document, ...rest } = project
  return {
    ...rest,
    floorPlanUrl: project.floorPlanUrl ? await signUrl(project.floorPlanUrl) : null,
  }
}

// POST /api/projects  Body: createProjectBody (name defaulted, sizes rounded)
const createProject = async (req: Request<object, unknown, CreateProjectBody>, res: Response) => {
  const { name, canvasWidth, canvasHeight, type } = req.body
  const project = await prisma.project.create({
    data: {
      name,
      canvasWidth: canvasWidth ?? 2000,
      canvasHeight: canvasHeight ?? 2000,
      type,
      lastView: type,
      userId: currentUserId(req),
      canvas: emptyCanvas() as unknown as Prisma.InputJsonValue,
    },
  })
  res.status(201).json({ message: 'Project created successfully', project: await present(project) })
}

// GET /api/projects/:id
const getProject = async (req: Request<IdParams>, res: Response) => {
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  res.status(200).json({ project: await present(project) })
}

// GET /api/projects  (newest first)
const getProjects = async (req: Request, res: Response) => {
  const projects = await prisma.project.findMany({
    where: { userId: currentUserId(req) },
    orderBy: { updatedAt: 'desc' },
  })
  res.status(200).json({ projects: await Promise.all(projects.map(present)) })
}

// PUT /api/projects/:id  Body: { canvas } (canvas-v2, from the 2D editor)
const saveProject = async (req: Request<IdParams, unknown, SaveProjectBody>, res: Response) => {
  const existing = await getOwnedProject(req.params.id, currentUserId(req))
  const project = await prisma.project.update({
    where: { id: existing.id },
    data: { canvas: req.body.canvas as unknown as Prisma.InputJsonValue, ...LEGACY_WRITE },
  })
  res.status(200).json({ message: 'Project saved successfully', project: await present(project) })
}

// DELETE /api/projects/:id
const deleteProject = async (req: Request<IdParams>, res: Response) => {
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  await prisma.project.delete({ where: { id: project.id } })
  res.status(200).json({ message: 'Project deleted successfully' })
}

// POST /api/projects/:id/upload-floor-plan
// multer (uploadMiddleware) has buffered the file and populated req.file.
// This handler:
//   1. verifies the project belongs to the caller, is still empty, and has no
//      detection already running
//   2. stores the image (floorPlanUrl) and creates a pending Job
//   3. answers 202 right away. The job worker (services/jobs) runs the detection
//      in the background; the client follows the job with GET /api/jobs/:id.
const uploadFloorPlan = async (req: Request<IdParams>, res: Response) => {
  if (!req.file) {
    throw new BadRequestError('No file uploaded. Expected field name "floorPlan".', 'NO_FILE')
  }
  const userId = currentUserId(req)
  const project = await getOwnedProject(req.params.id, userId)

  // Detection replaces the whole canvas, so never run it over existing work.
  if (hasDrawing(project.canvas)) {
    throw new ConflictError(
      'Project already has a drawing. Import a floor plan into a new project instead.',
      'PROJECT_NOT_EMPTY',
    )
  }
  const running = await prisma.job.count({
    where: {
      projectId: project.id,
      jobType: FLOOR_PLAN_JOB,
      status: { in: ['pending', 'processing'] },
    },
  })
  if (running > 0) {
    throw new ConflictError(
      'This project is already processing a floor plan.',
      'FLOOR_PLAN_IN_PROGRESS',
    )
  }

  // Persist the buffered upload via the storage module (local disk or R2) and
  // keep its reference; the response carries a signed link instead.
  const storageKey = floorPlanKey(userId, req.file.originalname)
  const floorPlanUrl = await putObject({
    key: storageKey,
    body: req.file.buffer,
    contentType: req.file.mimetype,
  })

  const [updatedProject, job] = await prisma.$transaction([
    prisma.project.update({ where: { id: project.id }, data: { floorPlanUrl } }),
    prisma.job.create({
      data: {
        userId,
        projectId: project.id,
        jobType: FLOOR_PLAN_JOB,
        status: 'pending',
        input: { storageKey, filename: req.file.originalname, mimeType: req.file.mimetype },
        metadata: {
          originalFilename: req.file.originalname,
          fileSizeBytes: req.file.size,
          mimeType: req.file.mimetype,
        },
      },
    }),
  ])

  res.status(202).json({
    message: 'Floor plan uploaded, detection started',
    project: await present(updatedProject),
    job,
  })
}

export { createProject, getProject, getProjects, saveProject, deleteProject, uploadFloorPlan }
