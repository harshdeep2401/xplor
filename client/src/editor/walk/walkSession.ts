// Walk mode's state (P3.2): where the walker stands and looks, which movement
// keys are held, and the step that moves it with @xplor/home's collision
// (moveWalker). No three.js and no DOM: the 3D view (components/Editor/
// WalkControls) feeds it keys, mouse moves and frame times and turns its pose
// into the camera; the test hook drives it with a fixed time step.
import {
  BODY_RADIUS,
  EYE_HEIGHT,
  RUN_SPEED,
  WALK_SPEED,
  moveWalker,
  type Point,
  type Polygon,
  type WalkerPose,
} from '@xplor/home'

// Physical keys (KeyboardEvent.code), so WASD sits under the same fingers on
// any keyboard layout. Arrows move like WASD.
const FORWARD = new Set(['KeyW', 'ArrowUp'])
const BACK = new Set(['KeyS', 'ArrowDown'])
const LEFT = new Set(['KeyA', 'ArrowLeft'])
const RIGHT = new Set(['KeyD', 'ArrowRight'])
const RUN = new Set(['ShiftLeft', 'ShiftRight'])

export const isWalkKey = (code: string): boolean =>
  FORWARD.has(code) || BACK.has(code) || LEFT.has(code) || RIGHT.has(code) || RUN.has(code)

// Radians of turn per pixel of mouse movement.
export const LOOK_SENSITIVITY = 0.0025
// Looking up or down stops short of straight up / down.
export const MAX_PITCH = (80 * Math.PI) / 180
// The longest frame time a step takes: after a pause (a slow frame, a tab in
// the background) the walker doesn't jump.
export const MAX_STEP_SECONDS = 0.1

// The camera's lens while walking (P3.3): a wider view than Edit's 50° (a
// room's far wall no longer fills the picture; 60° vertical is about 90°
// across a 16:9 screen) and a near plane close to the eye, so a wall or a door
// frame the walker stands at isn't cut open. In degrees and metres.
export const WALK_LENS = { fov: 60, near: 0.05 } as const

export interface WalkCamera {
  position: [number, number, number]
  target: [number, number, number]
}

export class WalkSession {
  private at: Point
  private heading: number
  private pitchAngle = 0
  private held = new Set<string>()
  private obstacles: Polygon[]
  private listeners = new Set<() => void>()
  private changes = 0

  constructor(obstacles: Polygon[], start: WalkerPose) {
    this.obstacles = obstacles
    this.at = start.position
    this.heading = start.heading
  }

  // Bumped by every change of pose, so a view redraws only when it moved.
  version(): number {
    return this.changes
  }

  // Called after every change of pose; returns the unsubscribe.
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private changed() {
    this.changes++
    for (const listener of this.listeners) listener()
  }

  pose(): WalkerPose {
    return { position: this.at, heading: this.heading }
  }

  pitch(): number {
    return this.pitchAngle
  }

  // Start again at a pose (entering walk mode), looking level, nothing held.
  reset(start: WalkerPose) {
    this.at = start.position
    this.heading = start.heading
    this.pitchAngle = 0
    this.held.clear()
    this.changed()
  }

  // The level changed (an undo, a redo): what blocks from now on.
  setObstacles(obstacles: Polygon[]) {
    this.obstacles = obstacles
  }

  // A key went down / up; true when it is one walk mode uses.
  press(code: string): boolean {
    if (!isWalkKey(code)) return false
    this.held.add(code)
    return true
  }

  release(code: string): boolean {
    return this.held.delete(code)
  }

  // Let go of every key (the window lost focus: no key-up will come).
  releaseAll() {
    this.held.clear()
  }

  private axis(plus: Set<string>, minus: Set<string>): number {
    const has = (keys: Set<string>) => [...keys].some((k) => this.held.has(k))
    return (has(plus) ? 1 : 0) - (has(minus) ? 1 : 0)
  }

  // Is a movement key held (so the view keeps drawing frames)?
  moving(): boolean {
    return this.axis(FORWARD, BACK) !== 0 || this.axis(RIGHT, LEFT) !== 0
  }

  // Turn by a mouse movement in pixels: right turns right, up looks up.
  look(dx: number, dy: number) {
    if (dx === 0 && dy === 0) return
    this.heading = normalizeAngle(this.heading + dx * LOOK_SENSITIVITY)
    this.pitchAngle = clamp(this.pitchAngle - dy * LOOK_SENSITIVITY, -MAX_PITCH, MAX_PITCH)
    this.changed()
  }

  // Move for `seconds` with the keys held now; true when the walker moved.
  // Forward is the way it faces on the plan (looking up or down doesn't slow
  // it); diagonal moves are no faster than straight ones.
  step(seconds: number): boolean {
    const forward = this.axis(FORWARD, BACK)
    const strafe = this.axis(RIGHT, LEFT)
    const dt = clamp(seconds, 0, MAX_STEP_SECONDS)
    if ((forward === 0 && strafe === 0) || dt === 0) return false
    const running = [...RUN].some((k) => this.held.has(k))
    const distance = (running ? RUN_SPEED : WALK_SPEED) * dt
    const cos = Math.cos(this.heading)
    const sin = Math.sin(this.heading)
    // Plan y points "down" seen from above, so the right of heading h is h + 90°.
    const dx = forward * cos - strafe * sin
    const dy = forward * sin + strafe * cos
    const length = Math.hypot(dx, dy)
    const delta = { x: (dx / length) * distance, y: (dy / length) * distance }
    const next = moveWalker(this.obstacles, this.at, delta, BODY_RADIUS)
    if (next.x === this.at.x && next.y === this.at.y) return false
    this.at = next
    this.changed()
    return true
  }

  // The camera for this pose: at eye height, looking along heading and pitch
  // (world = plan x, height, plan y).
  camera(): WalkCamera {
    const { x, y } = this.at
    const level = Math.cos(this.pitchAngle)
    return {
      position: [x, EYE_HEIGHT, y],
      target: [
        x + Math.cos(this.heading) * level,
        EYE_HEIGHT + Math.sin(this.pitchAngle),
        y + Math.sin(this.heading) * level,
      ],
    }
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// An angle in (-π, π].
export function normalizeAngle(a: number): number {
  const turn = 2 * Math.PI
  const r = ((((a + Math.PI) % turn) + turn) % turn) - Math.PI
  return r === -Math.PI ? Math.PI : r
}
