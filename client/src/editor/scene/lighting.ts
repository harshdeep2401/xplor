// How the 3D view is lit (P2.2), as pure values the canvas applies
// (components/Editor/SceneLighting): the render quality presets, the sun and
// its shadow fitted to the home, and the environment light's strength.

import type { EditingArea } from '@xplor/home'

export type RenderQuality = 'high' | 'low'

export interface QualitySettings {
  // Ambient occlusion (soft contact shadows in corners and under furniture).
  ao: boolean
  // Shadow map size of the sun, in texels per side.
  sunShadowMap: number
  // Placed lights cast shadows (a point light renders 6 shadow maps).
  lightShadows: boolean
  // Device pixel ratio range for the canvas.
  dpr: [number, number]
}

export const QUALITY: Record<RenderQuality, QualitySettings> = {
  high: { ao: true, sunShadowMap: 2048, lightShadows: true, dpr: [1, 1.5] },
  low: { ao: false, sunShadowMap: 1024, lightShadows: false, dpr: [1, 1] },
}

export const DEFAULT_QUALITY: RenderQuality = 'high'

export const isRenderQuality = (value: unknown): value is RenderQuality =>
  value === 'high' || value === 'low'

// The document's ambient intensity (default 0.6) scales the environment
// light: the default (0.6) gives 0.4, tuned on the realism scene (P2.2).
export const ENVIRONMENT_PER_AMBIENT = 0.4 / 0.6

export const environmentIntensity = (ambientIntensity: number): number =>
  Math.max(0, ambientIntensity) * ENVIRONMENT_PER_AMBIENT

type Xyz = { x: number; y: number; z: number }

export interface SunRig {
  position: [number, number, number]
  target: [number, number, number]
  // Orthographic shadow camera, around the target.
  shadow: { left: number; right: number; top: number; bottom: number; near: number; far: number }
}

// Room around the home inside the sun's shadow, in metres.
const SHADOW_MARGIN_M = 1

// The sun shines from `from` towards `towards` (scene-v1's SUN), moved so it
// aims at the middle of the home and its shadow covers the whole editing area
// (and the walls' height) with nothing to spare beyond the margin: a shadow
// map spread over less ground is sharper.
export function sunRig(area: EditingArea, from: Xyz, towards: Xyz): SunRig {
  const d = { x: from.x - towards.x, y: from.y - towards.y, z: from.z - towards.z }
  const len = Math.hypot(d.x, d.y, d.z) || 1
  const dir = { x: d.x / len, y: d.y / len, z: d.z / len }
  // Anything in the area fits in a sphere of this radius around its middle.
  const radius = Math.hypot(area.width, area.length, area.height) / 2 + SHADOW_MARGIN_M
  const distance = radius * 2
  const target: [number, number, number] = [area.centre.x, area.height / 2, area.centre.y]
  return {
    position: [
      target[0] + dir.x * distance,
      target[1] + dir.y * distance,
      target[2] + dir.z * distance,
    ],
    target,
    shadow: {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      near: Math.max(0.1, distance - radius),
      far: distance + radius,
    },
  }
}
