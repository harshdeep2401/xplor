// Encodes the 3D view's surface textures (P2.3) into KTX2 under
// public/textures/<set>/. The encoded files are committed; run this only to
// change or add a set.
//
//   1. Install KTX-Software 4.4+ (https://github.com/KhronosGroup/KTX-Software/releases,
//      Windows: KTX-Software-<version>-Windows-x64.exe), or pass its ktx.exe as KTX=...
//   2. Download each source below as "1K-JPG" from ambientCG (CC0) and unzip it into
//      <sources>/<assetId>/ (e.g. https://ambientcg.com/get?file=WoodFloor051_1K-JPG.zip).
//   3. node scripts/encode-textures.mjs <sources>
//
// Colour maps: ETC1S (BasisLZ) in sRGB; roughness: ETC1S, linear; normal maps
// (OpenGL convention): UASTC with RDO + zstd, linear, plain RGB (not
// --normal-mode, whose two-channel X+Y three's materials don't read). All with
// mipmaps.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

// Keep in step with src/editor/scene/surfaces.ts (which maps a set needs) and
// public/textures/LICENSES.md.
const SETS = [
  { name: 'oak-floor', asset: 'WoodFloor051', maps: ['color', 'normal', 'roughness'] },
  { name: 'tile-floor', asset: 'Tiles105', maps: ['color', 'normal', 'roughness'] },
  { name: 'paint-wall', asset: 'Plaster002', maps: ['normal', 'roughness'] },
  { name: 'render-exterior', asset: 'Plaster003', maps: ['color', 'normal', 'roughness'] },
]

const SOURCE_FILE = { color: 'Color', normal: 'NormalGL', roughness: 'Roughness' }

const ARGS = {
  color: ['--format', 'R8G8B8_SRGB', '--encode', 'basis-lz'],
  // RGB, not one channel: three reads roughness from the green channel.
  roughness: ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--encode', 'basis-lz'],
  normal: [
    '--format',
    'R8G8B8_UNORM',
    '--assign-tf',
    'linear',
    '--encode',
    'uastc',
    '--uastc-quality',
    '2',
    '--uastc-rdo',
    '--uastc-rdo-l',
    '2',
    '--zstd',
    '18',
  ],
}

const sources = process.argv[2]
if (!sources) {
  console.error('Usage: node scripts/encode-textures.mjs <folder with the unzipped sources>')
  process.exit(1)
}
const ktx = process.env.KTX || 'ktx'
const outRoot = path.join(import.meta.dirname, '..', 'public', 'textures')

for (const set of SETS) {
  const outDir = path.join(outRoot, set.name)
  fs.mkdirSync(outDir, { recursive: true })
  for (const map of set.maps) {
    const input = path.join(sources, set.asset, `${set.asset}_1K-JPG_${SOURCE_FILE[map]}.jpg`)
    const output = path.join(outDir, `${map}.ktx2`)
    execFileSync(ktx, ['create', ...ARGS[map], '--generate-mipmap', input, output], {
      stdio: 'inherit',
    })
    console.log(`${set.name}/${map}.ktx2  ${fs.statSync(output).size} bytes`)
  }
}
