import { useCallback, useMemo, useRef, useState } from 'react'
import {
  applyHomeCommand,
  canRedo,
  canUndo,
  emptyHome,
  perform,
  redo as redoStep,
  startHistory,
  undo as undoStep,
  type Applied,
  type History,
  type HomeCommand,
  type HomeV1,
} from '@xplor/home'

// The project's home document (F9, docs/plans/f9-home-document-design.md), its
// undo history and the gesture in progress. Both views (2D and 3D) edit it, and
// these are the only ways it changes:
//   dispatch(cmd)   apply a command: one undo step, or a rejection with a
//                   reason and no step
//   preview(cmd)    show what a command would do while a gesture is in
//                   progress (a wall following the mouse, a sofa being
//                   dragged); never an undo step. A preview the rules reject
//                   keeps showing the last one that was allowed, so a dragged
//                   piece stops at the wall instead of jumping back.
//                   dispatch, undo, redo and preview(null) end it.
//   reset(doc)      a freshly loaded document; the history starts there
export function useHomeDocument() {
  const [history, setHistory] = useState<History<HomeV1, HomeCommand>>(() =>
    startHistory(emptyHome({ wallHeight: 2.7 })),
  )
  const [shownPreview, setShownPreview] = useState<{ doc: HomeV1; command: HomeCommand } | null>(
    null,
  )
  const [previewRejection, setPreviewRejection] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  // The latest history, so two dispatches in one event build on each other.
  const latest = useRef(history)

  const replace = useCallback((next: History<HomeV1, HomeCommand>) => {
    latest.current = next
    setHistory(next)
  }, [])

  const endPreview = useCallback(() => {
    setShownPreview(null)
    setPreviewRejection(null)
  }, [])

  const dispatch = useCallback(
    (command: HomeCommand): Applied<HomeV1> => {
      const { history: next, result } = perform(latest.current, command, applyHomeCommand)
      if (next !== latest.current) replace(next)
      endPreview()
      return result
    },
    [replace, endPreview],
  )

  // Returns what the preview did, so a tool can tell whether it's allowed.
  const preview = useCallback(
    (command: HomeCommand | null): Applied<HomeV1> | null => {
      if (!command) {
        endPreview()
        return null
      }
      const result = applyHomeCommand(latest.current.doc, command)
      if (result.ok) {
        setShownPreview({ doc: result.doc, command })
        setPreviewRejection(null)
      } else {
        setPreviewRejection(result.reason)
      }
      return result
    },
    [endPreview],
  )

  const reset = useCallback(
    (doc: HomeV1) => {
      replace(startHistory(doc))
      endPreview()
      setLoaded(true)
    },
    [replace, endPreview],
  )

  // Each returns whether it did anything.
  const undo = useCallback(() => {
    if (!canUndo(latest.current)) return false
    replace(undoStep(latest.current))
    endPreview()
    return true
  }, [replace, endPreview])

  const redo = useCallback(() => {
    if (!canRedo(latest.current)) return false
    replace(redoStep(latest.current, applyHomeCommand))
    endPreview()
    return true
  }, [replace, endPreview])

  // What the views draw: the document, with the gesture in progress applied.
  const shown = useMemo(() => shownPreview?.doc ?? history.doc, [shownPreview, history.doc])

  return {
    doc: history.doc,
    shown,
    // The command whose result `shown` is (the last allowed preview), if any.
    previewCommand: shownPreview?.command ?? null,
    // Why the latest preview wasn't allowed (e.g. "would be inside a wall").
    previewRejection,
    dispatch,
    preview,
    reset,
    undo,
    redo,
    // False until a document has been loaded (nothing to save yet).
    loaded,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
  }
}

export type HomeEditor = ReturnType<typeof useHomeDocument>
