import * as THREE from 'three'
import type { SceneObject } from '../../types/scene'
import { computeWallPieces } from './wallPieces'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FIXTURE_MATERIALS, mergeWallParts, metreUvs, outsideFaceParts } from './surfaces'
import { fixtureBoxes, type FixturePart } from './fixtures'
import type { StructureSurfaces } from './surfaceLibrary'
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

// Without a surface library (tests, exports): a plain material per call.
const plainSurfaces: StructureSurfaces = {
  material: (_id, color) => new THREE.MeshStandardMaterial({ color }),
}
// Lift floors a hair above y=0 so they don't z-fight with the ground grid.
const FLOOR_Y = 0.01

export function buildSceneObjectsFromSceneV1(
  scene: unknown,
  surfaces: StructureSurfaces = plainSurfaces,
): SceneObject[] {
  const s = (scene ?? {}) as RenderedScene
  const walls = s.walls ?? []
  const colorOf = (id: string | undefined, fallback: string) =>
    s.materials?.find((m) => m.id === id)?.color ?? fallback
  const materialOf = (id: string | undefined, fallback: string) =>
    surfaces.material(id ?? '', colorOf(id, fallback))

  // World coordinates are the plan's own (plan x, y = world x, z): no recentring.
  const centre = { x: 0, z: 0 }

  // Door and window parts of each wall, in world coordinates, by part; merged
  // into one mesh per material for each wall after the walls (the dollhouse
  // hides a wall with its doors and windows).
  const fixtureParts = new Map<string, Record<FixturePart, THREE.BufferGeometry[]>>()

  const wallObjects: SceneObject[] = walls.map((wall) => {
    const material = materialOf(wall.materialId, FALLBACK_WALL_COLOR)
    const outside = wall.exteriorSide
      ? materialOf(wall.exteriorMaterialId, FALLBACK_WALL_COLOR)
      : null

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
    group.updateMatrix()
    const parts: Record<FixturePart, THREE.BufferGeometry[]> = {
      frame: [],
      glass: [],
      leaf: [],
      handle: [],
    }
    for (const o of wall.openings ?? []) {
      for (const box of fixtureBoxes(o, length, wall.thickness)) {
        const geometry = new THREE.BoxGeometry(...box.size)
        geometry.translate(...box.at)
        geometry.applyMatrix4(group.matrix)
        parts[box.part].push(geometry)
      }
    }
    fixtureParts.set(wall.id, parts)

    const pieces = computeWallPieces({
      length,
      height: wall.height,
      openings: wall.openings,
    })
    // Each piece placed in the wall's frame (along-length midpoint, vertical
    // midpoint, centred across thickness), then all merged into one mesh.
    const inside: THREE.BufferGeometry[] = []
    const outsideFaces: THREE.BufferGeometry[] = []
    for (const p of pieces) {
      const boxLen = p.uEnd - p.uStart
      const boxH = p.yTop - p.yBottom
      if (boxLen <= 0 || boxH <= 0) continue
      const geometry = new THREE.BoxGeometry(boxLen, boxH, wall.thickness)
      const at = { x: (p.uStart + p.uEnd) / 2, y: (p.yBottom + p.yTop) / 2, z: 0 }
      metreUvs(geometry, at)
      geometry.translate(at.x, at.y, at.z)
      if (outside && wall.exteriorSide) {
        const parts = outsideFaceParts(geometry, wall.exteriorSide)
        inside.push(parts.inside)
        if (parts.outside) outsideFaces.push(parts.outside)
        geometry.dispose()
      } else {
        inside.push(geometry)
      }
    }
    if (inside.length > 0) {
      const merged = mergeWallParts(inside, outsideFaces)
      for (const g of [...inside, ...outsideFaces]) g.dispose()
      const mesh = new THREE.Mesh(merged, outsideFaces.length ? [material, outside!] : material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }

    return { id: wall.id, name: `Wall ${wall.id}`, object3d: group }
  })

  // Room floors (from converter room-loop detection). Rendered as flat filled
  // polygons on the floor plane, recentred like the walls.
  const floorObjects: SceneObject[] = (s.rooms ?? [])
    .map((room) => buildFloor(room, centre, materialOf(room.materialId, FLOOR_COLOR)))
    .filter((o): o is SceneObject => o !== null)

  const decor: SceneObject[] = []
  for (const [wallId, parts] of fixtureParts) {
    const fixtures = buildFixtures(parts, (id) => materialOf(id, '#ffffff'))
    if (fixtures)
      decor.push({
        id: fixturesId(wallId),
        name: `Doors and windows of wall ${wallId}`,
        object3d: fixtures,
        decor: true,
      })
  }
  // Ceilings at the walls' height (the dollhouse hides them).
  const ceilingHeight = walls.length ? Math.max(...walls.map((w) => w.height)) : 0
  const ceilings = buildCeilings(
    s.rooms ?? [],
    centre,
    ceilingHeight,
    materialOf(FIXTURE_MATERIALS.ceiling, '#f7f6f3'),
  )
  if (ceilings) decor.push({ id: 'ceilings', name: 'Ceilings', object3d: ceilings, decor: true })

  return [...wallObjects, ...floorObjects, ...decor]
}

// The decor object holding the doors and windows of a wall.
export const fixturesId = (wallId: string) => `doors-windows:${wallId}`

// Which parts cast shadows: glass lets the sun through.
const FIXTURE_LOOK: Record<FixturePart, { material: string; castShadow: boolean }> = {
  frame: { material: FIXTURE_MATERIALS.paint, castShadow: true },
  leaf: { material: FIXTURE_MATERIALS.paint, castShadow: true },
  glass: { material: FIXTURE_MATERIALS.glass, castShadow: false },
  handle: { material: FIXTURE_MATERIALS.metal, castShadow: true },
}

// A wall's door and window parts as one mesh per part: at most four draw
// calls per wall with openings, whatever their number.
function buildFixtures(
  parts: Record<FixturePart, THREE.BufferGeometry[]>,
  materialOf: (id: string) => THREE.Material,
): THREE.Group | null {
  const group = new THREE.Group()
  group.name = 'Doors and windows'
  for (const part of Object.keys(parts) as FixturePart[]) {
    const geometries = parts[part]
    if (geometries.length === 0) continue
    const merged = mergeGeometries(geometries)
    for (const g of geometries) g.dispose()
    if (!merged) continue
    const look = FIXTURE_LOOK[part]
    const mesh = new THREE.Mesh(merged, materialOf(look.material))
    mesh.name = part
    mesh.castShadow = look.castShadow
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group.children.length ? group : null
}

// Every room's ceiling, facing down (seen from inside, invisible from above),
// as one mesh. They don't cast the sun's shadow, so a view from above keeps
// its daylight.
function buildCeilings(
  rooms: SceneV1Room[],
  centre: { x: number; z: number },
  height: number,
  material: THREE.Material,
): THREE.Mesh | null {
  if (height <= 0) return null
  const geometries = rooms
    .filter((r) => (r.floorPolygon?.length ?? 0) >= 3)
    .map((room) => {
      const pts = room.floorPolygon
      const shape = new THREE.Shape()
      shape.moveTo(pts[0].x - centre.x, pts[0].z - centre.z)
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x - centre.x, pts[i].z - centre.z)
      shape.closePath()
      // (x, y) → (x, 0, y) turned +90° about x: the face looks down.
      return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, height, 0)
    })
  if (geometries.length === 0) return null
  const merged = geometries.length === 1 ? geometries[0].clone() : mergeGeometries(geometries)
  for (const g of geometries) g.dispose()
  if (!merged) return null
  const mesh = new THREE.Mesh(merged, material)
  mesh.name = 'Ceilings'
  mesh.receiveShadow = true
  return mesh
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
  material: THREE.Material,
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

  let along = 0
  const segments: THREE.BufferGeometry[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const segDx = b.x - a.x
    const segDz = b.z - a.z
    const segLen = Math.hypot(segDx, segDz)
    if (segLen < 1e-6) continue

    const geometry = new THREE.BoxGeometry(segLen, h, t)
    metreUvs(geometry, { x: along + segLen / 2, y: h / 2, z: 0 })
    along += segLen
    // Turned to the segment's direction and moved to its middle, at half height.
    geometry.rotateY(-Math.atan2(segDz, segDx))
    geometry.translate((a.x + b.x) / 2, h / 2, (a.z + b.z) / 2)
    segments.push(geometry)
  }
  if (segments.length > 0) {
    const mesh = new THREE.Mesh(mergeWallParts(segments), material)
    for (const g of segments) g.dispose()
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }

  return group
}

function buildFloor(
  room: SceneV1Room,
  centre: { x: number; z: number },
  material: THREE.Material,
): SceneObject | null {
  const pts = room.floorPolygon
  if (!pts || pts.length < 3) return null

  // Build the outline in the shape's XY plane as (x, -z): turned onto the
  // floor by -90° about x, (x, y) → (x, 0, -y), so it lands at (x, 0, z)
  // facing UP (its front side seen from above).
  const shape = new THREE.Shape()
  shape.moveTo(pts[0].x - centre.x, -(pts[0].z - centre.z))
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x - centre.x, -(pts[i].z - centre.z))
  }
  shape.closePath()

  // Its UVs are the shape's own coordinates: metres, like the walls'.
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material)
  mesh.receiveShadow = true
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = FLOOR_Y

  const label = room.name ? `Floor: ${room.name}` : `Floor ${room.id}`
  return { id: room.id, name: label, object3d: mesh }
}
