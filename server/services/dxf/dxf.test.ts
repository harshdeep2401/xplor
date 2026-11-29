import { describeLevel } from '@xplor/home'
import { describe, expect, test } from 'vitest'
import type { AppError } from '../../errors'
import { buildHome, fillGaps, MAX_WALL_LINES, pairFaces, type DxfMapping } from './build'
import { plainMtext, readDxf } from './read'
import { guessUnits, summarize } from './summary'
import { DOOR_BLOCK, singleLinePlan, toDxf, twoRoomFlat, WINDOW_BLOCK } from './testing'

const flatMapping: DxfMapping = {
  walls: ['A-WALL'],
  doors: ['A-DOOR'],
  windows: ['A-GLAZ'],
  labels: ['A-TEXT'],
  units: 'mm',
}
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6

describe('readDxf', () => {
  test('reads lines, polylines, block inserts and texts', () => {
    const d = readDxf(toDxf(twoRoomFlat()))
    expect(d.insUnits).toBe(4)
    expect(d.segments.filter((s) => s.layer === 'A-WALL')).toHaveLength(18)
    expect(d.texts.map((t) => t.text)).toEqual(['Living Room', 'Bed room'])
    const door = d.inserts.find((i) => i.layer === 'A-DOOR')!
    // Leaf + swing: a 900 square from the hinge at (4000, 1000).
    expect(door.width).toBeCloseTo(900)
    expect(door.centre.x).toBeCloseTo(4450)
    expect(door.centre.y).toBeCloseTo(1450)
    const win = d.inserts.find((i) => i.layer === 'A-GLAZ')!
    expect(win).toMatchObject({ width: 1200, centre: { x: 2100, y: 125 } })
  })

  test('applies an insert’s rotation and scale', () => {
    const d = readDxf(
      toDxf({
        blocks: [WINDOW_BLOCK],
        inserts: [{ layer: 'W', block: 'WIN', at: [100, 100], rotation: 90, scale: 0.5 }],
      }),
    )
    const win = d.inserts[0]
    expect(win.width).toBeCloseTo(600)
    // Local centre (600, 125) halved -> (300, 62.5), turned 90 degrees -> (-62.5, 300), moved.
    expect(win.centre.x).toBeCloseTo(37.5)
    expect(win.centre.y).toBeCloseTo(400)
    // The block's frame lands on the insert's layer, turned.
    expect(d.segments.filter((s) => s.layer === 'W')).toHaveLength(4)
  })

  test('closed polylines close, and a drawing with no header is unitless', () => {
    const d = readDxf(toDxf(singleLinePlan()))
    expect(d.insUnits).toBe(0)
    expect(d.segments).toHaveLength(5)
    expect(d.inserts).toEqual([])
  })

  test('refuses binary and unreadable files with a sentence', () => {
    const fail = (contents: string) => {
      try {
        readDxf(contents)
      } catch (e) {
        return e as AppError
      }
      throw new Error('expected a refusal')
    }
    expect(fail('AutoCAD Binary DXF\r\n\x1a\0...')).toMatchObject({
      status: 422,
      code: 'DXF_BINARY',
    })
    // `dxf` reads anything as an (empty) drawing rather than throwing; nothing usable comes out.
    expect(readDxf('not a dxf at all')).toEqual({
      insUnits: 0,
      segments: [],
      inserts: [],
      texts: [],
    })
  })

  test('plainMtext keeps the words', () => {
    expect(plainMtext('{\\fArial|b0|i0;Master\\PBed}')).toBe('Master Bed')
    expect(plainMtext('\\H2.5;\\LKitchen\\l\\~2')).toBe('Kitchen 2')
  })
})

