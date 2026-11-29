// Give every project its home-v1 document (F9): its 2D drawing and its latest
// 3D scene become one document (docs/plans/f9-home-document-design.md §4).
//
//   npm run home:migrate -- --db=test            dry run on the TEST database
//   npm run home:migrate -- --db=test --apply    write, on the TEST database
//   npm run home:migrate -- --db=main            dry run on server/.env's database
//   npm run home:migrate -- --db=main --apply    write the real projects: only with the owner's yes
//
// A dry run writes nothing and prints what would happen: how many projects,
// what couldn't be carried over as is (e.g. an old object with no size), and
// any project that can't be migrated, with the reason. Idempotent: projects
// that already have a document are skipped, and a document is only written
// where there still is none. The legacy data (canvas, Scene rows) is kept.
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'

const args = process.argv.slice(2)
const db = args.find((a) => a.startsWith('--db='))?.slice(5)
const apply = args.includes('--apply')
if (db !== 'test' && db !== 'main') {
  console.error('Say which database: --db=test or --db=main (add --apply to write).')
  process.exit(1)
}

const root = path.join(__dirname, '..')
const readEnv = (name: string) => {
  const file = path.join(root, name)
  return fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {}
}
if (db === 'test') {
  const testUrl = process.env.TEST_DATABASE_URL || readEnv('.env.test').DATABASE_URL
  const mainUrl = readEnv('.env').DATABASE_URL
  const endpoint = (url: string) => new URL(url).hostname.split('.')[0].replace(/-pooler$/, '')
  if (!testUrl) {
    console.error('No test database: set TEST_DATABASE_URL or DATABASE_URL in server/.env.test.')
    process.exit(1)
  }
  if (mainUrl && endpoint(mainUrl) === endpoint(testUrl)) {
    console.error('Refusing: the test database is the one in server/.env.')
    process.exit(1)
  }
  // Set before config/env loads server/.env (dotenv never overrides a set variable).
  process.env.DATABASE_URL = testUrl
}

async function main() {
  const { prisma } = await import('../config/db')
  const { migrateHomes } = await import('../services/homeMigration')
  const report = await migrateHomes({ apply })
  await prisma.$disconnect()

  console.log(`${apply ? 'MIGRATED' : 'DRY RUN (nothing written)'} on the ${db} database`)
  console.log(`  projects:          ${report.projects}`)
  console.log(`  already migrated:  ${report.alreadyMigrated}`)
  console.log(`  ${apply ? 'migrated' : 'would migrate'}:     ${report.migrated}`)
  console.log(`  with notes:        ${report.withNotes}`)
  for (const [note, count] of Object.entries(report.notes).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(count).padStart(5)} x ${note}`)
  }
  console.log(`  can't migrate:     ${report.failed.length}`)
  for (const f of report.failed) console.log(`    ${f.id}: ${f.reason}`)
  if (report.failed.length) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
