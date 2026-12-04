import type { EditingArea, HomeCommand, HomeV1, Item, Level, Point, Size3 } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import { ASSET_DRAG_TYPE } from '../../components/Editor/AssetList'
import {
  catalogAssetSchema,
  type CatalogAsset,
  type FurnitureSuggestion,
} from '../../services/apiSchemas'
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

  // Suggestions (P6.3: one piece, or a whole group with "Add all"): each exactly
  // where the recommender found room for it (scene-v1 position: plan x, z = plan
  // y, y = height), all in ONE addItems command, so one undo step takes them
  // all back and the rules accept all or none. The first piece (a group's
  // anchor: the bed, the sofa) is selected. Returns the new ids, or null.
  const addSuggestions = async (list: FurnitureSuggestion[]): Promise<string[] | null> => {
    if (!list.length) return null
    let items: Item[]
    try {
      items = await Promise.all(
        list.map(async (s) => {
          const baseSize =
            catalogSize(s.item.dimensions) ??
            (await (await import('../../editor/scene/models')).modelBaseSize(s.item.fileUrl))
          const { position: p, rotationY } = s.placement
          return modelItem(
            { source: s.item.fileUrl, name: s.item.name, catalogId: s.item.id, baseSize },
            { x: p.x, y: p.z, elevation: p.y - level.elevation },
            rotationY,
          )
        }),
      )
    } catch {
      const what = list.length === 1 ? `"${list[0].item.name}"` : 'these pieces'
      toast.error(`Could not add ${what}. Please try again.`)
      return null
    }
    if (!run({ type: 'addItems', levelId: level.id, items })) return null
    select(items[0].id)
    return items.map((i) => i.id)
  }

  return { placeItem, addAsset, addSuggestions }
}
