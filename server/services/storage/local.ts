import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import type { RequestHandler } from 'express'
import { ForbiddenError, NotFoundError } from '../../errors'
import type { StorageDriver } from './driver'

// Files on this machine's disk, for development and tests. They are private
// like R2's: a file is served only to a link signed by the API
// ("/uploads/<key>?exp=<unix seconds>&sig=<hmac>") and only until it expires.
export interface LocalDriver extends StorageDriver {
  // Is `sig` the signature this server gives `key` expiring at `exp`?
  verify(key: string, exp: number, sig: string): boolean
  // The file for a key, refusing keys that would escape the storage root.
  pathFor(key: string): string
}

export function createLocalDriver(
  root: string,
  secret: string,
  now: () => number = Date.now,
): LocalDriver {
  const pathFor = (key: string): string => {
    const dest = path.resolve(root, key)
    if (!dest.startsWith(root + path.sep)) throw new Error(`Invalid storage key: ${key}`)
    return dest
  }
  const sign = (key: string, exp: number) =>
    crypto.createHmac('sha256', secret).update(`${key}\n${exp}`).digest('base64url')

  return {
    pathFor,
    async put(key, body) {
      const dest = pathFor(key)
      await fs.promises.mkdir(path.dirname(dest), { recursive: true })
      await fs.promises.writeFile(dest, body)
    },
    get: (key) => fs.promises.readFile(pathFor(key)),
    async delete(key) {
      await fs.promises.rm(pathFor(key), { force: true })
    },
    async deletePrefix(prefix) {
      if (!prefix.endsWith('/')) throw new Error(`Invalid storage prefix: ${prefix}`)
      await fs.promises.rm(pathFor(prefix.slice(0, -1)), { recursive: true, force: true })
    },
    async signedUrl(key, ttlSeconds) {
      const exp = Math.floor(now() / 1000) + ttlSeconds
      const encoded = key.split('/').map(encodeURIComponent).join('/')
      return `/uploads/${encoded}?exp=${exp}&sig=${sign(key, exp)}`
    },
    verify(key, exp, sig) {
      if (!Number.isFinite(exp) || exp * 1000 < now()) return false
      const expected = Buffer.from(sign(key, exp))
      const given = Buffer.from(sig)
      return given.length === expected.length && crypto.timingSafeEqual(given, expected)
    },
  }
}

// Express handler for GET /uploads/<key>?exp=&sig= : the local driver's
// equivalent of R2 checking a presigned link. Nothing is revealed about files
// without a valid signature (a missing file and a forged link look the same).
export function serveLocalUploads(driver: LocalDriver, ttlSeconds: number): RequestHandler {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    let key: string
    try {
      key = decodeURIComponent(req.path.slice(1))
    } catch {
      throw new ForbiddenError('This file link is not valid.', 'INVALID_FILE_LINK')
    }
    const exp = Number(req.query.exp)
    const sig = typeof req.query.sig === 'string' ? req.query.sig : ''
    if (!key || !driver.verify(key, exp, sig)) {
      throw new ForbiddenError('This file link is invalid or has expired.', 'INVALID_FILE_LINK')
    }
    // The link is already signed, so a browser may reuse the file until it expires.
    const left = Math.max(0, Math.min(ttlSeconds, exp - Math.floor(Date.now() / 1000)))
    res.sendFile(
      driver.pathFor(key),
      { dotfiles: 'deny', headers: { 'Cache-Control': `private, max-age=${left}` } },
      (err) => {
        if (err) next(new NotFoundError('File not found.', 'FILE_NOT_FOUND'))
      },
    )
  }
}
