// The 2D view of the editor page (pages/EditorPage): the floor plan of the
// project's home document (F9). It only wires the pieces together:
//   document & history  from the page (pages/home/useHomeDocument, commands
//                       from @xplor/home), shared with the 3D view
//   behaviour           pages/editor2d/* (selection, viewport, pointer tools,
//                       shortcuts, export...)
//   rendering           components/Editor2D/* (top bar, tools, Konva stage,
//                       properties sidebar)
//   pure logic          editor/plan2d (snapping, drawing tools) and @xplor/home
import { useCallback, useMemo, useRef, useState } from 'react'
import Konva from 'konva'
import { describeLevel, editingArea, type HomeCommand } from '@xplor/home'
import type { ImportResult } from '../types/api'
import { allIds, fitOnWall, formatMetres, snapToWall } from '../editor/plan2d/plan2d'
import { toast } from '../components/toast/toast'
import Topbar2D from '../components/Editor2D/Topbar2D'
import ImportBanner from '../components/Editor2D/ImportBanner'
import ToolPalette from '../components/Editor2D/ToolPalette'
import FurniturePanel from '../components/Editor2D/FurniturePanel'
import { ASSET_DRAG_TYPE } from '../components/Editor/AssetList'
import PlanStage from '../components/Editor2D/PlanStage'
import PropertiesSidebar from '../components/Editor2D/PropertiesSidebar'
import type { ObjectInteraction } from '../components/Editor2D/shapes/interaction'
import type { EditorViewProps } from './EditorPage'
import { useSelection } from './editor2d/useSelection'
import { useViewport } from './editor2d/useViewport'
import { useMeasureTools } from './editor2d/useMeasureTools'
import { usePlanPointer } from './editor2d/usePlanPointer'
import { useShortcuts2D } from './editor2d/useShortcuts2D'
import { useExportPng } from './editor2d/useExportPng'
import { useTraceImage } from './editor2d/useTraceImage'
import { planViewOf, stageToBoard } from './editor2d/planView'
import { assetFromDrag, useAddFurniture } from './home/useAddFurniture'
import { useRestyle } from './home/useRestyle'
import RestylePanel from '../components/Editor/RestylePanel'
import SuggestionsPanel from '../components/Editor/SuggestionsPanel'
import AssistantPanel from '../components/Editor/AssistantPanel'
import { useSuggestions } from './home/useSuggestions'
import type { Tool } from './editor2d/types'
import '../styles/editor.css'

// Trackpads report tiny finger movements while clicking; treat them as clicks.
Konva.dragDistance = 5

