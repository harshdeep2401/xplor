import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, expect, test } from 'vitest'
import type { StorageDriver } from './driver'
import { createLocalDriver } from './local'
import { createR2Driver } from './r2'

// What every driver must do, run against each one that can run here: the local
// driver always, R2 only when a test bucket is configured (R2_TEST_* variables;
// a throwaway bucket or one with a lifecycle rule on the "contract-test/" prefix).
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-contract-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const r2 = process.env
const r2Config =
  r2.R2_TEST_ENDPOINT_URL && r2.R2_TEST_ACCESS_KEY_ID && r2.R2_TEST_SECRET_ACCESS_KEY
    ? {
        endpoint: r2.R2_TEST_ENDPOINT_URL,
        accessKeyId: r2.R2_TEST_ACCESS_KEY_ID,
        secretAccessKey: r2.R2_TEST_SECRET_ACCESS_KEY,
        bucket: r2.R2_TEST_BUCKET_NAME ?? '',
      }
    : null

const drivers: [string, (() => StorageDriver) | null][] = [
  ['local', () => createLocalDriver(root, 'contract-secret')],
  ['r2 (test bucket)', r2Config?.bucket ? () => createR2Driver(r2Config) : null],
]

for (const [name, make] of drivers) {
  describe.skipIf(!make)(`storage driver: ${name}`, () => {
    const driver = (): StorageDriver => (make as () => StorageDriver)()
    const key = `contract-test/${Date.now()}/file.txt`

    test('put, get and delete round-trip; deleting twice is fine', async () => {
      const d = driver()
      await d.put(key, Buffer.from('hello'), 'text/plain')
      expect((await d.get(key)).toString()).toBe('hello')
      await d.delete(key)
      await expect(d.get(key)).rejects.toThrow()
      await expect(d.delete(key)).resolves.toBeUndefined()
    })

    test('signed links are unique per key and carry an expiry', async () => {
      const d = driver()
      const a = await d.signedUrl('contract-test/a.txt', 60)
      const b = await d.signedUrl('contract-test/b.txt', 60)
      expect(a).not.toBe(b)
      expect(a).toMatch(/(exp=|X-Amz-Expires=)/)
    })
  })
}
