// One catalog model through the asset pipeline (P5.2), with glTF-Transform:
//
//   materials   specular / glossiness converted to metal / roughness
//   normalise   metres (a hand fix may scale / turn it), front toward +z, the
//               origin at the base centre (what the editor expects), node
//               transforms baked into the meshes
//   clean up    duplicates removed, meshes joined by material (fewer draw
//               calls), vertices welded
//   measure     the real size (x width, y height, z depth) for the catalog
//   simplify    only when over the triangle budget (meshoptimizer)
//   textures    resized per kind (TEXTURE_SIZE), KTX2 (Basis): colour and
//               data maps ETC1S, normal maps UASTC (ETC1S blocks show on
//               normals), all with mipmaps
//   compress    Draco geometry
//
// ktx2-encoder and meshoptimizer are ES modules only: loaded with import().
import {
  type Document,
  type Node,
  NodeIO,
  type Scene,
  type Texture,
  type mat4,
} from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions'
import {
  dedup,
  draco,
  flatten,
  getBounds,
  getTextureColorSpace,
  join,
  listTextureSlots,
  metalRough,
  prune,
  simplify,
  transformMesh,
  weld,
} from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import sharp from 'sharp'
import { modelStats, type ModelStats } from '../catalogFacts'
import { BUDGET, TEXTURE_SIZE } from './budget'

export interface Size3 {
  x: number
  y: number
  z: number
}

export interface Fix {
  scale?: number
  rotateY?: number
  // Scale uniformly (after the turn) until this side measures so many metres:
  // for a model whose units are unknown (many are normalised to 2 m).
  height?: number
  width?: number
}

// A reader / writer that knows every extension, Draco and meshopt.
export async function createIO(): Promise<NodeIO> {
  const { MeshoptDecoder } = await import('meshoptimizer')
  await MeshoptDecoder.ready
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'meshopt.decoder': MeshoptDecoder,
  })
}

function sceneOf(doc: Document): Scene {
  const root = doc.getRoot()
  const scene = root.getDefaultScene() ?? root.listScenes()[0]
  if (!scene) throw new Error('the model has no scene')
  return scene
}

const IDENTITY: mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
// To the millimetre, as a plain decimal (no 0.8180000000000001).
const round = (n: number) => Number(n.toFixed(3))

// The scene's size in metres (to the millimetre).
export function sceneSize(doc: Document): Size3 {
  const { min, max } = getBounds(sceneOf(doc))
  return { x: round(max[0] - min[0]), y: round(max[1] - min[1]), z: round(max[2] - min[2]) }
}

// Triangles the default scene draws.
export function sceneTriangles(doc: Document): number {
  let triangles = 0
  sceneOf(doc).traverse((node) => {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (prim.getMode() !== 4) continue
      const count = prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION')?.getCount() ?? 0
      triangles += Math.floor(count / 3)
    }
  })
  return triangles
}

// Apply the hand fix, put the base centre at the origin and bake every node's
// transform into its mesh, so the file's own geometry is in metres around
// the origin (a mesh two nodes share keeps its node transforms).
export async function normalise(doc: Document, fix: Fix = {}): Promise<void> {
  const scene = sceneOf(doc)
  const wrapper = doc.createNode('model')
  for (const child of scene.listChildren()) wrapper.addChild(child)
  scene.addChild(wrapper)

  let s = fix.scale ?? 1
  const half = (((fix.rotateY ?? 0) * Math.PI) / 180) * 0.5
  wrapper.setScale([s, s, s]).setRotation([0, Math.sin(half), 0, Math.cos(half)])
  if (fix.height !== undefined || fix.width !== undefined) {
    const box = getBounds(scene)
    const side = fix.height !== undefined ? box.max[1] - box.min[1] : box.max[0] - box.min[0]
    const target = fix.height ?? fix.width!
    if (side > 0) s *= target / side
    wrapper.setScale([s, s, s])
  }
  const { min, max } = getBounds(scene)
  // Translation applies after the rotation and scale (T · R · S).
  wrapper.setTranslation([-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2])

  // Every node with a mesh straight under the scene, world transform kept.
  await doc.transform(flatten())
  const users = new Map<unknown, number>()
  scene.traverse((n: Node) => {
    const mesh = n.getMesh()
    if (mesh) users.set(mesh, (users.get(mesh) ?? 0) + 1)
  })
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh()
    if (!mesh || users.get(mesh) !== 1) continue
    transformMesh(mesh, node.getMatrix())
    node.setMatrix(IDENTITY)
  }
}

export type TextureKind = 'color' | 'normal' | 'data'

// The simplifier's error limits tried in turn (share of the mesh's radius).
export const SIMPLIFY_ERRORS = [0.002, 0.01, 0.05] as const

// How a texture is used: a normal map, a colour (sRGB: base colour,
// emissive), or data (roughness / metalness / occlusion, linear).
export function textureKind(slots: string[], colorSpace: 'srgb' | null): TextureKind {
  if (slots.includes('normalTexture')) return 'normal'
  return colorSpace === 'srgb' ? 'color' : 'data'
}

