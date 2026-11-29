import type Konva from 'konva'
import { Arc, Group, Line, Rect } from 'react-konva'
import type { Level, Opening } from '@xplor/home'
import { openingPlacement, snapToWall } from '../../../editor/plan2d/plan2d'
import { clickHandlers, SELECTED_COLOUR, type ObjectInteraction } from './interaction'

interface OpeningProps {
  opening: Opening
  level: Level
  ctx: ObjectInteraction
  // A finished drag, at this board point: true when it found a wall to sit in.
  onDrop: (id: string, boardPoint: { x: number; y: number }) => boolean
}

// While dragging a door or window: ride along the nearest wall, turned with it.
function followWall(e: Konva.KonvaEventObject<DragEvent>, level: Level, ctx: ObjectInteraction) {
  const at = ctx.view.toMetres({ x: e.target.x(), y: e.target.y() })
  const snap = snapToWall(at, level.walls, ctx.view.snapMetres * 2)
  if (!snap) return
  const px = ctx.view.toPx(snap.point)
  e.target.position(px)
  e.target.rotation(snap.angle)
}

// Shared by both: where it's drawn, and its drag behaviour.
function openingDrawing({ opening, level, ctx, onDrop }: OpeningProps) {
  const at = openingPlacement(level, opening)
  if (!at) return null
  const px = ctx.view.toPx(at.point)
  return {
    width: opening.width * ctx.view.ppm,
    depth: at.wall.thickness * ctx.view.ppm,
    selected: ctx.isSelected(opening.id),
    group: {
      id: opening.id,
      x: px.x,
      y: px.y,
      rotation: at.angle,
      draggable: ctx.draggable(opening.id),
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => followWall(e, level, ctx),
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
        if (!onDrop(opening.id, { x: e.target.x(), y: e.target.y() })) {
          // Nowhere to go: back where it was.
          e.target.position(px)
          e.target.rotation(at.angle)
        }
      },
      ...clickHandlers(opening.id, ctx.onObjectClick),
    },
  }
}

// A door: the open leaf and a quarter circle showing its swing, over a white
// gap in the wall.
export function DoorShape(props: OpeningProps) {
  const d = openingDrawing(props)
  if (!d) return null
  const { width: w, depth } = d
  const colour = d.selected ? SELECTED_COLOUR : '#94a3b8'
  return (
    <Group {...d.group}>
      {/* Invisible hit area: makes the door easy to click */}
      <Rect x={-w / 2 - 4} y={-w - 4} width={w + 8} height={w + depth / 2 + 8} fill="transparent" />
      {/* White mask over the wall behind the opening */}
      <Rect
        x={-w / 2}
        y={-depth / 2 - 1}
        width={w}
        height={depth + 2}
        fill="#ffffff"
        listening={false}
      />
      {/* Door leaf, open at 90°, hinged at the left edge */}
      <Rect x={-w / 2 - 2} y={-w} width={4} height={w} fill={colour} cornerRadius={2} />
      <Arc
        x={-w / 2}
        y={0}
        innerRadius={w - 1}
        outerRadius={w}
        angle={90}
        rotation={-90}
        fill={colour}
        stroke={colour}
        strokeWidth={1}
        dash={[6, 4]}
        listening={false}
      />
      {/* Wall break lines at the opening's edges */}
      <Line
        points={[-w / 2, -depth / 2, -w / 2, depth / 2]}
        stroke={colour}
        strokeWidth={2}
        listening={false}
      />
      <Line
        points={[w / 2, -depth / 2, w / 2, depth / 2]}
        stroke={colour}
        strokeWidth={2}
        listening={false}
      />
    </Group>
  )
}

// A window: a frame the wall's thickness deep, with the glass down the middle.
export function WindowShape(props: OpeningProps) {
  const d = openingDrawing(props)
  if (!d) return null
  const { width: w, depth } = d
  const colour = d.selected ? SELECTED_COLOUR : '#1e293b'
  return (
    <Group {...d.group}>
      <Rect
        x={-w / 2}
        y={-depth / 2}
        width={w}
        height={depth}
        fill="#ffffff"
        stroke={colour}
        strokeWidth={2}
        hitStrokeWidth={10}
      />
      <Line points={[-w / 2, 0, w / 2, 0]} stroke={colour} strokeWidth={1} listening={false} />
      <Line
        points={[-w / 2, -depth * 0.3, w / 2, -depth * 0.3]}
        stroke={colour}
        strokeWidth={0.5}
        opacity={0.5}
        listening={false}
      />
      <Line
        points={[-w / 2, depth * 0.3, w / 2, depth * 0.3]}
        stroke={colour}
        strokeWidth={0.5}
        opacity={0.5}
        listening={false}
      />
    </Group>
  )
}
