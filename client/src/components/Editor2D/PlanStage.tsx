import type Konva from 'konva'
import { Layer, Stage } from 'react-konva'
import type { Level } from '@xplor/home'
import type { Box } from '../../editor/plan2d/plan2d'
import type { Line2D } from '../../pages/editor2d/types'
import PlanBoard from './shapes/PlanBoard'
import Walls from './shapes/Walls'
import { DoorShape, WindowShape } from './shapes/Openings'
import { ItemShape, LabelShape, LightShape } from './shapes/Things'
import ToolOverlays from './shapes/ToolOverlays'
import type { ObjectInteraction } from './shapes/interaction'

type MouseHandler = (e: Konva.KonvaEventObject<MouseEvent>) => void

interface PlanStageProps {
  stageRef: React.RefObject<Konva.Stage | null>
  size: { width: number; height: number }
  scale: number
  position: { x: number; y: number }
  // The level as shown (with the gesture in progress).
  level: Level
  trace: { image: HTMLImageElement | null; show: boolean; opacity: number }
  ctx: ObjectInteraction
  drawingId: string | null
  onOpeningDrop: (id: string, boardPoint: { x: number; y: number }) => boolean
  overlays: { calibration: Line2D | null; measureLine: Line2D | null; selectionBox: Box | null }
  onMouseDown: MouseHandler
  onMouseMove: MouseHandler
  onMouseUp: MouseHandler
  onWheel: (e: Konva.KonvaEventObject<WheelEvent>) => void
  // Double-click/tap on empty board: back to the Select tool, nothing selected.
  onBackgroundDoubleClick: () => void
}

// The Konva stage, bottom to top: the board (with the traced floor plan),
// furniture, walls, doors and windows, labels and lights, then whatever the
// active tool is drawing.
export default function PlanStage(props: PlanStageProps) {
  const { level, ctx } = props
  const onBackground = (e: Konva.KonvaEventObject<Event>) => {
    if (e.target === e.target.getStage() || e.target.name() === 'canvas-board') {
      props.onBackgroundDoubleClick()
    }
  }
  const opening = { level, ctx, onDrop: props.onOpeningDrop }

  return (
    <Stage
      width={props.size.width}
      height={props.size.height}
      onMouseDown={props.onMouseDown}
      onMouseMove={props.onMouseMove}
      onMouseUp={props.onMouseUp}
      onWheel={props.onWheel}
      onDblClick={onBackground}
      onDblTap={onBackground}
      scaleX={props.scale}
      scaleY={props.scale}
      x={props.position.x}
      y={props.position.y}
      ref={props.stageRef}
      className="konva-stage"
    >
      <Layer>
        <PlanBoard
          width={ctx.view.board.width}
          height={ctx.view.board.height}
          pixelsPerMetre={ctx.view.ppm}
          traceImage={props.trace.image}
          showTrace={props.trace.show}
          traceOpacity={props.trace.opacity}
        />
        {level.items.map((item) => (
          <ItemShape key={item.id} item={item} ctx={ctx} />
        ))}
        <Walls walls={level.walls} ctx={ctx} drawingId={props.drawingId} />
        {level.openings.map((o) =>
          o.type === 'door' ? (
            <DoorShape key={o.id} opening={o} {...opening} />
          ) : (
            <WindowShape key={o.id} opening={o} {...opening} />
          ),
        )}
        {level.labels.map((label) => (
          <LabelShape key={label.id} label={label} ctx={ctx} />
        ))}
        {level.lights.map((light) => (
          <LightShape key={light.id} light={light} ctx={ctx} />
        ))}
        <ToolOverlays {...props.overlays} view={ctx.view} stageScale={props.scale} />
      </Layer>
    </Stage>
  )
}
