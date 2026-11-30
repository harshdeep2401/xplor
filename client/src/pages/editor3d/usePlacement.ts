import type { RefObject } from 'react'
import type { EditingArea, HomeCommand, HomeV1, Level } from '@xplor/home'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import type { FurnitureSuggestion } from '../../services/suggestions'
import { toast } from '../../components/toast/toast'
import type { FloorPicker } from '../../components/Editor/EditorCanvas'
import { modelBaseSize } from '../../editor/scene/models'
import { defaultSpot, modelItem, newLight, primitiveItem } from '../../editor/placing/placing'
import { assetFromDrag, catalogSize, useAddFurniture } from '../home/useAddFurniture'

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

  const { placeItem, addAsset } = useAddFurniture({ doc, level, area, run, select })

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

  // Drop from the furniture library: in its real-world size, where it was
  // released (or the nearest free spot).
  const dropAsset = (e: React.DragEvent) => {
    e.preventDefault()
    const asset = assetFromDrag(e.dataTransfer)
    if (!asset) return
    // Where it was released, before the model is measured.
    const at = floorPickRef.current?.(e.clientX, e.clientY) ?? area.centre
    void addAsset(asset, at)
  }

  // One-click add from the Suggestions panel: exactly where the recommender
  // found room for it (scene-v1 position: plan x, z = plan y, y = height).
  const addSuggestion = async (s: FurnitureSuggestion) => {
    try {
      const baseSize = catalogSize(s.item.dimensions) ?? (await modelBaseSize(s.item.fileUrl))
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
