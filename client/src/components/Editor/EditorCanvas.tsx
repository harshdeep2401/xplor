import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { OrbitControls, TransformControls } from '@react-three/drei'
import * as THREE from 'three'
import type { SceneObject } from '../../types/scene'
import { getMeta, isLocked } from '../../editor/scene/objectMeta'
import { DEFAULT_ROOM, keepInRoom } from '../../editor/scene/room'
import { frameCameraOnBox } from '../../editor/scene/camera'
import { collidersFor, resolveMove } from '../../editor/scene/collision'
import { createRectGridCenterLinesGeometry, createRectGridGeometry } from '../../editor/scene/grid'
import { floorPoint, pickObject } from '../../editor/scene/pick'

interface EditorCanvasProps {
  objects: SceneObject[]
  onSelect: (id: string | null) => void
  selectedId: string | null
  setObjectsRef?: (arr: SceneObject[]) => void
  onTransform?: () => void
  gridWidth?: number
  gridLength?: number
  gridHeight?: number
  initialFocusId?: string
  // Bumped by the parent when a scene is (re)loaded; triggers a one-shot camera
  // frame around all objects. Rule 4: converted plans open fully in view.
  frameKey?: number
  // What the handles on the selected object do: move, rotate or resize it.
  transformMode?: TransformMode
  // Filled in by the canvas: screen point → spot on the floor (y = 0) under it,
  // in editor coordinates, or null when the pointer isn't over the floor.
  floorPickRef?: React.MutableRefObject<FloorPicker | null>
}

export type FloorPicker = (clientX: number, clientY: number) => { x: number; z: number } | null

export type TransformMode = 'translate' | 'rotate' | 'scale'

// Rotation handles turn in 15° steps, so objects line up with walls easily.
const ROTATION_SNAP = THREE.MathUtils.degToRad(15)

