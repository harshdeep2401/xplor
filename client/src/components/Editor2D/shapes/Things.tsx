import { Circle, Group, Line, Rect, Text } from 'react-konva'
import { itemSolid, type Item, type Label, type Light } from '@xplor/home'
import {
  clickHandlers,
  CONFLICT_COLOUR,
  SELECTED_COLOUR,
  type ObjectInteraction,
} from './interaction'

// The rest of the plan: room names, furniture seen from above, and lights.
// They're moved by the stage's drag gesture (pages/editor2d/usePlanPointer).

export function LabelShape({ label, ctx }: { label: Label; ctx: ObjectInteraction }) {
  const selected = ctx.isSelected(label.id)
  const at = ctx.view.toPx(label.position)
  const fontSize = (label.fontSize ?? 0.5) * ctx.view.ppm
  const width = Math.max(200, fontSize * 10)
  return (
    <Group id={label.id} x={at.x} y={at.y} {...clickHandlers(label.id, ctx.onObjectClick)}>
      <Rect
        x={-width / 2}
        y={-fontSize}
        width={width}
        height={fontSize * 2}
        fill={selected ? '#e0f2fe' : 'transparent'}
        cornerRadius={4}
      />
      <Text
        x={-width / 2}
        y={-fontSize / 2}
        width={width}
        text={label.text || 'Room'}
        fontSize={fontSize}
        fill={selected ? SELECTED_COLOUR : '#475569'}
        align="center"
        fontStyle={selected ? 'bold' : 'normal'}
      />
    </Group>
  )
}

// A piece of furniture: its footprint (the rotated box it takes up, as in 3D)
// with its name. Red when it's in a conflict (inside a wall, overlapping).
export function ItemShape({ item, ctx }: { item: Item; ctx: ObjectInteraction }) {
  const selected = ctx.isSelected(item.id)
  const conflict = ctx.inConflict(item.id)
  const footprint = itemSolid(item).footprint.map((p) => ctx.view.toPx(p))
  const centre = ctx.view.toPx(item.position)
  const stroke = conflict ? CONFLICT_COLOUR : selected ? SELECTED_COLOUR : '#64748b'
  const fill = conflict
    ? '#fee2e2'
    : selected
      ? '#ccfbf1'
      : item.color
        ? `${item.color}55`
        : '#e2e8f0'
  const fontSize = Math.max(8, Math.min(14, 0.25 * ctx.view.ppm))
  return (
    <Group id={item.id} {...clickHandlers(item.id, ctx.onObjectClick)}>
      <Line
        points={footprint.flatMap((p) => [p.x, p.y])}
        closed
        fill={fill}
        stroke={stroke}
        strokeWidth={selected || conflict ? 2 : 1}
      />
      <Text
        x={centre.x - 60}
        y={centre.y - fontSize / 2}
        width={120}
        align="center"
        text={item.name || 'Object'}
        fontSize={fontSize}
        fill={stroke}
        listening={false}
      />
    </Group>
  )
}

export function LightShape({ light, ctx }: { light: Light; ctx: ObjectInteraction }) {
  const selected = ctx.isSelected(light.id)
  const at = ctx.view.toPx(light.position)
  return (
    <Group id={light.id} x={at.x} y={at.y} {...clickHandlers(light.id, ctx.onObjectClick)}>
      <Circle
        radius={9}
        fill={light.color}
        stroke={selected ? SELECTED_COLOUR : '#a16207'}
        strokeWidth={2}
      />
      <Circle radius={3} fill="#a16207" listening={false} />
    </Group>
  )
}
