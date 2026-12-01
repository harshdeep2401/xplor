// The pipeline's pure outputs (P5.2): the catalog entry of a built model,
// the check of our measured size against the one the source states, and the
// report table.
import crypto from 'crypto'
import type { Credit } from '../../services/catalog'
import { catalogSchema, type Catalog } from '../../services/catalogSeed'
import type { ModelStats, StyleCoverage } from '../catalogFacts'
import { BUDGET, budgetProblems } from './budget'
import type { Size3, TextureReport } from './model'
import type { SourceItem, Sources } from './sources'

// Measured and stated sizes may differ by this much (Poly Haven rounds, and
// its box can include an empty or a light).
const SIZE_TOLERANCE_M = 0.01
const SIZE_TOLERANCE_SHARE = 0.02

const near = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(SIZE_TOLERANCE_M, b * SIZE_TOLERANCE_SHARE)
const m = (n: number) => `${n.toFixed(3)} m`

// Where our measurement and the source's stated size disagree; empty when
// they match (or the source states none). The footprint is compared either
// way round: which side is the front is turnedFootprint's question.
export function sizeMismatch(measured: Size3, stated: Size3 | null): string[] {
  if (!stated) return []
  const problems: string[] = []
  if (!near(measured.y, stated.y)) {
    problems.push(`height: measured ${m(measured.y)}, source says ${m(stated.y)}`)
  }
  const straight = near(measured.x, stated.x) && near(measured.z, stated.z)
  const turned = near(measured.x, stated.z) && near(measured.z, stated.x)
  if (!straight && !turned) {
    problems.push(
      `footprint: measured ${m(measured.x)} × ${m(measured.z)}, ` +
        `source says ${m(stated.x)} × ${m(stated.z)}`,
    )
  }
  return problems
}

// Is the model's width along z where the source states it along x (its front
// likely faces the side)? Square footprints can't tell.
export function turnedFootprint(measured: Size3, stated: Size3 | null): boolean {
  if (!stated || near(stated.x, stated.z)) return false
  return (
    near(measured.x, stated.z) &&
    near(measured.z, stated.x) &&
    !(near(measured.x, stated.x) && near(measured.z, stated.z))
  )
}

// Furniture is between these sizes (largest side); outside them the model is
// most likely in the wrong units (a Sketchfab file in centimetres, say).
export const PLAUSIBLE_SIDE_M = { min: 0.05, max: 3.5 } as const

export function implausibleSize(measured: Size3): string | null {
  const side = Math.max(measured.x, measured.y, measured.z)
  if (side >= PLAUSIBLE_SIDE_M.min && side <= PLAUSIBLE_SIDE_M.max) return null
  return `largest side ${side.toFixed(3)} m is not furniture-sized: check the units (fix.scale)`
}

export interface BuiltItem {
  item: SourceItem
  credit: Credit
  dimensions: Size3
  stated: Size3 | null
  stats: ModelStats
  trianglesIn: number
  textures: TextureReport[]
  // The thumbnail's bytes, once rendered.
  previewBytes?: number
}

// Markdown: per role (highest weight first), how many items of each style
// fill it; a role with no item in a style is marked.
export function coverageMarkdown(rows: StyleCoverage[], styles: readonly string[]): string {
  const out = [
    `| role | weight | ${styles.join(' | ')} |`,
    `| --- | --- | ${styles.map(() => '---').join(' | ')} |`,
  ]
  for (const r of rows) {
    const cells = styles.map((s) => (r.byStyle[s] ? String(r.byStyle[s]) : '**0**'))
    out.push(`| ${r.role} | ${r.weight} | ${cells.join(' | ')} |`)
  }
  return out.join('\n')
}

// What a built model depends on: its sources entry and the pipeline's code.
export function buildKey(item: SourceItem, pipelineHash: string): string {
  return crypto.createHash('sha256').update(JSON.stringify(item)).update(pipelineHash).digest('hex')
}