const EditorCanvas: React.FC<EditorCanvasProps> = ({
  objects,
  onSelect,
  selectedId,
  setObjectsRef,
  onTransform,
  gridWidth = 10,
  gridLength = 10,
  gridHeight = DEFAULT_ROOM.height,
  initialFocusId,
  frameKey,
  transformMode = 'translate',
  floorPickRef,
}) => {
  const { gl, camera } = useThree()

  useEffect(() => {
    if (!floorPickRef) return
    floorPickRef.current = (clientX, clientY) =>
      floorPoint(camera, gl.domElement.getBoundingClientRect(), clientX, clientY)
    return () => {
      floorPickRef.current = null
    }
  }, [gl, camera, floorPickRef])
  // Auto-focus camera ONCE per focus target (prevents camera jumping on every object update).
  const focusId = initialFocusId ?? null

  const lastAutoFocusIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!focusId) return
    if (lastAutoFocusIdRef.current === focusId) return

    const focusObj = objects.find((o) => o.id === focusId)
    if (!focusObj) return

    const box = new THREE.Box3().setFromObject(focusObj.object3d)
    frameCameraOnBox(camera, box)

    lastAutoFocusIdRef.current = focusId
  }, [focusId, objects, camera])

  // Rule 4: frame the whole scene when it's (re)loaded. Runs once per frameKey
  // change (a discrete load event), not on every object edit, so the user's own
  // camera moves aren't undone. Used for the "Convert → land in 3D" path, where
  // there's no single focus object.
  useEffect(() => {
    if (!frameKey) return
    if (objects.length === 0) return
    const box = new THREE.Box3()
    for (const o of objects) box.expandByObject(o.object3d)
    frameCameraOnBox(camera, box)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey])

  const gridGeometry = useMemo(
    () => createRectGridGeometry(gridWidth, gridLength, 1),
    [gridWidth, gridLength],
  )
  const gridCenterGeometry = useMemo(
    () => createRectGridCenterLinesGeometry(gridWidth, gridLength),
    [gridWidth, gridLength],
  )

  const selectedObject = useMemo(
    () => objects.find((o) => o.id === selectedId),
    [objects, selectedId],
  )

  // Keep external ref updated
  useEffect(() => {
    if (setObjectsRef) setObjectsRef(objects)
  }, [objects, setObjectsRef])

  // Local state: whether a transform control is active (dragging)
  const [isTransforming, setIsTransforming] = useState(false)
  const lastValidPosRef = useRef<Map<string, THREE.Vector3>>(new Map())
  useEffect(() => {
    const so = objects.find((o) => o.id === selectedId)
    if (so) {
      lastValidPosRef.current.set(so.id, so.object3d.position.clone())
    }
  }, [selectedId, objects])

  // The active gizmo; while the pointer is over one of its handles, a click
  // drives the gizmo and must not re-select whatever lies underneath.
  const gizmoRef = useRef<{ axis: string | null; dragging: boolean } | null>(null)

  // Pointer selection
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const gizmo = gizmoRef.current
      if (gizmo && (gizmo.axis || gizmo.dragging)) return
      const hit = pickObject(
        camera,
        gl.domElement.getBoundingClientRect(),
        e.clientX,
        e.clientY,
        objects,
      )
      onSelect(hit ? hit.id : null)
    }

    gl.domElement.addEventListener('pointerdown', handlePointerDown)
    return () => gl.domElement.removeEventListener('pointerdown', handlePointerDown)
  }, [gl, camera, objects, onSelect])

  // Keep the selected object inside the grid volume and stop moves that push it
  // into another object. Placed objects have their origin at the bottom centre,
  // so bounds are taken from the actual box, not from the origin.
  const handleTransform = () => {
    if (!selectedObject) return
    const obj = selectedObject.object3d

    keepInRoom(obj, { width: gridWidth, length: gridLength, height: gridHeight })

    // Collisions only while moving: reverting a position can't undo a rotation
    // or resize, and would leave the object jumping back and forth.
    if (transformMode !== 'translate') {
      onTransform?.()
      return
    }

    const blocked = resolveMove(
      obj,
      lastValidPosRef.current.get(selectedObject.id),
      collidersFor(selectedObject.id, objects),
    )
    if (!blocked) lastValidPosRef.current.set(selectedObject.id, obj.position.clone())

    onTransform?.()
  }

  // Once the plan's walls are in, the grid steps back so the room reads first.
  const hasWalls = objects.some((o) => getMeta(o.object3d)?.kind === 'wall')

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[10, 10, 5]} intensity={0.8} />

      {/* Rectangular grid with consistent 1m cell spacing */}
      <group position={[0, 0.001, 0]}>
        <lineSegments geometry={gridGeometry}>
          <lineBasicMaterial color={0xffffff} transparent opacity={hasWalls ? 0.45 : 0.7} />
        </lineSegments>
        <lineSegments geometry={gridCenterGeometry}>
          <lineBasicMaterial
            color={hasWalls ? 0x2b2b2b : 0x5a5a5a}
            transparent
            opacity={hasWalls ? 0.7 : 0.9}
          />
        </lineSegments>
      </group>

      {/* Allow orbiting unless the user is actively transforming an object */}
      <OrbitControls makeDefault enabled={!isTransforming} />

      {objects.map((o) => {
        const isSelected = o.id === selectedId

        const primitive = (
          <primitive
            key={o.id}
            object={o.object3d}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation()
              onSelect(o.id)
            }}
          />
        )

        // Walls and floors come from the 2D plan: selectable, but no handles.
        return isSelected && !isLocked(o.object3d) ? (
          <TransformControls
            key={o.id}
            ref={gizmoRef as never}
            object={o.object3d}
            mode={transformMode}
            rotationSnap={ROTATION_SNAP}
            // When user starts interacting with the transform, disable orbiting
            onMouseDown={(e?: THREE.Event) => {
              setIsTransforming(true)
              ;(e as unknown as { stopPropagation?: () => void })?.stopPropagation?.()
            }}
            // When mouse is released, re-enable orbiting
            onMouseUp={() => setIsTransforming(false)}
            onChange={handleTransform}
          >
            {primitive}
          </TransformControls>
        ) : (
          primitive
        )
      })}
    </>
  )
}

export default EditorCanvas
