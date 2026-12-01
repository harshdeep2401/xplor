// The furniture asset pipeline (P5.2): builds every model listed in
// scripts/catalog-sources.json into a compressed GLB, a thumbnail and a
// catalog entry.
//
//   npm run catalog:build                      new or changed items only
//   npm run catalog:build -- --only <slug>     (re)build this one (repeatable)
//   npm run catalog:build -- --force           rebuild everything
//   npm run catalog:build -- --no-thumbnails   models and report only
//
// An item is rebuilt when its entry in catalog-sources.json or the pipeline's
// code (pipeline/model.ts, budget numbers) changed; else its last build is kept
// (out/meta/<slug>.json).
//
// Writes to catalog-work/ (not committed):
//   sources/<polyhaven id>/   downloads, cached (checked by md5)
//   out/models/<slug>.glb     normalised, Draco + KTX2 (scripts/pipeline/model.ts)
//   out/previews/<slug>.webp  256 × 256, rendered by three.js in headless
//                             Chrome through the editor's own loader
//                             (client: npm run catalog:thumbnails)
//   out/meta/<slug>.json      what was measured, to keep the build next time
//   out/catalog.json          the entries, in furniture-catalog.json's shape
//   out/report.md             every item against the budget (scripts/pipeline/budget.ts)
//                             and the recommender's roles per style
//
// Sketchfab models are downloaded once with SKETCHFAB_API_TOKEN (server/.env)
// and kept in sources/sketchfab/<uid>/; later builds never call Sketchfab.
//
// Exits 1 when an item fails or is over budget. No database.
import { execSync } from 'child_process'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'
import { STYLES, type Credit } from '../services/catalog'
import { readCatalog } from '../services/catalogSeed'
import { catalogItems, styleCoverage } from './catalogFacts'
import {
  buildKey,
  catalogOf,
  coverageMarkdown,
  implausibleSize,
  itemProblems,
  modelFile,
  previewFile,
  reportMarkdown,
  type BuiltItem,
} from './pipeline/entries'
import { BUDGET, TEXTURE_SIZE } from './pipeline/budget'
import { SIMPLIFY_ERRORS, buildModel, createIO, type Size3 } from './pipeline/model'
import { fetchPolyInfo, fetchPolyModel, polyCredit, polySize } from './pipeline/polyhaven'
import { fetchSketchfabModel } from './pipeline/sketchfab'
import { SOURCES_FILE, readSources, type SourceItem } from './pipeline/sources'

const SERVER_ROOT = path.join(__dirname, '..')
const WORK = path.join(SERVER_ROOT, 'catalog-work')
const OUT = path.join(WORK, 'out')

// Only the Sketchfab token is read from server/.env (nothing else is used).
const SKETCHFAB_TOKEN =
  process.env.SKETCHFAB_API_TOKEN ||
  dotenv.config({ path: path.join(SERVER_ROOT, '.env'), quiet: true }).parsed
    ?.SKETCHFAB_API_TOKEN ||
  undefined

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
const force = args.includes('--force')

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
      // A scale fix means the stated size was wrong too.
      stated:
        item.fix?.scale || item.fix?.height || item.fix?.width || item.ignoreStatedSize
          ? null
          : polySize(info),
    }
  }
  if ('sketchfab' in item.from) {
    const uid = item.from.sketchfab
    const dir = path.join(WORK, 'sources', 'sketchfab', uid)
    const { file, credit } = await fetchSketchfabModel(uid, dir, SKETCHFAB_TOKEN)
    return { file, credit: item.credit ?? credit, stated: null }
  }
  // sourcesProblems makes sure a file model has a credit.
  const file = path.resolve(path.dirname(SOURCES_FILE), item.from.file)
  return { file, credit: item.credit!, stated: null }
}

// What changes a built model: its sources entry, the model step's code and
// the budget numbers it applies (not the report's thresholds).
const pipelineHash = () =>
  crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(__dirname, 'pipeline', 'model.ts'), 'utf8'))
    .update(
      JSON.stringify([BUDGET.maxTriangles, BUDGET.maxTrianglesHero, TEXTURE_SIZE, SIMPLIFY_ERRORS]),
    )
    .digest('hex')

// A built item as kept between runs (out/meta/<slug>.json).
type Kept = Omit<BuiltItem, 'item' | 'previewBytes'> & { key: string }
const metaFile = (slug: string) => path.join(OUT, 'meta', `${slug}.json`)
const modelPath = (slug: string) => path.join(OUT, 'models', modelFile(slug))
const previewPath = (slug: string) => path.join(OUT, 'previews', previewFile(slug))

