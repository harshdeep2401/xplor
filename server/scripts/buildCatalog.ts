// The furniture asset pipeline (P5.2): builds every model listed in
// scripts/catalog-sources.json into a compressed GLB, a thumbnail and a
// catalog entry.
//
//   npm run catalog:build                      every item
//   npm run catalog:build -- --only <slug>     one item (repeatable)
//   npm run catalog:build -- --no-thumbnails   models and report only
//
// Writes to catalog-work/ (not committed):
//   sources/<polyhaven id>/   downloads, cached (checked by md5)
//   out/models/<slug>.glb     normalised, Draco + KTX2 (scripts/pipeline/model.ts)
//   out/previews/<slug>.webp  256 × 256, rendered by three.js in headless
//                             Chrome through the editor's own loader
//                             (client: npm run catalog:thumbnails)
//   out/catalog.json          the entries, in furniture-catalog.json's shape
//   out/report.md             every item against the budget (scripts/pipeline/budget.ts)
//
// Exits 1 when an item fails or is over budget. No database.
import { execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import type { Credit } from '../services/catalog'
import {
  catalogOf,
  itemProblems,
  modelFile,
  previewFile,
  reportMarkdown,
  type BuiltItem,
} from './pipeline/entries'
import { buildModel, createIO, type Size3 } from './pipeline/model'
import { fetchPolyInfo, fetchPolyModel, polyCredit, polySize } from './pipeline/polyhaven'
import { SOURCES_FILE, readSources, type SourceItem } from './pipeline/sources'

const SERVER_ROOT = path.join(__dirname, '..')
const WORK = path.join(SERVER_ROOT, 'catalog-work')
const OUT = path.join(WORK, 'out')

// The Basis encoder prints "Encoding slice <n>" for every UASTC mip level
// through the console.log it binds when it loads: drop those lines.
const log = console.log.bind(console)
console.log = (...parts: unknown[]) => {
  if (parts.length === 1 && /^Encoding slice \d+$/.test(String(parts[0]))) return
  log(...parts)
}

const args = process.argv.slice(2)
const only = args.flatMap((a, i) => (a === '--only' && args[i + 1] ? [args[i + 1]] : []))
const thumbnails = !args.includes('--no-thumbnails')

async function source(
  item: SourceItem,
): Promise<{ file: string; credit: Credit; stated: Size3 | null }> {
  if ('polyhaven' in item.from) {
    const id = item.from.polyhaven
    const info = await fetchPolyInfo(id)
    const file = await fetchPolyModel(id, path.join(WORK, 'sources', id))
    return {
      file,
      credit: item.credit ?? polyCredit(id, info),
      stated: polySize(info),
    }
  }
  // sourcesProblems makes sure a file model has a credit.
  const file = path.resolve(path.dirname(SOURCES_FILE), item.from.file)
  return { file, credit: item.credit!, stated: null }
}

async function main() {
  const sources = readSources()
  const items = only.length ? sources.items.filter((i) => only.includes(i.slug)) : sources.items
  const unknown = only.filter((s) => !sources.items.some((i) => i.slug === s))
  if (unknown.length) throw new Error(`Not in catalog-sources.json: ${unknown.join(', ')}`)

  fs.mkdirSync(path.join(OUT, 'models'), { recursive: true })
  fs.mkdirSync(path.join(OUT, 'previews'), { recursive: true })
  const io = await createIO()
  const built: BuiltItem[] = []
  const failed: string[] = []
  for (const item of items) {
    const started = Date.now()
    try {
      const { file, credit, stated } = await source(item)
      const doc = await io.read(file)
      const model = await buildModel(io, doc, { fix: item.fix, hero: item.hero })
      fs.writeFileSync(path.join(OUT, 'models', modelFile(item.slug)), model.glb)
      built.push({ item, credit, stated, ...model })
      console.log(`${item.slug}: built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
    } catch (err) {
      failed.push(`${item.slug}: ${err instanceof Error ? err.message : String(err)}`)
      console.error(`${item.slug}: FAILED`, err)
    }
  }

  const writeCatalog = (withPreviews: boolean) =>
    fs.writeFileSync(
      path.join(OUT, 'catalog.json'),
      `${JSON.stringify(catalogOf(sources, built, withPreviews), null, 2)}\n`,
    )
  // The thumbnail step reads the sizes from it.
  writeCatalog(false)

  if (thumbnails && built.length) {
    // The client renders and checks them (Playwright, headless Chrome).
    try {
      // A fixed command: nothing from outside goes into it.
      execSync('npm run catalog:thumbnails', {
        cwd: path.join(SERVER_ROOT, '..', 'client'),
        env: {
          ...process.env,
          CATALOG_OUT: OUT,
          CATALOG_SLUGS: built.map((b) => b.item.slug).join(','),
        },
        stdio: 'inherit',
      })
    } catch {
      failed.push('thumbnails: a browser check failed (see above)')
    }
    for (const b of built) {
      const preview = path.join(OUT, 'previews', previewFile(b.item.slug))
      if (fs.existsSync(preview)) b.previewBytes = fs.statSync(preview).size
      else failed.push(`${b.item.slug}: no thumbnail`)
    }
  }

  if (thumbnails) writeCatalog(true)
  const report = reportMarkdown(built)
  fs.writeFileSync(path.join(OUT, 'report.md'), `${report}\n`)
  console.log(`\n${report}`)
  if (failed.length) console.error(`\nFailed:\n- ${failed.join('\n- ')}`)
  if (failed.length || itemProblems(built).length) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
