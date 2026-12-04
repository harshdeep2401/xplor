import type { RoomType, SceneV1, Vec3 } from '../converter/types'
import type { Credit, Style } from '../catalog'

// The recommender's view of the furniture catalog (one Asset row).
export interface CatalogItem {
  id: string
  name: string
  category: string | null
  fileUrl: string
  thumbnailUrl: string | null
  // Real-world size in metres: x = width, y = height, z = depth (front faces +z).
  dimensions: Vec3 | null
  roomTypes: string[]
  tags: string[]
  placement: 'floor' | 'wall' | 'surface' | 'ceiling'
  // Furniture styles it belongs to (P5; none for rows seeded before).
  styles: Style[]
  // Author, licence and source (null for rows seeded before P5.1).
  credit: Credit | null
}

// Where to put a suggested item: absolute scene-v1 position of its bottom-centre
// and its turn about the vertical axis (radians, = asset rotation.y).
export interface Placement {
  position: Vec3
  rotationY: number
}

export interface Suggestion {
  item: CatalogItem
  // Higher = more useful; comparable within one room.
  score: number
  // What the item is for in this room ("bed", "nightstand", …).
  role: string
  // One short sentence for the user ("A bedroom usually has a bed.").
  reason: string
  placement: Placement
  // Other catalog items that fill the same role, best first.
  alternatives: string[]
}

// A set of pieces that go together (P6.2: a bed with its nightstands and
// lamps, a table with its chairs), placed around each other and added as one
// unit (one addItems command, one undo step). Pieces of a role that repeats
// (nightstands, chairs) share one catalog item where it fits.
export interface SuggestionGroup {
  // The kind of set ('bedroom-set'), unique within its room.
  id: string
  // For the user ("Bedroom set").
  label: string
  // What's in it ("Bed, 2 nightstands, 2 table lamps and a wardrobe.").
  reason: string
  // Its best piece's score.
  score: number
  pieces: Suggestion[]
}

export interface RoomSuggestions {
  roomId: string
  name?: string
  type: RoomType
  area: number
  // Groups first in the panel, best first; not cut by `limit`.
  groups: SuggestionGroup[]
  // Single pieces, one per role, best first (at most `limit`).
  suggestions: Suggestion[]
}

export interface RecommendInput {
  scene: SceneV1
  catalog: CatalogItem[]
  // Only this room (default: every room).
  roomId?: string
  // Per room (default 8).
  limit?: number
  // The home's style (home-v1 `style`, P5.4): its items are picked first.
  style?: Style
}

// The plug-in point: any recommender (rules today, a learned model later) takes
// the scene + catalog and returns ranked, placeable suggestions per room.
export interface Recommender {
  readonly name: string
  recommend(input: RecommendInput): RoomSuggestions[]
}
