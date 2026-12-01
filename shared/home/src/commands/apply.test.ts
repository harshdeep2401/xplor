import { describe, expect, test } from 'vitest'
import { applyHomeCommand, applyHomeCommands, keepInArea } from './apply'
import { parseHomeCommand, type HomeCommand } from './commands'
import { describeHome } from '../describe'
import { commandLog, perform, redo, startHistory, undo } from '../history'
import { homeToSceneV1 } from '../scene'
import { home, L, room4x3, sofa, wall } from '../fixtures/home'
import type { HomeV1, Opening } from '../types'

const ok = (doc: HomeV1, cmd: HomeCommand): HomeV1 => {
  const r = applyHomeCommand(doc, cmd)
  if (!r.ok) throw new Error(`rejected: ${r.reason}`)
  return r.doc
}
const no = (doc: HomeV1, cmd: HomeCommand): string => {
  const r = applyHomeCommand(doc, cmd)
  if (r.ok) throw new Error('expected a rejection')
  return r.reason
}
const lvl = (doc: HomeV1) => doc.levels[0]
const door = (id: string, wallId: string, offset = 0.5, width = 0.9): Opening => ({
  id,
  type: 'door',
  wallId,
  offset,
  width,
  height: 2.1,
})
const room = () => home({ walls: room4x3() })

describe('walls', () => {
  test('addWalls adds valid walls with fresh ids; others are refused', () => {
    const doc = ok(home(), { type: 'addWalls', levelId: L, walls: room4x3() })
    expect(lvl(doc).walls).toHaveLength(4)
    expect(no(doc, { type: 'addWalls', levelId: L, walls: [wall('w1', 0, 0, 1, 0)] })).toMatch(
      /already taken/,
    )
    expect(no(home(), { type: 'addWalls', levelId: L, walls: [wall('z', 1, 1, 1, 1)] })).toMatch(
      /needs a length/,
    )
    expect(no(home(), { type: 'addWalls', levelId: L, walls: [] })).toMatch(/No wall/)
    expect(
      no(home(), { type: 'addWalls', levelId: 'nope', walls: [wall('a', 0, 0, 1, 0)] }),
    ).toMatch(/No level/)
  })

  test('updateWall patches fields, null clears an override; no-ops and id changes are refused', () => {
    let doc = ok(room(), { type: 'updateWall', levelId: L, id: 'w1', patch: { height: 3 } })
    expect(lvl(doc).walls[0].height).toBe(3)
    doc = ok(doc, { type: 'updateWall', levelId: L, id: 'w1', patch: { height: null } })
    expect(lvl(doc).walls[0]).not.toHaveProperty('height')
    expect(no(doc, { type: 'updateWall', levelId: L, id: 'w1', patch: { thickness: 0.2 } })).toBe(
      'Nothing changes.',
    )
    expect(no(doc, { type: 'updateWall', levelId: L, id: 'zz', patch: {} })).toMatch(/No wall/)
    expect(no(doc, { type: 'updateWall', levelId: L, id: 'w1', patch: { thickness: -1 } })).toMatch(
      /doesn't fit a wall/,
    )
    const sneaky = { id: 'x' } as unknown as { thickness: number }
    expect(no(doc, { type: 'updateWall', levelId: L, id: 'w1', patch: sneaky })).toMatch(
      /id can't change/,
    )
  })

  test('moving a wall end moves its openings with it (offsets are relative)', () => {
    let doc = ok(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'w1', 0.5)] })
    doc = ok(doc, { type: 'moveObjects', levelId: L, ids: ['w1', 'w2', 'w3', 'w4'], dx: 1, dy: 0 })
    const scene = homeToSceneV1(doc)
    expect(scene.walls[0].start).toEqual({ x: 1, z: 0 })
    expect(scene.walls[0].openings?.[0].center).toBe(0.5)
  })
})