export const modelFile = (slug: string) => `${slug}.glb`
export const previewFile = (slug: string) => `${slug}.webp`

// The built models as a catalog file (the shape of furniture-catalog.json),
// checked with its schema.
export function catalogOf(sources: Sources, built: BuiltItem[], withPreviews: boolean): Catalog {
  const styles = [...new Set(built.flatMap((b) => b.item.styles))].sort()
  return catalogSchema.parse({
    source: sources.source,
    styles: styles.length ? styles : ['simple'],
    items: built.map(({ item, credit, dimensions }) => ({
      slug: item.slug,
      name: item.name,
      category: item.category,
      model: modelFile(item.slug),
      ...(withPreviews ? { preview: previewFile(item.slug) } : {}),
      dimensions,
      roomTypes: item.roomTypes,
      tags: item.tags,
      placement: item.placement ?? 'floor',
      credit,
      styles: item.styles,
    })),
  })
}

const kb = (n: number) => `${(n / 1024).toFixed(0)} kB`

export function median(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// Markdown: one row per item against the budget, then the problems.
export function reportMarkdown(built: BuiltItem[]): string {
  const out: string[] = []
  const row = (cells: (string | number)[]) => out.push(`| ${cells.join(' | ')} |`)
  row(['item', 'size (m)', 'file', 'triangles', 'draw calls', 'materials', 'textures', 'preview'])
  row(['---', '---', '---', '---', '---', '---', '---', '---'])
  for (const b of built) {
    const d = b.dimensions
    const tris =
      b.trianglesIn === b.stats.triangles
        ? `${b.stats.triangles}`
        : `${b.stats.triangles} (from ${b.trianglesIn})`
    const tex = b.textures.length
      ? b.textures
          .map((t) => `${t.kind} ${t.to.width} ${t.to.bytes > 0 ? kb(t.to.bytes) : ''}`)
          .join(', ')
      : 'none'
    row([
      b.item.slug,
      `${d.x.toFixed(2)} × ${d.y.toFixed(2)} × ${d.z.toFixed(2)}`,
      kb(b.stats.bytes),
      tris,
      b.stats.primitives,
      b.stats.materials,
      tex,
      b.previewBytes === undefined ? '—' : kb(b.previewBytes),
    ])
  }
  out.push('')
  const bytes = built.map((b) => b.stats.bytes)
  out.push(
    `Total ${kb(bytes.reduce((a, n) => a + n, 0))}, median ${kb(median(bytes))} ` +
      `(budget: ≤ ${kb(BUDGET.maxBytes)} each, median ≤ ${kb(BUDGET.medianBytes)}).`,
  )
  const problems = itemProblems(built)
  out.push('', problems.length ? `Problems:\n- ${problems.join('\n- ')}` : 'Every item fits.')
  return out.join('\n')
}

// Over budget, a size that disagrees with the source, or a median too large.
export function itemProblems(built: BuiltItem[]): string[] {
  const problems = built.flatMap((b) => [
    ...budgetProblems(b.stats, b.item.hero).map((p) => `${b.item.slug}: ${p}`),
    ...sizeMismatch(b.dimensions, b.stated).map((p) => `${b.item.slug}: size ${p}`),
    ...[implausibleSize(b.dimensions)].flatMap((p) => (p ? [`${b.item.slug}: ${p}`] : [])),
    // A hand turn says someone looked at it.
    ...(turnedFootprint(b.dimensions, b.stated) && b.item.fix?.rotateY === undefined
      ? [
          `${b.item.slug}: turned 90° from the source's size: check its front in the ` +
            'thumbnail and set fix.rotateY',
        ]
      : []),
  ])
  const m = median(built.map((b) => b.stats.bytes))
  if (built.length && m > BUDGET.medianBytes) {
    problems.push(`median file ${kb(m)} > ${kb(BUDGET.medianBytes)}`)
  }
  return problems
}
