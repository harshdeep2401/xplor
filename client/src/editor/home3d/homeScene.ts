// The 3D view of a home document (F9, docs/plans/f9-home-document-design.md
// §7): three.js objects reconciled from the document, never the other way
// round. update(doc) is the one place they change:
//   - walls and floors are rebuilt when the plan's structure changes
//   - an item or light gets one wrapper object, kept by id: created when it
//     appears, disposed when it goes, and its transform, colour and texture
//     written from the document each update
//   - a model's content loads asynchronously into its wrapper; a model that
//     can't be loaded shows as a plain box of its size, so it can still be
//     moved or deleted
// Nothing here dispatches: the page turns handle drags into commands.
import * as THREE from 'three'
import { homeToSceneV1, type HomeV1, type Item, type Level, type Light } from '@xplor/home'
import type { SceneObject } from '../../types/scene'
import { buildSceneObjectsFromSceneV1, fixturesId } from '../scene/buildFromSceneV1'
import { cutawayWalls, hiddenWallIds, type CutawayWall } from '../scene/cutaway'
import type { SurfaceLibrary } from '../scene/surfaceLibrary'
import { fitToSize, type PrimitiveShape } from '../scene/models'
import { paintObject, textureObject } from '../scene/appearance'
import { writeTransform } from './placement'

export interface ItemContent {
  content: THREE.Object3D
  animations?: THREE.AnimationClip[]
}

export interface HomeSceneDeps {
  // An item's model (or primitive shape), not yet fitted to its size.
  loadContent: (item: Item) => Promise<ItemContent>
  loadTexture: (url: string) => Promise<THREE.Texture>
  // An item whose model couldn't be loaded (shown as a box instead).
  onLoadError: (name: string) => void
  // Shared, textured wall and floor materials (plain colours without).
  surfaces?: Pick<SurfaceLibrary, 'material' | 'loading' | 'attach' | 'dispose'>
}

export type ThingKind = 'item' | 'light' | 'structure'

interface ItemEntry {
  kind: 'item'
  object: THREE.Group
  // What the content was loaded for: a change reloads it.
  loadKey: string
  // Bumped per load, so a slow load that was superseded is dropped.
  ticket: number
  content: THREE.Object3D | null
  animations: THREE.AnimationClip[]
  // What has been applied to the content.
  color?: string
  textureUrl?: string
}

interface LightEntry {
  kind: 'light'
  object: THREE.Group
  type: Light['type']
  light: THREE.PointLight | THREE.SpotLight
  bulb: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>
}

type Entry = ItemEntry | LightEntry

// Catalog lamps glow: an item named like a lamp carries a warm light.
const LAMP_NAME = /lamp|light/i
const LAMP_COLOR = 0xfff2cc
const BULB_RADIUS_M = 0.15
// The structure object holding every room's ceiling (buildFromSceneV1).
const CEILINGS_ID = 'ceilings'
const FAILED_COLOR = 0xd9534f

function disposeTree(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of materials) {
      // Shared surface materials (editor/scene/surfaceLibrary) outlive any wall.
      if (!m || m.userData.shared) continue
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose()
      m.dispose()
    }
  })
}

const itemLoadKey = (item: Item) =>
  JSON.stringify([item.kind, item.source, item.baseSize, LAMP_NAME.test(item.name ?? '')])

// The parts of a level the walls and floors are built from.
// The home's style picks the walls' paint and the floors (P5.4).
const structureKey = (level: Level, style: HomeV1['style']) =>
  JSON.stringify([
    level.walls,
    level.openings,
    level.labels,
    level.wallHeight,
    level.elevation,
    style ?? null,
  ])

// A box of the item's size, for a model that couldn't be loaded.
function placeholder(item: Item): THREE.Object3D {
  const { x, y, z } = item.baseSize
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(x, y, z),
    new THREE.MeshStandardMaterial({ color: FAILED_COLOR, transparent: true, opacity: 0.6 }),
  )
  mesh.position.y = y / 2
  return mesh
}

