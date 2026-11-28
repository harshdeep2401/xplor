import { act, renderHook } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import type { EditorElement } from '../../editor/canvas/elements'
import { usePlanDocument } from './usePlanDocument'
import { useSelection } from './useSelection'
import { useMeasureTools } from './useMeasureTools'

const wall = (id: string, x = 0): EditorElement => ({
  id,
  type: 'wall',
  startX: x,
  startY: 0,
  endX: x + 100,
  endY: 0,
  thickness: 30,
})
const door: EditorElement = { id: 'd', type: 'door', x: 0, y: 0, width: 90, height: 4, rotation: 0 }

const plan = (elements: EditorElement[]) => ({ elements, pixelsPerMetre: 100, wallHeight: 2.7 })

describe('usePlanDocument', () => {
  test('commands are undo steps; previews and rejected commands are not', () => {
    const { result } = renderHook(() => usePlanDocument())
    expect(result.current.loaded).toBe(false)
    act(() => result.current.reset(plan([wall('a')])))
    expect(result.current).toMatchObject({ loaded: true, canUndo: false, canRedo: false })

    // Dragging: shown, not committed.
    act(() => result.current.preview({ type: 'moveElements', ids: ['a'], dx: 5, dy: 0 }))
    expect(result.current.shown.elements).toEqual([wall('a', 5)])
    expect(result.current.doc.elements).toEqual([wall('a')])
    expect(result.current.canUndo).toBe(false)

    // Released: one step, and the preview ends.
    act(() => {
      result.current.dispatch({ type: 'moveElements', ids: ['a'], dx: 10, dy: 0 })
    })
    expect(result.current.shown).toBe(result.current.doc)
    expect(result.current.doc.elements).toEqual([wall('a', 10)])

    let refused: { ok: boolean } = { ok: true }
    act(() => {
      refused = result.current.dispatch({ type: 'removeElements', ids: ['ghost'] })
    })
    expect(refused.ok).toBe(false)

    let undone = false
    act(() => {
      undone = result.current.undo()
    })
    expect(undone).toBe(true)
    expect(result.current.doc.elements).toEqual([wall('a')])
    act(() => {
      result.current.redo()
    })
    expect(result.current.doc.elements).toEqual([wall('a', 10)])
    expect(result.current).toMatchObject({ canUndo: true, canRedo: false })
  })

  test('scale and wall height are undoable; a new edit after undo drops the redo', () => {
    const { result } = renderHook(() => usePlanDocument())
    act(() => result.current.reset(plan([wall('a')])))
    act(() => {
      result.current.dispatch({ type: 'setScale', pixelsPerMetre: 40 })
    })
    act(() => {
      result.current.dispatch({ type: 'setWallHeight', metres: 3 })
    })
    act(() => {
      result.current.undo()
    })
    expect(result.current.doc).toMatchObject({ pixelsPerMetre: 40, wallHeight: 2.7 })
    act(() => {
      result.current.dispatch({ type: 'patchElement', id: 'a', patch: { thickness: 50 } })
    })
    expect(result.current.canRedo).toBe(false)
    act(() => {
      result.current.undo()
      result.current.undo()
    })
    expect(result.current.doc).toEqual(plan([wall('a')]))
  })

  test('two dispatches in one event build on each other', () => {
    const { result } = renderHook(() => usePlanDocument())
    act(() => result.current.reset(plan([])))
    act(() => {
      result.current.dispatch({ type: 'addElements', elements: [wall('a')] })
      result.current.dispatch({ type: 'moveElements', ids: ['a'], dx: 1, dy: 0 })
    })
    expect(result.current.doc.elements).toEqual([wall('a', 1)])
  })
})

describe('useSelection', () => {
  function setup() {
    return renderHook(
      () => {
        const history = usePlanDocument()
        const selection = useSelection({
          elements: history.doc.elements,
          dispatch: history.dispatch,
        })
        return { history, selection }
      },
      { initialProps: undefined },
    ).result
  }

  test('one selected vs several; delete, copy/paste with offset, rotate, nudge', () => {
    const result = setup()
    act(() => result.current.history.reset(plan([wall('a'), wall('b', 200), door])))

    act(() => result.current.selection.setSelection(['a']))
    expect(result.current.selection.selectedElement?.id).toBe('a')
    act(() => result.current.selection.setSelection(['a', 'b']))
    expect(result.current.selection.selectedElementId).toBeNull()
    expect(result.current.selection.inMultiSelection('a')).toBe(true)

    // Copy + paste: copies 20 px away, and they become the selection.
    act(() => {
      result.current.selection.copySelection()
    })
    act(() => result.current.selection.pasteClipboard())
    const els = result.current.history.doc.elements
    expect(els).toHaveLength(5)
    expect(els[3]).toMatchObject({ type: 'wall', startX: 20, startY: 20 })
    expect(result.current.selection.selectedIds).toEqual([els[3].id, els[4].id])

    act(() => result.current.selection.nudgeSelection(5, 0))
    expect(result.current.history.doc.elements[3]).toMatchObject({ startX: 25 })

    act(() => result.current.selection.deleteSelection())
    expect(result.current.history.doc.elements.map((e) => e.id)).toEqual(['a', 'b', 'd'])

    act(() => result.current.selection.setSelection(['d']))
    act(() => result.current.selection.rotateSelected())
    expect(result.current.history.doc.elements.find((e) => e.id === 'd')).toMatchObject({
      rotation: 90,
    })
    // Walls don't rotate.
    act(() => result.current.selection.setSelection(['a']))
    act(() => result.current.selection.rotateSelected())
    expect(result.current.history.doc.elements[0]).toEqual(wall('a'))
  })
})

describe('useMeasureTools', () => {
  test('calibration proposes px per metre and applies it rounded to 0.01', () => {
    let applied = 0
    const { result } = renderHook(() => useMeasureTools((v) => (applied = v)))
    act(() => result.current.setCalibration({ startX: 0, startY: 0, endX: 300, endY: 400 }))
    expect(result.current.calibrationPx).toBe(500)
    expect(result.current.canApplyCalibration).toBe(false)
    act(() => result.current.setCalibrationMetres('3'))
    expect(result.current.proposedScale).toBeCloseTo(166.667)
    let ok = false
    act(() => {
      ok = result.current.applyCalibration()
    })
    expect(ok).toBe(true)
    expect(applied).toBe(166.67)
    expect(result.current.calibration).toBeNull()
    expect(result.current.calibrationMetres).toBe('')
  })
})
