// The pure part of `npm run catalog:publish` (scripts/publishCatalog.ts): file
// names on R2 and the catalog file that points at them.
//
// Files are named by their content ("<slug>-<sha256, 12 hex>.glb"), so a
// rebuilt model gets a new name and an old one is never overwritten: saved
// projects keep the link they were given, and browsers may cache a file forever.
import crypto from 'crypto'
import type { Catalog } from '../../services/catalogSeed'

// Folder in the bucket that holds the catalog (models/ and previews/ below it).
export const CATALOG_PREFIX = 'catalog'

export const CONTENT_TYPES: Record<string, string> = {
  glb: 'model/gltf-binary',
  webp: 'image/webp',
}

// Immutable files: cached by browsers and Cloudflare for a year.
export const CACHE_CONTROL = 'public, max-age=31536000, immutable'

export function hashedName(slug: string, ext: string, bytes: Buffer): string {
  const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12)
  return `${slug}-${hash}.${ext}`
}

export const objectKey = (kind: 'models' | 'previews', name: string) =>
  `${CATALOG_PREFIX}/${kind}/${name}`

// The public folder the catalog file names ("https://<host>/catalog").
export function catalogBaseUrl(publicUrl: string): string {
  const url = new URL(publicUrl)
  if (url.protocol !== 'https:') throw new Error('CATALOG_PUBLIC_URL must be an https URL')
  return `${publicUrl.replace(/\/+$/, '')}/${CATALOG_PREFIX}`
}

export interface PublishedNames {
  model: string
  preview?: string
}

// The built catalog (catalog-work/out/catalog.json) with its files renamed to
// their published names and served from baseUrl.
export function remoteCatalog(
  built: Catalog,
  names: Map<string, PublishedNames>,
  baseUrl: string,
): Catalog {
  const items = built.items.map((item) => {
    const n = names.get(item.slug)
    if (!n) throw new Error(`${item.slug}: not published`)
    const { preview: _preview, ...rest } = item
    return { ...rest, model: n.model, ...(n.preview ? { preview: n.preview } : {}) }
  })
  return { source: built.source, baseUrl, credit: built.credit, styles: built.styles, items }
}