function Editor2D({
  projectId,
  project,
  editor,
  assistant,
  saveStatus,
  onBack,
  viewToggle,
  importResult: initialImportResult,
}: EditorViewProps & { importResult: ImportResult | null }) {
  const [importResult, setImportResult] = useState(initialImportResult)

  // Every change to the document is a command (@xplor/home).
  const { dispatch } = editor
  // The level shown (the first; more levels come later).
  const level = editor.doc.levels[0]
  const shownLevel = editor.shown.levels[0]

  const selection = useSelection({ level, dispatch })
  const restyle = useRestyle({ projectId, doc: editor.doc, levelId: level.id, dispatch })
  const { run } = selection
  const view = useMemo(
    () =>
      planViewOf(editor.doc, {
        canvasWidth: project.canvasWidth,
        canvasHeight: project.canvasHeight,
        type: project.type,
        scalePixelsPerMeter: project.scalePixelsPerMeter,
      }),
    [editor.doc, project],
  )

  // Calibrating and the top bar's scale both resize the plan (and its trace).
  const rescalePlan = useCallback((factor: number) => run({ type: 'rescalePlan', factor }), [run])
  const measure = useMeasureTools(rescalePlan)

  const [activeTool, setActiveTool] = useState<Tool>('select')
  const stageRef = useRef<Konva.Stage | null>(null)
  const { width: boardWidth, height: boardHeight } = view.board
  const board = useMemo(
    () => ({ canvasWidth: boardWidth, canvasHeight: boardHeight }),
    [boardWidth, boardHeight],
  )
  const viewport = useViewport(board, stageRef)

  // Trace layer (uploaded floor plan).
  const traceImage = useTraceImage(project.floorPlanUrl)
  const [showTrace, setShowTrace] = useState(true)
  const [traceOpacity, setTraceOpacity] = useState(0.5)

  const pointer = usePlanPointer({ level, view, activeTool, editor, selection, measure })
  const exportPlan = useMemo(() => ({ name: project.name, ...board }), [project.name, board])
  const exportPng = useExportPng(stageRef, exportPlan, {
    id: selection.selectedId,
    set: selection.setSelectedId,
  })

  const { setSelectedId, clearSelection } = selection
  const undo = useCallback(() => {
    if (editor.undo()) setSelectedId(null)
  }, [editor, setSelectedId])
  const redo = useCallback(() => {
    if (editor.redo()) setSelectedId(null)
  }, [editor, setSelectedId])

  const { setMeasureLine } = measure
  const escape = useCallback(() => {
    clearSelection()
    setMeasureLine(null)
    setActiveTool('select')
  }, [clearSelection, setMeasureLine])

  // Furniture from the library: a click adds it in the middle of the view, a
  // drag where it is dropped; either way at the nearest free spot (the rules
  // keep it out of walls and other furniture), then it is selected.
  const area = useMemo(() => editingArea(level), [level])
  const furniture = useAddFurniture({
    doc: editor.doc,
    level,
    area,
    run,
    select: (id) => {
      setActiveTool('select')
      selection.setSelection([id])
    },
  })
  // Furniture suggestions (P6.3): the same panel and adds as in 3D.
  const suggestions = useSuggestions({ projectId, home: editor.doc })
  const stageView = {
    x: viewport.stagePosition.x,
    y: viewport.stagePosition.y,
    scale: viewport.stageScale,
  }
  const addAtViewCentre = (asset: Parameters<typeof furniture.addAsset>[0]) => {
    const middle = { x: viewport.viewport.width / 2, y: viewport.viewport.height / 2 }
    void furniture.addAsset(asset, view.toMetres(stageToBoard(middle, stageView)))
  }
  const onFurnitureDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onFurnitureDrop = (e: React.DragEvent) => {
    const asset = assetFromDrag(e.dataTransfer)
    const stage = stageRef.current
    if (!asset || !stage) return
    e.preventDefault()
    const box = stage.container().getBoundingClientRect()
    const at = stageToBoard({ x: e.clientX - box.left, y: e.clientY - box.top }, stageView)
    void furniture.addAsset(asset, view.toMetres(at))
  }

  const ids = useMemo(() => allIds(level), [level])
  useShortcuts2D({ selection, allIds: ids, undo, redo, zoomBy: viewport.zoomBy, escape })

  // What's in a conflict on the level shown (furniture in a wall...): drawn red.
  const conflicted = useMemo(() => {
    const set = new Set<string>()
    for (const c of describeLevel(shownLevel).conflicts) {
      if (c.kind === 'itemInWall' || c.kind === 'itemOutsideRooms') set.add(c.itemId)
      if (c.kind === 'itemsOverlap') c.itemIds.forEach((id) => set.add(id))
    }
    return set
  }, [shownLevel])

  const selectTool = (tool: Tool) => {
    if (tool !== 'calibrate') measure.clearCalibration()
    if (tool !== 'measure') measure.setMeasureLine(null)
    setActiveTool(tool)
  }

  const applyCalibration = () => {
    if (measure.applyCalibration()) setActiveTool('select')
  }

  // A door or window dropped at a board point: onto the nearest wall there.
  const onOpeningDrop = (id: string, boardPoint: { x: number; y: number }) => {
    const opening = level.openings.find((o) => o.id === id)
    const snap = snapToWall(view.toMetres(boardPoint), level.walls, view.snapMetres * 2)
    if (!opening || !snap) return false
    const offset = fitOnWall(snap.wall, snap.offset, opening.width)
    if (offset === null) {
      toast.error('That wall is too short for this opening.', { id: 'edit-rejected' })
      return false
    }
    const command: HomeCommand = {
      type: 'updateOpening',
      levelId: level.id,
      id,
      patch: { wallId: snap.wall.id, offset },
    }
    return run(command)
  }

  const ctx: ObjectInteraction = {
    onObjectClick: pointer.onObjectClick,
    draggable: (id) =>
      activeTool === 'select' &&
      !selection.inMultiSelection(id) &&
      level.openings.some((o) => o.id === id),
    isSelected: selection.isSelected,
    inConflict: (id) => conflicted.has(id),
    view,
  }

  return (
    <div className="editor-container">
      <Topbar2D
        projectName={project.name}
        saveStatus={saveStatus}
        onBack={onBack}
        viewToggle={viewToggle}
        pixelsPerMetre={Number(view.ppm.toFixed(2))}
        onPixelsPerMetreChange={(ppm) => {
          if (ppm > 0) rescalePlan(view.ppm / ppm)
        }}
        wallHeight={level.wallHeight}
        onWallHeightChange={(metres) =>
          metres > 0 && run({ type: 'setWallHeight', levelId: level.id, metres })
        }
        hasTrace={Boolean(project.floorPlanUrl)}
        showTrace={showTrace}
        onShowTraceChange={setShowTrace}
        traceOpacity={traceOpacity}
        onTraceOpacityChange={setTraceOpacity}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onUndo={undo}
        onRedo={redo}
        zoomPercent={Math.round(viewport.stageScale * 100)}
        onZoomIn={() => viewport.zoomBy(1.2)}
        onZoomOut={() => viewport.zoomBy(1 / 1.2)}
        onFit={viewport.fitToScreen}
        onExport={exportPng}
      />

      {importResult && (
        <ImportBanner result={importResult} onDismiss={() => setImportResult(null)} />
      )}

      <div className="editor-main">
        <ToolPalette activeTool={activeTool} onSelect={selectTool}>
          <FurniturePanel
            onPick={addAtViewCentre}
            style={editor.doc.style}
            onStyleChange={(style) => {
              const result = dispatch({ type: 'setStyle', style })
              if (!result.ok) toast.error(result.reason, { id: 'edit-rejected' })
            }}
            restyle={
              <RestylePanel level={level} projectStyle={editor.doc.style} restyle={restyle} />
            }
          />
        </ToolPalette>

        <div
          className="editor-canvas-wrapper"
          ref={viewport.setCanvasArea}
          onDragOver={onFurnitureDragOver}
          onDrop={onFurnitureDrop}
        >
          <PlanStage
            stageRef={stageRef}
            size={viewport.viewport}
            scale={viewport.stageScale}
            position={viewport.stagePosition}
            level={shownLevel}
            trace={{ image: traceImage, show: showTrace, opacity: traceOpacity }}
            ctx={ctx}
            drawingId={pointer.drawingId}
            onOpeningDrop={onOpeningDrop}
            overlays={{
              calibration: activeTool === 'calibrate' ? measure.calibration : null,
              measureLine: activeTool === 'measure' ? measure.measureLine : null,
              selectionBox: pointer.selectionBox,
            }}
            onMouseDown={pointer.onMouseDown}
            onMouseMove={pointer.onMouseMove}
            onMouseUp={pointer.onMouseUp}
            onWheel={viewport.handleWheel}
            onBackgroundDoubleClick={() => {
              setActiveTool('select')
              setSelectedId(null)
            }}
          />
          {editor.previewRejection && (
            <div className="plan-hint" role="status">
              {editor.previewRejection}
            </div>
          )}
        </div>

        <PropertiesSidebar
          activeTool={activeTool}
          pixelsPerMetre={view.ppm}
          measure={measure}
          onApplyCalibration={applyCalibration}
          level={level}
          selectedCount={selection.selectedIds.length}
          selected={
            selection.selectedId && selection.selectedKind
              ? { id: selection.selectedId, kind: selection.selectedKind }
              : null
          }
          run={run}
          onDuplicate={selection.duplicateSelection}
          onDelete={selection.deleteSelection}
          assistant={
            <AssistantPanel
              assistant={assistant}
              onSend={(message) =>
                void assistant.send(message, {
                  selectedItemId:
                    selection.selectedKind === 'item'
                      ? (selection.selectedId ?? undefined)
                      : undefined,
                  onSuggest: suggestions.setRoomId,
                })
              }
              onApply={() =>
                assistant.apply((id) => {
                  setActiveTool('select')
                  selection.setSelection([id])
                })
              }
            />
          }
          suggestions={
            <SuggestionsPanel
              rooms={suggestions.rooms}
              loading={suggestions.loading}
              error={suggestions.error}
              roomId={suggestions.roomId}
              onRoomChange={suggestions.setRoomId}
              onAdd={(pieces) => void furniture.addSuggestions(pieces)}
              onRefresh={suggestions.refresh}
            />
          }
        />
      </div>

      {/* Pointer position in metres */}
      <div className="coords-display">
        <span>X: {formatMetres(pointer.cursor.x)}</span>
        <span className="coords-sep">|</span>
        <span>Y: {formatMetres(pointer.cursor.y)}</span>
      </div>
    </div>
  )
}

export default Editor2D
