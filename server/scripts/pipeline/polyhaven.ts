// Poly Haven models (CC0) for the asset pipeline: what to download, the
// credit, and the size Poly Haven states (to check our measurement against).
// API: https://api.polyhaven.com (public, no key). Downloads are cached on
// disk and checked against the md5 the API gives.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { z } from 'zod'
import type { Credit } from '../../services/catalog'

const API = 'https://api.polyhaven.com'

// Textures at 1K: the per-item budget (≤ 1024 px) needs no more, and the
// download stays small.
export const POLYHAVEN_RESOLUTION = '1k'

const fileEntry = z.object({ url: z.url(), size: z.number(), md5: z.string() })

export const polyInfoSchema = z.object({
  name: z.string(),
  authors: z.record(z.string(), z.string()),
  // Millimetres, Blender axes: x width, y depth, z height.
  dimensions: z.array(z.number()).length(3).optional(),
})
export type PolyInfo = z.infer<typeof polyInfoSchema>

export const polyFilesSchema = z.object({
  gltf: z.record(
    z.string(),
    z.object({
      gltf: fileEntry.extend({ include: z.record(z.string(), fileEntry).optional() }),
    }),
  ),
})
export type PolyFiles = z.infer<typeof polyFilesSchema>

export interface Download {
  // Path relative to the model's folder (the .gltf refers to its files so).
  path: string
  url: string
  size: number
  md5: string
}

// The .gltf of the wanted resolution and every file it includes (the .gltf
// first).
export function gltfDownloads(
  id: string,
  files: PolyFiles,
  res = POLYHAVEN_RESOLUTION,
): Download[] {
  const entry = files.gltf[res]?.gltf
  if (!entry) {
    const have = Object.keys(files.gltf).join(', ') || 'none'
    throw new Error(`Poly Haven "${id}" has no ${res} glTF (has: ${have})`)
  }
  const main = { path: `${id}_${res}.gltf`, url: entry.url, size: entry.size, md5: entry.md5 }
  const included = Object.entries(entry.include ?? {}).map(([p, f]) => {
    // Paths come from the API: keep them inside the model's folder.
    const normal = path.posix.normalize(p)
    if (normal.startsWith('..') || path.posix.isAbsolute(normal)) {
      throw new Error(`Poly Haven "${id}": unsafe file path "${p}"`)
    }
    return { path: normal, url: f.url, size: f.size, md5: f.md5 }
  })
  return [main, ...included]
}

export function polyCredit(id: string, info: PolyInfo): Credit {
  const authors = Object.keys(info.authors)
  return {
    title: info.name,
    author: authors.length ? authors.join(', ') : 'Poly Haven',
    license: 'CC0-1.0',
    url: `https://polyhaven.com/a/${id}`,
  }
}

// Poly Haven's stated size in metres, on our axes (x width, y height, z depth).
export function polySize(info: PolyInfo): { x: number; y: number; z: number } | null {
  const d = info.dimensions
  if (!d) return null
  return { x: d[0] / 1000, y: d[2] / 1000, z: d[1] / 1000 }
}

const md5 = (data: Buffer) => crypto.createHash('md5').update(data).digest('hex')

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url}: ${res.status} ${res.statusText}`)
  return res.json()
}

export async function fetchPolyInfo(id: string): Promise<PolyInfo> {
  return polyInfoSchema.parse(await getJson(`${API}/info/${encodeURIComponent(id)}`))
}

// Download a model's glTF files into `dir` (skipping files already there with
// the right md5). Returns the .gltf's path.
export async function fetchPolyModel(id: string, dir: string): Promise<string> {
  const files = polyFilesSchema.parse(await getJson(`${API}/files/${encodeURIComponent(id)}`))
  const downloads = gltfDownloads(id, files)
  for (const d of downloads) {
    const target = path.join(dir, ...d.path.split('/'))
    if (fs.existsSync(target) && md5(fs.readFileSync(target)) === d.md5) continue
    const res = await fetch(d.url)
    if (!res.ok) throw new Error(`GET ${d.url}: ${res.status} ${res.statusText}`)
    const data = Buffer.from(await res.arrayBuffer())
    if (md5(data) !== d.md5) throw new Error(`${d.url}: md5 does not match the API's`)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, data)
  }
  return path.join(dir, downloads[0].path)
}
