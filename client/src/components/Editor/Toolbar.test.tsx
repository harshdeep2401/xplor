import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { emptyHome, type Style } from '@xplor/home'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import Toolbar from './Toolbar'
import SceneList from './SceneList'
import { API, catalogItem, server } from '../../test/server'

beforeEach(() => {
  server.use(
    http.get(`${API}/assets`, () =>
      HttpResponse.json({
        assets: [catalogItem(), catalogItem({ id: 'b', name: 'Bookcase', tags: [] })],
      }),
    ),
  )
})

function renderToolbar(selectedId: string | null = null, style?: Style) {
  const props = {
    addCube: vi.fn(),
    addSphere: vi.fn(),
    addLight: vi.fn(),
    handleFile: vi.fn(async () => {}),
    deleteSelected: vi.fn(),
    exportGLTF: vi.fn(),
    exportGLB: vi.fn(),
    saveToBackend: vi.fn(),
    onStyleChange: vi.fn(),
  }
  render(<Toolbar {...props} selectedId={selectedId} style={style} />)
  return props
}

describe('Toolbar', () => {
  test('the project style above the furniture: shown, and changed (P5.4)', async () => {
    server.use(http.get(`${API}/assets`, () => HttpResponse.json({ assets: [] })))
    const props = renderToolbar(null, 'scandinavian')
    const picker = screen.getByRole('combobox', { name: 'Project style' })
    expect(picker).toHaveValue('scandinavian')
    await userEvent.selectOptions(picker, 'Classic')
    expect(props.onStyleChange).toHaveBeenCalledWith('classic')
    await userEvent.selectOptions(picker, 'No style')
    expect(props.onStyleChange).toHaveBeenLastCalledWith(null)
    expect(await screen.findByRole('button', { name: 'Scandinavian' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('each button runs its action', async () => {
    const props = renderToolbar('obj-1')
    for (const [name, fn] of [
      ['Add Cube', props.addCube],
      ['Add Sphere', props.addSphere],
      ['Add Light', props.addLight],
      ['Delete Selected', props.deleteSelected],
      ['Export as GLB', props.exportGLB],
      ['Export as GLTF', props.exportGLTF],
      ['Save Project', props.saveToBackend],
    ] as const) {
      await userEvent.click(screen.getByRole('button', { name }))
      expect(fn).toHaveBeenCalledOnce()
    }
  })

  test('Delete is disabled with nothing selected', () => {
    renderToolbar(null)
    expect(screen.getByRole('button', { name: 'Delete Selected' })).toBeDisabled()
  })

  test('importing a .glb passes the file on', async () => {
    const props = renderToolbar()
    const file = new File(['glb'], 'chair.glb', { type: 'model/gltf-binary' })
    await userEvent.upload(screen.getByLabelText('Import Model (.glb)'), file)
    expect(props.handleFile).toHaveBeenCalledWith(file)
  })

  test('the search box filters the furniture list', async () => {
    renderToolbar()
    expect(await screen.findByText('Bookcase')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search furniture' }), 'sofa')
    expect(screen.getByText('Sofa')).toBeInTheDocument()
    expect(screen.queryByText('Bookcase')).not.toBeInTheDocument()
  })
})

describe('SceneList', () => {
  const level = {
    ...emptyHome({ wallHeight: 2.7 }).levels[0],
    items: [
      {
        id: 'o0',
        name: 'Sofa',
        kind: 'model' as const,
        source: '/static/sofa.glb',
        baseSize: { x: 2, y: 1, z: 1 },
        position: { x: 0, y: 0, elevation: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
      {
        id: 'o2',
        kind: 'primitive' as const,
        source: 'cube',
        baseSize: { x: 1, y: 1, z: 1 },
        position: { x: 3, y: 0, elevation: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    ],
    lights: [
      {
        id: 'o1',
        type: 'point' as const,
        position: { x: 0, y: 0, elevation: 1.2 },
        color: '#ffffff',
        intensity: 3,
      },
      {
        id: 'o3',
        type: 'spot' as const,
        position: { x: 1, y: 0, elevation: 2 },
        color: '#ffffff',
        intensity: 3,
      },
    ],
  }

  test('lists furniture and lights, marks the selected one, and selects on click', async () => {
    const onSelect = vi.fn()
    render(<SceneList level={level} selectedId="o1" onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sofa' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Object' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spotlight' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sofa' }))
    expect(onSelect).toHaveBeenCalledWith('o0')
  })

  test('an empty scene explains how to add things', () => {
    render(
      <SceneList
        level={emptyHome({ wallHeight: 2.7 }).levels[0]}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    )
    expect(screen.getByText(/Nothing in the scene yet/)).toBeInTheDocument()
  })
})
