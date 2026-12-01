// What one catalog model may cost (P5.0's proposal, the user's "balance
// between quality and speed", 2026-12-01). Adjusted as real models are
// measured; the pipeline reports every item against it.
import type { ModelStats } from '../catalogFacts'

export const BUDGET = {
  // GLB after Draco + KTX2.
  maxBytes: 1024 * 1024,
  // Median over the catalog (reported, not checked per item).
  medianBytes: 512 * 1024,
  maxTriangles: 20_000,
  // A large piece (sofa, bed).
  maxTrianglesHero: 50_000,
  maxTextureSize: 1024,
  // Each material is a draw call. A large piece (bed, sofa, shower, vanity)
  // may have more parts that differ (P5.3, measured on Sketchfab models).
  maxMaterials: 3,
  maxMaterialsHero: 6,
} as const

// The side each kind of texture is built at (P5.2, measured on the trial
// items): colour keeps 1024 px; normal maps (UASTC, ~1 byte per pixel even
// after RDO + Zstandard: 450 to 850 kB at 1024 px) and roughness / metalness /
// occlusion at 512 px, where the fine detail hardly shows at furniture
// distance. Normal maps stay UASTC: ETC1S blocks show on them (P2.3).
export const TEXTURE_SIZE = { color: 1024, normal: 512, data: 512 } as const

// Over-budget findings for one model; empty when it fits.
export function budgetProblems(stats: ModelStats, hero = false): string[] {
  const problems: string[] = []
  const kb = (n: number) => `${Math.round(n / 1024)} kB`
  if (stats.bytes > BUDGET.maxBytes) {
    problems.push(`file ${kb(stats.bytes)} > ${kb(BUDGET.maxBytes)}`)
  }
  const maxTriangles = hero ? BUDGET.maxTrianglesHero : BUDGET.maxTriangles
  if (stats.triangles > maxTriangles) {
    problems.push(`${stats.triangles} triangles > ${maxTriangles}`)
  }
  if (stats.maxTextureSize > BUDGET.maxTextureSize) {
    problems.push(`texture ${stats.maxTextureSize} px > ${BUDGET.maxTextureSize}`)
  }
  const maxMaterials = hero ? BUDGET.maxMaterialsHero : BUDGET.maxMaterials
  if (stats.materials > maxMaterials) {
    problems.push(`${stats.materials} materials > ${maxMaterials}`)
  }
  if (stats.externalImages > 0) problems.push(`${stats.externalImages} image(s) not embedded`)
  return problems
}
