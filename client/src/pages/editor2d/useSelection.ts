import { useCallback, useMemo, useRef, useState } from 'react'
import { boundsOf, itemSolid, type HomeCommand, type Level } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import { duplicateCommand, kindOf, movableIds } from '../../editor/plan2d/plan2d'
import type { HomeEditor } from '../home/useHomeDocument'

// How far a pasted copy lands from the original, in metres (each paste
// further): at least this, and far enough that copied furniture clears the
// original (it may not overlap it).
const PASTE_OFFSET_M = 0.5

export function pasteStep(level: Level, ids: string[]): number {
  let step = PASTE_OFFSET_M
  for (const item of level.items) {
    if (!ids.includes(item.id)) continue
    const b = boundsOf(itemSolid(item).footprint)
    // Shifted both ways, the copy clears the original once it has cleared it
    // along either axis: the smaller side is enough.
    if (b) step = Math.max(step, Math.min(b.maxX - b.minX, b.maxY - b.minY) + 0.05)
  }
  return step
}

// What's selected on the plan, and the edits that act on the selection
// (delete, copy, paste, duplicate, rotate, nudge), each one command on the
// home document. A rejected edit (e.g. a paste that would overlap furniture)
// changes nothing and says why.
//
// The selection is one clicked object (`selectedId`) or several from a box or
// Shift+click (`multiIds`); `selectedIds` is either as a list.
export function useSelection({
  level,
  dispatch,
}: {
  // The level as committed (not the gesture in progress).
  level: Level
  dispatch: HomeEditor['dispatch']
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [multiIds, setMultiIds] = useState<string[]>([])
  // Copy/paste: what was copied (from the level at the time), and how many
  // times it has been pasted.
  const clipboardRef = useRef<{ level: Level; ids: string[]; pastes: number } | null>(null)

  const selectedIds = useMemo(() => (selectedId ? [selectedId] : multiIds), [selectedId, multiIds])

  const setSelection = useCallback((ids: string[]) => {
    if (ids.length === 1) {
      setSelectedId(ids[0])
      setMultiIds([])
    } else {
      setSelectedId(null)
      setMultiIds(ids)
    }
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedId(null)
    setMultiIds([])
  }, [])

  // Dispatch and, when the rules say no, tell the user why.
  const run = useCallback(
    (command: HomeCommand) => {
      const result = dispatch(command)
      if (!result.ok) toast.error(result.reason, { id: 'edit-rejected' })
      return result.ok
    },
    [dispatch],
  )

  const deleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return
    if (run({ type: 'removeObjects', levelId: level.id, ids: selectedIds })) setSelection([])
  }, [selectedIds, level.id, run, setSelection])

  // Returns false when there's nothing to copy.
  const copySelection = useCallback(() => {
    if (selectedIds.length === 0) return false
    clipboardRef.current = { level, ids: selectedIds, pastes: 0 }
    return true
  }, [level, selectedIds])

  const pasteClipboard = useCallback(() => {
    const clip = clipboardRef.current
    if (!clip) return
    const step = pasteStep(clip.level, clip.ids)
    const copy = duplicateCommand(clip.level, clip.ids, step * (clip.pastes + 1))
    if (!copy) return
    if (run(copy.command)) {
      clip.pastes += 1
      setSelection(copy.ids)
    }
  }, [run, setSelection])

  const duplicateSelection = useCallback(() => {
    if (copySelection()) pasteClipboard()
  }, [copySelection, pasteClipboard])

  // Turn the selected furniture a quarter turn about the vertical.
  const rotateSelected = useCallback(() => {
    const item = level.items.find((i) => i.id === selectedId)
    if (!item) return
    run({
      type: 'transformItem',
      levelId: level.id,
      id: item.id,
      rotation: { ...item.rotation, y: item.rotation.y + Math.PI / 2 },
    })
  }, [level, selectedId, run])

  // Move the selection by (dx, dy) metres, as one undo step. A lone opening
  // slides along its wall instead.
  const nudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (selectedIds.length === 0) return
      const ids = movableIds(level, selectedIds)
      if (ids.length) run({ type: 'moveObjects', levelId: level.id, ids, dx, dy })
    },
    [selectedIds, level, run],
  )

  const isSelected = useCallback(
    (id: string) => selectedId === id || multiIds.includes(id),
    [selectedId, multiIds],
  )

  // Part of a multi-selection (moved as a group).
  const inMultiSelection = useCallback(
    (id: string) => multiIds.length > 1 && multiIds.includes(id),
    [multiIds],
  )

  const selectedKind = selectedId ? kindOf(level, selectedId) : null

  return {
    selectedId,
    setSelectedId,
    selectedIds,
    selectedKind,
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
    run,
  }
}

export type Selection = ReturnType<typeof useSelection>
