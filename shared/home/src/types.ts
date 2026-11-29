// The home-v1 contract's types, GENERATED from contracts/home-v1.schema.json
// (`npm run contracts:types` in server/). Never restate them by hand.
export type {
  HomeV1,
  Level,
  Wall,
  Opening,
  Label,
  Item,
  Light,
  Point,
  Placement,
  Vec3,
  Size3,
  Environment,
  Trace,
  Color,
} from '../../../contracts/ts/home-v1'

// Room kinds furniture suggestions understand (the same list as scene-v1).
export type RoomType =
  'living' | 'bedroom' | 'kitchen' | 'dining' | 'bathroom' | 'office' | 'hallway' | 'other'

// What can be selected and addressed by id on a level.
export type ObjectKind = 'wall' | 'opening' | 'label' | 'item' | 'light'
