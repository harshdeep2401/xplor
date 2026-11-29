// Test helpers: write small ASCII DXF files (the user has no real CAD exports
// to test with, so these mimic what CAD programs write: walls as two face lines
// broken at doors and windows, door / window blocks, room names as TEXT /
// MTEXT, $INSUNITS). Used by the dxf tests and the integration test.
type XY = [number, number]

export interface DxfSpec {
  insUnits?: number
  lines?: { layer: string; a: XY; b: XY }[]
  polylines?: { layer: string; points: XY[]; closed?: boolean }[]
  blocks?: {
    name: string
    lines?: [XY, XY][]
    polylines?: XY[][]
    arcs?: { c: XY; r: number; start: number; end: number }[]
  }[]
  inserts?: { layer: string; block: string; at: XY; rotation?: number; scale?: number }[]
  texts?: { layer: string; at: XY; text: string; mtext?: boolean }[]
}

const pair = (code: number, value: string | number) => `${code}\n${value}\n`

const line = (layer: string, [x1, y1]: XY, [x2, y2]: XY) =>
  pair(0, 'LINE') +
  pair(8, layer) +
  pair(10, x1) +
  pair(20, y1) +
  pair(30, 0) +
  pair(11, x2) +
  pair(21, y2) +
  pair(31, 0)

const lwpolyline = (layer: string, points: XY[], closed = false) =>
  pair(0, 'LWPOLYLINE') +
  pair(8, layer) +
  pair(90, points.length) +
  pair(70, closed ? 1 : 0) +
  points.map(([x, y]) => pair(10, x) + pair(20, y)).join('')

export function toDxf(spec: DxfSpec): string {
  let out = ''
  if (spec.insUnits !== undefined) {
    out += pair(0, 'SECTION') + pair(2, 'HEADER') + pair(9, '$INSUNITS') + pair(70, spec.insUnits)
    out += pair(0, 'ENDSEC')
  }
  out += pair(0, 'SECTION') + pair(2, 'BLOCKS')
  for (const b of spec.blocks ?? []) {
    out += pair(0, 'BLOCK') + pair(8, '0') + pair(2, b.name) + pair(70, 0)
    out += pair(10, 0) + pair(20, 0) + pair(30, 0)
    for (const [a, c] of b.lines ?? []) out += line('0', a, c)
    for (const pts of b.polylines ?? []) out += lwpolyline('0', pts, true)
    for (const a of b.arcs ?? []) {
      out += pair(0, 'ARC') + pair(8, '0') + pair(10, a.c[0]) + pair(20, a.c[1]) + pair(30, 0)
      out += pair(40, a.r) + pair(50, a.start) + pair(51, a.end)
    }
    out += pair(0, 'ENDBLK') + pair(8, '0')
  }
  out += pair(0, 'ENDSEC') + pair(0, 'SECTION') + pair(2, 'ENTITIES')
  for (const l of spec.lines ?? []) out += line(l.layer, l.a, l.b)
  for (const p of spec.polylines ?? []) out += lwpolyline(p.layer, p.points, p.closed)
  for (const i of spec.inserts ?? []) {
    out += pair(0, 'INSERT') + pair(8, i.layer) + pair(2, i.block)
    out += pair(10, i.at[0]) + pair(20, i.at[1]) + pair(30, 0)
    out += pair(41, i.scale ?? 1) + pair(42, i.scale ?? 1) + pair(50, i.rotation ?? 0)
  }
  for (const t of spec.texts ?? []) {
    out += pair(0, t.mtext ? 'MTEXT' : 'TEXT') + pair(8, t.layer)
    out += pair(10, t.at[0]) + pair(20, t.at[1]) + pair(30, 0) + pair(40, 200) + pair(1, t.text)
  }
  return out + pair(0, 'ENDSEC') + pair(0, 'EOF')
}

// A door: its leaf (open, 90 degrees) and swing, hinge at the origin, 900 wide.
export const DOOR_BLOCK = {
  name: 'DOOR90',
  lines: [
    [
      [0, 0],
      [0, 900],
    ],
  ] as [XY, XY][],
  arcs: [{ c: [0, 0] as XY, r: 900, start: 0, end: 90 }],
}
// A window: its frame, 1200 long and as deep as a 250 mm wall.
export const WINDOW_BLOCK = {
  name: 'WIN',
  polylines: [
    [
      [0, 0],
      [1200, 0],
      [1200, 250],
      [0, 250],
    ],
  ] as XY[][],
}

// An 8 x 5 m flat in mm (y up): 250 mm outer walls drawn as two faces, a
// 100 mm partition at x = 4000 with a 900 mm door gap (y 1000-1900), a 1200 mm
// window gap in the bottom wall (x 1500-2700), two room names.
export function twoRoomFlat(): DxfSpec {
  const W = 'A-WALL'
  return {
    insUnits: 4,
    lines: [
      // Outer faces, bottom wall broken at the window.
      { layer: W, a: [0, 0], b: [1500, 0] },
      { layer: W, a: [2700, 0], b: [8000, 0] },
      { layer: W, a: [8000, 0], b: [8000, 5000] },
      { layer: W, a: [8000, 5000], b: [0, 5000] },
      { layer: W, a: [0, 5000], b: [0, 0] },
      // Inner faces.
      { layer: W, a: [250, 250], b: [1500, 250] },
      { layer: W, a: [2700, 250], b: [7750, 250] },
      { layer: W, a: [7750, 250], b: [7750, 4750] },
      { layer: W, a: [7750, 4750], b: [250, 4750] },
      { layer: W, a: [250, 4750], b: [250, 250] },
      // Window jambs (end caps).
      { layer: W, a: [1500, 0], b: [1500, 250] },
      { layer: W, a: [2700, 0], b: [2700, 250] },
      // Partition faces, broken at the door, with end caps.
      { layer: W, a: [3950, 250], b: [3950, 1000] },
      { layer: W, a: [4050, 250], b: [4050, 1000] },
      { layer: W, a: [3950, 1900], b: [3950, 4750] },
      { layer: W, a: [4050, 1900], b: [4050, 4750] },
      { layer: W, a: [3950, 1000], b: [4050, 1000] },
      { layer: W, a: [3950, 1900], b: [4050, 1900] },
      // Furniture on its own layer.
      { layer: 'A-FURN', a: [1000, 3000], b: [2000, 3000] },
    ],
    blocks: [DOOR_BLOCK, WINDOW_BLOCK],
    inserts: [
      { layer: 'A-DOOR', block: 'DOOR90', at: [4000, 1000] },
      { layer: 'A-GLAZ', block: 'WIN', at: [1500, 0] },
    ],
    texts: [
      { layer: 'A-TEXT', at: [2000, 2500], text: 'Living Room' },
      { layer: 'A-TEXT', at: [6000, 2500], text: '{\\fArial|b0;Bed\\Proom}', mtext: true },
    ],
  }
}

// The same kind of plan drawn as single centre lines, no $INSUNITS (mm).
export function singleLinePlan(): DxfSpec {
  return {
    polylines: [
      {
        layer: 'WALLS',
        points: [
          [0, 0],
          [6000, 0],
          [6000, 4000],
          [0, 4000],
        ],
        closed: true,
      },
    ],
    lines: [{ layer: 'WALLS', a: [3000, 0], b: [3000, 4000] }],
  }
}
