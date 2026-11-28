import { useCallback, useMemo, useRef, useState } from 'react'
import { duplicateElements } from '../../editor/canvas/editing'
import type { EditorElement } from '../../editor/canvas/elements'
import type { PlanEditor } from './usePlanDocument'

// How far a pasted copy is offset from the original, in canvas pixels.
const PASTE_OFFSET_PX = 20

// What's selected, and the edits that act on the selection (delete, copy,
// paste, duplicate, rotate, nudge), each one command (editor/commands/plan).
//
// The selection is one clicked element (`selectedElementId`) or several from a
// box or Shift+click (`marqueeSelectionIds`); `selectedIds` is either as a list.
export function useSelection({
  elements,
  dispatch,
}: {
  // The drawing as committed (not the gesture in progress).
  elements: EditorElement[]
  dispatch: PlanEditor['dispatch']
}) {
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null)
  const [marqueeSelectionIds, setMarqueeSelectionIds] = useState<string[]>([])
  // Copy/paste: the copied elements, and how many times they've been pasted
  // (each paste lands a little further away).
  const clipboardRef = useRef<{ elements: typeof elements; pastes: number } | null>(null)

  const selectedIds = useMemo(
    () => (selectedElementId ? [selectedElementId] : marqueeSelectionIds),
    [selectedElementId, marqueeSelectionIds],
  )

  const setSelection = useCallback((ids: string[]) => {
    if (ids.length === 1) {
      setSelectedElementId(ids[0])
      setMarqueeSelectionIds([])
    } else {
      setSelectedElementId(null)
      setMarqueeSelectionIds(ids)
    }
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedElementId(null)
    setMarqueeSelectionIds([])
  }, [])

  const deleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return
    dispatch({ type: 'removeElements', ids: selectedIds })
    setSelection([])
  }, [selectedIds, dispatch, setSelection])

  // Returns false when there's nothing to copy.
  const copySelection = useCallback(() => {
    if (selectedIds.length === 0) return false
    const ids = new Set(selectedIds)
    clipboardRef.current = { elements: elements.filter((el) => ids.has(el.id)), pastes: 0 }
    return true
  }, [elements, selectedIds])

  const pasteClipboard = useCallback(() => {
    const clip = clipboardRef.current
    if (!clip || clip.elements.length === 0) return
    clip.pastes += 1
    const copies = duplicateElements(clip.elements, PASTE_OFFSET_PX * clip.pastes)
    if (dispatch({ type: 'addElements', elements: copies }).ok) {
      setSelection(copies.map((c) => c.id))
    }
  }, [dispatch, setSelection])

  const duplicateSelection = useCallback(() => {
    if (copySelection()) pasteClipboard()
  }, [copySelection, pasteClipboard])

  // Turn the selected door or window a quarter turn.
  const rotateSelected = useCallback(() => {
    const el = elements.find((e) => e.id === selectedElementId)
    if (!el || (el.type !== 'door' && el.type !== 'window')) return
    dispatch({ type: 'patchElement', id: el.id, patch: { rotation: (el.rotation || 0) + 90 } })
  }, [elements, selectedElementId, dispatch])

  // Move the selection by (dx, dy) canvas pixels, as one undo step.
  const nudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (selectedIds.length === 0) return
      dispatch({ type: 'moveElements', ids: selectedIds, dx, dy })
    },
    [selectedIds, dispatch],
  )

  const isSelected = useCallback(
    (id: string) => selectedElementId === id || marqueeSelectionIds.includes(id),
    [selectedElementId, marqueeSelectionIds],
  )

  // Part of a multi-selection (moved as a group, not dragged alone).
  const inMultiSelection = useCallback(
    (id: string) => marqueeSelectionIds.length > 1 && marqueeSelectionIds.includes(id),
    [marqueeSelectionIds],
  )

  return {
    selectedElementId,
    setSelectedElementId,
    selectedIds,
    selectedElement: elements.find((el) => el.id === selectedElementId),
    setSelection,
    clearSelection,
    deleteSelection,
    copySelection,
    pasteClipboard,
    duplicateSelection,
    rotateSelected,
    nudgeSelection,
    isSelected,
    inMultiSelection,
  }
}

export type Selection = ReturnType<typeof useSelection>
