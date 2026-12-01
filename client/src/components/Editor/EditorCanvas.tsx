import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, TransformControls } from '@react-three/drei'
import * as THREE from 'three'
import type { EditingArea, HomeV1, Point } from '@xplor/home'
import type { HomeScene } from '../../editor/home3d/homeScene'
import { createRectGridCenterLinesGeometry, createRectGridGeometry } from '../../editor/scene/grid'
import { setModelRenderer } from '../../editor/scene/modelLoader'
import { floorPoint, pickObject } from '../../editor/scene/pick'
import { viewSector } from '../../editor/scene/cutaway'
import type { WalkSession } from '../../editor/walk/walkSession'
import WalkControls from './WalkControls'

export type FloorPicker = (clientX: number, clientY: number) => Point | null

export type TransformMode = 'translate' | 'rotate' | 'scale'

interface EditorCanvasProps {
  // The home's 3D objects (editor/home3d/homeScene), reconciled here from
  // `home` (the document as shown: a handle drag in progress included).
  scene: HomeScene
  home: HomeV1
  area: EditingArea
  hasWalls: boolean
  onSelect: (id: string | null) => void
  // The item or light the handles are on, if any.
  handlesId: string | null
  transformMode: TransformMode
  // The handles moved the object (a preview) / were let go (commit it).
  onHandlesChange: () => void
  onHandlesEnd: () => void
  // Filled in by the canvas: screen point → plan point on the floor under it,
  // or null when the pointer isn't over the floor.
  floorPickRef?: React.MutableRefObject<FloorPicker | null>
  // Walk mode (P3.2): the walker's session drives the camera; orbiting,
  // picking, the handles and the floor grid are off. Null in Edit.
  walk?: WalkSession | null
  // Dollhouse (P3.4): orbit from above with the ceilings and the walls in
  // front cut away; editing works as in Edit.
  dollhouse?: boolean
}

// Rotation handles turn in 15° steps, so objects line up with walls easily.
const ROTATION_SNAP = THREE.MathUtils.degToRad(15)
// The dollhouse orbits from above: at least 25° over the horizon.
const DOLLHOUSE_MAX_POLAR = THREE.MathUtils.degToRad(65)