export const primitiveShape = (item: Item): PrimitiveShape =>
  item.source === 'sphere' ? 'sphere' : 'cube'

export class HomeScene {
  readonly root = new THREE.Group()
  private structure: SceneObject[] = []
  private structureFor: string | null = null
  private entries = new Map<string, Entry>()
  private level: Level | null = null
  private pending = 0
  private changes = 0
  private listeners = new Set<() => void>()

  // Bumped whenever what the scene shows may have changed (an update, a model
  // or texture arriving, shadows switched): the canvas re-renders shadow maps
  // only when it moves, not every frame.
  version(): number {
    return this.changes
  }

  // Called after each change (the canvas draws a frame: frameloop "demand").
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private changed() {
    this.changes++
    for (const listener of this.listeners) listener()
  }
  private lightShadows = true

  // Placed lights cast shadows (each point light renders 6 shadow maps): off
  // at Low quality.
  setLightShadows(on: boolean): void {
    this.changed()
    this.lightShadows = on
    for (const entry of this.entries.values()) {
      if (entry.kind === 'light') entry.light.castShadow = on
    }
  }

  private ceilingShadows = false

  // The ceilings cast the sun's shadow (P3.3): on in walk mode, so the sun
  // comes in only through the windows; off elsewhere, so a view from above
  // keeps its daylight.
  setCeilingShadows(on: boolean): void {
    if (on === this.ceilingShadows) return
    this.ceilingShadows = on
    this.applyCeilingShadows()
    this.changed()
  }

  private applyCeilingShadows() {
    const ceilings = this.structure.find((s) => s.id === CEILINGS_ID)?.object3d
    if (ceilings) ceilings.castShadow = this.ceilingShadows
  }

  // Dollhouse (P3.4): ceilings hidden, and the walls whose outside faces the
  // camera hidden with their doors and windows (editor/scene/cutaway), for a
  // camera looking from `sector`. Changes only when the hidden set does, so
  // the shadow maps are redrawn only then.
  private dollhouse = false
  private sector: number | null = null
  private cutaway: CutawayWall[] = []
  private hidden: string[] = []

  setDollhouse(on: boolean, sector: number | null = this.sector): void {
    const hidden = on ? hiddenWallIds(this.cutaway, sector) : []
    const same =
      on === this.dollhouse &&
      hidden.length === this.hidden.length &&
      hidden.every((id, i) => id === this.hidden[i])
    this.dollhouse = on
    this.sector = sector
    if (same) return
    this.hidden = hidden
    this.applyCutaway()
    this.changed()
  }

  // The walls the dollhouse hides now (none outside it).
  hiddenWalls(): string[] {
    return [...this.hidden]
  }

  private applyCutaway() {
    const hidden = new Set(this.hidden.flatMap((id) => [id, fixturesId(id)]))
    for (const s of this.structure) {
      s.object3d.visible = s.id === CEILINGS_ID ? !this.dollhouse : !hidden.has(s.id)
    }
  }

  // Models and textures still loading (0 = the view shows everything it will).
  loading(): number {
    return this.pending + (this.deps.surfaces?.loading() ?? 0)
  }

  // The canvas's renderer is ready: surface textures can load.
  attachRenderer(renderer: THREE.WebGLRenderer): void {
    this.deps.surfaces?.attach(renderer, undefined, () => this.changed())
  }

  private track<T>(load: Promise<T>): Promise<T> {
    this.pending++
    const done = () => {
      this.pending--
    }
    load.then(done, done)
    return load
  }

  constructor(private deps: HomeSceneDeps) {
    this.root.name = 'home'
  }

