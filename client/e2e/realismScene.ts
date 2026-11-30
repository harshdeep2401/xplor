// The fixed scene P2 (realism) is measured on: frame rate (perf/), GPU cost
// and screenshot baselines (e2e/look3d.spec.ts). Change it only on purpose:
// every baseline and budget is tied to it.
//
// Three rooms named by labels (so their types are right whatever the area):
// living room x 0..5, bedroom x 5..8.6 / y 0..3.5, kitchen x 5..8.6 /
// y 3.5..6.5; exterior walls 0.25 m, interior 0.12 m; 2 doors, 3 windows,
// 13 catalog pieces and one ceiling light.
import type { Item, Level, Light } from '@xplor/home'

const EXT = 0.25
const INT = 0.12

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, thickness: number) => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness,
})

const piece = (
  id: string,
  model: string,
  size: [number, number, number],
  x: number,
  y: number,
  turn = 0,
): Item => ({
  id,
  name: model,
  kind: 'model',
  source: `/static/furniture/models/${model}.glb`,
  baseSize: { x: size[0], y: size[1], z: size[2] },
  position: { x, y, elevation: 0 },
  rotation: { x: 0, y: turn, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
})

const ceilingLight: Light = {
  id: 'light-living',
  type: 'point',
  position: { x: 2.5, y: 3.25, elevation: 2.4 },
  color: '#fff2dd',
  intensity: 3,
}

export const realismScene: Pick<
  Level,
  'wallHeight' | 'walls' | 'openings' | 'labels' | 'items' | 'lights'
> = {
  wallHeight: 2.7,
  walls: [
    wall('n1', 0, 0, 5, 0, EXT),
    wall('n2', 5, 0, 8.6, 0, EXT),
    wall('e1', 8.6, 0, 8.6, 3.5, EXT),
    wall('e2', 8.6, 3.5, 8.6, 6.5, EXT),
    wall('s2', 8.6, 6.5, 5, 6.5, EXT),
    wall('s1', 5, 6.5, 0, 6.5, EXT),
    wall('w', 0, 6.5, 0, 0, EXT),
    wall('m1', 5, 0, 5, 3.5, INT),
    wall('m2', 5, 3.5, 5, 6.5, INT),
    wall('k', 5, 3.5, 8.6, 3.5, INT),
  ],
  openings: [
    { id: 'd1', type: 'door', wallId: 'm1', offset: 0.5, width: 0.9, height: 2.1 },
    { id: 'd2', type: 'door', wallId: 'm2', offset: 0.6, width: 0.9, height: 2.1 },
    {
      id: 'win1',
      type: 'window',
      wallId: 'n1',
      offset: 0.5,
      width: 1.6,
      height: 1.4,
      sillHeight: 0.9,
    },
    {
      id: 'win2',
      type: 'window',
      wallId: 'e1',
      offset: 0.5,
      width: 1.2,
      height: 1.2,
      sillHeight: 1,
    },
    {
      id: 'win3',
      type: 'window',
      wallId: 's2',
      offset: 0.5,
      width: 1.2,
      height: 1.1,
      sillHeight: 1.1,
    },
  ],
  labels: [
    { id: 'l-living', position: { x: 2.5, y: 3.25 }, text: 'Living room' },
    { id: 'l-bed', position: { x: 6.8, y: 1.75 }, text: 'Bedroom' },
    { id: 'l-kitchen', position: { x: 6.8, y: 5 }, text: 'Kitchen' },
  ],
  items: [
    // Living room.
    piece('sofa', 'loungeSofa', [2, 0.85, 0.88], 2.5, 5.8, Math.PI),
    piece('coffee', 'tableCoffee', [1.1, 0.42, 0.65], 2.5, 4.6),
    piece('tv', 'cabinetTelevision', [1.6, 0.55, 0.45], 2.5, 0.5),
    piece('lamp', 'lampRoundFloor', [0.35, 1.6, 0.4], 0.5, 5.9),
    piece('books', 'bookcaseOpen', [0.8, 1.8, 0.35], 0.4, 2.6, Math.PI / 2),
    piece('plant', 'pottedPlant', [0.45, 1.3, 0.5], 4.4, 0.55),
    // Bedroom.
    piece('bed', 'bedDouble', [1.65, 0.65, 2.1], 7.2, 1.35),
    piece('console', 'sideTable', [1.1, 0.75, 0.45], 7.2, 3.1),
    // Kitchen.
    piece('fridge', 'kitchenFridge', [0.6, 1.8, 0.55], 8.1, 6.05),
    piece('counter', 'kitchenCabinet', [0.6, 0.9, 0.6], 7.45, 6.05),
    piece('stove', 'kitchenStove', [0.6, 0.9, 0.6], 6.8, 6.05),
    piece('table', 'tableRound', [1.2, 0.75, 1.3], 6.4, 4.5),
    piece('chair', 'chair', [0.45, 0.9, 0.45], 7.4, 4.5, -Math.PI / 2),
  ],
  lights: [ceilingLight],
}

// Camera views of the scene (world = plan x, height, plan y).
export const cameraPresets = {
  // Today's framing of the whole home, from above a corner.
  overview: { position: [12.5, 7.5, 11.5], target: [4.3, 0, 3.25] },
  // Standing in the living room at eye height, looking at the sofa and kitchen door.
  living: { position: [1.2, 1.6, 1.4], target: [3.6, 0.9, 5.2] },
  // In the bedroom, looking at the window and the door to the living room.
  window: { position: [6.2, 1.6, 2.6], target: [8.6, 1.4, 1.2] },
} as const satisfies Record<string, { position: number[]; target: number[] }>

export type CameraPreset = keyof typeof cameraPresets

// Walks at eye height (P3), as plan points (x, plan y). livingToBedroom: from
// the living room through door d1 into the bedroom, clear of everything at the
// walker's 0.25 m radius (src/editor/scene/walkRoutes.test.ts).
export const walkRoutes = {
  livingToBedroom: [
    [1.5, 2.5],
    [4.2, 1.75],
    [6, 1.75],
    [6, 2.9],
  ],
} as const satisfies Record<string, [number, number][]>
