// The 3D view of the editor page (pages/EditorPage): the project's home
// document (F9) in three.js. It only wires the pieces together:
//   document & history  from the page (pages/home/useHomeDocument), shared
//                       with the 2D view; every edit is a command
//   behaviour           pages/editor3d/* (the reconciled scene, placing
//                       things, keyboard, suggestions, exports)
//   rendering           components/Editor/* (navbar, toolbar, canvas, panels)
//   pure logic          editor/home3d (scene reconciler, placement) and @xplor/home
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Canvas } from '@react-three/fiber'
import {
  DEFAULT_AMBIENT,
  editingArea,
  levelRooms,
  roomAt,
  walkObstacles,
  walkStart,
  type HomeCommand,
} from '@xplor/home'
// Type only (erased at build), so the canvas itself stays lazily loaded.
import type { FloorPicker } from '../components/Editor/EditorCanvas'
import Navbar from '../components/Editor/Navbar'
import Toolbar from '../components/Editor/Toolbar'
import SceneList from '../components/Editor/SceneList'
import PropertiesPanel from '../components/Editor/PropertiesPanel'
import SuggestionsPanel from '../components/Editor/SuggestionsPanel'
import AssistantPanel from '../components/Editor/AssistantPanel'
import TransformModeBar from '../components/Editor/TransformModeBar'
import ExportGlbModal from '../components/Editor/ExportGlbModal'
import QualityToggle from '../components/Editor/QualityToggle'
import SceneModeToggle, { type SceneMode } from '../components/Editor/SceneModeToggle'
import { toast } from '../components/toast/toast'
import apiClient from '../services/apiClient'
import { transformCommand } from '../editor/home3d/placement'
import { useHomeScene } from './editor3d/useHomeScene'
import { useSuggestions } from './home/useSuggestions'
import { usePlacement } from './editor3d/usePlacement'
import { useSceneShortcuts } from './editor3d/useSceneShortcuts'
import { useSceneExports } from './editor3d/useSceneExports'
import { useRenderQuality } from './editor3d/useRenderQuality'
import { QUALITY } from '../editor/scene/lighting'
import { WalkSession } from '../editor/walk/walkSession'
import { roomTypeName } from '../services/suggestions'
import type { EditorViewProps } from './EditorPage'
import { useRestyle } from './home/useRestyle'
import RestylePanel from '../components/Editor/RestylePanel'

const EditorCanvas = lazy(() => import('../components/Editor/EditorCanvas'))
// Light, shadows and ambient occlusion (with the post-processing library).
const SceneLighting = lazy(() => import('../components/Editor/SceneLighting'))
// The test hook (camera, "everything loaded", renderer counters) for e2e and
// perf runs only: with VITE_E2E unset the import is dropped from the build.
const SceneProbe =
  import.meta.env.VITE_E2E === '1' ? lazy(() => import('../components/Editor/SceneProbe')) : null