describe('openings', () => {
  test('an opening needs an existing wall of the level and must fit on it', () => {
    const doc = ok(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'w1')] })
    expect(lvl(doc).openings).toHaveLength(1)
    expect(no(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'ghost')] })).toMatch(
      /No wall ghost/,
    )
    expect(
      no(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'w1', 0.05, 0.9)] }),
    ).toMatch(/doesn't fit/)
  })

  test('updateOpening can move it along or to another wall, not off the walls', () => {
    let doc = ok(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'w1')] })
    doc = ok(doc, {
      type: 'updateOpening',
      levelId: L,
      id: 'd',
      patch: { wallId: 'w2', offset: 0.4 },
    })
    expect(lvl(doc).openings[0]).toMatchObject({ wallId: 'w2', offset: 0.4 })
    expect(
      no(doc, { type: 'updateOpening', levelId: L, id: 'd', patch: { wallId: 'ghost' } }),
    ).toMatch(/No wall ghost/)
    expect(no(doc, { type: 'updateOpening', levelId: L, id: 'd', patch: { width: 9 } })).toMatch(
      /doesn't fit/,
    )
  })

  test("a wall can't shrink under its opening", () => {
    const doc = ok(room(), { type: 'addOpenings', levelId: L, openings: [door('d', 'w1', 0.5, 2)] })
    const reason = no(doc, {
      type: 'updateWall',
      levelId: L,
      id: 'w1',
      patch: { end: { x: 1.5, y: 0 } },
    })
    expect(reason).toMatch(/Opening d doesn't fit/)
  })

  test('removing a wall removes its openings', () => {
    let doc = ok(room(), {
      type: 'addOpenings',
      levelId: L,
      openings: [door('d', 'w1'), door('e', 'w2')],
    })
    doc = ok(doc, { type: 'removeObjects', levelId: L, ids: ['w1'] })
    expect(lvl(doc).openings.map((o) => o.id)).toEqual(['e'])
    expect(no(doc, { type: 'moveObjects', levelId: L, ids: ['e'], dx: 1, dy: 0 })).toMatch(
      /moves with its wall/,
    )
  })
})

describe('labels and lights', () => {
  test('add, patch, move, remove', () => {
    let doc = ok(home(), {
      type: 'addLabels',
      levelId: L,
      labels: [{ id: 't', position: { x: 1, y: 1 }, text: 'Hall' }],
    })
    doc = ok(doc, { type: 'updateLabel', levelId: L, id: 't', patch: { text: 'Kitchen' } })
    doc = ok(doc, {
      type: 'addLights',
      levelId: L,
      lights: [
        {
          id: 'g',
          type: 'spot',
          position: { x: 0, y: 0, elevation: 2 },
          target: { x: 1, y: 1, elevation: 0 },
          color: '#ffffff',
          intensity: 1,
        },
      ],
    })
    doc = ok(doc, {
      type: 'updateLight',
      levelId: L,
      id: 'g',
      patch: { intensity: 2, target: null },
    })
    expect(lvl(doc).lights[0]).not.toHaveProperty('target')
    doc = ok(doc, { type: 'moveObjects', levelId: L, ids: ['t', 'g'], dx: 1, dy: 2 })
    expect(lvl(doc).labels[0].position).toEqual({ x: 2, y: 3 })
    expect(lvl(doc).lights[0].position).toEqual({ x: 1, y: 2, elevation: 2 })
    doc = ok(doc, { type: 'removeObjects', levelId: L, ids: ['t', 'g'] })
    expect(lvl(doc).labels).toEqual([])
    expect(no(doc, { type: 'removeObjects', levelId: L, ids: ['t'] })).toMatch(/No object/)
  })

  test('a moved spot light keeps aiming the same way', () => {
    const doc = ok(home(), {
      type: 'addLights',
      levelId: L,
      lights: [
        {
          id: 'g',
          type: 'spot',
          position: { x: 0, y: 0, elevation: 2 },
          target: { x: 1, y: 0, elevation: 0 },
          color: '#ffffff',
          intensity: 1,
        },
      ],
    })
    const moved = ok(doc, { type: 'moveObjects', levelId: L, ids: ['g'], dx: 1, dy: 1 })
    expect(lvl(moved).lights[0].target).toEqual({ x: 2, y: 1, elevation: 0 })
  })
})

