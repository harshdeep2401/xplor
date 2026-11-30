import type { EditingArea, HomeCommand, HomeV1, Item, Level, Point, Size3 } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import { ASSET_DRAG_TYPE } from '../../components/Editor/AssetList'
import { catalogAssetSchema, type CatalogAsset } from '../../services/apiSchemas'
import { addItemNear, modelItem } from '../../editor/placing/placing'

export const NO_ROOM_MESSAGE = 'There is no free space for it here. Make room first.'

interface AddFurnitureDeps {
  // The document as committed, and the level shown.
  doc: HomeV1
  level: Level
  area: EditingArea
  // Dispatch; false (and the reason shown) when the rules say no.
  run: (command: HomeCommand) => boolean
  select: (id: string) => void
}

// A catalog size usable as the item's box (every side > 0), or null.
export const catalogSize = (d: CatalogAsset['dimensions']): Size3 | null =>
  d && d.x > 0 && d.y > 0 && d.z > 0 ? d : null

// The catalog item a library drag carries, or null for anything else (a drop
// from another page or app, a file): the payload crosses a drag-and-drop
// boundary, so it is checked.
export function assetFromDrag(data: Pick<DataTransfer, 'getData'>): CatalogAsset | null {
  const raw = data.getData(ASSET_DRAG_TYPE)
  if (!raw) return null
  try {
    const parsed = catalogAssetSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

// Adding furniture, the same in the 2D plan and the 3D scene: one addItems
// command at the free spot nearest where it was asked for (the rules keep it
// out of walls, other furniture and outside the editing area), then the new
// item is selected. Each piece's box is its own catalog size, so a double bed
// and a single bed take up different room.
export function useAddFurniture({ doc, level, area, run, select }: AddFurnitureDeps) {
  // Add `make(spot)` near `at` (the middle of the area by default). Returns the
  // new item's id, or null when there was no room or the rules said no.
  const placeItem = (make: (spot: Point) => Item, at: Point = area.centre): string | null => {
    const command = addItemNear(doc, level, area, at, make)
    if (!command) {
      toast.error(NO_ROOM_MESSAGE, { id: 'edit-rejected' })
      return null
    }
    if (!run(command)) return null
    const id = command.items[0].id
    select(id)
    return id
  }

  // A catalog item, in its real-world size (from the catalog; measured from
  // its model only when the catalog has no size for it).
  const addAsset = async (asset: CatalogAsset, at?: Point): Promise<string | null> => {
    try {
      const baseSize =
        catalogSize(asset.dimensions) ??
        (await (await import('../../editor/scene/models')).modelBaseSize(asset.fileUrl))
      const model = { source: asset.fileUrl, name: asset.name, catalogId: asset.id, baseSize }
      return placeItem((spot) => modelItem(model, { ...spot, elevation: 0 }), at)
    } catch {
      toast.error(`Could not add "${asset.name}". Please try again.`)
      return null
    }
  }

  return { placeItem, addAsset }
}
