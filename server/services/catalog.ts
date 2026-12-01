import { z } from 'zod'
import { STYLES, type Style } from '@xplor/home'
import { prisma } from '../config/db'
import { logger } from '../config/logger'
import type { CatalogItem } from './recommender/types'

// The furniture catalog = the Asset table (seeded by scripts/seedAssets.ts).
// Catalog-specific details live in Asset.metadata, in this shape.

export const ROOM_TYPES = [
  'living',
  'bedroom',
  'kitchen',
  'dining',
  'bathroom',
  'office',
  'hallway',
  'other',
] as const

// Real-world size in metres: x = width, y = height, z = depth (at most 6 m).
const metres = z.number().positive().max(6)
export const dimensionsSchema = z.object({ x: metres, y: metres, z: metres })

// Furniture styles (P5): the Kenney kit is "simple"; "classic" (vintage and
// traditional pieces) added by the user in P5.3. One list for the catalog and
// the home document's `style` (P5.4), kept in @xplor/home.
export { STYLES, type Style }

// The licences catalog models may have (P5, the user's choice): CC0 first,
// CC-BY with credit; nothing that forbids commercial use or redistribution.
// SPDX ids; `credit` = the licence asks to name the author.
export const LICENSES = {
  'CC0-1.0': {
    name: 'CC0 1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    credit: false,
  },
  'CC-BY-4.0': {
    name: 'CC BY 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
    credit: true,
  },
  'CC-BY-3.0': {
    name: 'CC BY 3.0',
    url: 'https://creativecommons.org/licenses/by/3.0/',
    credit: true,
  },
} as const
export type LicenseId = keyof typeof LICENSES
const licenseIds = Object.keys(LICENSES) as [LicenseId, ...LicenseId[]]

// Where a model comes from, as an attribution names it.
export const creditSchema = z.object({
  // The work's own title, if it differs from the item's name.
  title: z.string().min(1).optional(),
  author: z.string().min(1),
  license: z.enum(licenseIds),
  // The page it was downloaded from.
  url: z.url({ protocol: /^https$/ }),
})
export type Credit = z.infer<typeof creditSchema>

export const assetMetadataSchema = z.object({
  dimensions: dimensionsSchema.optional(),
  // Room kinds the item suits (scene-v1 roomType values).
  roomTypes: z.array(z.enum(ROOM_TYPES)).optional(),
  tags: z.array(z.string()).optional(),
  // Where the item normally goes: on the floor, against a wall, on a surface,
  // or hanging from the ceiling. Used when placing suggestions.
  placement: z.enum(['floor', 'wall', 'surface', 'ceiling']).optional(),
  source: z.string().optional(),
  // Rows seeded before P5.1 hold a free-text licence; newer ones a credit.
  license: z.string().optional(),
  credit: creditSchema.optional(),
  styles: z.array(z.enum(STYLES)).optional(),
})
export type AssetMetadata = z.infer<typeof assetMetadataSchema>

// It only changes when the seed script runs, so a short cache saves a query per
// suggestion request.
const TTL_MS = 60_000
let cached: { at: number; items: CatalogItem[] } | null = null

export async function listCatalog(): Promise<CatalogItem[]> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.items
  const rows = await prisma.asset.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] })
  const items = rows.flatMap((a): CatalogItem[] => {
    const parsed = assetMetadataSchema.safeParse(a.metadata ?? {})
    if (!parsed.success) {
      // A hand-edited row shouldn't take the whole catalog down; skip it.
      logger.warn(
        { assetId: a.id, problems: z.prettifyError(parsed.error) },
        'Skipping a broken catalog item',
      )
      return []
    }
    const meta = parsed.data
    const item: CatalogItem = {
      id: a.id,
      name: a.name,
      category: a.category,
      fileUrl: a.fileUrl,
      thumbnailUrl: a.thumbnailUrl,
      dimensions: meta.dimensions ?? null,
      roomTypes: meta.roomTypes ?? [],
      tags: meta.tags ?? [],
      placement: meta.placement ?? 'floor',
      styles: meta.styles ?? [],
      credit: meta.credit ?? null,
    }
    return [item]
  })
  cached = { at: Date.now(), items }
  return items
}

// One line of the attributions page: a work and the catalog items made from it
// (a whole kit is one work, a single model another).
export interface CreditLine extends Credit {
  licenseName: string
  licenseUrl: string
  items: string[]
}

// The catalog's credits, one line per work, sorted by author then title. Items
// seeded without a credit are left out.
export function creditLines(items: CatalogItem[]): CreditLine[] {
  const lines = new Map<string, CreditLine>()
  for (const item of items) {
    const c = item.credit
    if (!c) continue
    const key = JSON.stringify([c.url, c.title ?? '', c.author, c.license])
    let line = lines.get(key)
    if (!line) {
      line = {
        ...c,
        licenseName: LICENSES[c.license].name,
        licenseUrl: LICENSES[c.license].url,
        items: [],
      }
      lines.set(key, line)
    }
    line.items.push(item.name)
  }
  const byText = (a: string, b: string) => a.localeCompare(b, 'en')
  return [...lines.values()]
    .map((l) => ({ ...l, items: [...new Set(l.items)].sort(byText) }))
    .sort((a, b) => byText(a.author, b.author) || byText(a.title ?? '', b.title ?? ''))
}
