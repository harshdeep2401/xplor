import { describe, expect, test, vi } from 'vitest'
import {
  BODY_RADIUS,
  EYE_HEIGHT,
  RUN_SPEED,
  WALK_SPEED,
  levelRooms,
  roomAt,
  walkObstacles,
  walkStart,
  type Level,
  type Polygon,
} from '@xplor/home'
import { realismScene } from '../../../e2e/realismScene'
import {
  LOOK_SENSITIVITY,
  MAX_PITCH,
  MAX_STEP_SECONDS,
  WalkSession,
  isWalkKey,
  normalizeAngle,
} from './walkSession'

const level: Level = { id: 'l', elevation: 0, ...realismScene }
const rooms = levelRooms(level)
const obstacles = walkObstacles(level)

// Hold keys for `seconds` in 1/60 s steps.
function hold(session: WalkSession, codes: string[], seconds: number) {
  for (const code of codes) session.press(code)
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) session.step(1 / 60)
  for (const code of codes) session.release(code)
}

const open = (heading = 0, x = 2, y = 3) => new WalkSession([], { position: { x, y }, heading })

describe('WalkSession keys', () => {
  test('walk keys are WASD, arrows and Shift, by physical key', () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ShiftLeft'])
      expect(isWalkKey(code)).toBe(true)
    for (const code of ['KeyQ', 'KeyE', 'Space', 'Escape']) expect(isWalkKey(code)).toBe(false)
    const s = open()
    expect(s.press('KeyZ')).toBe(false)
    expect(s.moving()).toBe(false)
  })

  test('moving while a move key is held; Shift alone or opposite keys do not move', () => {
    const s = open()
    s.press('ShiftLeft')
    expect(s.moving()).toBe(false)
    s.press('KeyW')
    expect(s.moving()).toBe(true)
    s.press('KeyS')
    expect(s.moving()).toBe(false)
    expect(s.step(0.1)).toBe(false)
    s.releaseAll()
    expect(s.moving()).toBe(false)
  })
})

describe('WalkSession moving', () => {
  test('forward goes the way it faces at walking speed, Shift at running speed', () => {
    const s = open(0)
    hold(s, ['KeyW'], 1)
    expect(s.pose().position.x).toBeCloseTo(2 + WALK_SPEED, 6)
    expect(s.pose().position.y).toBeCloseTo(3, 6)

    const r = open(Math.PI / 2)
    hold(r, ['ArrowUp', 'ShiftRight'], 1)
    expect(r.pose().position.y).toBeCloseTo(3 + RUN_SPEED, 6)
  })

  test('back, left and right are relative to the heading; diagonals are no faster', () => {
    const s = open(0)
    hold(s, ['KeyD'], 1)
    // Facing +x, the right is +y (plan y points "down" seen from above).
    expect(s.pose().position).toEqual({ x: expect.closeTo(2, 6), y: expect.closeTo(4.4, 6) })
    hold(s, ['KeyS'], 1)
    expect(s.pose().position.x).toBeCloseTo(2 - WALK_SPEED, 6)

    const d = open(0)
    hold(d, ['KeyW', 'KeyA'], 1)
    const p = d.pose().position
    expect(Math.hypot(p.x - 2, p.y - 3)).toBeCloseTo(WALK_SPEED, 6)
    expect(p.y).toBeLessThan(3)
  })

  test('a long frame counts as at most MAX_STEP_SECONDS', () => {
    const s = open(0)
    s.press('KeyW')
    expect(s.step(5)).toBe(true)
    expect(s.pose().position.x).toBeCloseTo(2 + WALK_SPEED * MAX_STEP_SECONDS, 6)
    expect(s.step(0)).toBe(false)
  })

  test('a wall stops the walker at its face; pushing on reports no move', () => {
    // Facing the living room's north wall (y = 0, 0.25 m thick).
    const s = new WalkSession(obstacles, { position: { x: 1.2, y: 1 }, heading: -Math.PI / 2 })
    hold(s, ['KeyW'], 3)
    expect(s.pose().position.y).toBeCloseTo(0.125 + BODY_RADIUS, 3)
    const changes = s.version()
    s.press('KeyW')
    expect(s.step(1 / 60)).toBe(false)
    expect(s.version()).toBe(changes)
  })

  test('walks from the living room through door d1 to the bedroom and back', () => {
    const s = new WalkSession(obstacles, { position: { x: 4.2, y: 1.75 }, heading: 0 })
    expect(roomAt(rooms, s.pose().position)?.name).toBe('Living room')
    // 1 s at 1.4 m/s: to x = 5.6, short of the bed (from x = 6.375).
    hold(s, ['KeyW'], 1)
    expect(roomAt(rooms, s.pose().position)?.name).toBe('Bedroom')
    expect(s.pose().position.x).toBeCloseTo(4.2 + WALK_SPEED, 6)
    hold(s, ['KeyS'], 1)
    expect(roomAt(rooms, s.pose().position)?.name).toBe('Living room')
    expect(s.pose().position.x).toBeCloseTo(4.2, 6)
  })

  test('the obstacles can change (an undo while walking)', () => {
    const s = open(0)
    const box: Polygon = [
      { x: 2.5, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 4 },
      { x: 2.5, y: 4 },
    ]
    s.setObstacles([box])
    hold(s, ['KeyW'], 1)
    expect(s.pose().position.x).toBeCloseTo(2.5 - BODY_RADIUS, 3)
  })
})

describe('WalkSession looking', () => {
  test('mouse right turns right, mouse up looks up, pitch is clamped', () => {
    const s = open(0)
    s.look(100, 0)
    expect(s.pose().heading).toBeCloseTo(100 * LOOK_SENSITIVITY, 9)
    s.look(0, -100)
    expect(s.pitch()).toBeCloseTo(100 * LOOK_SENSITIVITY, 9)
    s.look(0, -1e6)
    expect(s.pitch()).toBe(MAX_PITCH)
    s.look(0, 1e6)
    expect(s.pitch()).toBe(-MAX_PITCH)
  })

  test('no movement is no change', () => {
    const s = open()
    const listener = vi.fn()
    s.onChange(listener)
    s.look(0, 0)
    expect(listener).not.toHaveBeenCalled()
    s.look(1, 0)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('the camera is at eye height looking along heading and pitch', () => {
    const s = open(Math.PI / 2, 1, 2)
    const flat = s.camera()
    expect(flat.position).toEqual([1, EYE_HEIGHT, 2])
    expect(flat.target[0]).toBeCloseTo(1, 9)
    expect(flat.target[1]).toBeCloseTo(EYE_HEIGHT, 9)
    expect(flat.target[2]).toBeCloseTo(3, 9)
    s.look(0, -200)
    expect(s.camera().target[1]).toBeGreaterThan(EYE_HEIGHT)
  })

  test('reset puts the walker at a pose looking level with nothing held', () => {
    const s = open()
    const listener = vi.fn()
    const off = s.onChange(listener)
    s.look(0, -50)
    s.press('KeyW')
    const start = walkStart(level, rooms)
    s.reset(start)
    expect(s.pose()).toEqual(start)
    expect(s.pitch()).toBe(0)
    expect(s.moving()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
    off()
    s.look(5, 0)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  test('normalizeAngle keeps angles in (-π, π]', () => {
    expect(normalizeAngle(0)).toBe(0)
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9)
    expect(normalizeAngle(-Math.PI)).toBe(Math.PI)
    expect(normalizeAngle((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2, 9)
  })
})
