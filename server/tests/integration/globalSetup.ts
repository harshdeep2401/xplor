// Runs once before all integration tests (in the main process, so it gets the
// test settings from the project config rather than process.env).
import fs from 'fs'
import { PrismaClient } from '@prisma/client'
import type { TestProject } from 'vitest/node'
import { seedCatalogsIfNeeded } from '../../services/catalogSeed'

export default async function setup(project: TestProject) {
  const { DATABASE_URL, UPLOAD_DIR } = project.config.env as Record<string, string>
  const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL })
  try {
    // Suggestions and the asset list need the real furniture catalogs (Kenney
    // and the realistic items). Seeded only when out of step (~200 round trips).
    await seedCatalogsIfNeeded(prisma)
  } finally {
    await prisma.$disconnect()
  }

  return () => {
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true })
  }
}
