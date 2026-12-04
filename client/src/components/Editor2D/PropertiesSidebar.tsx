import type { ReactNode } from 'react'
import { CopyPlus, Trash2 } from 'lucide-react'
import {
  wallLength,
  type HomeCommand,
  type Item,
  type Label,
  type Level,
  type Light,
  type ObjectKind,
  type Opening,
  type Wall,
} from '@xplor/home'
import { fitOnWall, formatMetres } from '../../editor/plan2d/plan2d'
import type { Tool } from '../../pages/editor2d/types'
import type { MeasureTools } from '../../pages/editor2d/useMeasureTools'
import NumberInput from '../ui/NumberInput'

// Send one command; the editor reports a rejection. Returns whether it applied.
type Run = (command: HomeCommand) => boolean

interface PropertiesSidebarProps {
  activeTool: Tool
  // Board pixels per metre (the plan's scale, shown while calibrating).
  pixelsPerMetre: number
  measure: MeasureTools
  onApplyCalibration: () => void
  level: Level
  selectedCount: number
  selected: { kind: ObjectKind; id: string } | null
  run: Run
  onDuplicate: () => void
  onDelete: () => void
  // The assistant's chat (P8.3) and the furniture suggestions (P6.3), at the
  // top (not while measuring or calibrating).
  assistant?: ReactNode
  suggestions?: ReactNode
}

const KIND_NAMES: Record<ObjectKind, string> = {
  wall: 'Wall',
  opening: 'Opening',
  label: 'Label',
  item: 'Furniture',
  light: 'Light',
}

// The right sidebar: help for the Measure and Calibrate tools; otherwise the
// assistant (P8.3) and furniture suggestions (P6.3) above actions for a multi-selection, the
// selected object's properties, or (with nothing selected) the keyboard
// shortcuts.
export default function PropertiesSidebar(props: PropertiesSidebarProps) {
  const { activeTool, selectedCount, selected, level, run } = props
  const title =
    activeTool === 'calibrate'
      ? 'Calibrate Scale'
      : activeTool === 'measure'
        ? 'Measure'
        : selectedCount > 1
          ? 'Selection'
          : 'Properties'
  const find = <T extends { id: string }>(list: T[]) => list.find((o) => o.id === selected?.id)

  return (
    <div className="editor-sidebar right-sidebar">
      {activeTool !== 'measure' && activeTool !== 'calibrate' && (
        <>
          {props.assistant}
          {props.suggestions}
        </>
      )}
      <h3>{title}</h3>
      {activeTool === 'measure' ? (
        <MeasurePanel measure={props.measure} />
      ) : activeTool === 'calibrate' ? (
        <CalibratePanel
          measure={props.measure}
          pixelsPerMetre={props.pixelsPerMetre}
          onApply={props.onApplyCalibration}
        />
      ) : selectedCount > 1 ? (
        <SelectionPanel
          count={selectedCount}
          onDuplicate={props.onDuplicate}
          onDelete={props.onDelete}
        />
      ) : selected ? (
        <div className="properties-panel">
          <div className="prop-row">
            <span>Type:</span>
            <span className="capitalize">
              {selected.kind === 'opening' ? find(level.openings)?.type : KIND_NAMES[selected.kind]}
            </span>
          </div>
          {selected.kind === 'wall' && find(level.walls) && (
            <WallProperties wall={find(level.walls)!} level={level} run={run} />
          )}
          {selected.kind === 'opening' && find(level.openings) && (
            <OpeningProperties opening={find(level.openings)!} level={level} run={run} />
          )}
          {selected.kind === 'label' && find(level.labels) && (
            <LabelProperties label={find(level.labels)!} levelId={level.id} run={run} />
          )}
          {selected.kind === 'item' && find(level.items) && (
            <ItemProperties item={find(level.items)!} levelId={level.id} run={run} />
          )}
          {selected.kind === 'light' && find(level.lights) && (
            <LightProperties light={find(level.lights)!} levelId={level.id} run={run} />
          )}
          <button className="topbar-btn sidebar-action" onClick={props.onDelete}>
            <Trash2 size={14} aria-hidden="true" /> Delete (Del)
          </button>
        </div>
      ) : (
        <Shortcuts />
      )}
    </div>
  )
}

