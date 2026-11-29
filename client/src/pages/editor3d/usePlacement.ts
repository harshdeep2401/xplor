import type { RefObject } from 'react'
import type { EditingArea, HomeCommand, HomeV1, Item, Level, Point, Size3 } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { catalogAssetSchema, type CatalogAsset } from '../../services/apiSchemas'
import type { FurnitureSuggestion } from '../../services/suggestions'
import { toast } from '../../components/toast/toast'
import { ASSET_DRAG_TYPE } from '../../components/Editor/AssetList'
import type { FloorPicker } from '../../components/Editor/EditorCanvas'
import { modelBaseSize } from '../../editor/scene/models'
import {
  clampToArea,
  defaultSpot,
  freeSpotNear,
  modelItem,
  newLight,
  primitiveItem,
} from '../../editor/home3d/placement'

interface PlacementDeps {
  projectId: string
  // The document as committed, and the level shown.
  doc: HomeV1
  level: Level
  area: EditingArea
  // Dispatch; false (and the reason shown) when the rules say no.
  run: (command: HomeCommand) => boolean
  select: (id: string) => void
  // Screen point → plan point on the floor (from the canvas), for drops.
  floorPickRef: RefObject<FloorPicker | null>
}

const sizeOf = (d: CatalogAsset['dimensions']): Size3 | null =>
  d && d.x > 0 && d.y > 0 && d.z > 0 ? d : null

// Bringing things into the home from the 3D view, each one command: shapes
// and lights from the toolbar, furniture dropped from the library or added
// from a suggestion, models imported from disk, and textures. Files from disk
// are stored on the server first, so the document can reload them.
export function usePlacement({
  projectId,
  doc,
  level,
  area,
  run,
  select,
  floorPickRef,
}: PlacementDeps) {
  const storeFile = async (file: File): Promise<string> => {
    const form = new FormData()
    form.append('file', file)
    const { data } = await apiClient.post(`/projects/${projectId}/files`, form)
    return data.url as string
  }

  // Add an item at the free spot nearest `at` (the middle of the room by
  // default), then select it.
  const placeItem = (make: (spot: Point) => Item, at: Point = area.centre) => {
    const command = freeSpotNear(doc, clampToArea(at, area), (spot) => ({
      type: 'addItems',
      levelId: level.id,
      items: [make(spot)],
    }))
    if (!command || command.type !== 'addItems') {
      toast.error('There is no free space for it here. Make room first.', { id: 'edit-rejected' })
      return
    }
    if (run(command)) select(command.items[0].id)
  }

  const addPrimitive = (shape: 'cube' | 'sphere') => placeItem((at) => primitiveItem(shape, at))

  // Lights don't take floor space: the n-th goes to the n-th default spot.
  const addLight = () => {
    const light = newLight(defaultSpot(level.lights.length, area))
    if (run({ type: 'addLights', levelId: level.id, lights: [light] })) select(light.id)
  }

  const importFile = async (file: File | null) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.glb')) {
      toast.error(`Could not import "${file.name}". Use a .glb model file.`)
      return
    }
    try {
      const source = await storeFile(file)
      const baseSize = await modelBaseSize(source)
      const name = file.name.replace(/\.glb$/i, '')
      placeItem((at) => modelItem({ source, name, baseSize }, { ...at, elevation: 0 }))
    } catch (e) {
      toast.error(
        getApiErrorMessage(e, `Could not import "${file.name}". Use a valid .glb model file.`),
      )
    }
  }

  // Drop from the furniture library: in its real-world size from the catalog,
  // where it was released (or the nearest free spot).
  const dropAsset = async (e: React.DragEvent) => {
    e.preventDefault()
    const raw = e.dataTransfer.getData(ASSET_DRAG_TYPE)
    if (!raw) return
    // The payload crosses a drag-and-drop boundary; ignore anything that isn't
    // a catalog item (a drop from another page or app, say).
    let asset: CatalogAsset
    try {
      const parsed = catalogAssetSchema.safeParse(JSON.parse(raw))
      if (!parsed.success) return
      asset = parsed.data
    } catch {
      return
    }
    // Where it was released, before the model is measured.
    const at = floorPickRef.current?.(e.clientX, e.clientY) ?? area.centre
    try {
      const baseSize = sizeOf(asset.dimensions) ?? (await modelBaseSize(asset.fileUrl))
      const model = { source: asset.fileUrl, name: asset.name, catalogId: asset.id, baseSize }
      placeItem((spot) => modelItem(model, { ...spot, elevation: 0 }), at)
    } catch {
      toast.error(`Could not add "${asset.name}" to the scene. Please try again.`)
    }
  }

  // One-click add from the Suggestions panel: exactly where the recommender
  // found room for it (scene-v1 position: plan x, z = plan y, y = height).
  const addSuggestion = async (s: FurnitureSuggestion) => {
    try {
      const baseSize = sizeOf(s.item.dimensions) ?? (await modelBaseSize(s.item.fileUrl))
      const { position: p, rotationY } = s.placement
      const item = modelItem(
        { source: s.item.fileUrl, name: s.item.name, catalogId: s.item.id, baseSize },
        { x: p.x, y: p.z, elevation: p.y - level.elevation },
        rotationY,
      )
      if (run({ type: 'addItems', levelId: level.id, items: [item] })) select(item.id)
    } catch {
      toast.error(`Could not add "${s.item.name}". Please try again.`)
    }
  }

  // A texture from disk onto an item (null takes it off).
  const setTexture = async (id: string, file: File | null) => {
    const update = (textureUrl: string | null) =>
      run({ type: 'updateItem', levelId: level.id, id, patch: { textureUrl } })
    if (!file) {
      update(null)
      return
    }
    try {
      update(await storeFile(file))
    } catch (e) {
      toast.error(
        getApiErrorMessage(e, 'Could not apply that texture. Use a PNG, JPG or WEBP image.'),
      )
    }
  }

  return { addPrimitive, addLight, importFile, dropAsset, addSuggestion, setTexture }
}