describe('items', () => {
  test('addItems keeps items inside the editing area', () => {
    const doc = ok(home(), { type: 'addItems', levelId: L, items: [sofa('s', 40, -40)] })
    // A 10 m area centred on the origin; the sofa is 2 m x 0.9 m.
    const p = lvl(doc).items[0].position
    expect([p.x, p.y, p.elevation]).toEqual([4, expect.closeTo(-4.55), 0])
  })

  test('keepInArea: floor and ceiling too; an item taller than the room stands on the floor', () => {
    const level = lvl(home())
    const sunk = keepInArea(sofa('s', 0, 0, { position: { x: 0, y: 0, elevation: -1 } }), level)
    expect(sunk.position.elevation).toBe(0)
    const high = keepInArea(sofa('s', 0, 0, { position: { x: 0, y: 0, elevation: 5 } }), level)
    expect(high.position.elevation).toBeCloseTo(1.9)
    const tall = keepInArea(
      sofa('s', 0, 0, { baseSize: { x: 1, y: 4, z: 1 }, position: { x: 0, y: 0, elevation: 1 } }),
      level,
    )
    expect(tall.position.elevation).toBe(0)
  })

  test('transformItem and updateItem', () => {
    let doc = ok(home(), { type: 'addItems', levelId: L, items: [sofa('s', 0, 0)] })
    doc = ok(doc, {
      type: 'transformItem',
      levelId: L,
      id: 's',
      position: { x: 1, y: 1, elevation: 0 },
      rotation: { x: 0, y: 1, z: 0 },
    })
    expect(lvl(doc).items[0].rotation.y).toBe(1)
    expect(no(doc, { type: 'transformItem', levelId: L, id: 's' })).toBe('Nothing changes.')
    // Pushed against the edge: clamped back to where it was.
    doc = ok(doc, {
      type: 'transformItem',
      levelId: L,
      id: 's',
      position: { x: 4, y: 1, elevation: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    })
    expect(
      no(doc, {
        type: 'transformItem',
        levelId: L,
        id: 's',
        position: { x: 9, y: 1, elevation: 0 },
      }),
    ).toBe('Nothing changes.')
    doc = ok(doc, {
      type: 'updateItem',
      levelId: L,
      id: 's',
      patch: { color: '#ff0000', name: null },
    })
    expect(lvl(doc).items[0]).toMatchObject({ color: '#ff0000' })
    expect(lvl(doc).items[0]).not.toHaveProperty('name')
    expect(no(doc, { type: 'updateItem', levelId: L, id: 's', patch: { color: 'red' } })).toMatch(
      /#rrggbb/,
    )
  })

  test('an item may not be moved into a wall or onto another item', () => {
    let doc = ok(room(), { type: 'addItems', levelId: L, items: [sofa('a', 1.2, 1.5)] })
    expect(no(doc, { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0, dy: -1.1 })).toBe(
      '"Sofa" would be inside a wall.',
    )
    // b sits just behind a (touching is fine).
    doc = ok(doc, { type: 'addItems', levelId: L, items: [sofa('b', 2, 2.4, { name: 'Bench' })] })
    expect(no(doc, { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0, dy: 0.5 })).toBe(
      '"Sofa" and "Bench" would overlap.',
    )
    expect(no(doc, { type: 'addItems', levelId: L, items: [sofa('c', 2, 1.5)] })).toMatch(/overlap/)
  })

  test('an item already in a conflict can still be moved, and moved out of it', () => {
    // Imported/migrated plans may start with conflicts; they never freeze the plan.
    const stuck = home({ walls: room4x3(), items: [sofa('a', 1.2, 0.3)] })
    expect(describeHome(stuck).levels[0].conflicts.map((c) => c.kind)).toContain('itemInWall')
    const nudged = ok(stuck, { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0.1, dy: 0 })
    const freed = ok(nudged, { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0, dy: 1 })
    expect(describeHome(freed).levels[0].conflicts).toEqual([])
  })
})

describe('wall changes are blocked when they would trap furniture', () => {
  test('moving a wall into a sofa is refused', () => {
    const doc = home({ walls: room4x3(), items: [sofa('a', 2, 1.5)] })
    const reason = no(doc, {
      type: 'updateWall',
      levelId: L,
      id: 'w1',
      patch: { start: { x: 0, y: 1.4 }, end: { x: 4, y: 1.4 } },
    })
    expect(reason).toBe('"Sofa" would be inside a wall.')
  })

  test('removing a wall that leaves a sofa outside every room is refused', () => {
    const doc = home({ walls: room4x3(), items: [sofa('a', 2, 1.5)] })
    expect(no(doc, { type: 'removeObjects', levelId: L, ids: ['w1'] })).toBe(
      '"Sofa" would be outside every room.',
    )
    // Removing the sofa with it is fine.
    expect(
      lvl(ok(doc, { type: 'removeObjects', levelId: L, ids: ['w1', 'a'] })).walls,
    ).toHaveLength(3)
  })

  test('closing a new room never counts against furniture standing elsewhere', () => {
    const doc = home({ walls: room4x3().slice(0, 3), items: [sofa('far', 20, 20)] })
    const closed = ok(doc, { type: 'addWalls', levelId: L, walls: [room4x3()[3]] })
    expect(describeHome(closed).levels[0].rooms).toHaveLength(1)
  })

  test('items may move out of rooms freely (only wall changes make furniture homeless)', () => {
    const doc = home({ walls: room4x3(), items: [sofa('a', 2, 1.5)] })
    const out = ok(doc, { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0, dy: 3 })
    expect(describeHome(out).levels[0].itemRoom.a).toBeNull()
  })
})

describe('level settings, scale, trace, ambient', () => {
  test('setWallHeight and setArea', () => {
    let doc = ok(home(), { type: 'setWallHeight', levelId: L, metres: 3 })
    expect(lvl(doc).wallHeight).toBe(3)
    expect(no(doc, { type: 'setWallHeight', levelId: L, metres: 3 })).toBe('Nothing changes.')
    expect(no(doc, { type: 'setWallHeight', levelId: L, metres: 0 })).toMatch(/above zero/)
    doc = ok(doc, { type: 'addItems', levelId: L, items: [sofa('s', 4, 0)] })
    doc = ok(doc, { type: 'setArea', levelId: L, width: 4, length: 4 })
    expect(lvl(doc).items[0].position.x).toBe(1) // pulled into the smaller area
    expect(no(doc, { type: 'setArea', levelId: L, width: 4, length: 4 })).toBe('Nothing changes.')
    expect(no(doc, { type: 'setArea', levelId: L, width: -1, length: 4 })).toMatch(/above zero/)
  })

  test('rescalePlan grows the plan and the trace; furniture keeps its size', () => {
    let doc = home({
      walls: [{ ...wall('a', 0, 0, 2, 0), curvature: 0.5 }],
      openings: [door('d', 'a', 0.5, 1)],
      labels: [{ id: 't', position: { x: 1, y: 1 }, text: 'x', fontSize: 0.4 }],
      items: [sofa('s', 1, 1)],
      lights: [
        {
          id: 'g',
          type: 'spot',
          position: { x: 1, y: 1, elevation: 2 },
          target: { x: 1, y: 2, elevation: 0 },
          color: '#ffffff',
          intensity: 1,
        },
      ],
      area: { width: 4, length: 4 },
    })
    doc = { ...doc, trace: { pixelsPerMetre: 40, offset: { x: 1, y: 0 } } }
    const big = ok(doc, { type: 'rescalePlan', factor: 2 })
    const l = lvl(big)
    expect(l.walls[0]).toMatchObject({ end: { x: 4, y: 0 }, thickness: 0.4, curvature: 1 })
    expect(l.openings[0].width).toBe(2)
    expect(l.openings[0].height).toBe(2.1)
    expect(l.labels[0]).toMatchObject({ position: { x: 2, y: 2 }, fontSize: 0.8 })
    expect(l.items[0].position).toEqual({ x: 2, y: 2, elevation: 0 })
    expect(l.items[0].baseSize).toEqual(sofa('s', 0, 0).baseSize)
    expect(l.lights[0].target).toEqual({ x: 2, y: 4, elevation: 0 })
    expect(l.area).toEqual({ width: 8, length: 8 })
    expect(big.trace).toEqual({ pixelsPerMetre: 20, offset: { x: 2, y: 0 } })
    expect(no(doc, { type: 'rescalePlan', factor: 1 })).toBe('Nothing changes.')
    expect(no(doc, { type: 'rescalePlan', factor: 0 })).toMatch(/above zero/)
    expect(ok(home(), { type: 'rescalePlan', factor: 2 })).not.toHaveProperty('trace')
  })

  test('setTrace and setAmbient', () => {
    const trace = { pixelsPerMetre: 50, offset: { x: 0, y: 0 } }
    let doc = ok(home(), { type: 'setTrace', trace })
    expect(doc.trace).toEqual(trace)
    expect(no(doc, { type: 'setTrace', trace })).toBe('Nothing changes.')
    doc = ok(doc, { type: 'setTrace', trace: null })
    expect(doc).not.toHaveProperty('trace')
    doc = ok(doc, { type: 'setAmbient', color: '#ffeedd', intensity: 0.4 })
    expect(doc.environment?.ambient).toEqual({ color: '#ffeedd', intensity: 0.4 })
    expect(no(doc, { type: 'setAmbient', color: '#ffeedd', intensity: 0.4 })).toBe(
      'Nothing changes.',
    )
  })

  test('setStyle sets, changes and clears the style (P5.4)', () => {
    let doc = ok(home(), { type: 'setStyle', style: 'modern' })
    expect(doc.style).toBe('modern')
    expect(no(doc, { type: 'setStyle', style: 'modern' })).toBe('Nothing changes.')
    doc = ok(doc, { type: 'setStyle', style: 'classic' })
    expect(doc.style).toBe('classic')
    doc = ok(doc, { type: 'setStyle', style: null })
    expect(doc).not.toHaveProperty('style')
    expect(no(doc, { type: 'setStyle', style: null })).toBe('Nothing changes.')
    expect(parseHomeCommand({ type: 'setStyle', style: 'baroque' }).ok).toBe(false)
  })

  test('moveObjects refuses zero, nonsense and unknown ids', () => {
    expect(no(room(), { type: 'moveObjects', levelId: L, ids: ['w1'], dx: 0, dy: 0 })).toMatch(
      /zero/,
    )
    expect(no(room(), { type: 'moveObjects', levelId: L, ids: ['w1'], dx: NaN, dy: 0 })).toMatch(
      /not a number/,
    )
    expect(no(room(), { type: 'moveObjects', levelId: L, ids: ['?'], dx: 1, dy: 0 })).toMatch(
      /No object/,
    )
  })
})

describe('batch', () => {
  test('all or nothing, and the rules are checked on the result', () => {
    const doc = home({ walls: room4x3(), items: [sofa('a', 2, 1.5)] })
    // Moving the wall alone would trap the sofa; moving the sofa first makes room.
    const both = ok(doc, {
      type: 'batch',
      commands: [
        {
          type: 'updateWall',
          levelId: L,
          id: 'w3',
          patch: { start: { x: 4, y: 2 }, end: { x: 0, y: 2 } },
        },
        { type: 'moveObjects', levelId: L, ids: ['a'], dx: 0, dy: -0.6 },
        // keep the side walls joined to the moved wall
        { type: 'updateWall', levelId: L, id: 'w2', patch: { end: { x: 4, y: 2 } } },
        { type: 'updateWall', levelId: L, id: 'w4', patch: { start: { x: 0, y: 2 } } },
      ],
    })
    expect(describeHome(both).levels[0].rooms[0].area).toBeCloseTo(8)
    expect(
      no(doc, {
        type: 'batch',
        commands: [
          { type: 'setWallHeight', levelId: L, metres: 3 },
          { type: 'removeObjects', levelId: L, ids: ['nope'] },
        ],
      }),
    ).toBe('Step 2 of 2: No object with the id nope.')
    expect(no(doc, { type: 'batch', commands: [] })).toBe('Nothing to do.')
  })
})

describe('a whole home from commands only', () => {
  // The F9 "done" test: commands in, a furnished home out, the same every time.
  const commands: HomeCommand[] = [
    { type: 'setWallHeight', levelId: L, metres: 2.6 },
    { type: 'addWalls', levelId: L, walls: room4x3() },
    {
      type: 'addWalls',
      levelId: L,
      walls: [wall('w5', 4, 0, 7, 0), wall('w6', 7, 0, 7, 3), wall('w7', 7, 3, 4, 3)],
    },
    { type: 'addOpenings', levelId: L, openings: [door('d1', 'w2', 0.5, 0.9)] },
    {
      type: 'addOpenings',
      levelId: L,
      openings: [
        {
          id: 'n1',
          type: 'window',
          wallId: 'w6',
          offset: 0.5,
          width: 1.2,
          height: 1.2,
          sillHeight: 0.9,
        },
      ],
    },
    {
      type: 'addLabels',
      levelId: L,
      labels: [
        { id: 't1', position: { x: 1, y: 1 }, text: 'Living room' },
        { id: 't2', position: { x: 5, y: 1 }, text: 'Bedroom' },
      ],
    },
    { type: 'addItems', levelId: L, items: [sofa('sofa', 2, 2.2)] },
    {
      type: 'addItems',
      levelId: L,
      items: [sofa('bed', 5.5, 1.5, { name: 'Bed', baseSize: { x: 1.6, y: 0.5, z: 2 } })],
    },
    { type: 'transformItem', levelId: L, id: 'sofa', rotation: { x: 0, y: Math.PI, z: 0 } },
  ]

  test('builds, describes and converts to a 3D scene', () => {
    const result = applyHomeCommands(home(), commands)
    if (!result.ok) throw new Error(result.reason)
    const facts = describeHome(result.doc).levels[0]
    expect(facts.rooms.map((r) => [r.name, r.type, Math.round(r.area)])).toEqual(
      expect.arrayContaining([
        ['Living room', 'living', 12],
        ['Bedroom', 'bedroom', 9],
      ]),
    )
    expect(facts.conflicts).toEqual([])
    const living = facts.rooms.find((r) => r.name === 'Living room')!
    expect(facts.itemRoom).toEqual({ sofa: living.id, bed: expect.any(String) })

    const scene = homeToSceneV1(result.doc)
    expect(scene.walls).toHaveLength(7)
    expect(scene.walls.find((w) => w.id === 'w2')?.openings?.[0]).toMatchObject({ type: 'door' })
    expect(scene.walls[0].height).toBe(2.6)
    expect(scene.assets?.find((a) => a.id === 'bed')).toMatchObject({
      transform: { position: { x: 5.5, y: 0, z: 1.5 } },
      roomId: expect.any(String),
    })
    expect(scene.rooms).toHaveLength(2)
  })

  test('the commands survive JSON and replay to the same home; undo walks back', () => {
    const replayed = JSON.parse(JSON.stringify(commands)) as unknown[]
    const parsed = replayed.map((raw) => {
      const p = parseHomeCommand(raw)
      if (!p.ok) throw new Error(p.reason)
      return p.command
    })
    expect(applyHomeCommands(home(), parsed)).toEqual(applyHomeCommands(home(), commands))

    let h = startHistory<HomeV1, HomeCommand>(home())
    for (const c of parsed) h = perform(h, c, applyHomeCommand).history
    expect(commandLog(h)).toHaveLength(commands.length)
    const done = h.doc
    for (let i = 0; i < commands.length; i++) h = undo(h)
    expect(h.doc).toEqual(home())
    for (let i = 0; i < commands.length; i++) h = redo(h, applyHomeCommand)
    expect(h.doc).toEqual(done)
  })

  test('parseHomeCommand refuses what is not a command', () => {
    expect(parseHomeCommand({ type: 'explode' })).toMatchObject({ ok: false })
    expect(parseHomeCommand({ type: 'setWallHeight', levelId: L, metres: -1 })).toEqual({
      ok: false,
      reason: expect.stringMatching(/^Not a valid command: metres:/),
    })
    expect(
      parseHomeCommand({ type: 'batch', commands: [{ type: 'rescalePlan', factor: 2 }] }).ok,
    ).toBe(true)
  })
})
