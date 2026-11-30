import { useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { WALK_LENS, type WalkSession } from '../../editor/walk/walkSession'

// Walk mode's controls inside the Canvas (P3.2): the camera follows the
// session's pose at eye height. Click the view to look with the mouse
// (pointer lock; Esc releases it); where pointer lock is unavailable, dragging
// looks around. WASD / arrows move, Shift runs (walkSession). Frames are drawn
// only while the walker moves or turns. The lens is walk mode's own (WALK_LENS,
// P3.3); the orbit camera and its lens are put back on leave.
export default function WalkControls({ session }: { session: WalkSession }) {
  const { gl, camera, invalidate } = useThree()

  // Walk mode's lens; the orbit view and lens are put back when it ends.
  useLayoutEffect(() => {
    const position = camera.position.clone()
    const quaternion = camera.quaternion.clone()
    const perspective = camera instanceof THREE.PerspectiveCamera ? camera : null
    const lens = perspective && { fov: perspective.fov, near: perspective.near }
    if (perspective) {
      perspective.fov = WALK_LENS.fov
      perspective.near = WALK_LENS.near
      perspective.updateProjectionMatrix()
    }
    return () => {
      camera.position.copy(position)
      camera.quaternion.copy(quaternion)
      if (perspective && lens) {
        perspective.fov = lens.fov
        perspective.near = lens.near
        perspective.updateProjectionMatrix()
      }
      invalidate()
    }
  }, [camera, invalidate])

  // A change of pose asks for a frame; the frame puts the camera there.
  const applied = useRef(-1)
  useEffect(() => {
    applied.current = -1
    invalidate()
    return session.onChange(invalidate)
  }, [session, invalidate])

  // Frame time, measured from the last frame drawn while moving (frames are
  // on demand: the frame after a pause would otherwise count the pause).
  const last = useRef<number | null>(null)
  useFrame(() => {
    if (session.moving()) {
      const now = performance.now()
      session.step(last.current === null ? 1 / 60 : (now - last.current) / 1000)
      last.current = now
      invalidate()
    } else {
      last.current = null
    }
    if (applied.current === session.version()) return
    applied.current = session.version()
    const { position, target } = session.camera()
    camera.position.set(...position)
    camera.lookAt(...target)
  })

  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      return (
        !!el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable)
      )
    }
    const onDown = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return
      if (session.press(e.code)) {
        e.preventDefault()
        invalidate()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      session.release(e.code)
    }
    const onBlur = () => session.releaseAll()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
      session.releaseAll()
    }
  }, [session, invalidate])

  useEffect(() => {
    const el = gl.domElement
    const locked = () => document.pointerLockElement === el
    let dragging = false
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || locked()) return
      dragging = true
      // Pointer lock where the browser allows it; dragging looks meanwhile.
      try {
        const asked = el.requestPointerLock?.() as Promise<void> | undefined
        asked?.catch?.(() => {})
      } catch {
        // No pointer lock here (some browsers, embedded views): drag to look.
      }
    }
    const onPointerUp = () => {
      dragging = false
    }
    const onMouseMove = (e: MouseEvent) => {
      if (locked() || dragging) session.look(e.movementX, e.movementY)
    }
    el.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('mousemove', onMouseMove)
    return () => {
      el.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('mousemove', onMouseMove)
      if (locked()) document.exitPointerLock()
    }
  }, [gl, session])

  return null
}
