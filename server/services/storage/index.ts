import crypto from 'crypto'
import { env } from '../../config/env'
import type { StorageDriver } from './driver'
import { createLocalDriver, serveLocalUploads } from './local'

export { floorPlanKey, glbKey, projectFileKey, projectFilePrefix } from './keys'
export type { StorageDriver } from './driver'

// The only module that touches uploaded files. STORAGE_DRIVER picks where they
// live (local disk for development and tests, a private R2 bucket in
// production); callers never know which.
//
// Files are private. What the database (and a saved scene) holds is a stable
// *reference*, "/uploads/<key>", which opens nothing by itself. When the API
// sends one to the client it swaps it for a short-lived signed link
// (`signUrl`); when the client sends one back it is turned into the reference
// again (`unsignUrlsDeep`). The furniture catalog is not uploaded content: it
// ships with the app, is public, and lives under /static.

export const STORAGE_ROOT = env.UPLOAD_DIR

const REF_PREFIX = '/uploads/'

// Local links are signed with a key derived from JWT_SECRET (never the secret itself).
const localDriver = createLocalDriver(
  STORAGE_ROOT,
  crypto.createHmac('sha256', env.JWT_SECRET).update('xplor storage links v1').digest('hex'),
)

let r2Driver: Promise<StorageDriver> | undefined
function driver(): Promise<StorageDriver> {
  if (env.STORAGE_DRIVER === 'local') return Promise.resolve(localDriver)
  // Loaded only when used, so development and tests don't pay for the SDK.
  r2Driver ??= import('./r2').then(({ createR2Driver }) =>
    createR2Driver({
      endpoint: env.R2_ENDPOINT_URL ?? '',
      accessKeyId: env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? '',
      bucket: env.R2_BUCKET_NAME ?? '',
    }),
  )
  return r2Driver
}

// The handler for /uploads on the local driver (app.ts); R2 serves its own links.
export const localUploadsHandler = serveLocalUploads(localDriver, env.SIGNED_URL_TTL_S)

export const objectRef = (key: string): string => `${REF_PREFIX}${key}`

export interface PutObjectArgs {
  // Path under the storage root, e.g. "floor-plans/<userId>/<file>"
  key: string
  body: Buffer
  contentType?: string
}

// Store an object and return its reference (not a link anyone can open).
export async function putObject({ key, body, contentType }: PutObjectArgs): Promise<string> {
  await (await driver()).put(key, body, contentType)
  return objectRef(key)
}

// Read a stored object back (the job worker reads uploaded images this way).
export async function getObject(key: string): Promise<Buffer> {
  return (await driver()).get(key)
}

// Delete a stored object. A no-op if it is already gone.
export async function deleteObject(key: string): Promise<void> {
  await (await driver()).delete(key)
}

// Delete every object under a "folder" key prefix such as "glb/<projectId>/".
export async function deletePrefix(prefix: string): Promise<void> {
  await (await driver()).deletePrefix(prefix)
}

// The storage key a reference or a link to our storage points at, or null for
// anything else (external URLs, /static files). Accepts the stable reference,
// a signed local link and a presigned R2 link.
export function keyFromRef(url: string): string | null {
  const r2Prefix = env.R2_ENDPOINT_URL
    ? `${env.R2_ENDPOINT_URL.replace(/\/+$/, '')}/${env.R2_BUCKET_NAME}/`
    : null
  const rest = url.startsWith(REF_PREFIX)
    ? url.slice(REF_PREFIX.length)
    : r2Prefix && url.startsWith(r2Prefix)
      ? url.slice(r2Prefix.length)
      : null
  if (rest === null) return null
  try {
    return decodeURIComponent(rest.split(/[?#]/)[0]) || null
  } catch {
    return null
  }
}

// Which keys a caller may be handed a link to. Signing is where access is
// decided: a stored reference to someone else's file must never become a link.
export type KeyFilter = (key: string) => boolean

// A short-lived link for a reference. Anything that is not one of ours, or not
// allowed by `allow`, is returned unchanged (and so opens nothing).
export async function signUrl(url: string, allow?: KeyFilter): Promise<string> {
  const key = keyFromRef(url)
  if (key === null || (allow && !allow(key))) return url
  return (await driver()).signedUrl(key, env.SIGNED_URL_TTL_S)
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype

// signUrl for every string inside a JSON value (a scene).
export async function signUrlsDeep<T>(value: T, allow?: KeyFilter): Promise<T> {
  const walk = async (v: unknown): Promise<unknown> => {
    if (typeof v === 'string') return signUrl(v, allow)
    if (Array.isArray(v)) return Promise.all(v.map(walk))
    if (isPlainObject(v)) {
      const entries = await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await walk(x)]))
      return Object.fromEntries(entries)
    }
    return v
  }
  return (await walk(value)) as T
}

// The reverse, for what the client sends back: signed links become references,
// so no signature or expiry is ever stored.
export function unsignUrlsDeep<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      const key = keyFromRef(v)
      return key === null ? v : objectRef(key)
    }
    if (Array.isArray(v)) return v.map(walk)
    if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    return v
  }
  return walk(value) as T
}
