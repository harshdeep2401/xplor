import type { Prisma } from '@prisma/client'
import type { Request, Response } from 'express'
import { prisma } from '../config/db'
import { BadRequestError, ConflictError, UnprocessableError } from '../errors'
import { currentUserId, getOwnedProject } from '../services/access'
import { buildHome } from '../services/dxf/build'
import { readDxf } from '../services/dxf/read'
import { summarize } from '../services/dxf/summary'
import { homeHasContent, homeProblem, loadHome, signHome } from '../services/home'
import type { IdParams } from '../schemas/common'
import type { ImportDxfBody } from '../schemas/projects'

// POST /api/projects/:id/import-dxf (multipart: `file`, optional `mapping`)
//
// Without `mapping`: reads the drawing and answers with what it holds
// (services/dxf/summary.ts: layers, the role each name suggests, units), so the
// user can choose. Nothing is stored.
// With `mapping` ({ walls, doors, windows, labels, units }): builds the home
// document from those layers and stores it, into an EMPTY project only
// → { document, version, notes }. The DXF file itself is never stored.
export const importDxf = async (req: Request<IdParams, unknown, ImportDxfBody>, res: Response) => {
  if (!req.file) {
    throw new BadRequestError('No file uploaded. Expected field name "file".', 'NO_FILE')
  }
  const project = await getOwnedProject(req.params.id, currentUserId(req))
  const drawing = readDxf(decode(req.file.buffer))
  const summary = summarize(drawing)
  const mapping = req.body.mapping
  if (!mapping) {
    res.status(200).json(summary)
    return
  }

  const known = new Set(summary.layers.map((l) => l.name))
  const unknown = [
    ...mapping.walls,
    ...mapping.doors,
    ...mapping.windows,
    ...mapping.labels,
  ].filter((name) => !known.has(name))
  if (unknown.length > 0) {
    throw new BadRequestError(
      `The drawing has no layer named ${unknown.map((n) => `"${n}"`).join(', ')}.`,
      'UNKNOWN_LAYER',
      { layers: unknown },
    )
  }

  const loaded = await loadHome(project)
  if (homeHasContent(loaded.home)) {
    throw new ConflictError(
      'Project already has a drawing. Import a CAD plan into a new project instead.',
      'PROJECT_NOT_EMPTY',
    )
  }
  const built = buildHome(drawing, mapping, project.defaultWallHeightM)
  const problem = homeProblem(built.home)
  if (problem) throw new UnprocessableError(problem, 'INVALID_DOCUMENT')

  // Only if nobody saved since we looked (the project might have been drawn in meanwhile).
  const { count } = await prisma.project.updateMany({
    where: { id: project.id, documentVersion: loaded.version },
    data: {
      document: built.home as unknown as Prisma.InputJsonValue,
      documentVersion: { increment: 1 },
      canvasWidth: built.board.width,
      canvasHeight: built.board.height,
      // A CAD plan has no image to trace over.
      floorPlanUrl: null,
    },
  })
  if (count === 0) {
    throw new ConflictError(
      'The project changed while the plan was being imported: reload and try again.',
      'DOCUMENT_CONFLICT',
    )
  }
  res.status(200).json({
    document: await signHome(built.home, project.id),
    version: loaded.version + 1,
    notes: built.notes,
  })
}

// DXF text is UTF-8 since AutoCAD 2007 and an ANSI code page before; bytes that
// aren't valid UTF-8 are read as latin1 (close to the usual Windows-1252).
function decode(buffer: Buffer): string {
  const utf8 = buffer.toString('utf8')
  return utf8.includes('�') ? buffer.toString('latin1') : utf8
}
