import { expect, test } from 'vitest'
import { createR2Driver } from './r2'

const config = {
  endpoint: 'https://acct.r2.cloudflarestorage.com',
  accessKeyId: 'AKIATEST',
  secretAccessKey: 'secret',
  bucket: 'xplor-test',
}

// Presigning is computed locally, so it needs no network or real credentials.
test('signed links point at the bucket and carry an expiry and a signature', async () => {
  const url = new URL(await createR2Driver(config).signedUrl('glb/p1/123.glb', 900))
  expect(url.origin).toBe(config.endpoint)
  expect(url.pathname).toBe('/xplor-test/glb/p1/123.glb')
  expect(url.searchParams.get('X-Amz-Expires')).toBe('900')
  expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
})

test('put, get and delete send the right commands to the bucket', async () => {
  const sent: { name: string; input: Record<string, unknown> }[] = []
  const fake = {
    send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ name: command.constructor.name, input: command.input })
      return command.constructor.name === 'GetObjectCommand'
        ? { Body: { transformToByteArray: async () => new Uint8Array([104, 105]) } }
        : {}
    },
  }
  const driver = createR2Driver(config, fake as never)

  await driver.put('a/b.png', Buffer.from('x'), 'image/png')
  expect((await driver.get('a/b.png')).toString()).toBe('hi')
  await driver.delete('a/b.png')

  expect(sent.map((s) => s.name)).toEqual([
    'PutObjectCommand',
    'GetObjectCommand',
    'DeleteObjectCommand',
  ])
  expect(sent[0].input).toMatchObject({
    Bucket: 'xplor-test',
    Key: 'a/b.png',
    ContentType: 'image/png',
  })
})

test('an object with no body is an error', async () => {
  const driver = createR2Driver(config, { send: async () => ({}) } as never)
  await expect(driver.get('a/b.png')).rejects.toThrow('Empty storage object')
})

test('deletePrefix lists every page under the prefix and deletes what it finds', async () => {
  const sent: { name: string; input: Record<string, unknown> }[] = []
  const pages = [
    {
      Contents: [{ Key: 'glb/p1/1.glb' }, { Key: 'glb/p1/2.glb' }],
      IsTruncated: true,
      NextContinuationToken: 't2',
    },
    { Contents: [{ Key: 'glb/p1/3.glb' }], IsTruncated: false },
  ]
  const fake = {
    send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ name: command.constructor.name, input: command.input })
      return command.constructor.name === 'ListObjectsV2Command' ? pages.shift() : {}
    },
  }
  const driver = createR2Driver(config, fake as never)

  await driver.deletePrefix('glb/p1/')
  expect(sent.map((s) => s.name)).toEqual([
    'ListObjectsV2Command',
    'DeleteObjectsCommand',
    'ListObjectsV2Command',
    'DeleteObjectsCommand',
  ])
  expect(sent[0].input).toMatchObject({ Prefix: 'glb/p1/' })
  expect(sent[2].input).toMatchObject({ ContinuationToken: 't2' })
  expect(sent[1].input).toMatchObject({
    Delete: { Objects: [{ Key: 'glb/p1/1.glb' }, { Key: 'glb/p1/2.glb' }] },
  })
  // A prefix must be a folder: "glb/p1" would also match "glb/p10/...".
  await expect(driver.deletePrefix('glb/p1')).rejects.toThrow()
})
