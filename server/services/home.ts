// The project's home-v1 document (F9, docs/plans/f9-home-document-design.md):
// read it (stored, or derived from the legacy canvas + active scene of a
// project that has none yet: those are read-only since F9), and save it with an
// optimistic version.
import type { Prisma, Project } from '@prisma/client'
import { homeIntegrityProblem, legacyToHome, withDefaultStyle, type HomeV1 } from '@xplor/home'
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

// Imports before 2026-12-04 could store a wall with no length, which the editors
// refuse. Leave such walls (and anything on them) out; the next save drops them.
function withoutEmptyWalls(home: HomeV1): HomeV1 {
  return {
    ...home,
    levels: home.levels.map((level) => {
      const walls = level.walls.filter((w) => w.start.x !== w.end.x || w.start.y !== w.end.y)
      const ids = new Set(walls.map((w) => w.id))
      return { ...level, walls, openings: level.openings.filter((o) => ids.has(o.wallId)) }
    }),
  }
}

export async function loadHome(project: ProjectForHome): Promise<LoadedHome> {
  if (project.document !== null && validateHomeV1(project.document)) {
    const home = withoutEmptyWalls(project.document)
    return { home, version: project.documentVersion, derived: false, notes: [] }
  }
  const { home, notes } = await deriveHome(project)
  // Nothing stored yet: a new project, which starts in the default style (P5.6).
  // (Every project made before F9 was migrated to a stored document.)
  return { home: withDefaultStyle(home), version: project.documentVersion, derived: true, notes }
}

// Links in the document (uploaded models, textures) are stored as references;
// the client gets short-lived signed links, only for this project's own files.
export const signHome = (home: HomeV1, projectId: string): Promise<HomeV1> =>
  signUrlsDeep(home, (key) => key.startsWith(projectFilePrefix(projectId)))

// Why `home` can't be stored (the contract, then the shared rules), or null.
export function homeProblem(home: unknown): string | null {
  if (!validateHomeV1(home)) {
    return `The document is not a valid home-v1: ${formatErrors(validateHomeV1.errors)}`
  }
  return homeIntegrityProblem(home)
}

// Does the home hold anything (a wall, opening, label, item or light)?
export const homeHasContent = (home: HomeV1): boolean =>
  home.levels.some(
    (l) =>
      l.walls.length + l.openings.length + l.labels.length + l.items.length + l.lights.length > 0,
  )

// Store a document the client sent. `version` is the one it loaded: if someone
// saved since, nothing is written (409). Returns the new version.
export async function saveHome(projectId: string, raw: HomeV1, version: number): Promise<number> {
  const home = unsignUrlsDeep(raw)
  const problem = homeProblem(home)
  if (problem) throw new UnprocessableError(problem, 'INVALID_DOCUMENT')

  const { count } = await prisma.project.updateMany({
    where: { id: projectId, documentVersion: version },
    data: {
      document: home as unknown as Prisma.InputJsonValue,
      documentVersion: { increment: 1 },
    },
  })
  if (count === 0) {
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
