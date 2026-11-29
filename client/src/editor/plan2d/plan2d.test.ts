import { describe, expect, test } from 'vitest'
import { applyHomeCommand, emptyHome, type Level, type Wall } from '@xplor/home'
import {
  allIds,
  duplicateCommand,
  fitOnWall,
  formatMetres,
  kindOf,
  movableIds,
  newId,
  objectsInBox,
  openingPlacement,
  placeDoor,
  placeLabel,
  snapToWall,
  snapToWallPoints,
  startWall,
  wallAngleAt,
  wallEnd,
  windowAlong,
} from './plan2d'

const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Wall => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 0.2,
})
const top = wall('top', 0, 0, 4, 0)
const side = wall('side', 4, 0, 4, 3)

const level: Level = {
  ...emptyHome({ wallHeight: 2.7 }).levels[0],
  walls: [top, side],
  openings: [{ id: 'd', type: 'door', wallId: 'top', offset: 0.5, width: 0.9, height: 2.1 }],
  labels: [{ id: 't', position: { x: 2, y: 1 }, text: 'Hall' }],
  items: [
    {
      id: 'i',
      kind: 'primitive',
      source: 'cube',
      baseSize: { x: 0.5, y: 0.5, z: 0.5 },
      position: { x: 1, y: 2, elevation: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
  ],
  lights: [
    {
      id: 'g',
      type: 'spot',
      position: { x: 3, y: 2, elevation: 2 },
      target: { x: 3, y: 1, elevation: 0 },
      color: '#ffffff',
      intensity: 1,
    },
  ],
}

describe('snapping', () => {
  test('to wall ends and middles within the distance, else the point itself', () => {
    expect(snapToWallPoints({ x: 3.9, y: 0.1 }, [top], 0.5)).toEqual({ x: 4, y: 0 })
    expect(snapToWallPoints({ x: 2.1, y: 0.2 }, [top], 0.5)).toEqual({ x: 2, y: 0 })
    expect(snapToWallPoints({ x: 9, y: 9 }, [top], 0.5)).toEqual({ x: 9, y: 9 })
  })

  test('onto the nearest wall, with where along it and its direction', () => {
    const snap = snapToWall({ x: 1, y: 0.3 }, [top, side], 0.5)!
    expect(snap.wall.id).toBe('top')
    expect(snap.offset).toBeCloseTo(0.25)
    expect(snap.point).toEqual({ x: 1, y: 0 })
    expect(snap.angle).toBeCloseTo(0)
    expect(snapToWall({ x: 4.2, y: 2 }, [top, side], 0.5)!.angle).toBeCloseTo(90)
    expect(snapToWall({ x: 2, y: 2 }, [top, side], 0.5)).toBeNull()
    expect(wallAngleAt({ ...top, curvature: 1 }, 0)).not.toBeCloseTo(0)
  })

  test('an opening is pulled in so it fits; one wider than the wall does not', () => {
    expect(fitOnWall(top, 0.05, 1)).toBeCloseTo(0.125)
    expect(fitOnWall(top, 0.99, 1)).toBeCloseTo(0.875)
    expect(fitOnWall(top, 0.5, 1)).toBe(0.5)
    expect(fitOnWall(top, 0.5, 5)).toBeNull()
  })
})

describe('drawing tools', () => {
  test('a wall starts snapped and its end straightens and snaps', () => {
    const w = startWall({ x: 3.95, y: 0.05 }, [top], 0.5)
    expect(w.start).toEqual({ x: 4, y: 0 })
    expect(w.start).toEqual(w.end)
    expect(w.id).toMatch(/^wall_/)
    expect(wallEnd({ x: 0, y: 5 }, { x: 3, y: 5.2 }, [top], false, 0.1)).toEqual({ x: 3, y: 5 })
    expect(wallEnd({ x: 0, y: 5 }, { x: 0.3, y: 8 }, [top], false, 0.1)).toEqual({ x: 0, y: 8 })
    expect(wallEnd({ x: 0, y: 5 }, { x: 2, y: 7 }, [top], true, 0.1)).toEqual({ x: 2, y: 5 })
    expect(wallEnd({ x: 0, y: 5 }, { x: 2, y: 7 }, [top], false, 0.1)).toEqual({ x: 2, y: 7 })
  })

  test('a door goes on the nearest wall (shorter walls get narrower doors), or nowhere', () => {
    const door = placeDoor({ x: 0.2, y: 0.1 }, [top], 0.5)!
    expect(door).toMatchObject({ type: 'door', wallId: 'top', width: 0.9, height: 2.1 })
    expect(door.offset).toBeCloseTo(0.1125) // pulled in from the corner
    const stub = wall('stub', 0, 5, 0.6, 5)
    expect(placeDoor({ x: 0.3, y: 5 }, [stub], 0.5)).toMatchObject({ width: 0.6, offset: 0.5 })
    expect(placeDoor({ x: 2, y: 2 }, [top], 0.5)).toBeNull()
  })

  test('a window spans the drag along its wall, at least a minimum width', () => {
    const start = snapToWall({ x: 1, y: 0 }, [top], 0.5)!
    expect(windowAlong(start, { x: 3, y: 0.4 }, 'n')).toEqual({
      id: 'n',
      type: 'window',
      wallId: 'top',
      offset: 0.5,
      width: 2,
      height: 1.2,
      sillHeight: 0.9,
    })
    expect(windowAlong(start, { x: 1, y: 0 }, 'n')?.width).toBe(0.3)
    // On a wall shorter than the minimum, the window takes the whole wall.
    const stub = wall('stub', 0, 5, 0.2, 5)
    expect(
      windowAlong(snapToWall({ x: 0.1, y: 5 }, [stub], 1)!, { x: 0.1, y: 5 }, 'n'),
    ).toMatchObject({ width: 0.2, offset: 0.5 })
  })

  test('labels, ids and metres', () => {
    expect(placeLabel({ x: 1, y: 2 })).toMatchObject({
      position: { x: 1, y: 2 },
      text: 'Room Name',
    })
    expect(newId('item')).not.toBe(newId('item'))
    expect(formatMetres(3.256)).toBe('3.26 m')
    expect(formatMetres(3, 1)).toBe('3.0 m')
  })
})

describe('selection', () => {
  test('kinds, all ids, where an opening is drawn', () => {
    expect(['top', 'd', 't', 'i', 'g', 'x'].map((id) => kindOf(level, id))).toEqual([
      'wall',
      'opening',
      'label',
      'item',
      'light',
      null,
    ])
    expect(allIds(level)).toEqual(['top', 'side', 'd', 't', 'i', 'g'])
    expect(openingPlacement(level, level.openings[0])).toMatchObject({ point: { x: 2, y: 0 } })
    expect(openingPlacement(level, { ...level.openings[0], wallId: 'gone' })).toBeNull()
    expect(movableIds(level, ['top', 'd', 'i'])).toEqual(['top', 'i'])
  })

  test('a box selects walls by either end, openings by centre, the rest by position', () => {
    const box = (x1: number, y1: number, x2: number, y2: number) =>
      objectsInBox(level, { start: { x: x1, y: y1 }, end: { x: x2, y: y2 } })
    expect(box(-1, -1, 1, 1).sort()).toEqual(['top'])
    expect(box(1.5, -0.5, 2.5, 0.5)).toEqual(['d'])
    expect(box(3, 3.5, 0.5, 0.5).sort()).toEqual(['g', 'i', 't'])
  })

  test('duplicate: fresh ids, offset, openings follow their copied wall; applies cleanly', () => {
    let n = 0
    const copy = duplicateCommand(level, ['top', 'd', 'i', 'g', 't'], 0.5, (k) => `${k}${++n}`)!
    expect(copy.ids).toEqual(['wall1', 'opening2', 'label3', 'item4', 'light5'])
    const doc = { ...emptyHome({ wallHeight: 2.7 }), levels: [level] }
    const result = applyHomeCommand(doc, copy.command)
    if (!result.ok) throw new Error(result.reason)
    const l = result.doc.levels[0]
    expect(l.walls[2]).toMatchObject({ id: 'wall1', start: { x: 0.5, y: 0.5 } })
    expect(l.openings[1]).toMatchObject({ id: 'opening2', wallId: 'wall1' })
    expect(l.lights[1].target).toEqual({ x: 3.5, y: 1.5, elevation: 0 })
    expect(duplicateCommand(level, ['d'], 0.5)).toBeNull() // a door alone isn't copied
  })
})
