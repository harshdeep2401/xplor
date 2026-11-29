// migrateHomes (scripts/migrateHome.ts) against the test database, on the kinds
// of projects that exist: legacy canvas-v1, a converted 2D plan with 3D
// furniture, a 3D-only room, one that can't migrate, one already migrated.
import type { Prisma } from '@prisma/client'
import { emptyHome, type HomeV1 } from '@xplor/home'
import { describe, expect, test } from 'vitest'
import { prisma } from '../../config/db'
import { migrateHomes } from '../../services/homeMigration'
import { signUp, twoRoomCanvas } from './helpers'

const json = (v: unknown) => v as Prisma.InputJsonValue
const asset = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  source: '/static/furniture/models/chair.glb',
  transform: {
    position: { x: 2, y: 0, z: 2 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  },
  ...extra,
})
const scene = (assets: unknown[]) => ({ version: 'scene-v1', units: 'metre', walls: [], assets })

async function seed() {
  const user = await signUp()
  const userId = (await prisma.user.findFirstOrThrow({ where: { email: user.email } })).id
  const legacy = await prisma.project.create({
    data: {
      userId,
      name: 'Legacy',
      scalePixelsPerMeter: 50,
      canvas: json({
        elements: [
          { id: 'w', type: 'wall', startX: 0, startY: 0, endX: 200, endY: 0, thickness: 10 },
          { id: 'd', type: 'door', x: 100, y: 3, width: 45, height: 80, rotation: 0 },
        ],
      }),
    },
  })
  const furnished = await prisma.project.create({
    data: {
      userId,
      name: 'Furnished',
      canvas: json(twoRoomCanvas()),
      floorPlanUrl: '/uploads/x.png',
    },
  })
  await prisma.scene.create({
    data: {
      projectId: furnished.id,
      version: 1,
      sceneData: json(
        scene([
          asset('sofa', { baseSize: { x: 2, y: 0.8, z: 0.9 } }),
          asset('old'), // saved before sizes were recorded
        ]),
      ),
    },
  })
  const room3d = await prisma.project.create({
    data: { userId, name: 'Room', type: '3d', canvasWidth: 12, canvasHeight: 12 },
  })
  await prisma.scene.create({
    data: {
      projectId: room3d.id,
      version: 1,
      sceneData: json(scene([])),
      metadata: json({ grid: { width: 6, length: 8, height: 3 } }),
    },
  })
  const broken = await prisma.project.create({ data: { userId, name: 'Broken' } })
  await prisma.scene.create({
    data: {
      projectId: broken.id,
      version: 1,
      sceneData: json(
        scene([
          asset('flat', {
            baseSize: { x: 1, y: 1, z: 1 },
            transform: {
              position: { x: 0, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0 },
              scale: { x: 0, y: 1, z: 1 },
            },
          }),
        ]),
      ),
    },
  })
  const done = await prisma.project.create({
    data: {
      userId,
      name: 'Done',
      document: json(emptyHome({ wallHeight: 2.4 })),
      documentVersion: 3,
    },
  })
  return { legacy, furnished, room3d, broken, done }
}

describe('migrateHomes', () => {
  test('a dry run reports and writes nothing', async () => {
    const { furnished } = await seed()
    const report = await migrateHomes({ apply: false })
    expect(report).toMatchObject({ projects: 5, alreadyMigrated: 1, migrated: 3, withNotes: 1 })
    expect(report.notes).toEqual({ 'Object … had no size; set to 1 m.': 1 })
    expect(report.failed).toHaveLength(1)
    expect(report.failed[0].reason).toMatch(/scale\/x must be > 0/)
    const after = await prisma.project.findUniqueOrThrow({ where: { id: furnished.id } })
    expect(after.document).toBeNull()
  })

  test('applied: each project gets its document once; a second run changes nothing', async () => {
    const { legacy, furnished, room3d, broken, done } = await seed()
    await migrateHomes({ apply: true })
    const doc = async (id: string) => {
      const p = await prisma.project.findUniqueOrThrow({ where: { id } })
      return { home: p.document as unknown as HomeV1 | null, version: p.documentVersion }
    }

    const l = (await doc(legacy.id)).home!.levels[0]
    expect(l.walls[0]).toMatchObject({ end: { x: 4, y: 0 }, thickness: 0.2 })
    expect(l.openings).toHaveLength(1) // the free door snapped onto the wall

    const f = await doc(furnished.id)
    expect(f.version).toBe(1)
    expect(f.home!.levels[0].items.map((i) => i.id)).toEqual(['sofa', 'old'])
    expect(f.home!.trace).toEqual({ pixelsPerMetre: 100, offset: { x: 0, y: 0 } })

    const r = (await doc(room3d.id)).home!.levels[0]
    expect([r.area, r.wallHeight]).toEqual([{ width: 6, length: 8 }, 3])

    expect((await doc(broken.id)).home).toBeNull()
    expect(await doc(done.id)).toEqual({ home: emptyHome({ wallHeight: 2.4 }), version: 3 })

    const again = await migrateHomes({ apply: true })
    expect(again).toMatchObject({ alreadyMigrated: 4, migrated: 0 })
    expect((await doc(furnished.id)).version).toBe(1)
  })
})
