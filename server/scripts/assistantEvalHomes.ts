// The homes the AI editor's eval asks about (P8.0; assistant-cases.json). Built
// by hand so every room, item, window and door has a readable id that the
// expected intents can name. Plan metres, y down; each wall ends where the
// walls it meets end, so the rooms close.
import {
  emptyHome,
  type HomeV1,
  type Item,
  type Label,
  type Opening,
  type Style,
  type Wall,
} from '@xplor/home'

type Seg = [id: string, x1: number, y1: number, x2: number, y2: number]
type Hole = [id: string, type: 'door' | 'window', wallId: string, offset: number]
// [id, name, x, y, width, depth, height, elevation?]
type Piece = [string, string, number, number, number, number, number, number?]

function build(spec: {
  style?: Style
  walls: Seg[]
  openings: Hole[]
  labels: [string, number, number][]
  items: Piece[]
}): HomeV1 {
  const base = emptyHome({ wallHeight: 2.7 })
  const walls: Wall[] = spec.walls.map(([id, x1, y1, x2, y2]) => ({
    id,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness: 0.15,
  }))
  const openings: Opening[] = spec.openings.map(([id, type, wallId, offset]) =>
    type === 'door'
      ? { id, type, wallId, offset, width: 0.9, height: 2.1 }
      : { id, type, wallId, offset, width: 1.2, height: 1.2, sillHeight: 0.9 },
  )
  const labels: Label[] = spec.labels.map(([text, x, y], i) => ({
    id: `label-${i + 1}`,
    position: { x, y },
    text,
  }))
  const items: Item[] = spec.items.map(([id, name, x, y, w, d, h, elevation = 0]) => ({
    id,
    name,
    kind: 'model',
    source: `/furniture/${id.replace(/-\d+$/, '')}.glb`,
    baseSize: { x: w, y: h, z: d },
    position: { x, y, elevation },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  }))
  const level = { ...base.levels[0], walls, openings, labels, items }
  return { ...base, levels: [level], ...(spec.style ? { style: spec.style } : {}) }
}

// A one-bedroom flat with an office: living room (top left), kitchen and
// bathroom (top right), bedroom and office below.
const flat = build({
  style: 'modern',
  walls: [
    ['w-living-top', 0, 0, 6, 0],
    ['w-kitchen-top', 6, 0, 9, 0],
    ['w-kitchen-right', 9, 0, 9, 3],
    ['w-bath-right', 9, 3, 9, 5],
    ['w-office-right', 9, 5, 9, 9],
    ['w-office-bottom', 9, 9, 4, 9],
    ['w-bedroom-bottom', 4, 9, 0, 9],
    ['w-bedroom-left', 0, 9, 0, 5],
    ['w-living-left', 0, 5, 0, 0],
    ['w-living-bedroom', 0, 5, 4, 5],
    ['w-living-office', 4, 5, 6, 5],
    ['w-bath-office', 6, 5, 9, 5],
    ['w-kitchen-bath', 6, 3, 9, 3],
    ['w-living-kitchen', 6, 0, 6, 3],
    ['w-living-bath', 6, 3, 6, 5],
    ['w-bedroom-office', 4, 5, 4, 9],
  ],
  openings: [
    ['front-door', 'door', 'w-living-left', 0.5],
    ['kitchen-door', 'door', 'w-living-kitchen', 0.5],
    ['bath-door', 'door', 'w-living-bath', 0.5],
    ['bedroom-door', 'door', 'w-living-bedroom', 0.7],
    ['office-door', 'door', 'w-living-office', 0.5],
    ['living-window-1', 'window', 'w-living-top', 0.3],
    ['living-window-2', 'window', 'w-living-top', 0.75],
    ['bedroom-window', 'window', 'w-bedroom-bottom', 0.5],
    ['office-window', 'window', 'w-office-bottom', 0.5],
    ['kitchen-window', 'window', 'w-kitchen-top', 0.5],
  ],
  labels: [
    ['Living room', 3, 2.5],
    ['Kitchen', 7.5, 1.5],
    ['Bathroom', 7.5, 4],
    ['Bedroom', 2, 7],
    ['Office', 6.5, 7],
  ],
  items: [
    ['sofa', 'Sofa', 3, 4.3, 2.1, 0.9, 0.8],
    ['coffee-table', 'Coffee table', 3, 3.2, 1.1, 0.6, 0.45],
    ['tv-stand', 'TV stand', 3, 0.35, 1.6, 0.45, 0.5],
    ['tv', 'TV', 3, 0.35, 1.2, 0.1, 0.7, 0.5],
    ['armchair', 'Armchair', 1, 2, 0.8, 0.8, 0.9],
    ['floor-lamp', 'Floor lamp', 0.5, 4.4, 0.4, 0.4, 1.6],
    ['plant', 'Plant', 5.5, 0.5, 0.5, 0.5, 1.1],
    ['fridge', 'Fridge', 8.6, 0.5, 0.7, 0.7, 1.9],
    ['stove', 'Stove', 7.5, 0.4, 0.6, 0.6, 0.9],
    ['kitchen-sink', 'Kitchen sink', 6.5, 1.5, 0.6, 0.8, 0.9],
    ['toilet', 'Toilet', 8.6, 4.5, 0.4, 0.7, 0.8],
    ['basin', 'Basin', 7, 4.6, 0.6, 0.45, 0.85],
    ['bed', 'Double bed', 2, 8, 1.6, 2, 0.5],
    ['nightstand-1', 'Nightstand', 0.7, 8.6, 0.45, 0.4, 0.55],
    ['nightstand-2', 'Nightstand', 3.3, 8.6, 0.45, 0.4, 0.55],
    ['wardrobe', 'Wardrobe', 3.4, 5.5, 1.0, 0.6, 2.0],
    ['desk', 'Desk', 6.5, 8.5, 1.4, 0.7, 0.75],
    ['office-chair', 'Office chair', 6.5, 7.8, 0.6, 0.6, 1.0],
    ['bookcase', 'Bookcase', 8.6, 7, 0.4, 0.9, 1.8],
  ],
})