// The size to resize to: fits `max` per side, keeps the aspect, each side a
// multiple of 4 (Basis encodes 4 × 4 blocks), never enlarged past that 4 px.
export function fitSize(width: number, height: number, max: number) {
  const k = Math.min(1, max / Math.max(width, height))
  const side = (n: number) => Math.max(4, Math.floor((n * k) / 4) * 4)
  return { width: side(width), height: side(height) }
}

// Basis settings per kind. ETC1S: small, blocky on fine detail; UASTC: ~4×
// larger, near lossless (RDO + Zstandard bring it down).
export function encodeOptions(kind: TextureKind) {
  const common = { generateMipmap: true, isKTX2File: true }
  if (kind === 'normal') {
    return {
      ...common,
      isUASTC: true,
      isPerceptual: false,
      isSetKTX2SRGBTransferFunc: false,
      enableRDO: true,
      rdoQualityLevel: 1,
      needSupercompression: true,
    }
  }
  const srgb = kind === 'color'
  return {
    ...common,
    isUASTC: false,
    isPerceptual: srgb,
    isSetKTX2SRGBTransferFunc: srgb,
    qualityLevel: 192,
    compressionLevel: 2,
  }
}

export interface TextureReport {
  name: string
  kind: TextureKind
  from: { width: number; height: number; bytes: number }
  to: { width: number; height: number; bytes: number }
}

async function encodeTexture(
  texture: Texture,
  sizes: Record<TextureKind, number>,
): Promise<TextureReport> {
  const image = texture.getImage()
  if (!image) throw new Error(`texture "${texture.getName()}" has no image`)
  const kind = textureKind(listTextureSlots(texture), getTextureColorSpace(texture))
  const meta = await sharp(image).metadata()
  const size = fitSize(meta.width, meta.height, sizes[kind])
  const { encodeToKTX2 } = await import('ktx2-encoder')
  const ktx2 = await encodeToKTX2(image, {
    ...encodeOptions(kind),
    enableDebug: false,
    imageDecoder: async (buffer: Uint8Array) => {
      const { data, info } = await sharp(buffer)
        .resize({ ...size, fit: 'fill', kernel: 'lanczos3' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      return { data: new Uint8Array(data), width: info.width, height: info.height }
    },
  })
  texture.setImage(ktx2).setMimeType('image/ktx2')
  return {
    name: texture.getName() || texture.getURI(),
    kind,
    from: { width: meta.width, height: meta.height, bytes: image.byteLength },
    to: { ...size, bytes: ktx2.byteLength },
  }
}

export interface BuildOptions {
  fix?: Fix
  hero?: boolean
  // Texture side per kind, over TEXTURE_SIZE (e.g. a plant's colour at 512).
  textureSize?: Partial<Record<TextureKind, number>>
}

export interface BuiltModel {
  glb: Uint8Array
  dimensions: Size3
  stats: ModelStats
  // Triangles before and after simplifying (equal when it fit the budget).
  trianglesIn: number
  trianglesOut: number
  textures: TextureReport[]
}

// Run the whole pipeline on a model read with createIO().
export async function buildModel(
  io: NodeIO,
  doc: Document,
  options: BuildOptions = {},
): Promise<BuiltModel> {
  // Catalog furniture is static: an animation (a door that opens) would keep
  // its nodes from being baked, and a turned node is measured loosely by three.js.
  for (const animation of doc.getRoot().listAnimations()) animation.dispose()
  await normalise(doc, options.fix)
  // Older files use specular / glossiness materials, which three.js no longer
  // reads (the piece shows white): convert them to metal / roughness.
  await doc.transform(metalRough())
  await doc.transform(dedup(), prune(), join({ keepNamed: false }), weld(), prune())
  const trianglesIn = sceneTriangles(doc)
  const budget = options.hero ? BUDGET.maxTrianglesHero : BUDGET.maxTriangles
  if (trianglesIn > budget) {
    const { MeshoptSimplifier } = await import('meshoptimizer')
    await MeshoptSimplifier.ready
    // The simplifier stops at its error limit (a share of the mesh's size)
    // before the ratio if it must: allow more error until it fits, finest
    // first. A little under the budget: it stops near, not at, the ratio.
    for (const error of SIMPLIFY_ERRORS) {
      const now = sceneTriangles(doc)
      if (now <= budget) break
      const ratio = (budget * 0.95) / now
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error }), prune())
    }
    // Simplifying moves the outline a little: put the base centre back.
    await normalise(doc)
  }
  const trianglesOut = sceneTriangles(doc)
  // Measured last, as the file will be.
  const dimensions = sceneSize(doc)

  const sizes = { ...TEXTURE_SIZE, ...options.textureSize }
  const textures: TextureReport[] = []
  for (const texture of doc.getRoot().listTextures()) {
    if (texture.getMimeType() === 'image/ktx2') continue
    textures.push(await encodeTexture(texture, sizes))
  }
  if (textures.length) {
    doc.createExtension(KHRTextureBasisu).setRequired(true)
  }

  await doc.transform(draco({ method: 'edgebreaker' }))
  const glb = await io.writeBinary(doc)
  return {
    glb,
    dimensions,
    stats: modelStats(Buffer.from(glb)),
    trianglesIn,
    trianglesOut,
    textures,
  }
}
