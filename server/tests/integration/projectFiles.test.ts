// A project's files (GLB snapshots, imported models and textures) and the
// furniture suggestions and restyles for its home.
import fs from 'fs'
import path from 'path'
import type { HomeV1 } from '@xplor/home'
import { describe, expect, test } from 'vitest'
import { prisma } from '../../config/db'
import { env } from '../../config/env'
import { api, createProject, errorOf, planProject, signUp } from './helpers'

// The first bytes of a real PNG: uploads are checked by content, not just name.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')

// A sofa placed in the living room (plan metres).
function withSofa(home: HomeV1, x = 2.5, y = 2): HomeV1 {
  const level = home.levels[0]
  return {
    ...home,
    levels: [
      {
        ...level,
        items: [
          {
            id: 'sofa-1',
            name: 'Sofa',
            kind: 'model',
            source: '/static/furniture/models/loungeSofa.glb',
            catalogId: 'kenney-loungeSofa',
            baseSize: { x: 2, y: 0.8, z: 0.9 },
            position: { x, y, elevation: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 1, y: 1, z: 1 },
          },
        ],
      },
    ],
  }
}

describe('GLB exports and project files', () => {
  const glb = Buffer.from('glTF-binary-test')

  test('keeps only the newest GLB_KEEP exports, deleting older files', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    expect(
      errorOf(await api().get(`/api/projects/${projectId}/glb`).set(user.auth).expect(404)).code,
    ).toBe('GLB_NOT_FOUND')

    const urls: string[] = []
    for (let i = 0; i < env.GLB_KEEP + 1; i++) {
      const res = await api()
        .post(`/api/projects/${projectId}/glb`)
        .set(user.auth)
        .attach('glb', glb, { filename: 'scene.glb', contentType: 'model/gltf-binary' })
        .expect(201)
      urls.push(res.body.url)
      await new Promise((r) => setTimeout(r, 5)) // distinct timestamps in the file names
    }

    expect(await prisma.vrOutput.count({ where: { projectId } })).toBe(env.GLB_KEEP)
    const bare = (url: string) => url.split('?')[0]
    const onDisk = (url: string) =>
      fs.existsSync(path.join(env.UPLOAD_DIR, bare(url).replace('/uploads/', '')))
    expect(onDisk(urls[0])).toBe(false)
    expect(onDisk(urls.at(-1)!)).toBe(true)

    const latest = await api().get(`/api/projects/${projectId}/glb`).set(user.auth).expect(200)
    expect(bare(latest.body.url)).toBe(bare(urls.at(-1)!))
    await api().get(latest.body.url).expect(200)
    await api().get(bare(latest.body.url)).expect(403)
    // The database keeps the reference, never a link.
    const stored = await prisma.vrOutput.findMany({ where: { projectId } })
    expect(stored.every((r) => !r.outputUrl.includes('?'))).toBe(true)
  })

  test('stores models and textures imported in the 3D view', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/files`)
      .set(user.auth)
      .attach('file', PNG, {
        filename: 'wood grain.png',
        contentType: 'image/png',
      })
      .expect(201)
    expect(res.body.url).toMatch(
      new RegExp(`^/uploads/project-files/${projectId}/\\d+-wood_grain\\.png\\?exp=\\d+&sig=`),
    )
    await api().get(res.body.url).expect(200)
    await api().get(res.body.url.split('?')[0]).expect(403)

    const txt = await api()
      .post(`/api/projects/${projectId}/files`)
      .set(user.auth)
      .attach('file', Buffer.from('x'), { filename: 'notes.txt', contentType: 'text/plain' })
      .expect(400)
    expect(errorOf(txt).code).toBe('INVALID_FILE_TYPE')
    await api().post(`/api/projects/${projectId}/files`).set(user.auth).expect(400)
    await api().post(`/api/projects/${projectId}/glb`).set(user.auth).expect(400)
  })
})

describe('POST /api/projects/:id/suggestions', () => {
  test('suggests furniture per room of the home, each with a spot inside that room', async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home })
      .expect(200)

    expect(res.body.recommender).toBe('rules-v2')
    expect(res.body.rooms.map((r: { type: string }) => r.type).sort()).toEqual([
      'bedroom',
      'living',
    ])
    const living = res.body.rooms.find((r: { type: string }) => r.type === 'living')
    // No style in the home (P5.6): ranked as the default style, modern (files on R2).
    expect(living.suggestions[0]).toMatchObject({
      role: 'sofa',
      item: {
        id: expect.stringMatching(/^xplor-/),
        fileUrl: expect.stringMatching(/^https:\/\/.+\/catalog\/models\/.+\.glb$/),
        dimensions: expect.any(Object),
      },
      placement: { position: expect.any(Object), rotationY: expect.any(Number) },
    })
    expect(living.suggestions[0].item.styles).toContain('modern')
    // P6.2: the room's set comes as one group too, its pieces placed together.
    expect(living.groups[0]).toMatchObject({ id: 'living-set', label: 'Living set' })
    expect(living.groups[0].pieces.map((p: { role: string }) => p.role)).toContain('sofa')
  })

  test('honours roomId and limit, and counts unsaved furniture', async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const all = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home })
      .expect(200)
    const bedroom = all.body.rooms.find((r: { type: string }) => r.type === 'bedroom')
    const res = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home, roomId: bedroom.roomId, limit: 2 })
      .expect(200)
    expect(res.body.rooms).toHaveLength(1)
    expect(res.body.rooms[0].suggestions).toHaveLength(2)

    // A sofa already in the living room (not saved): no sofa suggestion there.
    const withOne = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home: withSofa(home) })
      .expect(200)
    const living = withOne.body.rooms.find((r: { type: string }) => r.type === 'living')
    expect(living.suggestions.map((s: { role: string }) => s.role)).not.toContain('sofa')
  })

  test("a home's style is read (P5.4): its pieces first, the simple kit where it has none", async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home: { ...home, style: 'modern' } })
      .expect(200)
    const living = res.body.rooms.find((r: { type: string }) => r.type === 'living')
    expect(living.suggestions[0]).toMatchObject({ role: 'sofa', item: { id: /^xplor-/ } })
    expect(living.suggestions[0].item.styles).toContain('modern')
    // No modern rug in the catalog (P5.3 gaps): the simple kit's.
    const rug = living.suggestions.find((s: { role: string }) => s.role === 'rug')
    if (rug) expect(rug.item.styles).toEqual(['simple'])
    await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home: { ...home, style: 'baroque' } })
      .expect(400)
  })

  test('validates the body (a home-v1, never the old scene-v1) and the owner', async () => {
    const owner = await signUp()
    const other = await signUp()
    const { projectId, home } = await planProject(owner)
    await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(owner.auth)
      .send({ home, limit: 50 })
      .expect(400)
    const old = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(owner.auth)
      .send({ scene: { version: 'scene-v1', units: 'metre', walls: [] } })
      .expect(400)
    expect(errorOf(old).code).toBe('VALIDATION_FAILED')
    await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(other.auth)
      .send({ home })
      .expect(404)
  })
})

describe('POST /api/projects/:id/restyle', () => {
  test("plans a restyle: the Kenney sofa becomes a modern one; the home's style is set", async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const res = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(user.auth)
      .send({ home: withSofa(home), style: 'modern' })
      .expect(200)
    expect(res.body).toMatchObject({
      swapped: [{ itemId: 'sofa-1', from: 'Sofa', role: 'sofa' }],
      kept: [],
      alreadyInStyle: 0,
    })
    const commands = res.body.command.commands as { type: string; items?: { source: string }[] }[]
    expect(commands.at(-1)).toEqual({ type: 'setStyle', style: 'modern' })
    const added = commands.find((c) => c.type === 'addItems')
    expect(added?.items?.[0].source).toMatch(/^https:\/\/.+\/catalog\/models\/.+\.glb$/)

    // A piece that isn't from the catalog (an imported model) is never touched.
    const odd = withSofa(home)
    odd.levels[0].items[0] = {
      ...odd.levels[0].items[0],
      id: 'thing-1',
      name: 'Thing',
      catalogId: undefined,
      source: '/static/furniture/models/not-in-the-catalog.glb',
    }
    const none = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(user.auth)
      .send({ home: odd, style: 'modern' })
      .expect(200)
    expect(none.body).toEqual({
      command: { type: 'batch', commands: [{ type: 'setStyle', style: 'modern' }] },
      swapped: [],
      kept: [],
      alreadyInStyle: 0,
    })
  })

  test('one room: no style change; a piece already in the style is counted', async () => {
    const user = await signUp()
    const { projectId, home } = await planProject(user)
    const all = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home })
      .expect(200)
    const living = all.body.rooms.find((r: { type: string }) => r.type === 'living')
    const res = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(user.auth)
      .send({ home: withSofa(home), style: 'simple', roomId: living.roomId })
      .expect(200)
    expect(res.body).toEqual({ command: null, swapped: [], kept: [], alreadyInStyle: 1 })
  })

  test('validates the style, the room and the owner', async () => {
    const owner = await signUp()
    const other = await signUp()
    const { projectId, home } = await planProject(owner)
    const bad = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(owner.auth)
      .send({ home, style: 'baroque' })
      .expect(400)
    expect(errorOf(bad).code).toBe('VALIDATION_FAILED')
    const room = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(owner.auth)
      .send({ home, style: 'modern', roomId: 'room-99' })
      .expect(404)
    expect(errorOf(room).code).toBe('ROOM_NOT_FOUND')
    const level = await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(owner.auth)
      .send({ home, style: 'modern', levelId: 'nope' })
      .expect(404)
    expect(errorOf(level).code).toBe('LEVEL_NOT_FOUND')
    await api()
      .post(`/api/projects/${projectId}/restyle`)
      .set(other.auth)
      .send({ home, style: 'modern' })
      .expect(404)
  })
})