  // Make the 3D view show `levelId` of `home` (the first level by default).
  update(home: HomeV1, levelId = home.levels[0].id): void {
    this.changed()
    const level = home.levels.find((l) => l.id === levelId) ?? home.levels[0]
    this.level = level

    const key = structureKey(level, home.style)
    if (key !== this.structureFor) {
      for (const s of this.structure) {
        this.root.remove(s.object3d)
        disposeTree(s.object3d)
      }
      const sceneV1 = homeToSceneV1(home, level.id)
      this.structure = buildSceneObjectsFromSceneV1(sceneV1, this.deps.surfaces)
      for (const s of this.structure) this.root.add(s.object3d)
      this.structureFor = key
      this.cutaway = cutawayWalls(sceneV1.walls)
      this.hidden = this.dollhouse ? hiddenWallIds(this.cutaway, this.sector) : []
      this.applyCutaway()
      this.applyCeilingShadows()
    }

    const present = new Set<string>()
    for (const item of level.items) {
      present.add(item.id)
      this.updateItem(item, level.elevation)
    }
    for (const light of level.lights) {
      present.add(light.id)
      this.updateLight(light, level.elevation)
    }
    for (const [id, entry] of this.entries) {
      if (!present.has(id)) this.removeEntry(id, entry)
    }
  }

  // Put an object back where the document has it (after a rejected handle drag).
  sync(id: string): void {
    const level = this.level
    const entry = this.entries.get(id)
    if (!level || !entry) return
    const thing =
      entry.kind === 'item'
        ? level.items.find((i) => i.id === id)
        : level.lights.find((g) => g.id === id)
    if (thing) writeTransform(entry.object, thing, level.elevation)
  }

  objectOf(id: string): THREE.Object3D | null {
    return this.entries.get(id)?.object ?? null
  }

  kindOf(id: string): ThingKind | null {
    const entry = this.entries.get(id)
    if (entry) return entry.kind
    return this.structure.some((s) => s.id === id) ? 'structure' : null
  }

  // Everything that can be clicked (walls and floors too), for picking.
  pickables(): SceneObject[] {
    return [...this.structure, ...this.objects()]
  }

  // Items and lights by id, with their names.
  objects(): SceneObject[] {
    return [...this.entries].map(([id, e]) => ({
      id,
      name: e.object.name,
      object3d: e.object,
      ...(e.kind === 'item' && e.animations.length ? { animations: e.animations } : {}),
    }))
  }

  // Names of walls and floors by id (for the properties panel).
  structureName(id: string): string | null {
    return this.structure.find((s) => s.id === id)?.name ?? null
  }

  dispose(): void {
    for (const [id, entry] of this.entries) this.removeEntry(id, entry)
    for (const s of this.structure) {
      this.root.remove(s.object3d)
      disposeTree(s.object3d)
    }
    this.structure = []
    this.structureFor = null
    this.level = null
    this.deps.surfaces?.dispose()
  }

  // --- items --------------------------------------------------------------------

  private updateItem(item: Item, elevation: number) {
    let entry = this.entries.get(item.id)
    if (entry && entry.kind !== 'item') {
      this.removeEntry(item.id, entry)
      entry = undefined
    }
    if (!entry) {
      entry = {
        kind: 'item',
        object: new THREE.Group(),
        loadKey: '',
        ticket: 0,
        content: null,
        animations: [],
      }
      this.entries.set(item.id, entry)
      this.root.add(entry.object)
    }
    entry.object.name = item.name ?? 'Object'
    writeTransform(entry.object, item, elevation)
    // Taking a colour off needs the model's own materials back: reload it.
    const colourRemoved = entry.color !== undefined && !item.color
    if (entry.loadKey !== itemLoadKey(item) || colourRemoved) this.load(entry, item)
    else this.applyAppearance(entry, item)
  }

  private load(entry: ItemEntry, item: Item) {
    entry.loadKey = itemLoadKey(item)
    const ticket = ++entry.ticket
    this.clearContent(entry)
    const current = (): Item | undefined =>
      this.entries.get(item.id) === entry && entry.ticket === ticket
        ? this.level?.items.find((i) => i.id === item.id)
        : undefined

    this.track(this.deps.loadContent(item)).then(
      ({ content, animations }) => {
        const now = current()
        if (!now) {
          disposeTree(content)
          return
        }
        fitToSize(content, now.baseSize)
        this.setContent(entry, now, content, animations ?? [])
      },
      () => {
        const now = current()
        if (!now) return
        this.deps.onLoadError(now.name ?? 'Object')
        this.setContent(entry, now, placeholder(now), [])
      },
    )
  }

