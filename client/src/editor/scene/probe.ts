// Pure helpers for the 3D view's test hook (components/Editor/SceneProbe, only
// in builds with VITE_E2E=1): a camera orbit path and frame-time summaries
// for the fps measurement (perf/), and the renderer's counters for the GPU
// budget check (e2e/look3d.spec.ts). No three.js state here.

export type Vec3 = [number, number, number]

export interface CameraView {
  position: Vec3
  target: Vec3
}

export interface OrbitPath {
  target: Vec3
  radius: number
  height: number
  // One full turn takes this long.
  seconds: number
}

// Where the camera is `ms` into an orbit: a circle around the target at a
// fixed height, starting on the +x side, turning anticlockwise seen from above.
export function orbitView(path: OrbitPath, ms: number): CameraView {
  const angle = (2 * Math.PI * ms) / (path.seconds * 1000)
  const [x, , z] = path.target
  return {
    position: [x + path.radius * Math.cos(angle), path.height, z + path.radius * Math.sin(angle)],
    target: path.target,
  }
}

// A walk at eye height along plan points (x, plan y), at a steady speed,
// looking along the way it goes (P3: the walk-route frame rate).
export interface WalkRoute {
  points: [number, number][]
  eye: number
  // Metres per second.
  speed: number
}

const routeLength = (points: [number, number][]) =>
  points
    .slice(1)
    .reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0)

export const routeSeconds = (route: WalkRoute): number =>
  route.speed > 0 ? routeLength(route.points) / route.speed : 0

// Where the camera is `ms` into a walk; it stays at the last point at the end.
export function routeView(route: WalkRoute, ms: number): CameraView {
  const { points, eye } = route
  let left = Math.max(0, (route.speed * ms) / 1000)
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]
    const [bx, by] = points[i]
    const seg = Math.hypot(bx - ax, by - ay)
    if (seg === 0) continue
    const last = i === points.length - 1
    if (left <= seg || last) {
      const k = Math.min(1, left / seg)
      const x = ax + k * (bx - ax)
      const y = ay + k * (by - ay)
      return {
        position: [x, eye, y],
        target: [x + (bx - ax) / seg, eye, y + (by - ay) / seg],
      }
    }
    left -= seg
  }
  const [x, y] = points[0] ?? [0, 0]
  return { position: [x, eye, y], target: [x + 1, eye, y] }
}

export interface FrameSummary {
  frames: number
  // Over the whole run (frames / seconds).
  fps: number
  medianMs: number
  // 95th percentile frame time: the slow frames a user feels as stutter.
  p95Ms: number
  maxMs: number
}

const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places

// Frame times in milliseconds → frame rate and stutter.
export function summarizeFrames(frameMs: number[]): FrameSummary {
  const times = frameMs.filter((t) => Number.isFinite(t) && t > 0)
  if (times.length === 0) return { frames: 0, fps: 0, medianMs: 0, p95Ms: 0, maxMs: 0 }
  const sorted = [...times].sort((a, b) => a - b)
  const total = times.reduce((sum, t) => sum + t, 0)
  return {
    frames: times.length,
    fps: round((times.length * 1000) / total, 1),
    medianMs: round(percentile(sorted, 0.5)),
    p95Ms: round(percentile(sorted, 0.95)),
    maxMs: round(sorted[sorted.length - 1]),
  }
}

// The parts of THREE.WebGLRenderer.info the budget is set on.
export interface RendererInfoLike {
  render: { calls: number; triangles: number; points: number; lines: number }
  memory: { geometries: number; textures: number }
  programs?: unknown[] | null
}

export interface RenderStats {
  drawCalls: number
  triangles: number
  lines: number
  geometries: number
  textures: number
  programs: number
}

export function renderStats(info: RendererInfoLike): RenderStats {
  return {
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    lines: info.render.lines,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    programs: info.programs?.length ?? 0,
  }
}
