import { expect, test } from 'vitest'
import { DEFAULT_AMBIENT, SUN, homeToSceneV1, itemMaterialId } from './scene'
import { home, room4x3, sofa } from './fixtures/home'

test('homeToSceneV1: a level as scene-v1 (plan y = world z, level elevation added)', () => {
  const doc = {
    ...home({
      elevation: 3,
      walls: [{ ...room4x3()[0], curvature: 0.2, height: 2.4 }, ...room4x3().slice(1)],
      items: [
        sofa('s', 2, 1.5, { color: '#123456', catalogId: 'c' }),
        sofa('t', 9, 9, { name: '' }),
      ],
      lights: [
        {
          id: 'g',
          type: 'spot' as const,
          position: { x: 1, y: 1, elevation: 2 },
          target: { x: 1, y: 2, elevation: 0 },
          color: '#ffffff',
          intensity: 1,
        },
        {
          id: 'p',
          type: 'point' as const,
          position: { x: 0, y: 0, elevation: 2 },
          color: '#ffffff',
          intensity: 1,
        },
      ],
    }),
    environment: { ambient: { color: '#000000', intensity: 0.1 } },
  }
  const scene = homeToSceneV1(doc)
  expect(scene.walls[0]).toMatchObject({ curvature: 0.2, height: 2.4, start: { x: 0, z: 0 } })
  expect(scene.walls[1].height).toBe(2.7)
  expect(scene.rooms?.[0].floorPolygon).toHaveLength(4)
  const [s, t] = scene.assets!
  expect(s).toMatchObject({
    catalogId: 'c',
    roomId: 'room-1',
    materialId: itemMaterialId('s'),
    transform: { position: { x: 2, y: 3, z: 1.5 } },
  })
  expect(t).not.toHaveProperty('roomId')
  expect(t).not.toHaveProperty('name')
  expect(scene.materials).toContainEqual({ id: itemMaterialId('s'), color: '#123456' })
  expect(scene.lighting?.ambient).toEqual({ color: '#000000', intensity: 0.1 })
  expect(scene.lighting?.lights?.[0]).toEqual(SUN)
  expect(scene.lighting?.lights?.[1]).toMatchObject({
    position: { y: 5 },
    target: { x: 1, y: 3, z: 2 },
  })
  expect(scene.lighting?.lights?.[2]).not.toHaveProperty('target')
})

test('an unknown level id falls back to the first level; default ambient', () => {
  const scene = homeToSceneV1(home(), 'nope')
  expect(scene.walls).toEqual([])
  expect(scene.lighting?.ambient).toEqual(DEFAULT_AMBIENT)
})
