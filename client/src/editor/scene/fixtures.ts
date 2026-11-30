// Door and window parts (P2.4), as plain boxes in a wall's local frame: u
// along the wall from its start (x), y up, z across its thickness (+z = the
// wall's 'left', the side of the plan normal (-dy, dx)). Sized from the
// opening, so every opening gets parts that fit it exactly; no model files.
// Pure: buildFromSceneV1 turns the boxes into merged meshes, one per material.
//
// A door looks like the 2D plan draws it: open at 90°, hinged at the edge
// nearer the wall's start, the leaf standing out on the wall's right (-z).
// Where the leaf stands is @xplor/home's rule (doorLeafLocal): walking
// collides with the same leaf.
import { DOOR_FRAME_WIDTH, DOOR_LEAF_THICKNESS, doorLeafLocal } from '@xplor/home'

export type FixturePart = 'frame' | 'glass' | 'leaf' | 'handle'

export interface FixtureBox {
  part: FixturePart
  // Size along the wall (x), up (y), across it (z), in metres.
  size: [number, number, number]
  // Centre in the wall's local frame.
  at: [number, number, number]
}

export interface FixtureOpening {
  type: 'door' | 'window'
  // 0..1 along the wall.
  center: number
  width: number
  height: number
  sillHeight?: number
}

// Profile of frames (metres).
export const FRAME_WIDTH = DOOR_FRAME_WIDTH
export const WINDOW_FRAME_DEPTH = 0.07
const GLASS_THICKNESS = 0.012
// A window wider than this gets a middle post.
const MULLION_OVER_M = 1.3
const HANDLE_HEIGHT = 1.0
// Door casing stands this much proud of each wall face.
const CASING_PROUD = 0.01

export function fixtureBoxes(
  opening: FixtureOpening,
  wallLength: number,
  wallThickness: number,
): FixtureBox[] {
  const w = opening.width
  const h = opening.height
  const fw = FRAME_WIDTH
  if (w <= 2 * fw || h <= 2 * fw || wallLength <= 0) return []
  const u0 = opening.center * wallLength - w / 2
  const u1 = u0 + w
  const uMid = (u0 + u1) / 2

  if (opening.type === 'window') {
    const y0 = opening.sillHeight ?? 0
    const y1 = y0 + h
    const yMid = (y0 + y1) / 2
    const d = Math.min(WINDOW_FRAME_DEPTH, wallThickness)
    const boxes: FixtureBox[] = [
      { part: 'frame', size: [fw, h, d], at: [u0 + fw / 2, yMid, 0] },
      { part: 'frame', size: [fw, h, d], at: [u1 - fw / 2, yMid, 0] },
      { part: 'frame', size: [w - 2 * fw, fw, d], at: [uMid, y1 - fw / 2, 0] },
      { part: 'frame', size: [w - 2 * fw, fw, d], at: [uMid, y0 + fw / 2, 0] },
      { part: 'glass', size: [w - 2 * fw, h - 2 * fw, GLASS_THICKNESS], at: [uMid, yMid, 0] },
    ]
    if (w > MULLION_OVER_M) {
      boxes.push({ part: 'frame', size: [fw * 0.8, h - 2 * fw, d], at: [uMid, yMid, 0] })
    }
    return boxes
  }

  // Door: casing on both sides and the head, then the open leaf and handles.
  const depth = wallThickness + 2 * CASING_PROUD
  const frames: FixtureBox[] = [
    { part: 'frame', size: [fw, h, depth], at: [u0 + fw / 2, h / 2, 0] },
    { part: 'frame', size: [fw, h, depth], at: [u1 - fw / 2, h / 2, 0] },
    { part: 'frame', size: [w - 2 * fw, fw, depth], at: [uMid, h - fw / 2, 0] },
  ]
  const leaf = doorLeafLocal(uMid, w, h, wallThickness)!
  const leafU = (leaf.u[0] + leaf.u[1]) / 2
  const leafZ = (leaf.across[0] + leaf.across[1]) / 2
  // Near the free edge (the far end from the wall).
  const handleZ = leaf.across[0] + 0.08
  return [
    ...frames,
    {
      part: 'leaf',
      size: [DOOR_LEAF_THICKNESS, leaf.height, leaf.across[1] - leaf.across[0]],
      at: [leafU, leaf.height / 2, leafZ],
    },
    // A lever on each face of the leaf, near its free edge.
    {
      part: 'handle',
      size: [0.02, 0.02, 0.12],
      at: [leafU - DOOR_LEAF_THICKNESS / 2 - 0.03, HANDLE_HEIGHT, handleZ],
    },
    {
      part: 'handle',
      size: [0.02, 0.02, 0.12],
      at: [leafU + DOOR_LEAF_THICKNESS / 2 + 0.03, HANDLE_HEIGHT, handleZ],
    },
  ]
}