// The 3D view inside the Canvas: the home's objects, the floor grid of its
// editing area, orbiting, click-to-select and the handles on the selection.
// The handles move the live object; the page turns that into commands.
export default function EditorCanvas({
  scene,
  home,
  area,
  hasWalls,
  onSelect,
  handlesId,
  transformMode,
  onHandlesChange,
  onHandlesEnd,
  floorPickRef,
  walk = null,
  dollhouse = false,
}: EditorCanvasProps) {
  const walking = walk !== null
  const { gl, camera, invalidate } = useThree()
  const { centre, width, length, height } = area

  // Reconcile the objects before each paint, in this (the canvas's) render:
  // an object and the handles on it come and go together, so the handles are
  // never left on an object that has left the scene.
  const [revision, setRevision] = useState(0)
  useLayoutEffect(() => () => scene.dispose(), [scene])
  useEffect(() => scene.attachRenderer(gl), [scene, gl])
  // Compressed models' KTX2 textures pick their GPU format from this renderer.
  useEffect(() => {
    setModelRenderer(gl)
    return () => setModelRenderer(null)
  }, [gl])
  // Frames are drawn on demand (Editor3D frameloop): a change to the scene
  // (a model or texture arriving too) asks for one; orbiting and the handles
  // ask for their own.
  useEffect(() => scene.onChange(invalidate), [scene, invalidate])

  // Shadow maps are redrawn only when the scene changed, not every frame:
  // orbiting the camera never changes a shadow.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    return () => {
      gl.shadowMap.autoUpdate = true
    }
  }, [gl])
  // The dollhouse's cut follows the camera's direction (one of eight sectors:
  // walls change only when it crosses into another). Before the shadow check,
  // so a cut that changed is in this frame's shadow maps.
  useEffect(() => {
    if (!dollhouse) return
    invalidate()
    return () => scene.setDollhouse(false)
  }, [scene, dollhouse, invalidate])
  const forward = useMemo(() => new THREE.Vector3(), [])
  const shadowsFor = useRef(-1)
  useFrame(() => {
    if (dollhouse) {
      camera.getWorldDirection(forward)
      scene.setDollhouse(true, viewSector({ x: forward.x, z: forward.z }))
    }
    const version = scene.version()
    if (version === shadowsFor.current) return
    shadowsFor.current = version
    gl.shadowMap.needsUpdate = true
  })
  useLayoutEffect(() => {
    scene.update(home)
    setRevision((r) => r + 1)
  }, [scene, home])
  // `revision`: the object for a just-added id exists after the reconcile.
  const handlesOn = useMemo(
    () => (handlesId ? scene.objectOf(handlesId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene, handlesId, revision],
  )

  useEffect(() => {
    if (!floorPickRef) return
    floorPickRef.current = (clientX, clientY) => {
      const hit = floorPoint(camera, gl.domElement.getBoundingClientRect(), clientX, clientY)
      return hit ? { x: hit.x, y: hit.z } : null
    }
    return () => {
      floorPickRef.current = null
    }
  }, [gl, camera, floorPickRef])

  // Look at the whole area once, when the view opens; after that the camera is
  // the user's.
  const framed = useRef(false)
  useEffect(() => {
    if (framed.current) return
    framed.current = true
    const distance = Math.max(width, length, height, 1) * 1.2 + 2
    camera.position.set(centre.x + distance, distance * 0.6, centre.y + distance)
    camera.lookAt(centre.x, 0, centre.y)
  }, [camera, centre.x, centre.y, width, length, height])

  const gridGeometry = useMemo(() => createRectGridGeometry(width, length, 1), [width, length])
  const gridCenterGeometry = useMemo(
    () => createRectGridCenterLinesGeometry(width, length),
    [width, length],
  )

  // Orbit around the area's middle; a new array only when it moves, so a pan
  // isn't undone on the next render.
  const target = useMemo<[number, number, number]>(
    () => [centre.x, 0, centre.y],
    [centre.x, centre.y],
  )

  // Orbiting stops while the handles are dragged.
  const [isTransforming, setIsTransforming] = useState(false)
  // While the pointer is over one of the handles, a click drives them and must
  // not re-select whatever lies underneath.
  const gizmoRef = useRef<{ axis: string | null; dragging: boolean } | null>(null)

  useEffect(() => {
    if (walking) return
    const handlePointerDown = (e: PointerEvent) => {
      const gizmo = gizmoRef.current
      if (gizmo && (gizmo.axis || gizmo.dragging)) return
      const hit = pickObject(
        camera,
        gl.domElement.getBoundingClientRect(),
        e.clientX,
        e.clientY,
        // Not what the dollhouse cut away: a click goes through to the room.
        scene.pickables().filter((o) => !o.decor && o.object3d.visible),
      )
      onSelect(hit ? hit.id : null)
    }
    gl.domElement.addEventListener('pointerdown', handlePointerDown)
    return () => gl.domElement.removeEventListener('pointerdown', handlePointerDown)
  }, [gl, camera, scene, onSelect, walking])

  return (
    <>
      <group position={[centre.x, 0.001, centre.y]} visible={!walking}>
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

      <OrbitControls
        makeDefault
        enabled={!isTransforming && !walking}
        target={target}
        maxPolarAngle={dollhouse ? DOLLHOUSE_MAX_POLAR : Math.PI}
      />
      {walk && <WalkControls session={walk} />}

      <primitive object={scene.root} />

      {handlesOn && !walking && (
        <TransformControls
          ref={gizmoRef as never}
          object={handlesOn}
          mode={transformMode}
          rotationSnap={ROTATION_SNAP}
          onMouseDown={() => setIsTransforming(true)}
          onMouseUp={() => {
            setIsTransforming(false)
            onHandlesEnd()
          }}
          onObjectChange={onHandlesChange}
        />
      )}
    </>
  )
}
