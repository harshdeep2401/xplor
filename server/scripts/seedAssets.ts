// Seed the furniture catalogs (Asset table): scripts/furniture-catalog.json (the
// Kenney kit, files in public/furniture, served at /static/furniture/...) and
// scripts/furniture-catalog-xplor.json (the realistic items, files on R2 at the
// file's baseUrl; written by `npm run catalog:publish`).
//
//   npm run seed:assets            write to the database in DATABASE_URL
//   npm run seed:assets -- --dry   only check the catalogs and the local files
//
// Idempotent: each item is upserted under a stable id ("<source>-<slug>"), and
// rows from the same source that are no longer in its catalog are removed. No
// schema change: catalog details (size, room types, tags) go in Asset.metadata.
// The work is in services/catalogSeed.ts.
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { catalogProblems, readCatalogs, seedCatalog } from '../services/catalogSeed'

async function main() {
  const dry = process.argv.includes('--dry')
  const catalogs = readCatalogs()

  const problems = catalogs.flatMap((c) => catalogProblems(c).map((p) => `${c.source}: ${p}`))
  if (problems.length) {
    console.error(`Catalog has ${problems.length} problem(s):\n  ${problems.join('\n  ')}`)
    process.exit(1)
  }
  for (const c of catalogs) {
    console.log(`Catalog OK: ${c.items.length} items from ${c.source} (${c.baseUrl ?? '/static'}).`)
  }
  if (dry) return

  const prisma = new PrismaClient()
  try {
    for (const catalog of catalogs) {
      const { seeded, removed } = await seedCatalog(prisma, catalog)
      console.log(`${catalog.source}: seeded ${seeded} assets; removed ${removed} no longer in it.`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