// A family flat without a style: living room and dining room on top, two
// bedrooms and a bathroom below; two beds, four dining chairs.
const family = build({
  walls: [
    ['f-living-top', 0, 0, 6, 0],
    ['f-dining-top', 6, 0, 10, 0],
    ['f-dining-right', 10, 0, 10, 5],
    ['f-bath-right', 10, 5, 10, 8],
    ['f-bath-bottom', 10, 8, 7, 8],
    ['f-kids-bottom', 7, 8, 4, 8],
    ['f-master-bottom', 4, 8, 0, 8],
    ['f-master-left', 0, 8, 0, 5],
    ['f-living-left', 0, 5, 0, 0],
    ['f-living-master', 0, 5, 4, 5],
    ['f-living-kids', 4, 5, 6, 5],
    ['f-dining-kids', 6, 5, 7, 5],
    ['f-dining-bath', 7, 5, 10, 5],
    ['f-living-dining', 6, 0, 6, 5],
    ['f-master-kids', 4, 5, 4, 8],
    ['f-kids-bath', 7, 5, 7, 8],
  ],
  openings: [
    ['f-front-door', 'door', 'f-living-left', 0.5],
    ['f-dining-door', 'door', 'f-living-dining', 0.5],
    ['f-master-door', 'door', 'f-living-master', 0.5],
    ['f-kids-door', 'door', 'f-living-kids', 0.5],
    ['f-bath-door', 'door', 'f-dining-bath', 0.5],
    ['f-living-window', 'window', 'f-living-top', 0.6],
    ['f-dining-window', 'window', 'f-dining-top', 0.5],
    ['f-master-window', 'window', 'f-master-bottom', 0.5],
    ['f-kids-window', 'window', 'f-kids-bottom', 0.5],
    ['f-bath-window', 'window', 'f-bath-right', 0.5],
  ],
  labels: [
    ['Living room', 3, 2.5],
    ['Dining room', 8, 2.5],
    ['Master bedroom', 2, 6.5],
    ['Kids room', 5.5, 6.5],
    ['Bathroom', 8.5, 6.5],
  ],
  items: [
    ['f-sofa', 'Corner sofa', 2, 3.8, 2.4, 1.6, 0.8],
    ['f-coffee-table', 'Coffee table', 3, 2.5, 1, 0.6, 0.4],
    ['f-tv', 'TV', 3, 0.3, 1.4, 0.1, 0.8, 1.0],
    ['f-dining-table', 'Dining table', 8, 2.5, 1.8, 0.9, 0.75],
    ['f-chair-1', 'Dining chair', 7.4, 1.8, 0.45, 0.5, 0.9],
    ['f-chair-2', 'Dining chair', 8.6, 1.8, 0.45, 0.5, 0.9],
    ['f-chair-3', 'Dining chair', 7.4, 3.2, 0.45, 0.5, 0.9],
    ['f-chair-4', 'Dining chair', 8.6, 3.2, 0.45, 0.5, 0.9],
    ['f-master-bed', 'Double bed', 2, 6.8, 1.6, 2, 0.5],
    ['f-kids-bed', 'Single bed', 5.5, 7, 0.9, 1.9, 0.45],
    ['f-toy-chest', 'Toy chest', 4.6, 5.6, 0.8, 0.4, 0.5],
    ['f-toilet', 'Toilet', 9.6, 7.5, 0.4, 0.7, 0.8],
    ['f-bathtub', 'Bathtub', 8.5, 5.5, 1.7, 0.75, 0.6],
  ],
})

export const EVAL_HOMES: Record<string, HomeV1> = { flat, family }
