import { expect, test } from 'vitest'
import { homeToCanvasV2 } from './canvas'
import { legacyToHome } from './legacy'
import { home, room4x3 } from './fixtures/home'

test('the plan of a home as canvas-v2, and back again unchanged', () => {
  const doc = {
    ...home({
      walls: [{ ...room4x3()[0], curvature: 0.5 }, ...room4x3().slice(1)],
      openings: [
        {
          id: 'n',
          type: 'window' as const,
          wallId: 'w1',
          offset: 0.5,
          width: 1,
          height: 1.2,
          sillHeight: 0.9,
        },
        { id: 'd', type: 'door' as const, wallId: 'w3', offset: 0.5, width: 0.9, height: 2.1 },
      ],
      labels: [
        { id: 't', position: { x: 1, y: 1 }, text: 'Hall', fontSize: 0.5 },
        { id: 'u', position: { x: 2, y: 2 }, text: '' },
      ],
    }),
    trace: { pixelsPerMetre: 50, offset: { x: 0, y: 0 } },
  }
  const canvas = homeToCanvasV2(doc)
  expect(canvas.scale.pixelsPerMetre).toBe(50)
  expect(canvas.walls[0]).toEqual({
    id: 'w1',
    start: { x: 0, y: 0 },
    end: { x: 200, y: 0 },
    thickness: 10,
    curvature: 25,
  })
  expect(canvas.openings?.[0]).toMatchObject({ width: 50, height: 1.2, sillHeight: 0.9 })
  expect(canvas.labels?.[0]).toEqual({
    id: 't',
    position: { x: 50, y: 50 },
    text: 'Hall',
    fontSize: 25,
  })

  const back = legacyToHome({ canvas }).home
  expect(back.levels[0].walls).toEqual(doc.levels[0].walls)
  expect(back.levels[0].openings).toEqual(doc.levels[0].openings)
  expect(back.levels[0].labels).toEqual(doc.levels[0].labels)
})

test('without a trace the legacy 40 px/m is used; an unknown level falls back to the first', () => {
  expect(homeToCanvasV2(home({ walls: room4x3() }), 'nope').walls[0].end).toEqual({ x: 160, y: 0 })
})
