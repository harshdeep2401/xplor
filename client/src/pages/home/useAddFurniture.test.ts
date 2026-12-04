import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import {
  applyHomeCommand,
  editingArea,
  emptyHome,
  type HomeCommand,
  type HomeV1,
} from '@xplor/home'
import { ASSET_DRAG_TYPE } from '../../components/Editor/AssetList'
import type { CatalogAsset, FurnitureSuggestion } from '../../services/apiSchemas'
import { catalogItem } from '../../test/server'
import { primitiveItem } from '../../editor/placing/placing'
import { assetFromDrag, catalogSize, NO_ROOM_MESSAGE, useAddFurniture } from './useAddFurniture'

vi.mock('../../components/toast/toast', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))
vi.mock('../../editor/scene/models', () => ({ modelBaseSize: vi.fn() }))

const { toast } = await import('../../components/toast/toast')
const { modelBaseSize } = await import('../../editor/scene/models')

const doubleBed = catalogItem({
  id: 'kenney-bedDouble',
  name: 'Double bed',
  dimensions: { x: 1.65, y: 0.65, z: 2.1 },
}) as CatalogAsset
const singleBed = catalogItem({
  id: 'kenney-bedSingle',
  name: 'Single bed',
  dimensions: { x: 1, y: 0.65, z: 2.05 },
}) as CatalogAsset

const dragOf = (payload: string) => ({
  getData: (type: string) => (type === ASSET_DRAG_TYPE ? payload : ''),
})

// The hook over a live document: run() applies the command like the editor does.
function setup(home: HomeV1 = emptyHome({ wallHeight: 2.7, area: { width: 6, length: 4 } })) {
  const state = { doc: home }
  const run = vi.fn((command: HomeCommand) => {
    const r = applyHomeCommand(state.doc, command)
    if (r.ok) state.doc = r.doc
    return r.ok
  })
  const select = vi.fn()
  const level = home.levels[0]
  const hook = renderHook(() =>
    useAddFurniture({ doc: state.doc, level, area: editingArea(level), run, select }),
  )
  return { state, run, select, hook }
}

beforeEach(() => vi.clearAllMocks())

describe('assetFromDrag', () => {
  test('reads the catalog item a library drag carries', () => {
    expect(assetFromDrag(dragOf(JSON.stringify(doubleBed)))).toEqual(doubleBed)
  })

  test('ignores anything else: no payload, not JSON, not a catalog item', () => {
    expect(assetFromDrag(dragOf(''))).toBeNull()
    expect(assetFromDrag(dragOf('{not json'))).toBeNull()
    expect(assetFromDrag(dragOf(JSON.stringify({ name: 'x' })))).toBeNull()
  })
})

test('catalogSize keeps only sizes with every side above zero', () => {
  expect(catalogSize({ x: 1, y: 2, z: 3 })).toEqual({ x: 1, y: 2, z: 3 })
  expect(catalogSize({ x: 1, y: 0, z: 3 })).toBeNull()
  expect(catalogSize(null)).toBeNull()
})

