// Encodes the style floors of the 3D view (P5.4) into KTX2 under
// client/public/textures/<set>/, with the catalog pipeline's encoder
// (ktx2-encoder + sharp: plain npm, no external tool). The encoded files are
// committed; run this only to change or add a set.
//
//   1. Download each source below as "1K-JPG" from ambientCG (CC0), e.g.
//      https://ambientcg.com/get?file=WoodFloor047_1K-JPG.zip, and unzip it into
//      <sources>/<assetId>/.
//   2. npm run textures:encode -- <sources>
//
// The P2 sets (oak-floor, tile-floor, paint-wall, render-exterior) were made
// with the KTX-Software CLI (client/scripts/encode-textures.mjs) and are left
// as they are. Keep SETS in step with client/src/editor/scene/surfaces.ts and
// client/public/textures/LICENSES.md.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { encodeOptions, fitSize, type TextureKind } from './pipeline/model'

// `saturation` scales the colour map's saturation (a changed CC0 work is fine).
const SETS: { name: string; asset: string; normalSide?: number; saturation?: number }[] = [
  { name: 'ash-floor', asset: 'WoodFloor047' },
  // Orange oak made greyish ("smoked"), for the modern style.
  { name: 'smoked-oak-floor', asset: 'WoodFloor062', saturation: 0.35 },
  // Its fine pattern makes a 1024 px normal map 1 MB in UASTC: 512 px, the
  // catalog pipeline's normal-map size (P5.2).
  { name: 'herringbone-floor', asset: 'WoodFloor014', normalSide: 512 },
]

const MAPS: { map: 'color' | 'normal' | 'roughness'; file: string; kind: TextureKind }[] = [
  { map: 'color', file: 'Color', kind: 'color' },
  { map: 'normal', file: 'NormalGL', kind: 'normal' },
  { map: 'roughness', file: 'Roughness', kind: 'data' },
]

// As the P2 floors: 1024 px for every map (a floor fills the view in walk mode).
const SIDE = 1024

async function encode(
  input: string,
  kind: TextureKind,
  side: number,
  saturation = 1,
): Promise<Uint8Array> {
  const meta = await sharp(input).metadata()
  const size = fitSize(meta.width, meta.height, side)
  const { encodeToKTX2 } = await import('ktx2-encoder')
  return encodeToKTX2(new Uint8Array(fs.readFileSync(input)), {
    ...encodeOptions(kind),
    enableDebug: false,
    imageDecoder: async (buffer: Uint8Array) => {
      // Grey maps (roughness) are one channel in the JPEG: made RGB, as three
      // reads roughness from green.
      const { data, info } = await sharp(buffer)
        .resize({ ...size, fit: 'fill', kernel: 'lanczos3' })
        .modulate({ saturation: kind === 'color' ? saturation : 1 })
        .toColourspace('srgb')
        .removeAlpha()
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      return { data: new Uint8Array(data), width: info.width, height: info.height }
    },
  })
}

async function main() {
  const sources = process.argv[2]
  if (!sources) {
    console.error('Usage: npm run textures:encode -- <folder with the unzipped sources>')
    process.exit(1)
  }
  const outRoot = path.join(__dirname, '..', '..', 'client', 'public', 'textures')
  for (const set of SETS) {
    const outDir = path.join(outRoot, set.name)
    fs.mkdirSync(outDir, { recursive: true })
    for (const { map, file, kind } of MAPS) {
      const input = path.join(sources, set.asset, `${set.asset}_1K-JPG_${file}.jpg`)
      const started = Date.now()
      const side = kind === 'normal' ? (set.normalSide ?? SIDE) : SIDE
      const ktx2 = await encode(input, kind, side, set.saturation)
      const output = path.join(outDir, `${map}.ktx2`)
      fs.writeFileSync(output, ktx2)
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      console.log(`${set.name}/${map}.ktx2  ${ktx2.byteLength} bytes  ${seconds} s`)
    }
  }
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
