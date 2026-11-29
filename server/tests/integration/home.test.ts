// The home-v1 document endpoints (F9): GET/PUT /api/projects/:id/document and
// PUT /:id/view, and how they stay in step with the legacy canvas/scene saves.
import { emptyHome, type HomeV1, type Item } from '@xplor/home'
import { describe, expect, test } from 'vitest'
import { prisma } from '../../config/db'
import { signUrl } from '../../services/storage'
import {
  api,
  convertedProject,
  createProject,
  errorOf,
  signUp,
  twoRoomCanvas,
  type TestUser,
} from './helpers'

const getDocument = (user: TestUser, projectId: string) =>
  api().get(`/api/projects/${projectId}/document`).set(user.auth).expect(200)

const chair = (id: string, source = '/static/furniture/models/chair.glb'): Item => ({
  id,
  name: 'Chair',
  kind: 'model',
  source,
  baseSize: { x: 0.5, y: 0.9, z: 0.5 },
  position: { x: 2, y: 2, elevation: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})

const withItems = (home: HomeV1, items: Item[]): HomeV1 => ({
  ...home,
  levels: [{ ...home.levels[0], items }],
})

describe('GET /api/projects/:id/document', () => {
  test('a new 2D project: an empty home, derived, version 0, opens in 2D', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const res = await getDocument(user, projectId)
    expect(res.body).toMatchObject({ version: 0, lastView: '2d', derived: true, notes: [] })
    expect(res.body.document).toMatchObject({ version: 'home-v1' })
    expect(res.body.document.levels[0]).toMatchObject({ walls: [], items: [], wallHeight: 2.7 })
  })

  test('a new 3D project opens in 3D, its room size is the editing area', async () => {
    const user = await signUp()
    const projectId = await createProject(user, {
      name: 'Room',
      type: '3d',
      canvasWidth: 6,
      canvasHeight: 8,
    })
    const res = await getDocument(user, projectId)
    expect(res.body.lastView).toBe('3d')
    expect(res.body.document.levels[0].area).toEqual({ width: 6, length: 8 })
  })

  test('a project with a 2D plan and 3D furniture: one document, in metres', async () => {
    const user = await signUp()
    const { projectId, scene, version } = await convertedProject(user)
    const sofa = {
      id: 'sofa-1',
      name: 'Sofa',
      kind: 'model',
      source: '/static/furniture/models/loungeSofa.glb',
      baseSize: { x: 2, y: 0.8, z: 0.9 },
      transform: {
        position: { x: 2.5, y: 0, z: 2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    }
    await api()
      .put(`/api/projects/${projectId}/scene`)
      .set(user.auth)
      .send({ sceneData: { ...scene, assets: [sofa] }, baseVersion: version })
      .expect(200)

    const { body } = await getDocument(user, projectId)
    const level = body.document.levels[0]
    expect(body.derived).toBe(true)
    expect(level.wallHeight).toBe(2.8)
    expect(level.walls).toHaveLength(7)
    expect(level.walls[0]).toEqual({
      id: 'n1',
      start: { x: 0, y: 0 },
      end: { x: 5, y: 0 },
      thickness: 0.1,
    })
    expect(level.openings).toEqual([
      { id: 'd1', type: 'door', wallId: 'mid', offset: 0.75, width: 0.9, height: 2.1 },
    ])
    expect(level.items[0]).toMatchObject({ id: 'sofa-1', position: { x: 2.5, y: 2, elevation: 0 } })
  })

  test("someone else's project is not found", async () => {
    const owner = await signUp()
    const other = await signUp()
    const projectId = await createProject(owner)
    const res = await api().get(`/api/projects/${projectId}/document`).set(other.auth).expect(404)
    expect(errorOf(res).code).toBe('PROJECT_NOT_FOUND')
  })
})

describe('PUT /api/projects/:id/document', () => {
  test('saves with the loaded version, bumps it, and refuses a stale save', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const home = withItems(emptyHome({ wallHeight: 2.5 }), [chair('c1')])

    const saved = await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: home, version: 0 })
      .expect(200)
    expect(saved.body).toEqual({ version: 1 })

    const { body } = await getDocument(user, projectId)
    expect(body).toMatchObject({ version: 1, derived: false })
    expect(body.document).toEqual(home)

    const stale = await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: home, version: 0 })
      .expect(409)
    expect(stale.body).toMatchObject({ code: 'DOCUMENT_CONFLICT', details: { currentVersion: 1 } })
  })

  test('a document that is not a home-v1 is refused (400), one that breaks a rule too (422)', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const bad = await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: { version: 'home-v1', levels: [] }, version: 0 })
      .expect(400)
    expect(errorOf(bad).code).toBe('VALIDATION_FAILED')

    const twice = withItems(emptyHome({ wallHeight: 2.7 }), [chair('same'), chair('same')])
    const res = await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: twice, version: 0 })
      .expect(422)
    expect(errorOf(res)).toEqual({
      code: 'INVALID_DOCUMENT',
      message: 'The id same is used twice.',
    })
  })

  test('file links are stored as references and signed again on load, for own files only', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    const mine = `/uploads/project-files/${projectId}/1-lamp.glb`
    const theirs = '/uploads/project-files/some-other-project/1-secret.glb'
    const home = withItems(emptyHome({ wallHeight: 2.7 }), [
      { ...chair('a', await signUrl(mine)), position: { x: 0, y: 0, elevation: 0 } },
      chair('b', theirs),
    ])
    await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: home, version: 0 })
      .expect(200)

    const stored = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
    const storedItems = (stored.document as unknown as HomeV1).levels[0].items
    expect(storedItems.map((i) => i.source)).toEqual([mine, theirs])

    const { body } = await getDocument(user, projectId)
    expect(body.document.levels[0].items[0].source).toMatch(/\?exp=\d+&sig=/)
    expect(body.document.levels[0].items[1].source).toBe(theirs) // never signed
  })

  test('while the old editors save the legacy data, a stored document is dropped', async () => {
    // Until H5 the old 2D/3D editors write canvas/Scene; the document must not go stale.
    const user = await signUp()
    const projectId = await createProject(user)
    await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: emptyHome({ wallHeight: 2.7 }), version: 0 })
      .expect(200)

    await api()
      .put(`/api/projects/${projectId}`)
      .set(user.auth)
      .send({ canvas: twoRoomCanvas() })
      .expect(200)

    const { body } = await getDocument(user, projectId)
    expect(body).toMatchObject({ derived: true, version: 2 })
    expect(body.document.levels[0].walls).toHaveLength(7)
    // A client still holding version 1 can't overwrite the newer plan.
    await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: emptyHome({ wallHeight: 2.7 }), version: 1 })
      .expect(409)
  })
})

