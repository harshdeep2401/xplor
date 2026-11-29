import type { SceneV1, SceneAsset } from './types'
import { pointInPolygon } from './roomSemantics'

// Helpers for the 3D editor's content inside a scene-v1: placed assets, the
// editor's point lights, and the materials those assets use. Pure.

// Set each asset's roomId to the room whose floor contains its position (x, z),
// or remove it when the asset stands outside every room. Returns a new scene.
export function assignAssetRooms(scene: SceneV1): SceneV1 {
  const rooms = scene.rooms ?? []
  const assets = (scene.assets ?? []).map((asset): SceneAsset => {
    const { roomId: _old, ...rest } = asset
    const p = asset.transform.position
    const room = rooms.find((r) => pointInPolygon({ x: p.x, z: p.z }, r.floorPolygon))
    return room ? { ...rest, roomId: room.id } : rest
  })
  return { ...scene, assets }
}
