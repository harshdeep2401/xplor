import { Group, Label, Line, Tag, Text } from 'react-konva'
import { wallLength, wallPath, type Wall } from '@xplor/home'
import { formatMetres, wallAngleAt } from '../../../editor/plan2d/plan2d'
import { clickHandlers, SELECTED_COLOUR, type ObjectInteraction } from './interaction'

// Thin walls stay easy to click.
const MIN_HIT_PX = 14

interface WallsProps {
  walls: Wall[]
  ctx: ObjectInteraction
  // The wall being drawn right now (shows its length while drawing).
  drawingId: string | null
}

// Walls are drawn in two passes, so joined walls read as one solid outline:
// first every wall's dark outline, then every wall's light core on top. The
// core carries the clicks and, when selected or being drawn, the length.
// Curved walls follow the same curve as in 3D (shared wallPath).
export default function Walls({ walls, ctx, drawingId }: WallsProps) {
  const { view } = ctx
  const drawn = walls.map((wall) => {
    const points = wallPath(wall).flatMap((p) => {
      const px = view.toPx(p)
      return [px.x, px.y]
    })
    const middle = view.toPx(wallPath(wall)[Math.floor(wallPath(wall).length / 2)])
    const angle = wallAngleAt(wall, 0.5)
    return {
      wall,
      points,
      middle,
      angle,
      thickness: wall.thickness * view.ppm,
      selected: ctx.isSelected(wall.id),
    }
  })
  return (
    <>
      {drawn.map(({ wall, points, thickness, selected }) => (
        <Line
          key={`outline_${wall.id}`}
          points={points}
          stroke={selected ? SELECTED_COLOUR : '#1e293b'}
          strokeWidth={thickness + 2}
          lineCap="round"
          lineJoin="round"
          listening={false}
        />
      ))}
      {drawn.map(({ wall, points, thickness, selected, middle, angle }) => (
        <Group key={`fill_${wall.id}`} id={wall.id}>
          <Line
            points={points}
            stroke={selected ? '#ccfbf1' : '#f8fafc'}
            strokeWidth={Math.max(1, thickness - 2)}
            hitStrokeWidth={Math.max(thickness, MIN_HIT_PX)}
            lineCap="round"
            lineJoin="round"
            {...clickHandlers(wall.id, ctx.onObjectClick)}
          />
          {(selected || wall.id === drawingId) && (
            <Label
              x={middle.x}
              y={middle.y}
              // Keep the text upright.
              rotation={angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle}
              offsetY={thickness / 2 + 15}
              listening={false}
            >
              <Tag
                fill={SELECTED_COLOUR}
                cornerRadius={4}
                pointerDirection="down"
                pointerWidth={10}
                pointerHeight={10}
              />
              <Text
                text={formatMetres(wallLength(wall))}
                fill="white"
                padding={6}
                fontSize={16}
                fontStyle="bold"
                fontFamily="monospace"
              />
            </Label>
          )}
        </Group>
      ))}
    </>
  )
}
