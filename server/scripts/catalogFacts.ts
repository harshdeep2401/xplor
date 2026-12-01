// What the furniture catalog holds, for sourcing (P5): which recommender roles
// each room type can fill and with how many items, and what each model costs
// to download and draw (size, triangles, textures). Used by
// scripts/catalogReport.ts. Pure: no files, no database.
import { assetId, type Catalog } from '../services/catalogSeed'
import type { RoomType } from '../services/converter/types'
import { KITS, ROLES, fillsRole } from '../services/recommender/rules'
import type { CatalogItem } from '../services/recommender/types'

// ---------------------------------------------------------------- roles

// A catalog file's items as the recommender sees them (as seeded).
export function catalogItems(catalog: Catalog): CatalogItem[] {
  return catalog.items.map((item) => ({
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
}

export interface RoleCoverage {
  roomType: string
  role: string
  // How much the room wants it (the kit's weight, 0–1).
  weight: number
  // Catalog items that fill the role in this room type (their ids).
  items: string[]
}

// One row per (room type, kit role), in the kits' order.
export function roleCoverage(catalog: CatalogItem[]): RoleCoverage[] {
  return (Object.keys(KITS) as RoomType[]).flatMap((roomType) =>
    KITS[roomType].map((entry) => ({
      roomType,
      role: entry.role,
      weight: entry.weight,
      items: catalog
        .filter((item) => item.dimensions && fillsRole(item, ROLES[entry.role], roomType))
        .map((item) => item.id),
    })),
  )
}

export interface StyleCoverage {
  role: string
  // The role's highest weight in any room's kit.
  weight: number
  // Items that fill the role in some room, per style (an item in two styles
  // counts in both).
  byStyle: Record<string, number>
}

// One row per kit role (highest weight first): how many items of each style
// fill it (P5.3's sourcing measure).
export function styleCoverage(catalog: CatalogItem[], styles: readonly string[]): StyleCoverage[] {
  const coverage = roleCoverage(catalog)
  const rows = new Map<string, StyleCoverage>()
  for (const r of coverage) {
    const row = rows.get(r.role) ?? {
      role: r.role,
      weight: 0,
      byStyle: Object.fromEntries(styles.map((s) => [s, 0])),
    }
    row.weight = Math.max(row.weight, r.weight)
    rows.set(r.role, row)
  }
  for (const row of rows.values()) {
    const filling = new Set(coverage.filter((r) => r.role === row.role).flatMap((r) => r.items))
    for (const item of catalog) {
      if (!filling.has(item.id)) continue
      for (const s of item.styles) if (s in row.byStyle) row.byStyle[s]++
    }
  }
  return [...rows.values()].sort((a, b) => b.weight - a.weight || a.role.localeCompare(b.role))
}

// Items that fill no role in any room (decor the recommender never suggests).
export function itemsWithoutRole(catalog: CatalogItem[]): string[] {
  const used = new Set(roleCoverage(catalog).flatMap((r) => r.items))
  return catalog.filter((item) => !used.has(item.id)).map((item) => item.id)
}

// ---------------------------------------------------------------- models

export interface ModelStats {
  bytes: number
  // Drawn by the default scene (a mesh used by two nodes counts twice).
  triangles: number
  vertices: number
  meshes: number
  primitives: number
  materials: number
  textures: number
  // Embedded image bytes, and the largest image side in pixels (0 if unknown).
  imageBytes: number
  maxTextureSize: number
  // Images not embedded in the GLB (a uri): their size is not counted.
  externalImages: number
  extensions: string[]
}

interface Gltf {
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: { mesh?: number; children?: number[] }[]
  meshes?: {
    primitives: { mode?: number; indices?: number; attributes: Record<string, number> }[]
  }[]
  accessors?: { count: number }[]
  bufferViews?: { byteOffset?: number; byteLength: number }[]
  materials?: unknown[]
  textures?: unknown[]
  images?: { bufferView?: number; uri?: string; mimeType?: string }[]
  extensionsUsed?: string[]
}

const GLB_MAGIC = 0x46546c67 // 'glTF'
const CHUNK_JSON = 0x4e4f534a
const CHUNK_BIN = 0x004e4942

// Split a binary glTF into its JSON and binary chunk. Throws on anything else.
export function readGlb(buf: Buffer): { json: Gltf; bin: Buffer | null } {
  if (buf.length < 20 || buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error('not a GLB file')
  if (buf.readUInt32LE(4) !== 2) throw new Error(`GLB version ${buf.readUInt32LE(4)}, not 2`)
  let json: Gltf | null = null
  let bin: Buffer | null = null
  for (let at = 12; at + 8 <= buf.length;) {
    const length = buf.readUInt32LE(at)
    const type = buf.readUInt32LE(at + 4)
    const data = buf.subarray(at + 8, at + 8 + length)
    if (type === CHUNK_JSON) json = JSON.parse(data.toString('utf8')) as Gltf
    else if (type === CHUNK_BIN) bin = data
    at += 8 + length
  }
  if (!json) throw new Error('GLB has no JSON chunk')
  return { json, bin }
}

// Triangles of one primitive: triangle lists, strips and fans; points and lines draw none.
function primitiveTriangles(count: number, mode = 4): number {
  if (mode === 4) return Math.floor(count / 3)
  if (mode === 5 || mode === 6) return Math.max(0, count - 2)
  return 0
}

// Width / height of a PNG, JPEG or KTX2 image (0 when it can't be read).
export function imageSize(data: Buffer): number {
  // PNG: IHDR right after the 8-byte signature.
  if (data.length >= 24 && data.readUInt32BE(0) === 0x89504e47) {
    return Math.max(data.readUInt32BE(16), data.readUInt32BE(20))
  }
  // KTX2: «KTX 20», pixelWidth / pixelHeight at 20 / 24.
  if (data.length >= 28 && data.subarray(1, 7).toString('latin1') === 'KTX 20') {
    return Math.max(data.readUInt32LE(20), data.readUInt32LE(24))
  }
  // JPEG: walk the markers to a start-of-frame.
  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
    for (let at = 2; at + 9 < data.length;) {
      if (data[at] !== 0xff) return 0
      const marker = data[at + 1]
      const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
      if (isFrame) return Math.max(data.readUInt16BE(at + 5), data.readUInt16BE(at + 7))
      at += 2 + data.readUInt16BE(at + 2)
    }
  }
  return 0
}

export function modelStats(buf: Buffer): ModelStats {
  const { json, bin } = readGlb(buf)
  const accessors = json.accessors ?? []
  const meshes = json.meshes ?? []
  const nodes = json.nodes ?? []
  const stats: ModelStats = {
    bytes: buf.length,
    triangles: 0,
    vertices: 0,
    meshes: meshes.length,
    primitives: meshes.reduce((n, m) => n + m.primitives.length, 0),
    materials: json.materials?.length ?? 0,
    textures: json.textures?.length ?? 0,
    imageBytes: 0,
    maxTextureSize: 0,
    externalImages: 0,
    extensions: [...(json.extensionsUsed ?? [])].sort(),
  }

  // Walk the default scene's node tree; a node seen twice (bad file) counts once.
  const seen = new Set<number>()
  const visit = (index: number) => {
    const node = nodes[index]
    if (!node || seen.has(index)) return
    seen.add(index)
    const mesh = node.mesh === undefined ? undefined : meshes[node.mesh]
    for (const p of mesh?.primitives ?? []) {
      const vertices = accessors[p.attributes.POSITION]?.count ?? 0
      const count = p.indices === undefined ? vertices : (accessors[p.indices]?.count ?? 0)
      stats.triangles += primitiveTriangles(count, p.mode)
      stats.vertices += vertices
    }
    for (const child of node.children ?? []) visit(child)
  }
  const scene = json.scenes?.[json.scene ?? 0]
  for (const root of scene?.nodes ?? []) visit(root)

  for (const image of json.images ?? []) {
    const view = image.bufferView === undefined ? undefined : json.bufferViews?.[image.bufferView]
    if (!view || !bin) {
      stats.externalImages++
      continue
    }
    const data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
    stats.imageBytes += view.byteLength
    stats.maxTextureSize = Math.max(stats.maxTextureSize, imageSize(data))
  }
  return stats
}

// ---------------------------------------------------------------- summary

export interface Spread {
  min: number
  median: number
  p90: number
  max: number
  total: number
}

export function spread(values: number[]): Spread {
  if (!values.length) return { min: 0, median: 0, p90: 0, max: 0, total: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
  return {
    min: sorted[0],
    median: at(0.5),
    p90: at(0.9),
    max: sorted[sorted.length - 1],
    total: sorted.reduce((a, b) => a + b, 0),
  }
}
