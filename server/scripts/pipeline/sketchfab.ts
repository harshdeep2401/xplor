// Sketchfab models for the asset pipeline (P5.3): CC0 and CC-BY only. The
// user's rule (2026-12-01): Sketchfab is a source, never a dependency. A model
// is downloaded once (its GLB archive, with the account's API token) and kept
// with its credit in catalog-work/sources/sketchfab/<uid>/ (model.glb +
// source.json); after that, builds read only those files and never call
// Sketchfab. What the app serves is the built model, in our own storage.
//
// API: https://docs.sketchfab.com/data-api/v3/ (model info is public; the
// download needs `Authorization: Token <SKETCHFAB_API_TOKEN>`).
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { z } from 'zod'
import { creditSchema, type Credit, type LicenseId } from '../../services/catalog'

const API = 'https://api.sketchfab.com/v3'

export const sketchfabInfoSchema = z.object({
  uid: z.string(),
  name: z.string(),
  isDownloadable: z.boolean(),
  viewerUrl: z.url(),
  faceCount: z.number().optional(),
  user: z.object({ username: z.string(), displayName: z.string().optional() }),
  license: z.object({ slug: z.string(), url: z.string().optional() }).nullable(),
})
export type SketchfabInfo = z.infer<typeof sketchfabInfoSchema>

const downloadSchema = z.object({
  glb: z.object({ url: z.url(), size: z.number().optional() }).optional(),
})

// What we keep next to the downloaded GLB: enough to credit and rebuild it
// without Sketchfab.
export const sketchfabRecordSchema = z.object({
  uid: z.string(),
  credit: creditSchema,
  faceCount: z.number().optional(),
  downloadedAt: z.string(),
  bytes: z.number(),
  sha256: z.string(),
})
export type SketchfabRecord = z.infer<typeof sketchfabRecordSchema>

// The licence as our SPDX id, or null when it isn't one we allow (the
// user's rule: nothing that forbids commercial use or redistribution).
export function sketchfabLicense(license: SketchfabInfo['license']): LicenseId | null {
  if (!license) return null
  if (license.slug === 'cc0') return 'CC0-1.0'
  if (license.slug === 'by') return license.url?.includes('/by/3.0') ? 'CC-BY-3.0' : 'CC-BY-4.0'
  return null
}

export function sketchfabCredit(info: SketchfabInfo): Credit {
  const license = sketchfabLicense(info.license)
  if (!license) {
    throw new Error(
      `Sketchfab "${info.uid}" (${info.name}) is licensed "${info.license?.slug ?? 'none'}": ` +
        'only CC0 and CC-BY are allowed',
    )
  }
  return {
    title: info.name,
    author: info.user.displayName || info.user.username,
    license,
    url: info.viewerUrl,
  }
}

const sha256 = (data: Buffer) => crypto.createHash('sha256').update(data).digest('hex')

// The cached model, if it is there and intact.
export function cachedSketchfab(dir: string): { file: string; record: SketchfabRecord } | null {
  const file = path.join(dir, 'model.glb')
  const recordFile = path.join(dir, 'source.json')
  if (!fs.existsSync(file) || !fs.existsSync(recordFile)) return null
  const record = sketchfabRecordSchema.parse(JSON.parse(fs.readFileSync(recordFile, 'utf8')))
  if (sha256(fs.readFileSync(file)) !== record.sha256) {
    throw new Error(`${file} does not match its source.json (sha256): delete the folder to refetch`)
  }
  return { file, record }
}

async function getJson(url: string, token?: string): Promise<unknown> {
  const res = await fetch(url, token ? { headers: { Authorization: `Token ${token}` } } : {})
  // Never echo the URL's query or the token: just the endpoint and status.
  if (!res.ok)
    throw new Error(`Sketchfab ${new URL(url).pathname}: ${res.status} ${res.statusText}`)
  return res.json()
}

// The model's GLB in `dir`: from the cache, else downloaded once (needs the
// token). Returns the file and its credit.
export async function fetchSketchfabModel(
  uid: string,
  dir: string,
  token: string | undefined,
): Promise<{ file: string; credit: Credit }> {
  const cached = cachedSketchfab(dir)
  if (cached) return { file: cached.file, credit: cached.record.credit }

  const info = sketchfabInfoSchema.parse(await getJson(`${API}/models/${encodeURIComponent(uid)}`))
  const credit = sketchfabCredit(info)
  if (!info.isDownloadable) throw new Error(`Sketchfab "${uid}" (${info.name}) is not downloadable`)
  if (!token) {
    throw new Error(
      `Sketchfab "${uid}" is not downloaded yet: set SKETCHFAB_API_TOKEN in server/.env ` +
        '(Sketchfab → Settings → Password & API) and run again',
    )
  }
  const links = downloadSchema.parse(
    await getJson(`${API}/models/${encodeURIComponent(uid)}/download`, token),
  )
  if (!links.glb) throw new Error(`Sketchfab "${uid}" (${info.name}) has no GLB download`)
  // A signed storage link: no token sent with it.
  const res = await fetch(links.glb.url)
  if (!res.ok) throw new Error(`Sketchfab "${uid}": GLB download failed (${res.status})`)
  const data = Buffer.from(await res.arrayBuffer())
  if (links.glb.size !== undefined && data.length !== links.glb.size) {
    throw new Error(`Sketchfab "${uid}": got ${data.length} bytes, expected ${links.glb.size}`)
  }

  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'model.glb')
  fs.writeFileSync(file, data)
  const record: SketchfabRecord = {
    uid,
    credit,
    faceCount: info.faceCount,
    downloadedAt: new Date().toISOString(),
    bytes: data.length,
    sha256: sha256(data),
  }
  fs.writeFileSync(path.join(dir, 'source.json'), `${JSON.stringify(record, null, 2)}\n`)
  return { file, credit }
}