describe('summarize', () => {
  test('lists layers with what is on them and the role their name suggests', () => {
    const s = summarize(readDxf(toDxf(twoRoomFlat())))
    const roles = Object.fromEntries(s.layers.map((l) => [l.name, l.guess]))
    expect(roles).toEqual({
      'A-DOOR': 'doors',
      'A-FURN': null,
      'A-GLAZ': 'windows',
      'A-TEXT': 'labels',
      'A-WALL': 'walls',
    })
    expect(s.units).toEqual({ header: 'mm', guess: 'mm' })
    expect(s.size).toEqual({ width: 8000, height: 5000 })
  })

  test('guesses units from the size when the header has none', () => {
    expect(summarize(readDxf(toDxf(singleLinePlan()))).units).toEqual({ header: null, guess: 'mm' })
    expect(guessUnits(12)).toBe('m')
    expect(guessUnits(900)).toBe('cm')
    expect(guessUnits(9000)).toBe('mm')
    expect(summarize({ insUnits: 0, segments: [], inserts: [], texts: [] }).size).toEqual({
      width: 0,
      height: 0,
    })
  })

  test('a name without the content its role needs is not guessed', () => {
    const s = summarize(readDxf(toDxf({ lines: [{ layer: 'DOORS', a: [0, 0], b: [1, 0] }] })))
    expect(s.layers[0].guess).toBeNull()
  })
})

describe('buildHome', () => {
  test('a double-line plan: exact thicknesses, closed rooms, the door and window in their gaps', () => {
    const { home, board, notes } = buildHome(readDxf(toDxf(twoRoomFlat())), flatMapping, 2.7)
    const level = home.levels[0]
    // Exactly as drawn (no float noise): 100 mm and 250 mm.
    expect([...new Set(level.walls.map((w) => w.thickness))].sort()).toEqual([0.1, 0.25])
    const facts = describeLevel(level)
    expect(facts.rooms.map((r) => [r.name, r.type])).toEqual([
      ['Bed room', 'bedroom'],
      ['Living Room', 'living'],
    ])
    expect(facts.rooms[0].area).toBeCloseTo(3.875 * 4.75)
    expect(facts.conflicts).toEqual([])
    expect(level.openings.map((o) => [o.type, o.width])).toEqual([
      ['window', 1.2],
      ['door', 0.9],
    ])
    expect(home.trace).toEqual({ pixelsPerMetre: 100, offset: { x: 0, y: 0 } })
    expect(board).toEqual({ width: 1000, height: 700 })
    expect(notes).toEqual(['12 short unpaired lines (wall ends) were left out.'])
    // The plan starts 1 m in, y flipped: the bottom outer wall (y = 0..250 mm) is at y = 5.875 m.
    expect(level.walls.some((w) => close(w.start.y, 5.875) && close(w.end.y, 5.875))).toBe(true)
  })

  test('single-line walls: standard thickness, exterior on the outer edge', () => {
    const mapping = { ...flatMapping, walls: ['WALLS'] }
    const { home, notes } = buildHome(readDxf(toDxf(singleLinePlan())), mapping, 2.7)
    const level = home.levels[0]
    const partition = level.walls.filter((w) => close(w.start.x, 4) && close(w.end.x, 4))
    expect(partition.map((w) => w.thickness)).toEqual([0.12])
    expect(level.walls.filter((w) => w.thickness === 0.25)).toHaveLength(6)
    expect(describeLevel(level).rooms).toHaveLength(2)
    expect(notes[0]).toMatch(/^5 walls were drawn as single lines/)
  })

  test('units other than mm, and openings away from every wall', () => {
    const spec = twoRoomFlat()
    spec.inserts!.push({ layer: 'A-DOOR', block: 'DOOR90', at: [20000, 20000] })
    const { home, notes } = buildHome(readDxf(toDxf(spec)), flatMapping, 2.7)
    expect(home.levels[0].openings).toHaveLength(2)
    expect(notes).toContain('1 doors or windows were not near a wall and were left out.')
    // The same file read as cm is ten times larger.
    const cm = buildHome(readDxf(toDxf(twoRoomFlat())), { ...flatMapping, units: 'cm' }, 2.7)
    expect(cm.board).toEqual({ width: 8200, height: 5200 })
  })

  test('refuses wall layers with more lines than a home has', () => {
    const many = {
      insUnits: 4,
      segments: Array.from({ length: MAX_WALL_LINES + 1 }, (_, i) => ({
        layer: 'W',
        a: { x: i, y: 0 },
        b: { x: i, y: 1000 },
      })),
      inserts: [],
      texts: [],
    }
    expect(() => buildHome(many, { ...flatMapping, walls: ['W'] }, 2.7)).toThrow(
      expect.objectContaining({ code: 'DXF_TOO_MANY_LINES', status: 422 }),
    )
  })

  test('refuses when the chosen wall layers hold nothing', () => {
    expect(() =>
      buildHome(readDxf(toDxf(twoRoomFlat())), { ...flatMapping, walls: ['NOPE'] }, 2.7),
    ).toThrow(expect.objectContaining({ code: 'DXF_NO_WALLS', status: 422 }))
  })
})