function MeasurePanel({ measure }: { measure: MeasureTools }) {
  return (
    <div className="properties-panel">
      <p className="calibrate-help">
        Drag across the plan to measure a distance. Hold Shift for a straight line. Measurements
        aren't saved.
      </p>
      <div className="prop-row">
        <span>Distance</span>
        <span>{measure.measureMetres >= 0.01 ? formatMetres(measure.measureMetres) : '—'}</span>
      </div>
      <p className="calibrate-help">
        If the plan's sizes look wrong, set the scale with Calibrate first.
      </p>
    </div>
  )
}

function CalibratePanel({
  measure,
  pixelsPerMetre,
  onApply,
}: {
  measure: MeasureTools
  pixelsPerMetre: number
  onApply: () => void
}) {
  return (
    <div className="properties-panel">
      <p className="calibrate-help">
        Drag along something whose real length you know (e.g. a wall with a dimension on the plan),
        then enter that length. The whole plan is resized to match; furniture keeps its size.
      </p>
      <div className="prop-row">
        <span>Measured</span>
        <span>
          {measure.calibrationLength >= 0.01 ? formatMetres(measure.calibrationLength) : '—'}
        </span>
      </div>
      <div className="prop-row">
        <label htmlFor="calibration-metres">Real length (m)</label>
        <input
          id="calibration-metres"
          type="number"
          min={0}
          step={0.01}
          value={measure.calibrationMetres}
          disabled={measure.calibrationLength < 0.01}
          onChange={(e) => measure.setCalibrationMetres(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onApply()
          }}
        />
      </div>
      {measure.proposedFactor !== null && (
        <div className="prop-row">
          <span>New scale</span>
          <span>{(pixelsPerMetre / measure.proposedFactor).toFixed(2)} px/m</span>
        </div>
      )}
      <button
        className="topbar-btn export-btn calibrate-apply"
        onClick={onApply}
        disabled={!measure.canApplyCalibration}
      >
        Apply scale
      </button>
      <div className="prop-row">
        <span>Current scale</span>
        <span>{Number(pixelsPerMetre.toFixed(2))} px/m</span>
      </div>
    </div>
  )
}

function SelectionPanel({
  count,
  onDuplicate,
  onDelete,
}: {
  count: number
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <div className="properties-panel">
      <div className="prop-row">
        <span>Selected</span>
        <span>{count} items</span>
      </div>
      <button className="topbar-btn sidebar-action" onClick={onDuplicate}>
        <CopyPlus size={14} aria-hidden="true" /> Duplicate (Ctrl+D)
      </button>
      <button className="topbar-btn sidebar-action" onClick={onDelete}>
        <Trash2 size={14} aria-hidden="true" /> Delete (Del)
      </button>
      <p className="calibrate-help">
        Drag any selected item to move them all. Arrow keys nudge by 5 cm (Shift: 50 cm). Ctrl+C /
        Ctrl+V copy and paste. Shift+click adds or removes an item.
      </p>
    </div>
  )
}

// A labelled field in the properties panel.
function Row({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="prop-row">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  )
}

