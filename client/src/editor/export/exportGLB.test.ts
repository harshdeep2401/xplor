import { expect, test } from 'vitest'
import * as THREE from 'three'
import { buildGlbBlob } from './exportGLB'

// The names of the nodes in a GLB's JSON chunk.
async function nodeNames(blob: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  const jsonLength = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(bytes.slice(20, 20 + jsonLength))) as {
    nodes?: { name?: string }[]
  }
  return (json.nodes ?? []).map((n) => n.name ?? '')
}

test('the export holds the whole home, also the walls the dollhouse hides', async () => {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
  wall.name = 'cut-wall'
  wall.visible = false
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshStandardMaterial())
  floor.name = 'floor'
  const names = await nodeNames(
    await buildGlbBlob([
      { id: 'w', name: 'Wall', object3d: wall },
      { id: 'f', name: 'Floor', object3d: floor },
    ]),
  )
  expect(names).toEqual(expect.arrayContaining(['cut-wall', 'floor']))
  // The view's own object is untouched.
  expect(wall.visible).toBe(false)
})
