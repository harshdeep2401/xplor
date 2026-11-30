// The 3D view's test hook, mounted inside the Canvas only in builds with
// VITE_E2E=1 (Editor3D imports it behind that flag, so production builds
// leave it out). Exposes window.__xplor3d for the screenshot baselines and the
// GPU budget (e2e/look3d.spec.ts) and the frame-rate script (perf/):
//   setCamera(view)   put the camera at a fixed view (orbiting follows it)
//   whenReady(n)      resolves once nothing is loading and n frames have drawn
//   stats()           the renderer's counters of the last whole frame (all passes)
//   orbit(path)       turn the camera once around a point; frame times
//   walk(route)       walk the camera along a route at eye height; frame times
//   frames()          frames drawn so far (an idle view draws none: frameloop "demand")
// With frameloop "demand" nothing draws unless asked: the hook asks for frames
// while it has work queued.
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { HomeScene } from '../../editor/home3d/homeScene'
import {
  orbitView,
  renderStats,
  routeSeconds,
  routeView,
  type CameraView,
  type OrbitPath,
  type RenderStats,
  type WalkRoute,
} from '../../editor/scene/probe'

export interface Xplor3dProbe {
  setCamera: (view: CameraView) => void
  whenReady: (frames?: number) => Promise<void>
  stats: () => RenderStats
  orbit: (path: OrbitPath) => Promise<number[]>
  walk: (route: WalkRoute) => Promise<number[]>
  frames: () => number
}

declare global {
  interface Window {
    __xplor3d?: Xplor3dProbe
  }
}

interface OrbitControlsLike {
  target: { set: (x: number, y: number, z: number) => void }
  update: () => void
}

type FrameTask = (deltaMs: number) => boolean

export default function SceneProbe({ scene }: { scene: HomeScene }) {
  const { gl, camera, controls, invalidate } = useThree()
  const drawn = useRef(0)
  // Work done once per drawn frame; a task that returns true is finished.
  const tasks = useRef(new Set<FrameTask>())
  const last = useRef<number | null>(null)

  // Count a whole frame (shadow maps, the scene, post-processing passes): three
  // would reset its counters at each render call, so reset once per frame here,
  // before anything renders (priority 0 runs before the composer's render).
  useEffect(() => {
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = true
    }
  }, [gl])

  useFrame(() => {
    drawn.current++
    gl.info.reset()
    const now = performance.now()
    const delta = last.current === null ? 0 : now - last.current
    last.current = now
    for (const task of [...tasks.current]) if (task(delta)) tasks.current.delete(task)
    if (tasks.current.size > 0) invalidate()
  })

  useEffect(() => {
    const look = ({ position, target }: CameraView) => {
      camera.position.set(...position)
      const orbit = controls as unknown as OrbitControlsLike | null
      if (orbit) {
        orbit.target.set(...target)
        orbit.update()
      } else {
        camera.lookAt(...target)
      }
      invalidate()
    }
    const everyFrame = (task: FrameTask) => {
      tasks.current.add(task)
      invalidate()
    }

    window.__xplor3d = {
      setCamera: look,
      whenReady: (frames = 10) =>
        new Promise((resolve) => {
          let quiet = 0
          everyFrame(() => {
            quiet = scene.loading() === 0 ? quiet + 1 : 0
            if (quiet < frames) return false
            resolve()
            return true
          })
        }),
      stats: () => renderStats(gl.info),
      frames: () => drawn.current,
      orbit: (path) =>
        new Promise((resolve) => {
          const times: number[] = []
          let elapsed = 0
          everyFrame((delta) => {
            times.push(delta)
            elapsed += delta
            look(orbitView(path, elapsed))
            if (elapsed < path.seconds * 1000) return false
            resolve(times)
            return true
          })
        }),
      walk: (route) =>
        new Promise((resolve) => {
          const times: number[] = []
          let elapsed = 0
          const total = routeSeconds(route) * 1000
          everyFrame((delta) => {
            times.push(delta)
            elapsed += delta
            look(routeView(route, elapsed))
            if (elapsed < total) return false
            resolve(times)
            return true
          })
        }),
    }
    return () => {
      delete window.__xplor3d
    }
  }, [gl, camera, controls, scene, invalidate])

  return null
}