function WallProperties({ wall, level, run }: { wall: Wall; level: Level; run: Run }) {
  const update = (patch: Extract<HomeCommand, { type: 'updateWall' }>['patch']) =>
    run({ type: 'updateWall', levelId: level.id, id: wall.id, patch })
  const dx = wall.end.x - wall.start.x
  const dy = wall.end.y - wall.start.y
  const chord = Math.hypot(dx, dy)
  return (
    <>
      <Row id="wall-length" label="Length (m)">
        <NumberInput
          id="wall-length"
          min={0.01}
          step={0.05}
          value={wallLength(wall)}
          onChange={(metres) => {
            // Keep the start and the direction; move the end.
            if (!(metres > 0) || chord === 0) return
            const k = metres / wallLength(wall)
            update({ end: { x: wall.start.x + dx * k, y: wall.start.y + dy * k } })
          }}
        />
      </Row>
      <Row id="wall-thickness" label="Thickness (m)">
        <NumberInput
          id="wall-thickness"
          min={0.01}
          step={0.01}
          value={wall.thickness}
          onChange={(metres) => metres > 0 && update({ thickness: metres })}
        />
      </Row>
      <Row id="wall-height" label="Height (m)">
        <NumberInput
          id="wall-height"
          min={0.1}
          step={0.05}
          value={wall.height ?? level.wallHeight}
          onChange={(metres) =>
            metres > 0 && update({ height: metres === level.wallHeight ? null : metres })
          }
        />
      </Row>
      <Row id="wall-curvature" label="Curvature (m)">
        <input
          id="wall-curvature"
          type="range"
          min={-chord / 2}
          max={chord / 2}
          step={0.01}
          value={wall.curvature ?? 0}
          onChange={(e) => update({ curvature: Number(e.target.value) })}
        />
      </Row>
    </>
  )
}

function OpeningProperties({ opening, level, run }: { opening: Opening; level: Level; run: Run }) {
  const update = (patch: Extract<HomeCommand, { type: 'updateOpening' }>['patch']) =>
    run({ type: 'updateOpening', levelId: level.id, id: opening.id, patch })
  const wall = level.walls.find((w) => w.id === opening.wallId)
  return (
    <>
      <Row id="opening-kind" label="Kind">
        <select
          id="opening-kind"
          value={opening.type}
          onChange={(e) => {
            const type = e.target.value as Opening['type']
            update(type === 'door' ? { type, sillHeight: 0 } : { type, sillHeight: 0.9 })
          }}
        >
          <option value="door">Door</option>
          <option value="window">Window</option>
        </select>
      </Row>
      <Row id="opening-width" label="Width (m)">
        <NumberInput
          id="opening-width"
          min={0.1}
          step={0.05}
          value={opening.width}
          onChange={(width) => {
            if (!wall || !(width > 0)) return
            // Keep it on the wall: move it in if it would stick out.
            const offset = fitOnWall(wall, opening.offset, width)
            if (offset !== null) update({ width, offset })
          }}
        />
      </Row>
      <Row id="opening-height" label="Height (m)">
        <NumberInput
          id="opening-height"
          min={0.1}
          step={0.05}
          value={opening.height}
          onChange={(height) => height > 0 && update({ height })}
        />
      </Row>
      {opening.type === 'window' && (
        <Row id="opening-sill" label="Sill height (m)">
          <NumberInput
            id="opening-sill"
            min={0}
            step={0.05}
            value={opening.sillHeight ?? 0}
            onChange={(sillHeight) => sillHeight >= 0 && update({ sillHeight })}
          />
        </Row>
      )}
      <Row id="opening-offset" label="Along the wall">
        <input
          id="opening-offset"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={opening.offset}
          onChange={(e) => {
            const offset = wall && fitOnWall(wall, Number(e.target.value), opening.width)
            if (offset !== null && offset !== undefined) update({ offset })
          }}
        />
      </Row>
    </>
  )
}

function LabelProperties({ label, levelId, run }: { label: Label; levelId: string; run: Run }) {
  const update = (patch: Extract<HomeCommand, { type: 'updateLabel' }>['patch']) =>
    run({ type: 'updateLabel', levelId, id: label.id, patch })
  return (
    <>
      <Row id="label-text" label="Room Name">
        <input
          id="label-text"
          type="text"
          value={label.text}
          onChange={(e) => update({ text: e.target.value })}
        />
      </Row>
      <Row id="label-font-size" label="Text size (m)">
        <NumberInput
          id="label-font-size"
          min={0.05}
          step={0.05}
          value={label.fontSize ?? 0.5}
          onChange={(fontSize) => fontSize > 0 && update({ fontSize })}
        />
      </Row>
    </>
  )
}

