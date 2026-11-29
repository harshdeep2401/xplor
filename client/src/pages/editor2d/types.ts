// Shared types for the 2D editor's pieces (pages/Editor2D.tsx and its hooks
// and components).
import {
  AppWindow,
  BrickWall,
  DoorOpen,
  MousePointer2,
  RulerDimensionLine,
  Scaling,
  Tag as TagIcon,
  Trash2,
  type LucideIcon,
} from 'lucide-react'

export type Tool =
  'select' | 'wall' | 'door' | 'window' | 'label' | 'delete' | 'pan' | 'measure' | 'calibrate'

// The left toolbar, top to bottom.
export const TOOLS: { tool: Tool; label: string; Icon: LucideIcon; title?: string }[] = [
  {
    tool: 'select',
    label: 'Select',
    Icon: MousePointer2,
    title: 'Click to select, Shift+click to add, drag to move',
  },
  { tool: 'wall', label: 'Wall', Icon: BrickWall },
  { tool: 'door', label: 'Door', Icon: DoorOpen },
  { tool: 'window', label: 'Window', Icon: AppWindow },
  { tool: 'label', label: 'Label', Icon: TagIcon },
  { tool: 'delete', label: 'Delete', Icon: Trash2 },
  {
    tool: 'measure',
    label: 'Measure',
    Icon: RulerDimensionLine,
    title: 'Drag to measure a distance in metres',
  },
  {
    tool: 'calibrate',
    label: 'Calibrate',
    Icon: Scaling,
    title: 'Set the real-world scale from a known length',
  },
]

// A two-point line in plan metres: the Calibrate and Measure tools' lines,
// and the selection box's corners.
export interface Line2D {
  startX: number
  startY: number
  endX: number
  endY: number
}

export const lineLength = (line: Line2D | null) =>
  line ? Math.hypot(line.endX - line.startX, line.endY - line.startY) : 0