describe('the legacy mirror (until the old 3D editor is gone)', () => {
  test('a document save shows in the old canvas and scene; an old 3D save comes back', async () => {
    const user = await signUp()
    const { projectId } = await convertedProject(user)
    const loaded = (await getDocument(user, projectId)).body
    const home = withItems(loaded.document as HomeV1, [
      { ...chair('c1'), position: { x: 1, y: 1, elevation: 0 } },
    ])
    const saved = await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: home, version: loaded.version })
      .expect(200)

    // The old 3D editor reads the active scene: the chair is there, where the document has it.
    const scene = (await api().get(`/api/projects/${projectId}/scene`).set(user.auth).expect(200))
      .body.scene
    expect(scene.sceneData.assets).toEqual([
      expect.objectContaining({
        id: 'c1',
        transform: expect.objectContaining({ position: { x: 1, y: 0, z: 1 } }),
      }),
    ])
    expect(scene.sceneData.walls).toHaveLength(7)
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
    expect((project.canvas as { walls: unknown[] }).walls).toHaveLength(7)

    // The old 3D editor moves the chair and saves its scene: the document follows.
    const moved = {
      ...scene.sceneData,
      assets: [
        {
          ...scene.sceneData.assets[0],
          transform: { ...scene.sceneData.assets[0].transform, position: { x: 2, y: 0, z: 1 } },
        },
      ],
    }
    await api()
      .put(`/api/projects/${projectId}/scene`)
      .set(user.auth)
      .send({ sceneData: moved, baseVersion: scene.version })
      .expect(200)
    const after = (await getDocument(user, projectId)).body
    expect(after.version).toBeGreaterThan(saved.body.version)
    expect(after.document.levels[0].items[0].position).toEqual({ x: 2, y: 1, elevation: 0 })
    expect(after.document.levels[0].walls).toEqual(home.levels[0].walls)
  })
})

describe('PUT /api/projects/:id/view, and the project responses', () => {
  test('remembers the view; project responses carry lastView but not the document', async () => {
    const user = await signUp()
    const projectId = await createProject(user)
    await api()
      .put(`/api/projects/${projectId}/document`)
      .set(user.auth)
      .send({ document: emptyHome({ wallHeight: 2.7 }), version: 0 })
      .expect(200)
    const res = await api()
      .put(`/api/projects/${projectId}/view`)
      .set(user.auth)
      .send({ view: '3d' })
      .expect(200)
    expect(res.body).toEqual({ lastView: '3d' })
    await api()
      .put(`/api/projects/${projectId}/view`)
      .set(user.auth)
      .send({ view: 'vr' })
      .expect(400)

    const one = await api().get(`/api/projects/${projectId}`).set(user.auth).expect(200)
    expect(one.body.project).toMatchObject({ lastView: '3d', documentVersion: 1 })
    expect(one.body.project).not.toHaveProperty('document')
    const list = await api().get('/api/projects').set(user.auth).expect(200)
    expect(list.body.projects[0]).not.toHaveProperty('document')
  })
})

describe('POST /api/projects/:id/suggestions with the home document', () => {
  test('suggests furniture per room from the home; scene and home together are refused', async () => {
    const user = await signUp()
    const { projectId } = await convertedProject(user)
    const { body } = await getDocument(user, projectId)

    const res = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home: body.document })
      .expect(200)
    expect(res.body.rooms.map((r: { type: string }) => r.type).sort()).toEqual([
      'bedroom',
      'living',
    ])

    const both = await api()
      .post(`/api/projects/${projectId}/suggestions`)
      .set(user.auth)
      .send({ home: body.document, scene: { version: 'scene-v1', units: 'metre', walls: [] } })
      .expect(400)
    expect(errorOf(both).code).toBe('VALIDATION_FAILED')
  })
})