describe('useAddFurniture', () => {
  test('adds a catalog item in its own size where asked, and selects it', async () => {
    const { state, select, hook } = setup()
    const id = await hook.result.current.addAsset(doubleBed, { x: 1, y: 0 })
    const item = state.doc.levels[0].items[0]
    expect(item).toMatchObject({
      id,
      name: 'Double bed',
      catalogId: 'kenney-bedDouble',
      baseSize: { x: 1.65, y: 0.65, z: 2.1 },
      position: { x: 1, y: 0, elevation: 0 },
    })
    expect(select).toHaveBeenCalledWith(id)
    expect(modelBaseSize).not.toHaveBeenCalled()
  })

  test('a second bed asked for the same spot goes next to the first, never into it', async () => {
    const { state, hook } = setup()
    await hook.result.current.addAsset(doubleBed, { x: 0, y: 0 })
    hook.rerender()
    await hook.result.current.addAsset(singleBed, { x: 0, y: 0 })
    const [first, second] = state.doc.levels[0].items
    expect(second.baseSize).toEqual({ x: 1, y: 0.65, z: 2.05 })
    expect(second.position).not.toEqual(first.position)
  })

  test('without a catalog size, the model is measured', async () => {
    vi.mocked(modelBaseSize).mockResolvedValue({ x: 0.5, y: 0.5, z: 0.5 })
    const { state, hook } = setup()
    await hook.result.current.addAsset({ ...doubleBed, dimensions: null })
    expect(modelBaseSize).toHaveBeenCalledWith(doubleBed.fileUrl)
    expect(state.doc.levels[0].items[0].baseSize).toEqual({ x: 0.5, y: 0.5, z: 0.5 })
  })

  test('a model that cannot be measured is not added, and the user is told', async () => {
    vi.mocked(modelBaseSize).mockRejectedValue(new Error('404'))
    const { state, hook } = setup()
    expect(await hook.result.current.addAsset({ ...doubleBed, dimensions: null })).toBeNull()
    expect(state.doc.levels[0].items).toEqual([])
    expect(toast.error).toHaveBeenCalledWith('Could not add "Double bed". Please try again.')
  })

  test('no free space near: nothing is added, and the user is told', async () => {
    // A slab covering everything within reach.
    const home = emptyHome({ wallHeight: 2.7, area: { width: 30, length: 30 } })
    home.levels[0].items = [
      { ...primitiveItem('cube', { x: 0, y: 0 }), id: 'slab', baseSize: { x: 20, y: 1, z: 20 } },
    ]
    const { run, select, hook } = setup(home)
    expect(await hook.result.current.addAsset(doubleBed)).toBeNull()
    expect(run).not.toHaveBeenCalled()
    expect(select).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith(NO_ROOM_MESSAGE, { id: 'edit-rejected' })
  })

  test('when the editor refuses the command, nothing is selected', () => {
    const { run, select, hook } = setup()
    run.mockReturnValue(false)
    expect(hook.result.current.placeItem((at) => primitiveItem('cube', at))).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
    expect(select).not.toHaveBeenCalled()
  })
})

// A suggestion as the server sends it: scene-v1 position (x, height, z = plan y).
const suggested = (asset: CatalogAsset, x: number, z: number, rotationY = 0) =>
  ({
    item: asset,
    score: 1,
    role: 'bed',
    reason: 'A bedroom usually has a bed.',
    placement: { position: { x, y: 0, z }, rotationY },
    alternatives: [],
  }) as FurnitureSuggestion

describe('addSuggestions', () => {
  test('one suggestion lands exactly on its spot (scene z = plan y), selected', async () => {
    const { state, run, select, hook } = setup()
    const ids = await hook.result.current.addSuggestions([suggested(doubleBed, 1.5, -0.5, 1)])
    const [item] = state.doc.levels[0].items
    expect(ids).toEqual([item.id])
    expect(item).toMatchObject({
      catalogId: 'kenney-bedDouble',
      position: { x: 1.5, y: -0.5, elevation: 0 },
      rotation: { y: 1 },
    })
    expect(run).toHaveBeenCalledTimes(1)
    expect(select).toHaveBeenCalledWith(item.id)
  })

  test('a group is ONE addItems command (one undo step); its first piece is selected', async () => {
    const { state, run, select, hook } = setup()
    const ids = await hook.result.current.addSuggestions([
      suggested(doubleBed, -1.5, 0),
      suggested(singleBed, 1.5, 0),
    ])
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][0]).toMatchObject({ type: 'addItems' })
    expect(state.doc.levels[0].items.map((i) => i.catalogId)).toEqual([
      'kenney-bedDouble',
      'kenney-bedSingle',
    ])
    expect(ids).toHaveLength(2)
    expect(select).toHaveBeenCalledExactlyOnceWith(ids![0])
  })

  test('the rules take all or nothing: two pieces on one spot add none', async () => {
    const { state, run, select, hook } = setup()
    const ids = await hook.result.current.addSuggestions([
      suggested(doubleBed, 0, 0),
      suggested(singleBed, 0, 0),
    ])
    expect(ids).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
    expect(state.doc.levels[0].items).toEqual([])
    expect(select).not.toHaveBeenCalled()
  })

  test('a piece that cannot be measured stops the whole set, and the user is told', async () => {
    vi.mocked(modelBaseSize).mockRejectedValue(new Error('404'))
    const { run, hook } = setup()
    const set = [
      suggested(doubleBed, -1.5, 0),
      suggested({ ...singleBed, dimensions: null }, 1.5, 0),
    ]
    expect(await hook.result.current.addSuggestions(set)).toBeNull()
    expect(run).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Could not add these pieces. Please try again.')
    expect(await hook.result.current.addSuggestions([set[1]])).toBeNull()
    expect(toast.error).toHaveBeenCalledWith('Could not add "Single bed". Please try again.')
  })

  test('nothing to add does nothing', async () => {
    const { run, hook } = setup()
    expect(await hook.result.current.addSuggestions([])).toBeNull()
    expect(run).not.toHaveBeenCalled()
  })
})
