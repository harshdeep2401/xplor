// Undo/redo over commands lives in @xplor/home (shared/home/src/history.ts),
// shared with the server. Re-exported here for the 2D editor's imports.
export {
  MAX_STEPS,
  canRedo,
  canUndo,
  commandLog,
  perform,
  redo,
  startHistory,
  undo,
  type Applied,
  type History,
  type Step,
} from '@xplor/home'
