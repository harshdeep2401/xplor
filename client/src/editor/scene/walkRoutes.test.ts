// The perf walk routes (e2e/realismScene.ts) must be walkable: every leg is
// clear of walls, the open door leaves and furniture at the body's radius.
import { describe, expect, test } from 'vitest'
import { levelRooms, moveWalker, roomAt, walkObstacles, type Level } from '@xplor/home'
import { realismScene, walkRoutes } from '../../../e2e/realismScene'

const level: Level = { id: 'l', elevation: 0, ...realismScene }

describe('realism scene walk routes', () => {
  test.each(Object.entries(walkRoutes))('%s is not blocked anywhere', (_, points) => {
    const obstacles = walkObstacles(level)
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1]
      const [bx, by] = points[i]
      const end = moveWalker(obstacles, { x: ax, y: ay }, { x: bx - ax, y: by - ay })
      expect(end.x).toBeCloseTo(bx, 6)
      expect(end.y).toBeCloseTo(by, 6)
    }
  })

  test('livingToBedroom goes from the living room to the bedroom', () => {
    const rooms = levelRooms(level)
    const [first, last] = [walkRoutes.livingToBedroom[0], walkRoutes.livingToBedroom.at(-1)!]
    expect(roomAt(rooms, { x: first[0], y: first[1] })?.name).toBe('Living room')
    expect(roomAt(rooms, { x: last[0], y: last[1] })?.name).toBe('Bedroom')
  })
})
