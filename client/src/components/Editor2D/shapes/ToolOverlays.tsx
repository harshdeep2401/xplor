import { Circle, Group, Label, Line, Rect, Tag, Text } from 'react-konva'
import type { Box } from '../../../editor/plan2d/plan2d'
import { formatMetres } from '../../../editor/plan2d/plan2d'
import type { PlanView } from '../../../pages/editor2d/planView'
import { lineLength, type Line2D } from '../../../pages/editor2d/types'

const CALIBRATE_COLOUR = '#f59e0b'
const MEASURE_COLOUR = '#14b8a6'

interface ToolOverlaysProps {
  calibration: Line2D | null
  measureLine: Line2D | null
  selectionBox: Box | null
  view: PlanView
  // The lines stay the same size on screen at any zoom.
  stageScale: number
}

// A measured line (metres) with its length, the same size on screen at any zoom.
function MeasuredLine({
  line,
  colour,
  view,
  s,
}: {
  line: Line2D
  colour: string
  view: PlanView
  s: number
}) {
  const a = view.toPx({ x: line.startX, y: line.startY })
  const b = view.toPx({ x: line.endX, y: line.endY })
  return (
    <Group listening={false}>
      <Line
        points={[a.x, a.y, b.x, b.y]}
        stroke={colour}
        strokeWidth={3 / s}
        dash={[10 / s, 6 / s]}
      />
      <Circle x={a.x} y={a.y} radius={5 / s} fill={colour} />
      <Circle x={b.x} y={b.y} radius={5 / s} fill={colour} />
      <Label x={(a.x + b.x) / 2} y={(a.y + b.y) / 2} scaleX={1 / s} scaleY={1 / s} offsetY={28}>
        <Tag fill={colour} cornerRadius={4} />
        <Text
          text={formatMetres(lineLength(line))}
          fontSize={14}
          padding={5}
          fill="#ffffff"
          fontStyle="bold"
        />
      </Label>
    </Group>
  )
}

// What the tools draw over the plan while in use: the calibration and
// measuring lines and the selection box. None of it is saved.
export default function ToolOverlays({
  calibration,
  measureLine,
  selectionBox,
  view,
  stageScale,
}: ToolOverlaysProps) {
  const box = selectionBox && { a: view.toPx(selectionBox.start), b: view.toPx(selectionBox.end) }
  return (
    <>
      {calibration && (
        <MeasuredLine line={calibration} colour={CALIBRATE_COLOUR} view={view} s={stageScale} />
      )}
      {measureLine && (
        <MeasuredLine line={measureLine} colour={MEASURE_COLOUR} view={view} s={stageScale} />
      )}
      {box && (
        <Rect
          x={Math.min(box.a.x, box.b.x)}
          y={Math.min(box.a.y, box.b.y)}
          width={Math.abs(box.b.x - box.a.x)}
          height={Math.abs(box.b.y - box.a.y)}
          fill="rgba(20, 184, 166, 0.2)"
          stroke={MEASURE_COLOUR}
          strokeWidth={1}
          listening={false}
        />
      )}
    </>
  )
}