describe('pairFaces', () => {
  test('two faces become one centre line as thick as the gap; the rest stays single', () => {
    const { walls, singles } = pairFaces([
      { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
      { a: { x: 3, y: 0.2 }, b: { x: 1, y: 0.2 } }, // drawn the other way
    ])
    expect(walls).toHaveLength(1)
    expect(walls[0].thickness).toBeCloseTo(0.2)
    expect(walls[0].a.y).toBeCloseTo(0.1)
    expect([walls[0].a.x, walls[0].b.x].sort()).toEqual([1, 3])
    expect(singles.map((l) => [l.a.x, l.b.x])).toEqual([
      [0, 1],
      [3, 4],
    ])
  })

  test('the nearest face wins, and lines too far apart or crossing never pair', () => {
    const { walls } = pairFaces([
      { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
      { a: { x: 0, y: 0.1 }, b: { x: 4, y: 0.1 } },
      { a: { x: 0, y: 0.5 }, b: { x: 4, y: 0.5 } },
      { a: { x: 0, y: 3 }, b: { x: 4, y: 3 } },
      { a: { x: 2, y: -1 }, b: { x: 2, y: 4 } },
    ])
    // 0 and 0.1 pair (nearest first); each stretch pairs once, so 0.5 finds no free partner.
    expect(walls.map((w) => Math.round(w.thickness * 100))).toEqual([10])
  })
})

describe('fillGaps', () => {
  const wall = (id: string, ax: number, bx: number) => ({
    id,
    a: { x: ax, y: 0 },
    b: { x: bx, y: 0 },
    thickness: 0.2,
  })

  test('bridges the gap an opening sits in, whichever way the pieces were drawn', () => {
    // Left piece drawn right-to-left, right piece left-to-right: both point away.
    const added = fillGaps(
      [wall('l', 2, 0), wall('r', 3, 5)],
      [{ at: { x: 2.5, y: 0.4 }, width: 0.9 }],
    )
    expect(added).toHaveLength(1)
    expect([added[0].a.x, added[0].b.x].sort()).toEqual([2, 3])
    expect(added[0]).toMatchObject({ id: 'gap_1', thickness: 0.2 })
  })

  test('leaves gaps wider than the opening, and openings beside no gap', () => {
    expect(
      fillGaps([wall('l', 0, 2), wall('r', 4, 6)], [{ at: { x: 3, y: 0 }, width: 0.9 }]),
    ).toEqual([])
    expect(fillGaps([wall('l', 0, 2)], [{ at: { x: 1, y: 0 }, width: 0.9 }])).toEqual([])
    expect(
      fillGaps([wall('l', 0, 2), wall('r', 3, 5)], [{ at: { x: 2.5, y: 3 }, width: 0.9 }]),
    ).toEqual([])
  })

  test('a gap in a single-line wall stays single-line', () => {
    const single = (id: string, ax: number, bx: number) => ({ ...wall(id, ax, bx), thickness: 0 })
    const added = fillGaps(
      [single('l', 0, 2), single('r', 3, 5)],
      [{ at: { x: 2.5, y: 0 }, width: 0.9 }],
    )
    expect(added[0].id).toBe('line_gap_1')
  })
})

test('the door block fixture is a leaf and a quarter swing', () => {
  expect(DOOR_BLOCK.arcs[0]).toMatchObject({ r: 900, start: 0, end: 90 })
})
