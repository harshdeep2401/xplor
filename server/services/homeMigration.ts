// Give projects their home-v1 document (F9, docs/plans/f9-home-document-design.md §4):
// each project's 2D drawing and latest 3D scene become one document. Run by
// scripts/migrateHome.ts; dry run unless `apply`. Idempotent: projects that
// already have a document are skipped, and a document is only written where
// there still is none. The legacy data (canvas, Scene rows) is kept.
import { Prisma } from '@prisma/client'
import { homeIntegrityProblem } from '@xplor/home'
import { prisma } from '../config/db'
import { formatErrors, validateHomeV1 } from './converter'
import { deriveHome } from './home'

export interface MigrationReport {
  projects: number
  alreadyMigrated: number
  migrated: number
  withNotes: number
  // Note kinds ("Object … had no size; set to 1 m.") and how often they came up.
  notes: Record<string, number>
  failed: { id: string; reason: string }[]
}

// "Object a3 had no size; set to 1 m." → "Object … had no size; set to 1 m."
const kindOf = (note: string) =>
  note.replace(/\b(Object|Opening|Wall|Label|Light) \S+/g, '$1 …').replace(/renamed \S+/, 'renamed')

export async function migrateHomes({ apply }: { apply: boolean }): Promise<MigrationReport> {
  const report: MigrationReport = {
    projects: 0,
    alreadyMigrated: 0,
    migrated: 0,
    withNotes: 0,
    notes: {},
    failed: [],
  }
  const projects = await prisma.project.findMany({ orderBy: { createdAt: 'asc' } })
  report.projects = projects.length
  for (const project of projects) {
    if (project.document !== null) {
      report.alreadyMigrated++
      continue
    }
    try {
      const { home, notes } = await deriveHome(project)
      if (!validateHomeV1(home)) throw new Error(formatErrors(validateHomeV1.errors))
      const problem = homeIntegrityProblem(home)
      if (problem) throw new Error(problem)
      if (notes.length) report.withNotes++
      for (const note of notes) report.notes[kindOf(note)] = (report.notes[kindOf(note)] ?? 0) + 1
      if (apply) {
        await prisma.project.updateMany({
          where: { id: project.id, document: { equals: Prisma.DbNull } },
          data: {
            document: home as unknown as Prisma.InputJsonValue,
            documentVersion: { increment: 1 },
          },
        })
      }
      report.migrated++
    } catch (error) {
      report.failed.push({
        id: project.id,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return report
}
