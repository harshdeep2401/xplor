// The project's home-v1 document (F9, docs/plans/f9-home-document-design.md):
// read it (stored, or derived from the legacy canvas + active scene while it
// isn't stored yet), save it with an optimistic version, and the rule that keeps
// both in step while the old editors still write the legacy data.
import { Prisma, type Project } from '@prisma/client'
import {
  homeIntegrityProblem,
  homeToCanvasV2,
  homeToSceneV1,
  legacyToHome,
  type HomeV1,
} from '@xplor/home'
import { prisma } from '../config/db'
import { ConflictError, UnprocessableError } from '../errors'
import { formatErrors, normalizeCanvas, validateHomeV1 } from './converter'
import { projectFilePrefix, signUrlsDeep, unsignUrlsDeep } from './storage'

export type View = '2d' | '3d'

export interface LoadedHome {
  home: HomeV1
  version: number
  // True when the document isn't stored yet and was built from the legacy data.
  derived: boolean
  // What couldn't be carried over from the legacy data (empty when stored).
  notes: string[]
}

type ProjectForHome = Pick<
  Project,
  | 'id'
  | 'type'
  | 'canvas'
  | 'canvasWidth'
  | 'canvasHeight'
  | 'scalePixelsPerMeter'
  | 'defaultWallHeightM'
  | 'floorPlanUrl'
  | 'document'
  | 'documentVersion'
>

const grid = (metadata: unknown): { width: number; length: number; height?: number } | null => {
  const g = (metadata as { grid?: Record<string, unknown> } | null)?.grid
  const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)
  const width = num(g?.width)
  const length = num(g?.length)
  if (!width || !length) return null
  const height = num(g?.height)
  return height ? { width, length, height } : { width, length }
}

// The legacy data as a home: canvas (any accepted shape) + the active scene.
export async function deriveHome(
  project: ProjectForHome,
): Promise<{ home: HomeV1; notes: string[] }> {
  const canvas = normalizeCanvas(project.canvas, {
    pixelsPerMetre: project.scalePixelsPerMeter,
    wallHeight: project.defaultWallHeightM,
  })
  const scene = await prisma.scene.findFirst({
    where: { projectId: project.id, isActive: true },
    orderBy: { version: 'desc' },
    select: { sceneData: true, metadata: true },
  })
  // A 3D project's size (metres) is its canvas size until a grid is saved.
  const fallbackGrid =
    project.type === '3d' ? { width: project.canvasWidth, length: project.canvasHeight } : null
  return legacyToHome({
    canvas,
    scene: scene?.sceneData,
    grid: grid(scene?.metadata) ?? fallbackGrid,
  })
}

export async function loadHome(project: ProjectForHome): Promise<LoadedHome> {
  if (project.document !== null && validateHomeV1(project.document)) {
    return { home: project.document, version: project.documentVersion, derived: false, notes: [] }
  }
  const { home, notes } = await deriveHome(project)
  return { home, version: project.documentVersion, derived: true, notes }
}

// Links in the document (uploaded models, textures) are stored as references;
// the client gets short-lived signed links, only for this project's own files.
export const signHome = (home: HomeV1, projectId: string): Promise<HomeV1> =>
  signUrlsDeep(home, (key) => key.startsWith(projectFilePrefix(projectId)))

// Store a document the client sent. `version` is the one it loaded: if someone
// saved since, nothing is written (409). Returns the new version. Until the
// old editors are gone (H5), the legacy canvas and active scene are kept as a
// mirror of the document, so they show the same plan and furniture.
export async function saveHome(projectId: string, raw: HomeV1, version: number): Promise<number> {
  const home = unsignUrlsDeep(raw)
  if (!validateHomeV1(home)) {
    throw new UnprocessableError(
      `The document is not a valid home-v1: ${formatErrors(validateHomeV1.errors)}`,
      'INVALID_DOCUMENT',
    )
  }
  const problem = homeIntegrityProblem(home)
  if (problem) throw new UnprocessableError(problem, 'INVALID_DOCUMENT')

  const saved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.project.updateMany({
      where: { id: projectId, documentVersion: version },
      data: {
        document: home as unknown as Prisma.InputJsonValue,
        documentVersion: { increment: 1 },
        // Mirror for the old 3D editor (until H4): it converts the stored canvas.
        canvas: homeToCanvasV2(home) as unknown as Prisma.InputJsonValue,
      },
    })
    if (count === 0) return false
    // ...and it loads the active scene: keep its furniture where the document has it.
    const active = await tx.scene.findFirst({
      where: { projectId, isActive: true },
      orderBy: { version: 'desc' },
      select: { id: true, version: true },
    })
    if (active) {
      await tx.scene.update({
        where: { id: active.id },
        data: {
          sceneData: homeToSceneV1(home) as unknown as Prisma.InputJsonValue,
          version: active.version + 1,
        },
      })
    }
    return true
  })
  if (!saved) {
    const current = await prisma.project.findUnique({
      where: { id: projectId },
      select: { documentVersion: true },
    })
    throw new ConflictError(
      'The project changed since you loaded it: reload before saving.',
      'DOCUMENT_CONFLICT',
      { currentVersion: current?.documentVersion ?? 0 },
    )
  }
  return version + 1
}

// While the old 2D/3D editors still save the legacy data (canvas, Scene), a
// stored document would go stale. Every legacy write includes this: the stored
// document is dropped (and the version bumped, so a client holding the old one
// gets a 409), and the next read derives it from the fresh legacy data.
// Removed in H5, when nothing writes the legacy data any more.
export const LEGACY_WRITE: Pick<Prisma.ProjectUpdateInput, 'document' | 'documentVersion'> = {
  document: Prisma.DbNull,
  documentVersion: { increment: 1 },
}
