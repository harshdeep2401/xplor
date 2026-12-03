// Loading and seeding the furniture catalog (scripts/furniture-catalog.json →
// the Asset table). Used by scripts/seedAssets.ts and by the integration tests,
// which need the real catalog in the test database.
import fs from 'fs'
import path from 'path'
import { isDeepStrictEqual } from 'util'
import type { PrismaClient, Prisma } from '@prisma/client'
import { z } from 'zod'
import {
  STYLES,
  assetMetadataSchema,
  creditSchema,
  dimensionsSchema,
  type AssetMetadata,
} from './catalog'

export const catalogItemSchema = z.object({
  slug: z.string().regex(/^[A-Za-z0-9-]+$/, 'slug must be letters, digits and dashes'),
  name: z.string().min(1),
  category: z.string().min(1),
  // File names inside public/furniture/models and public/furniture/previews.
  model: z.string().min(1),
  preview: z.string().min(1).optional(),
  dimensions: dimensionsSchema,
  roomTypes: assetMetadataSchema.shape.roomTypes.unwrap(),
  tags: z.array(z.string()).optional(),
  placement: assetMetadataSchema.shape.placement,
  // Override the file's credit / styles for this item.
  credit: creditSchema.optional(),
  styles: z.array(z.enum(STYLES)).min(1).optional(),
})

export const catalogSchema = z.object({
  // Asset ids are "<source>-<slug>"; seeding owns every row of its source.
  source: z.string().regex(/^[a-z0-9-]+$/),
  // Where the files are served from: a public https folder holding models/ and
  // previews/ (the realistic catalog on R2, written by `npm run catalog:publish`).
  // Without it the files ship with the server in public/furniture (/static).
  baseUrl: z
    .url({ protocol: /^https$/ })
    .refine((u) => !u.endsWith('/'), 'baseUrl must not end with /')
    .optional(),
  // Defaults for every item (a kit from one author, in one style).
  credit: creditSchema.optional(),
  styles: z.array(z.enum(STYLES)).min(1),
  items: z.array(catalogItemSchema),
})
export type Catalog = z.infer<typeof catalogSchema>

// services/ → server root.
const SERVER_ROOT = path.join(__dirname, '..')
// The Kenney kit (style "simple"; files in the repo, the offline / test fallback).
export const CATALOG_FILE = path.join(SERVER_ROOT, 'scripts', 'furniture-catalog.json')
// The realistic items (P5.3), files on R2 (catalog:publish writes this file).
export const REMOTE_CATALOG_FILE = path.join(SERVER_ROOT, 'scripts', 'furniture-catalog-xplor.json')
// Every catalog that is seeded, in order.
export const CATALOG_FILES = [CATALOG_FILE, REMOTE_CATALOG_FILE]
const FURNITURE_DIR = path.join(SERVER_ROOT, 'public', 'furniture')

// Read and check the catalog file. Throws with every schema problem listed.
export function readCatalog(file = CATALOG_FILE): Catalog {
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  const parsed = catalogSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`${path.basename(file)} is invalid:\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

export const readCatalogs = (files = CATALOG_FILES): Catalog[] => files.map((f) => readCatalog(f))

// Checks the schema can't express: unique slugs, a credit for every item, and
// that the files exist (local files only: catalog:publish checks remote ones).
export function catalogProblems(catalog: Catalog): string[] {
  const problems: string[] = []
  const slugs = new Set<string>()
  for (const item of catalog.items) {
    const where = `"${item.slug}"`
    if (slugs.has(item.slug)) problems.push(`${where}: duplicate slug`)
    if (!item.credit && !catalog.credit) problems.push(`${where}: no credit (author, licence, url)`)
    slugs.add(item.slug)
    if (catalog.baseUrl) continue
    if (!fs.existsSync(path.join(FURNITURE_DIR, 'models', item.model))) {
      problems.push(`${where}: missing model file models/${item.model}`)
    }
    if (item.preview && !fs.existsSync(path.join(FURNITURE_DIR, 'previews', item.preview))) {
      problems.push(`${where}: missing preview previews/${item.preview}`)
    }
  }
  return problems
}

export const assetId = (catalog: Catalog, slug: string) => `${catalog.source}-${slug}`

export interface AssetRow {
  id: string
  name: string
  category: string
  fileUrl: string
  thumbnailUrl: string | null
  metadata: AssetMetadata
}

// The Asset rows a catalog seeds (the item's credit and styles, else the file's).
export function assetRows(catalog: Catalog): AssetRow[] {
  const base = catalog.baseUrl ?? '/static/furniture'
  return catalog.items.map((item) => {
    const metadata: AssetMetadata = {
      dimensions: item.dimensions,
      roomTypes: item.roomTypes,
      tags: item.tags ?? [],
      placement: item.placement ?? 'floor',
      source: catalog.source,
      styles: item.styles ?? catalog.styles,
    }
    const credit = item.credit ?? catalog.credit
    if (credit) metadata.credit = credit
    return {
      id: assetId(catalog, item.slug),
      name: item.name,
      category: item.category,
      fileUrl: `${base}/models/${item.model}`,
      thumbnailUrl: item.preview ? `${base}/previews/${item.preview}` : null,
      metadata,
    }
  })
}

// Upsert every item under its stable id ("<source>-<slug>") and remove rows of
// the same source that are no longer in the catalog. Idempotent.
export async function seedCatalog(
  prisma: PrismaClient,
  catalog: Catalog,
): Promise<{ seeded: number; removed: number }> {
  const ids: string[] = []
  for (const { id, metadata, ...rest } of assetRows(catalog)) {
    ids.push(id)
    const data = { ...rest, metadata: metadata as unknown as Prisma.InputJsonValue }
    await prisma.asset.upsert({ where: { id }, create: { id, ...data }, update: data })
  }
  const removed = await prisma.asset.deleteMany({
    where: { id: { startsWith: `${catalog.source}-`, notIn: ids } },
  })
  return { seeded: ids.length, removed: removed.count }
}

// The test setups: seed each catalog only when it is out of step. Returns the
// sources that were seeded.
export async function seedCatalogsIfNeeded(
  prisma: PrismaClient,
  catalogs: Catalog[] = readCatalogs(),
): Promise<string[]> {
  const seeded: string[] = []
  for (const catalog of catalogs) {
    if (await catalogInStep(prisma, catalog)) continue
    await seedCatalog(prisma, catalog)
    seeded.push(catalog.source)
  }
  return seeded
}

// Does the database already hold exactly this catalog (rows, names, files and
// metadata)? The test setups seed only when it doesn't (~120 round trips).
export async function catalogInStep(prisma: PrismaClient, catalog: Catalog): Promise<boolean> {
  const rows = await prisma.asset.findMany({
    where: { id: { startsWith: `${catalog.source}-` } },
    select: {
      id: true,
      name: true,
      category: true,
      fileUrl: true,
      thumbnailUrl: true,
      metadata: true,
    },
  })
  const stored = new Map(rows.map((r) => [r.id, r]))
  const wanted = assetRows(catalog)
  // Deep equality: the database's JSON keeps its own key order.
  return (
    rows.length === wanted.length && wanted.every((w) => isDeepStrictEqual(stored.get(w.id), w))
  )
}