function readKept(slug: string): Kept | null {
  if (!fs.existsSync(metaFile(slug)) || !fs.existsSync(modelPath(slug))) return null
  return JSON.parse(fs.readFileSync(metaFile(slug), 'utf8')) as Kept
}

async function main() {
  const sources = readSources()
  const unknown = only.filter((s) => !sources.items.some((i) => i.slug === s))
  if (unknown.length) throw new Error(`Not in catalog-sources.json: ${unknown.join(', ')}`)

  for (const dir of ['models', 'previews', 'meta']) {
    fs.mkdirSync(path.join(OUT, dir), { recursive: true })
  }
  const hash = pipelineHash()
  const io = await createIO()
  const built: BuiltItem[] = []
  const rebuilt: string[] = []
  const stale: string[] = []
  const failed: string[] = []
  for (const item of sources.items) {
    const key = buildKey(item, hash)
    const kept = readKept(item.slug)
    const wanted = force || only.includes(item.slug)
    if (kept?.key === key && !wanted) {
      const { key: _key, ...facts } = kept
      built.push({ item, ...facts })
      continue
    }
    if (only.length && !wanted) {
      if (kept) stale.push(item.slug)
      continue
    }
    const started = Date.now()
    try {
      const { file, credit, stated } = await source(item)
      const doc = await io.read(file)
      const model = await buildModel(io, doc, {
        fix: item.fix,
        hero: item.hero,
        textureSize: item.textureSize,
      })
      fs.writeFileSync(modelPath(item.slug), model.glb)
      fs.rmSync(previewPath(item.slug), { force: true })
      const { glb: _glb, ...measured } = model
      const record: Kept = { key, credit, stated, ...measured }
      fs.writeFileSync(metaFile(item.slug), `${JSON.stringify(record, null, 2)}\n`)
      built.push({ item, credit, stated, ...measured })
      rebuilt.push(item.slug)
      console.log(`${item.slug}: built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
    } catch (err) {
      fs.rmSync(metaFile(item.slug), { force: true })
      failed.push(`${item.slug}: ${err instanceof Error ? err.message : String(err)}`)
      console.error(`${item.slug}: FAILED: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  console.log(
    `${rebuilt.length} built, ${built.length - rebuilt.length} unchanged, ${failed.length} failed`,
  )

  // A model of no furniture size (wrong units) stays out of the catalog and the
  // thumbnails until it has a fix; the report lists it.
  const usable = built.filter((b) => !implausibleSize(b.dimensions))
  const writeCatalog = (withPreviews: boolean) =>
    fs.writeFileSync(
      path.join(OUT, 'catalog.json'),
      `${JSON.stringify(catalogOf(sources, usable, withPreviews), null, 2)}\n`,
    )
  // The thumbnail step reads the sizes from it.
  writeCatalog(false)

  if (thumbnails) {
    // New models, and any kept one whose picture is missing.
    const toRender = usable
      .map((b) => b.item.slug)
      .filter((slug) => rebuilt.includes(slug) || !fs.existsSync(previewPath(slug)))
    if (toRender.length) {
      // The client renders and checks them (Playwright, headless Chrome).
      try {
        // A fixed command: nothing from outside goes into it.
        execSync('npm run catalog:thumbnails', {
          cwd: path.join(SERVER_ROOT, '..', 'client'),
          env: { ...process.env, CATALOG_OUT: OUT, CATALOG_SLUGS: toRender.join(',') },
          stdio: 'inherit',
        })
      } catch {
        failed.push('thumbnails: a browser check failed (see above)')
      }
    }
    for (const b of usable) {
      if (fs.existsSync(previewPath(b.item.slug))) {
        b.previewBytes = fs.statSync(previewPath(b.item.slug)).size
      } else {
        // Failed its browser check: build it again next time.
        fs.rmSync(metaFile(b.item.slug), { force: true })
        failed.push(`${b.item.slug}: no thumbnail (browser check failed)`)
      }
    }
    writeCatalog(true)
  }

  // Roles per style: the Kenney kit ("simple") and every built item.
  const covered = [
    ...catalogItems(readCatalog()),
    ...catalogItems(catalogOf(sources, usable, false)),
  ]
  const notes = stale.length ? `\n\nChanged but not rebuilt (--only): ${stale.join(', ')}.` : ''
  const report =
    `${reportMarkdown(built)}${notes}\n\n## Roles per style (Kenney + built)\n\n` +
    coverageMarkdown(styleCoverage(covered, STYLES), STYLES)
  fs.writeFileSync(path.join(OUT, 'report.md'), `${report}\n`)
  console.log(`\n${report}`)
  if (failed.length) console.error(`\nFailed:\n- ${failed.join('\n- ')}`)
  if (failed.length || itemProblems(built).length) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
