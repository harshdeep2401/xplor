import { useCallback, useMemo, useRef, useState } from 'react'
import { DEFAULT_PIXELS_PER_METRE, DEFAULT_WALL_HEIGHT_M } from '../../editor/canvas/canvasV2'
import {
  canRedo,
  canUndo,
  perform,
  redo as redoStep,
  startHistory,
  undo as undoStep,
  type Applied,
  type History,
} from '../../editor/commands/history'
import { applyPlanCommand } from '../../editor/commands/plan/apply'
import type { PlanCommand, PlanDoc } from '../../editor/commands/plan/commands'

const EMPTY: PlanDoc = {
  elements: [],
  pixelsPerMetre: DEFAULT_PIXELS_PER_METRE,
  wallHeight: DEFAULT_WALL_HEIGHT_M,
}

// The 2D drawing, its undo history and the gesture in progress. The only ways
// the drawing changes (docs/plans/f9-command-layer-design.md):
//   dispatch(cmd)   apply a command: one undo step (or a rejection, and none)
//   preview(cmd)    show what a command would do while a gesture is in
//                   progress (a wall following the mouse); never an undo step.
//                   dispatch, undo and redo end the preview.
//   reset(doc)      a freshly loaded drawing; the history starts there
export function usePlanDocument() {
  const [history, setHistory] = useState<History<PlanDoc, PlanCommand>>(() => startHistory(EMPTY))
  const [previewing, setPreviewing] = useState<PlanCommand | null>(null)
  const [loaded, setLoaded] = useState(false)
  // The latest history, so two dispatches in one event build on each other.
  const latest = useRef(history)

  const replace = useCallback((next: History<PlanDoc, PlanCommand>) => {
    latest.current = next
    setHistory(next)
  }, [])

  const dispatch = useCallback(
    (command: PlanCommand): Applied<PlanDoc> => {
      const { history: next, result } = perform(latest.current, command, applyPlanCommand)
      if (next !== latest.current) replace(next)
      setPreviewing(null)
      return result
    },
    [replace],
  )

  const preview = useCallback((command: PlanCommand | null) => setPreviewing(command), [])

  const reset = useCallback(
    (doc: PlanDoc) => {
      replace(startHistory(doc))
      setPreviewing(null)
      setLoaded(true)
    },
    [replace],
  )

  // Each returns whether it did anything.
  const undo = useCallback(() => {
    if (!canUndo(latest.current)) return false
    replace(undoStep(latest.current))
    setPreviewing(null)
    return true
  }, [replace])

  const redo = useCallback(() => {
    if (!canRedo(latest.current)) return false
    replace(redoStep(latest.current, applyPlanCommand))
    setPreviewing(null)
    return true
  }, [replace])

  // What the canvas draws: the drawing, with the gesture in progress applied.
  const shown = useMemo(() => {
    if (!previewing) return history.doc
    const result = applyPlanCommand(history.doc, previewing)
    return result.ok ? result.doc : history.doc
  }, [history.doc, previewing])

  return {
    doc: history.doc,
    shown,
    dispatch,
    preview,
    reset,
    undo,
    redo,
    // False until a drawing has been loaded (nothing to save yet).
    loaded,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
  }
}

export type PlanEditor = ReturnType<typeof usePlanDocument>
