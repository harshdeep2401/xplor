import * as THREE from 'three'
// three's own exporter, not three-stdlib's: compressed (KTX2) textures of the
// catalog and the surfaces are decompressed with three's current shaders
// (three-stdlib's decompress shader calls LinearTosRGB, which three removed).
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
// Decompresses them (its own small renderer); without it three's exporter
// rejects any compressed texture.
import * as WebGLTextureUtils from 'three/examples/jsm/utils/WebGLTextureUtils.js'
import type { SceneObject } from '../../types/scene'

/**
 * Serialize the editor objects to a binary GLB Blob. Shared by the download
 * helper (below) and the auto-store-on-save upload (Editor.tsx).
 */
export function buildGlbBlob(objects: SceneObject[]): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter().setTextureUtils(WebGLTextureUtils)
    const scene = new THREE.Scene()
    const animations: THREE.AnimationClip[] = []

    objects.forEach((o) => {
      const cloned = o.object3d.clone(true)
      // The whole home, whatever the view hides (the dollhouse's cut walls).
      cloned.visible = true
      scene.add(cloned)
      if (o.animations?.length) {
        animations.push(...o.animations.map((a) => a.clone()))
      }
    })

    exporter.parse(
      scene,
      (result) => {
        if (!(result instanceof ArrayBuffer)) {
          reject(new Error('GLB export did not return binary data'))
          return
        }
        resolve(new Blob([result], { type: 'model/gltf-binary' }))
      },
      (error) => reject(error),
      { binary: true, animations },
    )
  })
}

/**
 * Export scene as GLB (binary) and trigger a browser download. Rejects if the
 * export fails, so the caller can tell the user.
 */
export async function exportGLB(objects: SceneObject[], filename = 'scene.glb') {
  const blob = await buildGlbBlob(objects)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  URL.revokeObjectURL(link.href)
}
