import * as THREE from 'three'
import type { SceneObject } from '../../types/scene'
import { computeWallPieces } from './wallPieces'
import type { SceneV1, SceneV1Room, SceneV1Wall } from '../../types/contracts'

// Builds the walls and floors of the 3D view (Three.js meshes) from a scene-v1
// (derived from the home document by @xplor/home homeToSceneV1): each wall
// becomes a group of boxes with its door/window openings carved out, and each
// room a flat floor. Items and lights are built by editor/home3d/homeScene.

// The parts of scene-v1 we render. Read defensively: the payload comes from
// storage, so any part may be missing.
type RenderedScene = Partial<Pick<SceneV1, 'walls' | 'rooms' | 'materials'>>

const FALLBACK_WALL_COLOR = '#e8e8e8'
const FLOOR_COLOR = '#cfcfcf'
// Lift floors a hair above y=0 so they don't z-fight with the ground grid.
const FLOOR_Y = 0.01

export function buildSceneObjectsFromSceneV1(scene: unknown): SceneObject[] {
  const s = (scene ?? {}) as RenderedScene
  const walls = s.walls ?? []
  const wallColor = s.materials?.[0]?.color ?? FALLBACK_WALL_COLOR

  // World coordinates are the plan's own (plan x, y = world x, z): no recentring.
  const centre = { x: 0, z: 0 }

  const wallObjects: SceneObject[] = walls.map((wall) => {
    const material = new THREE.MeshStandardMaterial({ color: wallColor })

    // If the wall has a non-zero curvature (arc bulge in metres), build an
    // arc-extruded mesh instead of a flat box so the 3D view matches the 2D plan.
    if (wall.curvature && Math.abs(wall.curvature) > 0.001) {
      const group = buildCurvedWallGroup(wall, material, centre)
      return { id: wall.id, name: `Wall ${wall.id}`, object3d: group }
    }

    const dx = wall.end.x - wall.start.x
    const dz = wall.end.z - wall.start.z
    const length = Math.hypot(dx, dz)

    // A wall is a Group whose local frame runs along its length (+X) from the wall
    // start, +Y up, +Z across its thickness. Positioned at the (recentred) start
    // and rotated to the wall's heading, so piece boxes can be placed in local
    // coordinates. One Group = one selectable wall in the editor.
    const group = new THREE.Group()
    group.position.set(wall.start.x - centre.x, 0, wall.start.z - centre.z)
    group.rotation.y = -Math.atan2(dz, dx)

    const pieces = computeWallPieces({
      length,
      height: wall.height,
      openings: wall.openings,
    })
    for (const p of pieces) {
      const boxLen = p.uEnd - p.uStart
      const boxH = p.yTop - p.yBottom
      if (boxLen <= 0 || boxH <= 0) continue
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(boxLen, boxH, wall.thickness), material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      // Local: along-length midpoint, vertical midpoint, centred across thickness.
      mesh.position.set((p.uStart + p.uEnd) / 2, (p.yBottom + p.yTop) / 2, 0)
      group.add(mesh)
    }

    return { id: wall.id, name: `Wall ${wall.id}`, object3d: group }
  })

  // Room floors (from converter room-loop detection). Rendered as flat filled
  // polygons on the floor plane, recentred like the walls.
  const floorObjects: SceneObject[] = (s.rooms ?? [])
    .map((room) => buildFloor(room, centre))
    .filter((o): o is SceneObject => o !== null)

  return [...wallObjects, ...floorObjects]
}

// ---------------------------------------------------------------------------
// Curved wall builder
// ---------------------------------------------------------------------------
// Builds a Group containing an arc-extruded wall mesh. The curvature value is
// the perpendicular bulge (metres) at the chord midpoint — positive bulges to
// the left of the chord direction (start → end), matching the 2D canvas convention.
//
// Strategy: sample a QuadraticBezierCurve3 at N points to get the centreline,
// then at each sample build a thin box segment aligned to the local tangent.
// This gives a smooth curved appearance without needing a custom BufferGeometry.
function buildCurvedWallGroup(
  wall: SceneV1Wall,
  material: THREE.MeshStandardMaterial,
  centre: { x: number; z: number },
): THREE.Group {
  const SEGMENTS = 32

  const sx = wall.start.x - centre.x
  const sz = wall.start.z - centre.z
  const ex = wall.end.x - centre.x
  const ez = wall.end.z - centre.z

  // Midpoint of the chord
  const mx = (sx + ex) / 2
  const mz = (sz + ez) / 2

  // Perpendicular unit vector (left of start→end in the XZ plane)
  const dx = ex - sx
  const dz = ez - sz
  const chordLen = Math.hypot(dx, dz)
  const perpX = -dz / (chordLen || 1)
  const perpZ = dx / (chordLen || 1)

  // Quadratic Bezier control point: chord midpoint + curvature offset
  // (curvature is already converted to metres by the backend converter)
  const curv = wall.curvature ?? 0
  const cpx = mx + perpX * curv
  const cpz = mz + perpZ * curv

  // Build the arc as a quadratic Bezier in the XZ plane (Y is always 0/wall height)
  const startPt = new THREE.Vector3(sx, 0, sz)
  const ctrlPt = new THREE.Vector3(cpx, 0, cpz)
  const endPt = new THREE.Vector3(ex, 0, ez)
  const curve = new THREE.QuadraticBezierCurve3(startPt, ctrlPt, endPt)

  const pts = curve.getPoints(SEGMENTS) // SEGMENTS+1 points

  const group = new THREE.Group()
  const h = wall.height
  const t = wall.thickness

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const segDx = b.x - a.x
    const segDz = b.z - a.z
    const segLen = Math.hypot(segDx, segDz)
    if (segLen < 1e-6) continue

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, h, t), material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    // Centre of segment, at half wall height
    mesh.position.set((a.x + b.x) / 2, h / 2, (a.z + b.z) / 2)
    // Rotate each box to align with the segment direction in XZ
    mesh.rotation.y = -Math.atan2(segDz, segDx)
    group.add(mesh)
  }

  return group
}

function buildFloor(room: SceneV1Room, centre: { x: number; z: number }): SceneObject | null {
  const pts = room.floorPolygon
  if (!pts || pts.length < 3) return null

  // Build the outline in the shape's XY plane (x = world x, y = world z), recentred.
  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x - centre.x, pts[0].z - centre.z)
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x - centre.x, pts[i].z - centre.z)
  }
  shape.closePath()

  const geometry = new THREE.ShapeGeometry(shape)
  const material = new THREE.MeshStandardMaterial({
    color: FLOOR_COLOR,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  // Rotate the XY shape down onto the XZ floor plane: (x, y) → (x, 0, y).
  mesh.rotation.x = Math.PI / 2
  mesh.position.y = FLOOR_Y

  const label = room.name ? `Floor: ${room.name}` : `Floor ${room.id}`
  return { id: room.id, name: label, object3d: mesh }
}