const DEG = 180 / Math.PI

function ItemProperties({ item, levelId, run }: { item: Item; levelId: string; run: Run }) {
  const place = (patch: Partial<Item['position']>) =>
    run({ type: 'transformItem', levelId, id: item.id, position: { ...item.position, ...patch } })
  return (
    <>
      <Row id="item-name" label="Name">
        <input
          id="item-name"
          type="text"
          value={item.name ?? ''}
          onChange={(e) =>
            run({
              type: 'updateItem',
              levelId,
              id: item.id,
              patch: { name: e.target.value || null },
            })
          }
        />
      </Row>
      <Row id="item-x" label="X (m)">
        <NumberInput
          id="item-x"
          step={0.05}
          value={item.position.x}
          onChange={(x) => place({ x })}
        />
      </Row>
      <Row id="item-y" label="Y (m)">
        <NumberInput
          id="item-y"
          step={0.05}
          value={item.position.y}
          onChange={(y) => place({ y })}
        />
      </Row>
      <Row id="item-elevation" label="Above the floor (m)">
        <NumberInput
          id="item-elevation"
          min={0}
          step={0.05}
          value={item.position.elevation}
          onChange={(elevation) => place({ elevation })}
        />
      </Row>
      <Row id="item-turn" label="Turn (°)">
        <NumberInput
          id="item-turn"
          step={15}
          decimals={0}
          value={item.rotation.y * DEG}
          onChange={(deg) =>
            run({
              type: 'transformItem',
              levelId,
              id: item.id,
              rotation: { ...item.rotation, y: deg / DEG },
            })
          }
        />
      </Row>
      <Row id="item-size" label="Size (m)">
        <span>
          {(item.baseSize.x * item.scale.x).toFixed(2)} ×{' '}
          {(item.baseSize.z * item.scale.z).toFixed(2)} ×{' '}
          {(item.baseSize.y * item.scale.y).toFixed(2)}
        </span>
      </Row>
      <Row id="item-colour" label="Colour">
        <input
          id="item-colour"
          type="color"
          value={item.color ?? '#cbd5e1'}
          onChange={(e) =>
            run({ type: 'updateItem', levelId, id: item.id, patch: { color: e.target.value } })
          }
        />
      </Row>
    </>
  )
}

function LightProperties({ light, levelId, run }: { light: Light; levelId: string; run: Run }) {
  const update = (patch: Extract<HomeCommand, { type: 'updateLight' }>['patch']) =>
    run({ type: 'updateLight', levelId, id: light.id, patch })
  return (
    <>
      <Row id="light-intensity" label="Brightness">
        <NumberInput
          id="light-intensity"
          min={0}
          step={0.1}
          value={light.intensity}
          onChange={(intensity) => intensity >= 0 && update({ intensity })}
        />
      </Row>
      <Row id="light-colour" label="Colour">
        <input
          id="light-colour"
          type="color"
          value={light.color}
          onChange={(e) => update({ color: e.target.value })}
        />
      </Row>
    </>
  )
}

function Shortcuts() {
  return (
    <>
      <div className="no-selection">Select an object to view properties</div>
      <ul className="shortcut-list" aria-label="Keyboard shortcuts">
        <li>
          <kbd>Shift</kbd>+click or drag a box: select several
        </li>
        <li>Drag a selected item: move</li>
        <li>
          <kbd>↑↓←→</kbd> nudge 5 cm (<kbd>Shift</kbd>: 50 cm)
        </li>
        <li>
          <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>V</kbd> copy, paste
        </li>
        <li>
          <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate
        </li>
        <li>
          <kbd>Ctrl</kbd>+<kbd>A</kbd> select all
        </li>
        <li>
          <kbd>R</kbd> turn furniture 90°
        </li>
        <li>
          <kbd>Del</kbd> delete, <kbd>Esc</kbd> deselect
        </li>
      </ul>
    </>
  )
}
