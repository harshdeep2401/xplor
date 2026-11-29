import { useRef, useState } from 'react'
import Konva from 'konva'
import type { HomeCommand, Level, Point } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import {
  kindOf,
  movableIds,
  newId,
  objectsInBox,
  placeDoor,
  placeLabel,
  snapToWall,
  snapToWallPoints,
  startWall,
  wallEnd,
  windowAlong,
  type Box,
  type WallSnap,
} from '../../editor/plan2d/plan2d'
import type { HomeEditor } from '../home/useHomeDocument'
import type { MeasureTools } from './useMeasureTools'
import type { Selection } from './useSelection'
import type { PlanView } from './planView'
import type { Tool } from './types'

interface PointerDeps {
  level: Level
  view: PlanView
  activeTool: Tool
  editor: Pick<HomeEditor, 'dispatch' | 'preview'>
  selection: Selection
  measure: MeasureTools
}

// A move started on a wall, a piece of furniture, a label or a multi-selection.
// (A single door or window uses Konva's own drag: it slides along walls.)
interface MoveInProgress {
  start: Point
  ids: string[]
  moved: boolean
}

// Everything the mouse does on the plan, per tool: select (click, box, move),
// draw walls and windows by dragging, place doors and labels by clicking,
// measure and calibrate. Every change is a command on the home document: a
// gesture is previewed while it runs and the last allowed preview is
// dispatched, as one undo step, when it ends.
export function usePlanPointer({
  level,
  view,
  activeTool,
  editor,
  selection,
  measure,
}: PointerDeps) {
  const { dispatch, preview } = editor
  const [isDrawing, setIsDrawing] = useState(false)
  // The gesture's latest allowed command, dispatched when it ends.
  const pendingRef = useRef<HomeCommand | null>(null)
  // The wall being drawn, or where a window drag started on its wall.
  const wallStartRef = useRef<Point | null>(null)
  const draftWallRef = useRef<ReturnType<typeof startWall> | null>(null)
  const windowRef = useRef<{ snap: WallSnap; id: string } | null>(null)
  const [draftId, setDraftId] = useState<string | null>(null)
  const [selectionBox, setSelectionBox] = useState<Box | null>(null)
  // The pointer, in plan metres (shown under the plan).
  const [cursor, setCursor] = useState<Point>({ x: 0, y: 0 })
  const moveRef = useRef<MoveInProgress | null>(null)
  // Set when a mouse move just finished, so the click that follows it doesn't
  // change the selection.
  const justMovedRef = useRef(false)
  const threshold = view.snapMetres

  // The pointer in plan metres (on the board). Just { x, y }: it becomes part
  // of what's drawn, and the document's schemas refuse anything extra.
  const planPoint = (e: Konva.KonvaEventObject<MouseEvent>): Point | null => {
    const stage = e.target.getStage()
    const pos = stage?.getPointerPosition()
    if (!stage || !pos) return null
    const scale = stage.scaleX()
    const bx = Math.max(0, Math.min(view.board.width, (pos.x - stage.x()) / scale))
    const by = Math.max(0, Math.min(view.board.height, (pos.y - stage.y()) / scale))
    return view.toMetres({ x: bx, y: by })
  }

  // Which object (if any) a Konva node belongs to: each object's top-level
  // node carries its id as its Konva id.
  const objectIdAt = (node: Konva.Node | null): string | null => {
    while (node && node.getType() !== 'Stage') {
      const id = node.id()
      if (id && kindOf(level, id)) return id
      node = node.getParent()
    }
    return null
  }

  // Show a gesture's command; keep it when the rules allow it.
  const show = (command: HomeCommand) => {
    const result = preview(command)
    if (result?.ok) pendingRef.current = command
  }

  const finish = () => {
    const command = pendingRef.current
    pendingRef.current = null
    wallStartRef.current = null
    windowRef.current = null
    setDraftId(null)
    if (command) dispatch(command)
    else preview(null)
    return command !== null
  }

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = planPoint(e)
    if (!p) return
    justMovedRef.current = false
    pendingRef.current = null

    if (activeTool === 'select') {
      const hitId = objectIdAt(e.target)
      if (!hitId) {
        // Empty board: start a selection box (Shift keeps the current selection).
        if (!e.evt.shiftKey) selection.clearSelection()
        setSelectionBox({ start: p, end: p })
        return
      }
      // Pressing on part of a multi-selection moves all of it; pressing on
      // anything but a door or window moves it.
      const { selectedIds } = selection
      const inGroup = selectedIds.length > 1 && selectedIds.includes(hitId)
      const ids = movableIds(level, inGroup ? selectedIds : [hitId])
      if (!e.evt.shiftKey && ids.length > 0) moveRef.current = { start: p, ids, moved: false }
      return
    }

    if (activeTool === 'measure' || activeTool === 'calibrate') {
      setIsDrawing(true)
      const at = snapToWallPoints(p, level.walls, threshold)
      const line = { startX: at.x, startY: at.y, endX: at.x, endY: at.y }
      if (activeTool === 'measure') measure.setMeasureLine(line)
      else measure.setCalibration(line)
      return
    }

    if (activeTool === 'wall') {
      setIsDrawing(true)
      const wall = startWall(p, level.walls, threshold)
      wallStartRef.current = wall.start
      setDraftId(wall.id)
      // Zero length: shown once the pointer moves.
      draftWallRef.current = wall
    } else if (activeTool === 'window') {
      const snap = snapToWall(p, level.walls, threshold)
      if (!snap) {
        toast.info('Drag along a wall to draw a window.', { id: 'tool-hint' })
        return
      }
      setIsDrawing(true)
      const id = newId('opening')
      windowRef.current = { snap, id }
      setDraftId(id)
    } else if (activeTool === 'door') {
      const door = placeDoor(p, level.walls, threshold)
      if (!door) {
        toast.info('Click on a wall to place a door.', { id: 'tool-hint' })
        return
      }
      const result = dispatch({ type: 'addOpenings', levelId: level.id, openings: [door] })
      if (!result.ok) toast.error(result.reason, { id: 'edit-rejected' })
    } else if (activeTool === 'label') {
      dispatch({ type: 'addLabels', levelId: level.id, labels: [placeLabel(p)] })
    }
  }
  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = planPoint(e)
    if (!p) return
    setCursor({ x: p.x, y: p.y })

    if (selectionBox) {
      setSelectionBox({ ...selectionBox, end: p })
      return
    }

    const move = moveRef.current
    if (move && (e.evt.buttons & 1) === 0) {
      // The button was released outside the canvas: finish the move here.
      moveRef.current = null
      if (move.moved) finish()
      return
    }
    if (move) {
      const dx = p.x - move.start.x
      const dy = p.y - move.start.y
      // Ignore tiny jitters of a plain click (same threshold as Konva's drags).
      const zoom = e.target.getStage()?.scaleX() ?? 1
      if (!move.moved && Math.hypot(dx, dy) * view.ppm * zoom < Konva.dragDistance) return
      move.moved = true
      show({ type: 'moveObjects', levelId: level.id, ids: move.ids, dx, dy })
      return
    }

    if (isDrawing && activeTool === 'measure') {
      measure.setMeasureLine((prev) => {
        if (!prev) return prev
        let { x: endX, y: endY } = snapToWallPoints(p, level.walls, threshold)
        // Shift: straight horizontal or vertical.
        if (e.evt.shiftKey) {
          if (Math.abs(endX - prev.startX) < Math.abs(endY - prev.startY)) endX = prev.startX
          else endY = prev.startY
        }
        return { ...prev, endX, endY }
      })
      return
    }

    if (isDrawing && activeTool === 'calibrate') {
      const at = snapToWallPoints(p, level.walls, threshold)
      measure.setCalibration((prev) => (prev ? { ...prev, endX: at.x, endY: at.y } : prev))
      return
    }

    if (!isDrawing) return
    const draftWall = draftWallRef.current
    if (activeTool === 'wall' && draftWall && wallStartRef.current) {
      const end = wallEnd(wallStartRef.current, p, level.walls, e.evt.shiftKey, threshold)
      if (end.x === draftWall.start.x && end.y === draftWall.start.y) return
      show({ type: 'addWalls', levelId: level.id, walls: [{ ...draftWall, end }] })
    } else if (activeTool === 'window' && windowRef.current) {
      const win = windowAlong(windowRef.current.snap, p, windowRef.current.id)
      if (win) show({ type: 'addOpenings', levelId: level.id, openings: [win] })
    }
  }

  const onMouseUp = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const move = moveRef.current
    if (move) {
      moveRef.current = null
      // One undo step for the whole move.
      if (move.moved) {
        finish()
        justMovedRef.current = true
      }
      return
    }

    if (selectionBox) {
      const boxed = objectsInBox(level, selectionBox)
      // Shift adds the boxed objects to what was already selected.
      selection.setSelection(
        e.evt.shiftKey ? [...new Set([...selection.selectedIds, ...boxed])] : boxed,
      )
      setSelectionBox(null)
      return
    }

    if (isDrawing && (activeTool === 'wall' || activeTool === 'window')) {
      draftWallRef.current = null
      finish()
    }
    setIsDrawing(false)
  }

  // A click on an object. additive (Shift+click): add/remove it to/from the
  // selection. With the Delete tool, the click deletes it.
  const onObjectClick = (id: string, additive = false) => {
    if (justMovedRef.current) {
      // The click that ends a drag-move: keep the selection as it is.
      justMovedRef.current = false
      return
    }
    if (activeTool === 'delete') {
      const result = dispatch({ type: 'removeObjects', levelId: level.id, ids: [id] })
      if (!result.ok) toast.error(result.reason, { id: 'edit-rejected' })
    } else if (additive) {
      const { selectedIds } = selection
      selection.setSelection(
        selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id],
      )
    } else {
      selection.setSelection([id])
    }
  }

  return {
    onMouseDown,
    onMouseMove,
    onMouseUp,
    onObjectClick,
    isDrawing,
    // The wall or window being drawn, while it is (the stage shows its length).
    drawingId: draftId,
    selectionBox,
    cursor,
  }
}
