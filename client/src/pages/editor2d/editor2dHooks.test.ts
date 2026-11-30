import { act, renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { emptyHome, type HomeCommand, type HomeV1, type Wall } from '@xplor/home'
import { useHomeDocument } from '../home/useHomeDocument'
import { useSelection } from './useSelection'
import { useMeasureTools } from './useMeasureTools'
import { stageToBoard } from './planView'

vi.mock('../../components/toast/toast', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const L = 'level-1'
const wall = (id: string, x = 0): Wall => ({
  id,
  start: { x, y: 0 },
  end: { x: x + 4, y: 0 },
  thickness: 0.2,
})
const sofa = (id: string, x: number, y = 2) => ({
  id,
  kind: 'model' as const,
  source: '/sofa.glb',
  baseSize: { x: 2, y: 0.8, z: 0.9 },
  position: { x, y, elevation: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})
const home = (): HomeV1 => emptyHome({ wallHeight: 2.7 })

describe('useHomeDocument', () => {
  test('commands are undo steps; previews and rejected commands are not', () => {
    const { result } = renderHook(() => useHomeDocument())
    act(() => result.current.reset(home()))
    expect(result.current.loaded).toBe(true)

    act(() => {
      result.current.preview({ type: 'addWalls', levelId: L, walls: [wall('a')] })
    })
    expect(result.current.shown.levels[0].walls).toHaveLength(1)
    expect(result.current.doc.levels[0].walls).toHaveLength(0)
    expect(result.current.canUndo).toBe(false)

    act(() => {
      result.current.dispatch({ type: 'addWalls', levelId: L, walls: [wall('a')] })
    })
    expect(result.current.doc.levels[0].walls).toHaveLength(1)
    expect(result.current.previewCommand).toBeNull()

    let rejected: ReturnType<typeof result.current.dispatch> | undefined
    act(() => {
      rejected = result.current.dispatch({ type: 'addWalls', levelId: L, walls: [wall('a')] })
    })
    expect(rejected).toMatchObject({ ok: false, reason: expect.stringMatching(/taken/) })

    act(() => {
      result.current.undo()
    })
    expect(result.current.doc.levels[0].walls).toHaveLength(0)
    expect(result.current.canRedo).toBe(true)
    act(() => {
      result.current.redo()
    })
    expect(result.current.doc.levels[0].walls).toHaveLength(1)
    let nothing = true
    act(() => {
      result.current.redo()
      nothing = result.current.undo() && result.current.undo()
    })
    expect(nothing).toBe(false) // only one step to undo
  })

  test('a rejected preview keeps the last allowed one and says why', () => {
    const { result } = renderHook(() => useHomeDocument())
    act(() =>
      result.current.reset({
        ...home(),
        levels: [{ ...home().levels[0], items: [sofa('a', 0), sofa('b', 4)] }],
      }),
    )
    const move = (dx: number): HomeCommand => ({
      type: 'moveObjects',
      levelId: L,
      ids: ['a'],
      dx,
      dy: 0,
    })
    act(() => {
      result.current.preview(move(1))
    })
    expect(result.current.shown.levels[0].items[0].position.x).toBe(1)
    act(() => {
      result.current.preview(move(3)) // onto the other sofa
    })
    expect(result.current.shown.levels[0].items[0].position.x).toBe(1)
    expect(result.current.previewCommand).toEqual(move(1))
    expect(result.current.previewRejection).toMatch(/overlap/)
    act(() => {
      result.current.preview(null)
    })
    expect(result.current.shown).toBe(result.current.doc)
    expect(result.current.previewRejection).toBeNull()
  })

  test('two dispatches in one event build on each other', () => {
    const { result } = renderHook(() => useHomeDocument())
    act(() => result.current.reset(home()))
    act(() => {
      result.current.dispatch({ type: 'addWalls', levelId: L, walls: [wall('a')] })
      result.current.dispatch({ type: 'addWalls', levelId: L, walls: [wall('b', 10)] })
    })
    expect(result.current.doc.levels[0].walls.map((w) => w.id)).toEqual(['a', 'b'])
  })
})

describe('useSelection', () => {
  const setup = () => {
    const doc = renderHook(() => useHomeDocument())
    act(() =>
      doc.result.current.reset({
        ...home(),
        levels: [
          {
            ...home().levels[0],
            walls: [wall('w1'), wall('w2', 10)],
            openings: [
              { id: 'd', type: 'door', wallId: 'w1', offset: 0.5, width: 0.9, height: 2.1 },
            ],
            // Between the two walls, inside the editing area (y -2..2).
            items: [sofa('s', 7, -1)],
          },
        ],
      }),
    )
    const sel = renderHook(() =>
      useSelection({
        level: doc.result.current.doc.levels[0],
        dispatch: doc.result.current.dispatch,
      }),
    )
    const rerender = () => sel.rerender()
    return { doc, sel, rerender }
  }

  test('one selected vs several; kinds; copy/paste; nudge leaves openings on their walls', () => {
    const { doc, sel, rerender } = setup()
    act(() => sel.result.current.setSelection(['w1']))
    expect(sel.result.current.selectedId).toBe('w1')
    expect(sel.result.current.selectedKind).toBe('wall')
    act(() => sel.result.current.setSelection(['w1', 'd']))
    expect(sel.result.current.selectedId).toBeNull()
    expect(sel.result.current.inMultiSelection('d')).toBe(true)

    // Nudge: the wall moves, its door rides along (not moved on its own).
    act(() => sel.result.current.nudgeSelection(0.05, 0))
    rerender()
    expect(doc.result.current.doc.levels[0].walls[0].start.x).toBeCloseTo(0.05)

    // Copy the wall and its door, paste twice: each copy a bit further.
    act(() => {
      sel.result.current.copySelection()
    })
    act(() => sel.result.current.pasteClipboard())
    rerender()
    act(() => sel.result.current.pasteClipboard())
    rerender()
    const level = doc.result.current.doc.levels[0]
    expect(level.walls).toHaveLength(4)
    expect(level.openings).toHaveLength(3)
    expect(level.walls[3].start.x).toBeCloseTo(1.05)
  })

  test('delete takes a wall with its door; R turns furniture a quarter turn', () => {
    const { doc, sel, rerender } = setup()
    act(() => sel.result.current.setSelection(['s']))
    act(() => sel.result.current.rotateSelected())
    rerender()
    expect(doc.result.current.doc.levels[0].items[0].rotation.y).toBeCloseTo(Math.PI / 2)

    act(() => sel.result.current.setSelection(['w1']))
    rerender()
    act(() => sel.result.current.deleteSelection())
    rerender()
    expect(doc.result.current.doc.levels[0].openings).toEqual([])
    expect(sel.result.current.selectedIds).toEqual([])
  })

  test('with nothing (or nothing movable) selected, the edits do nothing', () => {
    const { doc, sel, rerender } = setup()
    act(() => {
      sel.result.current.deleteSelection()
      sel.result.current.nudgeSelection(1, 0)
      sel.result.current.pasteClipboard() // nothing copied yet
      sel.result.current.rotateSelected()
    })
    expect(sel.result.current.copySelection()).toBe(false)
    // A lone door: not nudged on its own, not copied without its wall.
    act(() => sel.result.current.setSelection(['d']))
    rerender()
    act(() => sel.result.current.nudgeSelection(1, 0))
    act(() => sel.result.current.rotateSelected()) // not furniture
    act(() => sel.result.current.duplicateSelection())
    expect(doc.result.current.canUndo).toBe(false)
    expect(sel.result.current.isSelected('d')).toBe(true)
    act(() => sel.result.current.clearSelection())
    expect(sel.result.current.isSelected('d')).toBe(false)
  })

  test('duplicate copies and selects the copy', () => {
    const { doc, sel, rerender } = setup()
    act(() => sel.result.current.setSelection(['s']))
    rerender()
    act(() => sel.result.current.duplicateSelection())
    rerender()
    expect(doc.result.current.doc.levels[0].items).toHaveLength(2)
    expect(sel.result.current.selectedId).toMatch(/^item_/)
  })

  test('a rejected edit is reported and changes nothing', async () => {
    const { toast } = await import('../../components/toast/toast')
    const { doc, sel } = setup()
    let ok = true
    act(() => {
      ok = sel.result.current.run({ type: 'removeObjects', levelId: L, ids: ['ghost'] })
    })
    expect(ok).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('No object with the id ghost.', expect.anything())
    expect(doc.result.current.canUndo).toBe(false)
  })
})

describe('useMeasureTools', () => {
  test('calibration rescales the plan by real length / measured length', () => {
    const rescale = vi.fn(() => true)
    const { result } = renderHook(() => useMeasureTools(rescale))
    act(() => result.current.setCalibration({ startX: 0, startY: 0, endX: 2, endY: 0 }))
    expect(result.current.canApplyCalibration).toBe(false)
    act(() => result.current.setCalibrationMetres('3'))
    expect(result.current.calibrationLength).toBe(2)
    expect(result.current.proposedFactor).toBe(1.5)
    let applied = false
    act(() => {
      applied = result.current.applyCalibration()
    })
    expect(applied).toBe(true)
    expect(rescale).toHaveBeenCalledWith(1.5)
    expect(result.current.calibration).toBeNull()
  })

  test('a rejected rescale keeps the line; measuring is in metres', () => {
    const { result } = renderHook(() => useMeasureTools(() => false))
    act(() => {
      result.current.setCalibration({ startX: 0, startY: 0, endX: 1, endY: 0 })
      result.current.setCalibrationMetres('2')
    })
    act(() => {
      result.current.applyCalibration()
    })
    expect(result.current.calibration).not.toBeNull()
    act(() => result.current.setMeasureLine({ startX: 0, startY: 0, endX: 3, endY: 4 }))
    expect(result.current.measureMetres).toBe(5)
  })
})

describe('stageToBoard', () => {
  test('undoes the stage pan and zoom: a point on screen → board pixels', () => {
    expect(stageToBoard({ x: 300, y: 200 }, { x: 100, y: 50, scale: 2 })).toEqual({ x: 100, y: 75 })
    expect(stageToBoard({ x: 0, y: 0 }, { x: 0, y: 0, scale: 1 })).toEqual({ x: 0, y: 0 })
  })
})
