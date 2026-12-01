// Report on the furniture catalog (P5.0): recommender roles covered per room
// type, and what each model costs (download size, triangles, textures).
//
//   npm run catalog:report                  Markdown tables on stdout
//   npm run catalog:report -- --json <file> also every number, as JSON
//
// Reads scripts/furniture-catalog.json and the files in public/furniture.
// No database. The work is in scripts/catalogFacts.ts.
import fs from 'fs'
import path from 'path'
import { CATALOG_FILE, assetId, readCatalog } from '../services/catalogSeed'
import type { CatalogItem } from '../services/recommender/types'
import {
  imageSize,
  itemsWithoutRole,
  modelStats,
  roleCoverage,
  spread,
  type ModelStats,
  type Spread,
} from './catalogFacts'

const FURNITURE_DIR = path.join(path.dirname(CATALOG_FILE), '..', 'public', 'furniture')

const catalog = readCatalog()
const items: CatalogItem[] = catalog.items.map((item) => ({
  id: assetId(catalog, item.slug),
  name: item.name,
  category: item.category,
  fileUrl: item.model,
  thumbnailUrl: item.preview ?? null,
  dimensions: item.dimensions,
  roomTypes: item.roomTypes,
  tags: item.tags ?? [],
  placement: item.placement ?? 'floor',
  styles: item.styles ?? catalog.styles,
  credit: item.credit ?? catalog.credit ?? null,
}))
const slug = (id: string) => id.slice(catalog.source.length + 1)

const models = catalog.items.map((item) => ({
  slug: item.slug,
  ...modelStats(fs.readFileSync(path.join(FURNITURE_DIR, 'models', item.model))),
}))
const previews = catalog.items.flatMap((item) => {
  if (!item.preview) return []
  const data = fs.readFileSync(path.join(FURNITURE_DIR, 'previews', item.preview))
  return [{ slug: item.slug, bytes: data.length, size: imageSize(data) }]
})
const coverage = roleCoverage(items)
const noRole = itemsWithoutRole(items).map(slug)

const kb = (n: number) => `${(n / 1024).toFixed(1)} kB`
const line = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`
const out: string[] = []

out.push(`# Catalog report (${catalog.source}, ${items.length} items)`, '')
const credit = catalog.credit
out.push(
  `Credit: ${credit ? `${credit.title ?? ''} by ${credit.author}, ${credit.license}, ${credit.url}` : 'per item'}. ` +
    `Styles: ${catalog.styles.join(', ')}.`,
  '',
)

out.push('## Roles per room type', '')
out.push(
  line(['room', 'role', 'weight', 'items', 'which']),
  line(['---', '---', '---', '---', '---']),
)
for (const r of coverage) {
  const which = r.items.map(slug)
  const shown =
    which.length > 6
      ? `${which.slice(0, 6).join(', ')}, … (+${which.length - 6})`
      : which.join(', ')
  out.push(line([r.roomType, r.role, r.weight, which.length, shown || '**none**']))
}
const gaps = coverage.filter((r) => !r.items.length)
const thin = coverage.filter((r) => r.items.length === 1)
out.push('')
out.push(
  `Roles: ${coverage.length} (room type × role), ${gaps.length} with no item, ` +
    `${thin.length} with one item only.`,
)
if (gaps.length) out.push(`No item: ${gaps.map((r) => `${r.roomType}/${r.role}`).join(', ')}.`)
out.push(`Items no role suggests (${noRole.length}): ${noRole.join(', ') || 'none'}.`, '')

const spreadRow = (name: string, s: Spread, fmt: (n: number) => string = String) =>
  line([name, fmt(s.min), fmt(s.median), fmt(s.p90), fmt(s.max), fmt(s.total)])
const of = (key: keyof ModelStats) => spread(models.map((m) => m[key] as number))

out.push('## Models', '')
out.push(line(['per model', 'min', 'median', 'p90', 'max', 'total']))
out.push(line(['---', '---', '---', '---', '---', '---']))
out.push(spreadRow('file size', of('bytes'), kb))
out.push(spreadRow('triangles', of('triangles')))
out.push(spreadRow('vertices', of('vertices')))
out.push(spreadRow('primitives (draw calls)', of('primitives')))
out.push(spreadRow('materials', of('materials')))
out.push(spreadRow('textures', of('textures')))
out.push(spreadRow('image bytes', of('imageBytes'), kb))
out.push(spreadRow('largest texture side (px)', of('maxTextureSize')))
out.push(spreadRow('preview file size', spread(previews.map((p) => p.bytes)), kb))
out.push(spreadRow('preview side (px)', spread(previews.map((p) => p.size))))
out.push('')
const extensions = new Map<string, number>()
for (const m of models)
  for (const e of m.extensions) extensions.set(e, (extensions.get(e) ?? 0) + 1)
out.push(
  `Extensions: ${[...extensions].map(([e, n]) => `${e} (${n})`).join(', ') || 'none'}. ` +
    `External images: ${models.reduce((n, m) => n + m.externalImages, 0)}.`,
  '',
)
out.push('Heaviest by triangles:', '')
for (const m of [...models].sort((a, b) => b.triangles - a.triangles).slice(0, 8)) {
  out.push(`- ${m.slug}: ${m.triangles} triangles, ${m.primitives} primitives, ${kb(m.bytes)}`)
}

console.log(out.join('\n'))

const jsonAt = process.argv.indexOf('--json')
if (jsonAt > 0) {
  const file = process.argv[jsonAt + 1]
  if (!file) {
    console.error('--json needs a file name')
    process.exit(1)
  }
  const data = { source: catalog.source, coverage, noRole, models, previews }
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  console.error(`Wrote ${file}`)
}