  private setContent(
    entry: ItemEntry,
    item: Item,
    content: THREE.Object3D,
    animations: THREE.AnimationClip[],
  ) {
    this.changed()
    entry.content = content
    entry.animations = animations
    entry.object.add(content)
    if (LAMP_NAME.test(item.name ?? '')) {
      const lamp = new THREE.PointLight(LAMP_COLOR, 2, 10, 2)
      lamp.position.y = item.baseSize.y + 0.15
      lamp.name = 'lamp-light'
      entry.object.add(lamp)
    }
    this.applyAppearance(entry, item)
  }

  private clearContent(entry: ItemEntry) {
    for (const child of [...entry.object.children]) {
      entry.object.remove(child)
      disposeTree(child)
    }
    entry.content = null
    entry.animations = []
    entry.color = undefined
    entry.textureUrl = undefined
  }

  private applyAppearance(entry: ItemEntry, item: Item) {
    const content = entry.content
    if (!content) return
    if (item.color && item.color !== entry.color) {
      paintObject(content, item.color)
      entry.color = item.color
    }
    if (item.textureUrl !== entry.textureUrl) {
      const url = item.textureUrl
      entry.textureUrl = url
      if (!url) {
        textureObject(content, null)
        return
      }
      this.track(this.deps.loadTexture(url)).then(
        (texture) => {
          this.changed()
          if (entry.textureUrl === url && entry.content === content) textureObject(content, texture)
          else texture.dispose()
        },
        () => this.deps.onLoadError(`the texture of ${item.name ?? 'an object'}`),
      )
    }
  }

  // --- lights -------------------------------------------------------------------

  private updateLight(light: Light, elevation: number) {
    let entry = this.entries.get(light.id)
    if (entry && (entry.kind !== 'light' || entry.type !== light.type)) {
      this.removeEntry(light.id, entry)
      entry = undefined
    }
    if (!entry) {
      entry = this.makeLight(light)
      this.entries.set(light.id, entry)
      this.root.add(entry.object)
    }
    writeTransform(entry.object, light, elevation)
    entry.light.color.set(light.color)
    entry.light.intensity = light.intensity
    entry.bulb.material.emissive.set(light.color)
    if (entry.light instanceof THREE.SpotLight) {
      const t = light.target
      // The target hangs below the light unless the document says where it points.
      entry.light.target.position.set(
        t ? t.x - light.position.x : 0,
        t ? t.elevation - light.position.elevation : -1,
        t ? t.y - light.position.y : 0,
      )
    }
  }

  private makeLight(light: Light): LightEntry {
    const object = new THREE.Group()
    object.name = light.type === 'spot' ? 'Spotlight' : 'Light'
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(BULB_RADIUS_M, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissiveIntensity: 2.5, roughness: 0.3 }),
    )
    bulb.castShadow = false
    bulb.receiveShadow = false
    object.add(bulb)
    const three =
      light.type === 'spot'
        ? new THREE.SpotLight(light.color, light.intensity, 12, Math.PI / 5, 0.4, 2)
        : new THREE.PointLight(light.color, light.intensity, 10, 2)
    three.castShadow = this.lightShadows
    three.shadow.bias = -0.0015
    three.shadow.normalBias = 0.04
    object.add(three)
    if (three instanceof THREE.SpotLight) object.add(three.target)
    return { kind: 'light', object, type: light.type, light: three, bulb }
  }

  private removeEntry(id: string, entry: Entry) {
    this.root.remove(entry.object)
    disposeTree(entry.object)
    if (entry.kind === 'item') entry.ticket++
    this.entries.delete(id)
  }
}
