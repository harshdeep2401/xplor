import fs from 'fs'
import path from 'path'
import { afterAll, expect, test } from 'vitest'
import {
  STORAGE_ROOT,
  deleteObject,
  floorPlanKey,
  getObject,
  glbKey,
  keyFromRef,
  objectRef,
  projectFileKey,
  putObject,
  signUrl,
  signUrlsDeep,
  unsignUrlsDeep,
} from '.'

// UPLOAD_DIR points at a temporary folder in tests (vitest.config.mts).
afterAll(() => fs.rmSync(STORAGE_ROOT, { recursive: true, force: true }))

test('stores under UPLOAD_DIR, returns a reference, reads back and deletes', async () => {
  expect(STORAGE_ROOT).toBe(process.env.UPLOAD_DIR)
  const ref = await putObject({ key: 'a/b/c.txt', body: Buffer.from('hi') })
  expect(ref).toBe('/uploads/a/b/c.txt')
  expect(fs.readFileSync(path.join(STORAGE_ROOT, 'a/b/c.txt'), 'utf8')).toBe('hi')
  expect((await getObject('a/b/c.txt')).toString()).toBe('hi')

  await deleteObject('a/b/c.txt')
  expect(fs.existsSync(path.join(STORAGE_ROOT, 'a/b/c.txt'))).toBe(false)
  await expect(deleteObject('a/b/c.txt')).resolves.toBeUndefined()
})

test('keys are namespaced, timestamped and safe to use as paths', () => {
  expect(floorPlanKey('u1', '../../my plan (1).png')).toMatch(
    /^floor-plans\/u1\/\d+-\.\._\.\._my_plan__1_\.png$/,
  )
  expect(glbKey('p1')).toMatch(/^glb\/p1\/\d+\.glb$/)
  expect(projectFileKey('p1', 'wood grain.jpg')).toMatch(/^project-files\/p1\/\d+-wood_grain\.jpg$/)
})

test('keys can never escape the storage folder', async () => {
  await expect(putObject({ key: '../outside.txt', body: Buffer.from('x') })).rejects.toThrow(
    'Invalid storage key',
  )
  await expect(deleteObject('a/../../outside.txt')).rejects.toThrow('Invalid storage key')
})

test('references and links both lead back to the key; other URLs do not', () => {
  expect(keyFromRef('/uploads/a/b.png')).toBe('a/b.png')
  expect(keyFromRef('/uploads/a/b%20c.png?exp=1&sig=x')).toBe('a/b c.png')
  expect(keyFromRef('https://cdn.example/x.glb')).toBeNull()
  expect(keyFromRef('/static/furniture/chair.glb')).toBeNull()
  expect(keyFromRef('/uploads/%E0%A4%A')).toBeNull()
  expect(objectRef('a/b.png')).toBe('/uploads/a/b.png')
})

test('signing turns a reference into a link, only where allowed', async () => {
  const signed = await signUrl('/uploads/project-files/p1/t.png')
  expect(signed).toMatch(/^\/uploads\/project-files\/p1\/t\.png\?exp=\d+&sig=[\w-]+$/)
  expect(keyFromRef(signed)).toBe('project-files/p1/t.png')

  const own = (key: string) => key.startsWith('project-files/p1/')
  expect(await signUrl('/uploads/project-files/p2/t.png', own)).toBe(
    '/uploads/project-files/p2/t.png',
  )
  expect(await signUrl('https://cdn.example/x.png', own)).toBe('https://cdn.example/x.png')
})

test('signing and unsigning walk a whole scene and round-trip', async () => {
  const scene = {
    name: 'x',
    n: 3,
    flag: true,
    nothing: null,
    assets: [{ material: { textureUrl: '/uploads/project-files/p1/t.png' } }, 'plain'],
  }
  const signed = await signUrlsDeep(scene)
  expect(signed.assets[0]).toMatchObject({
    material: { textureUrl: expect.stringMatching(/\?exp=\d+&sig=/) },
  })
  expect(signed.assets[1]).toBe('plain')
  expect(unsignUrlsDeep(signed)).toEqual(scene)
})
