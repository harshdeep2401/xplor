import { describeLevel, type HomeV1 } from '@xplor/home'
import { describe, expect, test } from 'vitest'
import { toDxf, twoRoomFlat } from '../../services/dxf/testing'
import { api, createProject, signUp, twoRoomHome, type TestUser } from './helpers'

const flat = Buffer.from(toDxf(twoRoomFlat()))
const mapping = {
  walls: ['A-WALL'],
  doors: ['A-DOOR'],
  windows: ['A-GLAZ'],
  labels: ['A-TEXT'],
  units: 'mm',
}

const post = (user: TestUser, id: string, file: Buffer, name = 'plan.dxf', map?: unknown) => {
  const req = api()
    .post(`/api/projects/${id}/import-dxf`)
    .set(user.auth)
    .attach('file', file, { filename: name, contentType: 'application/octet-stream' })
  return map === undefined
    ? req
    : req.field('mapping', typeof map === 'string' ? map : JSON.stringify(map))
}

describe('POST /api/projects/:id/import-dxf', () => {
  test('without a layer choice: lists the layers and units, stores nothing', async () => {
    const user = await signUp()
    const id = await createProject(user)
    const res = await post(user, id, flat).expect(200)
    expect(res.body.units).toEqual({ header: 'mm', guess: 'mm' })
    expect(res.body.size).toEqual({ width: 8000, height: 5000 })
    expect(
      res.body.layers.map((l: { name: string; guess: string | null }) => [l.name, l.guess]),
    ).toEqual([
      ['A-DOOR', 'doors'],
      ['A-FURN', null],
      ['A-GLAZ', 'windows'],
      ['A-TEXT', 'labels'],
      ['A-WALL', 'walls'],
    ])
    const doc = (await api().get(`/api/projects/${id}/document`).set(user.auth).expect(200)).body
    expect(doc.document.levels[0].walls).toEqual([])
  })

  test('with a layer choice: stores the plan as the home document', async () => {
    const user = await signUp()
    const id = await createProject(user)
    const res = await post(user, id, flat, 'flat.dxf', mapping).expect(200)
    expect(res.body.version).toBe(1)
    expect(res.body.notes).toEqual(['12 short unpaired lines (wall ends) were left out.'])

    const doc = (await api().get(`/api/projects/${id}/document`).set(user.auth).expect(200)).body
    expect(doc).toMatchObject({ version: 1, derived: false })
    expect((doc.document as HomeV1).style).toBe('modern') // the default style (P5.6)
    const level = (doc.document as HomeV1).levels[0]
    const rooms = describeLevel(level).rooms.map((r) => r.name)
    expect(rooms).toEqual(['Bed room', 'Living Room'])
    expect(level.openings.map((o) => o.type)).toEqual(['window', 'door'])
    const project = (await api().get(`/api/projects/${id}`).set(user.auth).expect(200)).body.project
    expect(project).toMatchObject({ canvasWidth: 1000, canvasHeight: 700, floorPlanUrl: null })
  })

  test('never over an existing drawing (409), nor into someone else’s project (404)', async () => {
    const user = await signUp()
    const id = await createProject(user)
    await api()
      .put(`/api/projects/${id}/document`)
      .set(user.auth)
      .send({ document: twoRoomHome(), version: 0 })
      .expect(200)
    const busy = await post(user, id, flat, 'p.dxf', mapping).expect(409)
    expect(busy.body.code).toBe('PROJECT_NOT_EMPTY')

    const other = await signUp()
    await post(other, id, flat).expect(404)
    await api().post(`/api/projects/${id}/import-dxf`).attach('file', flat, 'p.dxf').expect(401)
  })

  test('refuses what isn’t an ASCII DXF', async () => {
    const user = await signUp()
    const id = await createProject(user)
    const none = await api().post(`/api/projects/${id}/import-dxf`).set(user.auth).expect(400)
    expect(none.body.code).toBe('NO_FILE')
    const type = await post(user, id, flat, 'plan.dwg').expect(400)
    expect(type.body.code).toBe('INVALID_FILE_TYPE')
    const content = await post(user, id, Buffer.from('<html>hello</html>')).expect(400)
    expect(content.body.code).toBe('INVALID_FILE_CONTENT')
    const binary = await post(user, id, Buffer.from('AutoCAD Binary DXF\r\n\x1a\0rest')).expect(422)
    expect(binary.body).toMatchObject({ code: 'DXF_BINARY' })
    expect(binary.body.message).toMatch(/ASCII/)
  })

  test('checks the layer choice', async () => {
    const user = await signUp()
    const id = await createProject(user)
    const json = await post(user, id, flat, 'p.dxf', '{not json').expect(400)
    expect(json.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'The layer choice could not be read.',
    })
    const noWalls = await post(user, id, flat, 'p.dxf', { ...mapping, walls: [] }).expect(400)
    expect(noWalls.body.message).toBe('Choose at least one layer the walls are drawn on.')
    const units = await post(user, id, flat, 'p.dxf', { ...mapping, units: 'yards' }).expect(400)
    expect(units.body.message).toBe('Units must be one of mm, cm, m, in or ft.')
    const unknown = await post(user, id, flat, 'p.dxf', { ...mapping, doors: ['DOORS'] }).expect(
      400,
    )
    expect(unknown.body).toMatchObject({ code: 'UNKNOWN_LAYER', details: { layers: ['DOORS'] } })
    const empty = await post(user, id, flat, 'p.dxf', { ...mapping, walls: ['A-TEXT'] }).expect(422)
    expect(empty.body.code).toBe('DXF_NO_WALLS')
  })
})
