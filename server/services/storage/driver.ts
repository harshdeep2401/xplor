// What a storage backend does. Callers never see a driver: they use the
// functions in ./index.ts, which pick one from STORAGE_DRIVER.
export interface StorageDriver {
  // Store (or overwrite) an object under a key such as "floor-plans/<user>/<file>".
  put(key: string, body: Buffer, contentType?: string): Promise<void>
  // Read an object back. Rejects if it does not exist.
  get(key: string): Promise<Buffer>
  // Delete an object. A no-op if it is already gone.
  delete(key: string): Promise<void>
  // Delete every object whose key starts with `prefix` (a "folder": it must end
  // in "/"). A no-op if there are none.
  deletePrefix(prefix: string): Promise<void>
  // A link that lets whoever holds it read the object until `ttlSeconds` pass.
  // Relative ("/uploads/...") for the local driver, absolute for R2.
  signedUrl(key: string, ttlSeconds: number): Promise<string>
}