export default function Editor3D({
  projectId,
  project,
  editor,
  assistant,
  saveStatus,
  saveNow,
  onBack,
  viewToggle,
  onEditIn2D,
}: EditorViewProps & { onEditIn2D: () => void }) {
  const { dispatch } = editor
  // The level shown (the first; more levels come later), as committed and as
  // drawn (a handle drag in progress included).
  const level = editor.doc.levels[0]
  const area = useMemo(() => editingArea(level), [level])
  const restyle = useRestyle({ projectId, doc: editor.doc, levelId: level.id, dispatch })
  const scene = useHomeScene()
  const [quality, setQuality] = useRenderQuality()
  useEffect(() => scene.setLightShadows(QUALITY[quality].lightShadows), [scene, quality])

  const [selected, setSelected] = useState<string | null>(null)

  // Edit, Walk (P3.2) or Dollhouse (P3.4, edits as Edit does). Walk starts at
  // walkStart (a front door, else the largest room) each time; the mode isn't
  // stored.
  const [mode, setModeState] = useState<SceneMode>('edit')
  const walking = mode === 'walk'
  const rooms = useMemo(() => levelRooms(level), [level])
  const obstacles = useMemo(() => walkObstacles(level), [level])
  const [walk] = useState(() => new WalkSession([], { position: { x: 0, y: 0 }, heading: 0 }))
  // Walking, the sun comes in through the windows only (P3.3).
  useEffect(() => scene.setCeilingShadows(walking), [scene, walking])
  // An undo / redo while walking changes what blocks.
  useEffect(() => walk.setObstacles(obstacles), [walk, obstacles])
  const setMode = useCallback(
    (next: SceneMode) => {
      if (next === 'walk') {
        walk.setObstacles(obstacles)
        walk.reset(walkStart(level, rooms))
        setSelected(null)
      }
      setModeState(next)
    },
    [walk, obstacles, level, rooms],
  )
  // The room the walker is in, for the label over the view.
  const subscribeWalk = useCallback((changed: () => void) => walk.onChange(changed), [walk])
  const walkRoom = useSyncExternalStore(subscribeWalk, () => {
    if (!walking) return null
    const room = roomAt(rooms, walk.pose().position)
    return room ? (room.name ?? roomTypeName(room.type)) : null
  })
  // Something selected that's gone (undone, deleted) is no longer selected.
  const exists = (id: string | null) =>
    id !== null &&
    (level.items.some((i) => i.id === id) ||
      level.lights.some((g) => g.id === id) ||
      scene.kindOf(id) === 'structure')
  const selectedId = exists(selected) ? selected : null

  // Dispatch and, when the rules say no, tell the user why.
  const run = useCallback(
    (command: HomeCommand) => {
      const result = dispatch(command)
      if (!result.ok) toast.error(result.reason, { id: 'edit-rejected' })
      return result.ok
    },
    [dispatch],
  )

  const suggestions = useSuggestions({ projectId, home: editor.doc })
  // Screen point → floor spot, provided by the canvas (drops land where released).
  const floorPickRef = useRef<FloorPicker | null>(null)
  const place = usePlacement({
    projectId,
    doc: editor.doc,
    level,
    area,
    run,
    select: setSelected,
    floorPickRef,
  })
  const undo = () => editor.undo()
  const redo = () => editor.redo()
  const keys = useSceneShortcuts({
    level,
    selectedId,
    setSelectedId: setSelected,
    run,
    undo,
    redo,
    walking,
  })
  const exports = useSceneExports(() => scene.pickables())

  // The handles move the live object; each move previews the matching command
  // (the rules may clamp it into the room or refuse it: a refused move puts
  // the object back where the last allowed one left it), and letting go
  // commits the last allowed one as one undo step.
  // What's selected, by the document (a just-added item has no object yet).
  const handlesKind = !selectedId
    ? null
    : level.items.some((i) => i.id === selectedId)
      ? 'item'
      : level.lights.some((g) => g.id === selectedId)
        ? 'light'
        : null
  const allowed = useRef<HomeCommand | null>(null)
  const onHandlesChange = () => {
    const obj = selectedId ? scene.objectOf(selectedId) : null
    if (!obj || !selectedId || !handlesKind) return
    const command = transformCommand(level.id, level.elevation, handlesKind, selectedId, obj)
    const result = editor.preview(command)
    if (result?.ok) allowed.current = command
    else scene.sync(selectedId)
  }
  const onHandlesEnd = () => {
    const command = allowed.current
    allowed.current = null
    if (command) run(command)
    else editor.preview(null)
  }

  // Save now, then store a GLB copy of the scene for download (best effort;
  // the server keeps only the newest few).
  const save = async () => {
    if (!(await saveNow())) return
    try {
      const { buildGlbBlob } = await import('../editor/export/exportGLB')
      const form = new FormData()
      form.append('glb', await buildGlbBlob(scene.pickables()), 'scene.glb')
      await apiClient.post(`/projects/${projectId}/glb`, form)
    } catch {
      toast.info('Saved. The downloadable GLB copy could not be updated this time.')
    }
  }

  const ambient = editor.doc.environment?.ambient ?? DEFAULT_AMBIENT
  const transformMode = handlesKind === 'light' ? 'translate' : keys.transformMode
  const hasContent = level.items.length > 0 || level.lights.length > 0

  return (
    <div className="flex flex-col h-screen bg-app text-ink">
      <Navbar
        projectName={project.name}
        subtitle={`${area.width} × ${area.length} × ${area.height} m`}
        saveStatus={saveStatus}
        onBack={onBack}
        onSave={() => void save()}
        onUndo={undo}
        onRedo={redo}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        viewToggle={viewToggle}
        onWalkThrough={() => setMode('walk')}
      />

      <div className="flex flex-1 min-h-0">
        {!walking && (
          <Toolbar
            addCube={() => place.addPrimitive('cube')}
            addSphere={() => place.addPrimitive('sphere')}
            addLight={place.addLight}
            handleFile={place.importFile}
            deleteSelected={keys.deleteSelected}
            exportGLTF={exports.exportGltf}
            exportGLB={exports.glb.show}
            saveToBackend={() => void save()}
            selectedId={handlesKind ? selectedId : null}
            style={editor.doc.style}
            onStyleChange={(style) => run({ type: 'setStyle', style })}
            restyle={
              <RestylePanel level={level} projectStyle={editor.doc.style} restyle={restyle} />
            }
          />
        )}

        <div
          // min-w-0: the canvas shrinks back when the side panels return (Walk → Edit).
          className="relative min-w-0 flex-1"
          data-testid="scene-3d"
          onDragOver={(e) => e.preventDefault()}
          onDrop={walking ? undefined : place.dropAsset}
        >
          {!walking && (
            <TransformModeBar mode={keys.transformMode} onChange={keys.setTransformMode} />
          )}
          <SceneModeToggle mode={mode} onChange={setMode} />
          <QualityToggle quality={quality} onChange={setQuality} />
          {walking ? (
            <>
              {walkRoom && (
                <p
                  role="status"
                  aria-label="Room"
                  className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg bg-surface/80 px-3 py-1.5 text-sm font-semibold text-ink"
                >
                  {walkRoom}
                </p>
              )}
              <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-surface/80 px-3 py-1.5 text-xs text-muted">
                Click the view, then move the mouse to look around (Esc frees the mouse). WASD or
                arrows to walk, Shift to go faster.
              </p>
            </>
          ) : editor.previewRejection ? (
            <p
              role="status"
              className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-danger/90 px-3 py-1.5 text-xs text-white"
            >
              {editor.previewRejection}
            </p>
          ) : (
            !selectedId &&
            hasContent && (
              <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-surface/80 px-3 py-1.5 text-xs text-muted">
                Click an object to select it, then drag its handles.
              </p>
            )
          )}
          {/* PCF: three r184's soft shadow (PCFSoftShadowMap is deprecated).
              frameloop "demand": a frame is drawn only when something changed
              (the scene, the camera, the handles), never while idle. */}
          <Canvas
            frameloop="demand"
            shadows="percentage"
            dpr={QUALITY[quality].dpr}
            camera={{ position: [10, 10, 10], fov: 50 }}
          >
            <Suspense fallback={null}>
              <SceneLighting area={area} ambientIntensity={ambient.intensity} quality={quality} />
              <EditorCanvas
                scene={scene}
                home={editor.shown}
                area={area}
                hasWalls={level.walls.length > 0}
                onSelect={setSelected}
                handlesId={handlesKind ? selectedId : null}
                transformMode={transformMode}
                onHandlesChange={onHandlesChange}
                onHandlesEnd={onHandlesEnd}
                floorPickRef={floorPickRef}
                walk={walking ? walk : null}
                dollhouse={mode === 'dollhouse'}
              />
              {SceneProbe && <SceneProbe scene={scene} walk={walk} setMode={setMode} />}
            </Suspense>
          </Canvas>
        </div>

        {!walking && (
          <div className="w-80 bg-surface border-0 border-l border-solid border-line p-4 overflow-y-auto">
            <AssistantPanel
              assistant={assistant}
              onSend={(message) =>
                void assistant.send(message, {
                  selectedItemId: handlesKind === 'item' ? (selectedId ?? undefined) : undefined,
                  onSuggest: suggestions.setRoomId,
                })
              }
              onApply={() => assistant.apply(setSelected)}
            />
            <SuggestionsPanel
              rooms={suggestions.rooms}
              loading={suggestions.loading}
              error={suggestions.error}
              roomId={suggestions.roomId}
              onRoomChange={suggestions.setRoomId}
              onAdd={(pieces) => void place.addSuggestions(pieces)}
              onRefresh={suggestions.refresh}
            />
            <SceneList level={level} selectedId={selectedId} onSelect={setSelected} />
            <PropertiesPanel
              level={level}
              selectedId={selectedId}
              structureName={selectedId && !handlesKind ? scene.structureName(selectedId) : null}
              run={run}
              onTexture={(id, file) => void place.setTexture(id, file)}
              onEditIn2D={onEditIn2D}
            />
          </div>
        )}
      </div>

      <ExportGlbModal
        open={exports.glb.open}
        name={exports.glb.name}
        onNameChange={exports.glb.setName}
        onCancel={exports.glb.close}
        onExport={() => void exports.glb.confirm()}
      />
    </div>
  )
}
