import type Konva from 'konva'
import type { PlanView } from '../../../pages/editor2d/planView'

// What every drawn object needs from the editor.
export interface ObjectInteraction {
  // A click (additive = Shift held: add to / remove from the selection).
  onObjectClick: (id: string, additive?: boolean) => void
  // Doors and windows can be dragged on their own with the Select tool.
  draggable: (id: string) => boolean
  isSelected: (id: string) => boolean
  // Objects in a conflict (e.g. furniture inside a wall) are drawn as such.
  inConflict: (id: string) => boolean
  view: PlanView
}

// Click, tap and double-click on an object select it; a double-click on an
// object must not reach the stage (which would reset the tool).
export function clickHandlers(id: string, onObjectClick: ObjectInteraction['onObjectClick']) {
  const select = () => onObjectClick(id)
  const stopAndSelect = (e: Konva.KonvaEventObject<Event>) => {
    e.cancelBubble = true
    select()
  }
  return {
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => onObjectClick(id, e.evt.shiftKey),
    onTap: select,
    onDblClick: stopAndSelect,
    onDblTap: stopAndSelect,
  }
}

// Selected objects are drawn in this colour, conflicting ones in this.
export const SELECTED_COLOUR = '#14b8a6'
export const CONFLICT_COLOUR = '#dc2626'
