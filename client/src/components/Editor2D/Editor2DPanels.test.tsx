import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { emptyHome, type HomeCommand, type Level } from '@xplor/home'
import PropertiesSidebar from './PropertiesSidebar'
import Topbar2D from './Topbar2D'
import ToolPalette from './ToolPalette'
import ImportBanner from './ImportBanner'
import FurniturePanel from './FurniturePanel'
import { http, HttpResponse } from 'msw'
import { API, catalogItem, server } from '../../test/server'
import type { MeasureTools } from '../../pages/editor2d/useMeasureTools'

const measure = (overrides: Partial<MeasureTools> = {}): MeasureTools => ({
  measureLine: null,
  setMeasureLine: vi.fn(),
  measureMetres: 0,
  calibration: null,
  setCalibration: vi.fn(),
  calibrationLength: 0,
  calibrationMetres: '',
  setCalibrationMetres: vi.fn(),
  proposedFactor: null,
  canApplyCalibration: false,
  clearCalibration: vi.fn(),
  applyCalibration: vi.fn(() => false),
  ...overrides,
})

// A 5 m wall (3-4-5) with a door, a label, a sofa and a lamp.
const level: Level = {
  ...emptyHome({ wallHeight: 2.7 }).levels[0],
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3, y: 4 }, thickness: 0.2 }],
  openings: [{ id: 'd1', type: 'door', wallId: 'w1', offset: 0.5, width: 0.9, height: 2.1 }],
  labels: [{ id: 't1', position: { x: 1, y: 1 }, text: 'Hall', fontSize: 0.5 }],
  items: [
    {
      id: 's1',
      name: 'Sofa',
      kind: 'model',
      source: '/sofa.glb',
      baseSize: { x: 2, y: 0.8, z: 0.9 },
      position: { x: 2, y: 1, elevation: 0 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
  ],
  lights: [
    {
      id: 'g1',
      type: 'point',
      position: { x: 1, y: 1, elevation: 2 },
      color: '#ffffff',
      intensity: 1,
    },
  ],
}

function renderSidebar(props: Partial<Parameters<typeof PropertiesSidebar>[0]> = {}) {
  const handlers = {
    onApplyCalibration: vi.fn(),
    run: vi.fn((_c: HomeCommand) => true),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
  }
  render(
    <PropertiesSidebar
      activeTool="select"
      pixelsPerMetre={100}
      measure={measure()}
      level={level}
      selectedCount={0}
      selected={null}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}
const select = (kind: 'wall' | 'opening' | 'label' | 'item' | 'light', id: string) => ({
  selectedCount: 1,
  selected: { kind, id },
})

describe('PropertiesSidebar', () => {
  test('with nothing selected it lists the keyboard shortcuts', () => {
    renderSidebar()
    expect(screen.getByRole('heading', { name: 'Properties' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
  })

  test('a wall: length, thickness and height in metres; the length keeps its direction', () => {
    const { run } = renderSidebar(select('wall', 'w1'))
    expect(screen.getByLabelText('Length (m)')).toHaveValue(5)
    expect(screen.getByLabelText('Thickness (m)')).toHaveValue(0.2)
    expect(screen.getByLabelText('Height (m)')).toHaveValue(2.7)
    fireEvent.change(screen.getByLabelText('Length (m)'), { target: { value: '10' } })
    expect(run).toHaveBeenLastCalledWith({
      type: 'updateWall',
      levelId: 'level-1',
      id: 'w1',
      patch: { end: { x: 6, y: 8 } },
    })
    // Back to the level's height clears the override.
    fireEvent.change(screen.getByLabelText('Height (m)'), { target: { value: '3' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { height: 3 } }))
  })

  test('a door: kind, width (kept on its wall), height; a window also has a sill', () => {
    const { run } = renderSidebar(select('opening', 'd1'))
    expect(screen.getByText('door')).toBeInTheDocument()
    expect(screen.getByLabelText('Width (m)')).toHaveValue(0.9)
    expect(screen.queryByLabelText('Sill height (m)')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Width (m)'), { target: { value: '1.2' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'updateOpening', patch: { width: 1.2, offset: 0.5 } }),
    )
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'window' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ patch: { type: 'window', sillHeight: 0.9 } }),
    )
  })

  test('a label: renaming it', async () => {
    const { run } = renderSidebar(select('label', 't1'))
    fireEvent.change(screen.getByLabelText('Room Name'), { target: { value: 'Kitchen' } })
    expect(run).toHaveBeenLastCalledWith({
      type: 'updateLabel',
      levelId: 'level-1',
      id: 't1',
      patch: { text: 'Kitchen' },
    })
  })

  test('furniture: position, turn in degrees, real size, colour; delete', async () => {
    const { run, onDelete } = renderSidebar(select('item', 's1'))
    expect(screen.getByText('Furniture')).toBeInTheDocument()
    expect(screen.getByLabelText('Turn (°)')).toHaveValue(90)
    expect(screen.getByText('2.00 × 0.90 × 0.80')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('X (m)'), { target: { value: '3' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'transformItem', position: { x: 3, y: 1, elevation: 0 } }),
    )
    fireEvent.change(screen.getByLabelText('Turn (°)'), { target: { value: '180' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ rotation: { x: 0, y: Math.PI, z: 0 } }),
    )
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { name: null } }))
    await userEvent.click(screen.getByRole('button', { name: /Delete/ }))
    expect(onDelete).toHaveBeenCalled()
  })

  test('a light: brightness and colour', () => {
    const { run } = renderSidebar(select('light', 'g1'))
    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '2' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'updateLight', patch: { intensity: 2 } }),
    )
  })

  test('more wall fields: thickness, curvature, and the level height clears the override', () => {
    const tall = { ...level, walls: [{ ...level.walls[0], height: 3 }] }
    const { run } = renderSidebar({ ...select('wall', 'w1'), level: tall })
    fireEvent.change(screen.getByLabelText('Thickness (m)'), { target: { value: '0.3' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { thickness: 0.3 } }))
    fireEvent.change(screen.getByLabelText('Curvature (m)'), { target: { value: '0.5' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { curvature: 0.5 } }))
    fireEvent.change(screen.getByLabelText('Height (m)'), { target: { value: '2.7' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { height: null } }))
    run.mockClear()
    fireEvent.change(screen.getByLabelText('Length (m)'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Thickness (m)'), { target: { value: '0' } })
    expect(run).not.toHaveBeenCalled()
  })

  test('a window: sill and height; sliding along the wall; a width too big for it is ignored', () => {
    const windowLevel: Level = {
      ...level,
      openings: [{ ...level.openings[0], type: 'window', sillHeight: 0.9, height: 1.2 }],
    }
    const { run } = renderSidebar({ ...select('opening', 'd1'), level: windowLevel })
    expect(screen.getByLabelText('Sill height (m)')).toHaveValue(0.9)
    fireEvent.change(screen.getByLabelText('Sill height (m)'), { target: { value: '1' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { sillHeight: 1 } }))
    fireEvent.change(screen.getByLabelText('Height (m)'), { target: { value: '1.5' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { height: 1.5 } }))
    fireEvent.change(screen.getByLabelText('Along the wall'), { target: { value: '0.01' } })
    // Pulled in so the 0.9 m window stays on the 5 m wall.
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { offset: 0.09 } }))
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'door' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ patch: { type: 'door', sillHeight: 0 } }),
    )
    run.mockClear()
    fireEvent.change(screen.getByLabelText('Width (m)'), { target: { value: '9' } })
    expect(run).not.toHaveBeenCalled()
  })

  test('label size; furniture Y, height above the floor and colour; light colour', () => {
    const first = renderSidebar(select('label', 't1'))
    fireEvent.change(screen.getByLabelText('Text size (m)'), { target: { value: '0.8' } })
    expect(first.run).toHaveBeenLastCalledWith(
      expect.objectContaining({ patch: { fontSize: 0.8 } }),
    )
  })

  test('furniture Y, height above the floor and colour', () => {
    const { run } = renderSidebar(select('item', 's1'))
    fireEvent.change(screen.getByLabelText('Y (m)'), { target: { value: '2' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ position: { x: 2, y: 2, elevation: 0 } }),
    )
    fireEvent.change(screen.getByLabelText('Above the floor (m)'), { target: { value: '0.5' } })
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ position: { x: 2, y: 1, elevation: 0.5 } }),
    )
    fireEvent.change(screen.getByLabelText('Colour'), { target: { value: '#ff0000' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { color: '#ff0000' } }))
  })

  test('light colour', () => {
    const { run } = renderSidebar(select('light', 'g1'))
    fireEvent.change(screen.getByLabelText('Colour'), { target: { value: '#ffcc00' } })
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { color: '#ffcc00' } }))
  })

  test('calibrate: typing the length and Enter applies; measure shows a dash without a line', () => {
    const setCalibrationMetres = vi.fn()
    const { onApplyCalibration } = renderSidebar({
      activeTool: 'calibrate',
      measure: measure({ calibrationLength: 2, setCalibrationMetres }),
    })
    const box = screen.getByLabelText('Real length (m)')
    fireEvent.change(box, { target: { value: '4' } })
    expect(setCalibrationMetres).toHaveBeenCalledWith('4')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onApplyCalibration).toHaveBeenCalled()
  })

  test('measure without a line shows a dash', () => {
    renderSidebar({ activeTool: 'measure' })
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  test('several selected: count, duplicate and delete', async () => {
    const { onDuplicate, onDelete } = renderSidebar({ selectedCount: 3 })
    expect(screen.getByRole('heading', { name: 'Selection' })).toBeInTheDocument()
    expect(screen.getByText('3 items')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Duplicate/ }))
    await userEvent.click(screen.getByRole('button', { name: /Delete/ }))
    expect(onDuplicate).toHaveBeenCalled()
    expect(onDelete).toHaveBeenCalled()
  })

  test('calibrate: Apply is enabled once there is a line and a length', async () => {
    const { onApplyCalibration } = renderSidebar({
      activeTool: 'calibrate',
      measure: measure({
        calibrationLength: 2,
        calibrationMetres: '4',
        proposedFactor: 2,
        canApplyCalibration: true,
      }),
    })
    expect(screen.getByText('2.00 m')).toBeInTheDocument()
    expect(screen.getByText('50.00 px/m')).toBeInTheDocument() // 100 px/m, plan twice as big
    await userEvent.click(screen.getByRole('button', { name: 'Apply scale' }))
    expect(onApplyCalibration).toHaveBeenCalled()
  })

  test('calibrate without a line: the length box and Apply are disabled', () => {
    renderSidebar({ activeTool: 'calibrate' })
    expect(screen.getByLabelText('Real length (m)')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Apply scale' })).toBeDisabled()
  })

  test('measure: the distance in metres', () => {
    renderSidebar({ activeTool: 'measure', measure: measure({ measureMetres: 3.25 }) })
    expect(screen.getByText('3.25 m')).toBeInTheDocument()
  })
})

describe('Topbar2D, tools and import banner', () => {
  const topbar = (props: Partial<Parameters<typeof Topbar2D>[0]> = {}) => {
    const h = {
      onBack: vi.fn(),
      onPixelsPerMetreChange: vi.fn(),
      onWallHeightChange: vi.fn(),
      onShowTraceChange: vi.fn(),
      onTraceOpacityChange: vi.fn(),
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onFit: vi.fn(),
      onExport: vi.fn(),
    }
    render(
      <Topbar2D
        projectName="Flat"
        saveStatus="Saved"
        pixelsPerMetre={100}
        wallHeight={2.8}
        hasTrace={false}
        showTrace
        traceOpacity={0.5}
        canUndo
        canRedo={false}
        zoomPercent={30}
        viewToggle={<span>view switch</span>}
        {...h}
        {...props}
      />,
    )
    return h
  }

  test('top bar: status, zoom, actions, and scale values never below their minimum', async () => {
    const h = topbar()
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByText('30%')).toBeInTheDocument()
    expect(screen.getByText('view switch')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
    for (const [name, fn] of [
      ['Back to dashboard', h.onBack],
      ['Undo', h.onUndo],
      ['Zoom In', h.onZoomIn],
      ['Zoom Out', h.onZoomOut],
      ['Fit', h.onFit],
      ['Export', h.onExport],
    ] as const) {
      await userEvent.click(screen.getByRole('button', { name }))
      expect(fn).toHaveBeenCalledOnce()
    }
    fireEvent.change(screen.getByLabelText(/px\/m/), { target: { value: '0' } })
    expect(h.onPixelsPerMetreChange).toHaveBeenCalledWith(1)
    fireEvent.change(screen.getByLabelText(/wall h/), { target: { value: '-3' } })
    expect(h.onWallHeightChange).toHaveBeenCalledWith(0.1)
    expect(screen.queryByLabelText('Trace image opacity')).not.toBeInTheDocument()
  })

  test('trace controls appear for an uploaded plan; opacity is off while hidden', async () => {
    const h = topbar({ hasTrace: true, showTrace: false })
    expect(screen.getByLabelText('Trace image opacity')).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Trace'))
    expect(h.onShowTraceChange).toHaveBeenCalledWith(true)
    fireEvent.change(screen.getByLabelText('Trace image opacity'), { target: { value: '0.8' } })
    expect(h.onTraceOpacityChange).toHaveBeenCalledWith(0.8)
  })

  test('tool palette: the active tool is pressed; clicking picks another', async () => {
    const onSelect = vi.fn()
    render(<ToolPalette activeTool="wall" onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: 'Wall' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Door' }))
    expect(onSelect).toHaveBeenCalledWith('door')
  })

  test('furniture panel under the tools: search the library, click an item to add it', async () => {
    const doubleBed = catalogItem({ id: 'kenney-bedDouble', name: 'Double bed', tags: ['bed'] })
    const sofa = catalogItem()
    server.use(http.get(`${API}/assets`, () => HttpResponse.json({ assets: [sofa, doubleBed] })))
    const onPick = vi.fn()
    const onStyle = vi.fn()
    render(
      <ToolPalette activeTool="select" onSelect={vi.fn()}>
        <FurniturePanel onPick={onPick} style={undefined} onStyleChange={onStyle} />
      </ToolPalette>,
    )
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Furniture' })
    expect(await screen.findByRole('button', { name: 'Add Sofa' })).toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search furniture' }), 'bed')
    expect(screen.queryByRole('button', { name: 'Add Sofa' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add Double bed' }))
    expect(onPick).toHaveBeenCalledWith(doubleBed)
    expect(panel).toHaveTextContent('Click to add, or drag onto the plan.')
    // The project style sits above the library (P5.4).
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Project style' }), 'Modern')
    expect(onStyle).toHaveBeenCalledWith('modern')
  })

  test('import banner: success and failure wording, and dismiss', async () => {
    const onDismiss = vi.fn()
    const { rerender } = render(
      <ImportBanner result={{ status: 'completed', wallCount: 1 }} onDismiss={onDismiss} />,
    )
    expect(screen.getByText(/Detected 1 wall from your floor plan/)).toBeInTheDocument()
    rerender(<ImportBanner result={{ status: 'failed', error: 'timeout' }} onDismiss={onDismiss} />)
    expect(screen.getByText(/Wall detection failed \(timeout\)/)).toBeInTheDocument()
    rerender(
      <ImportBanner
        result={{ status: 'cad', wallCount: 12, notes: ['2 short unpaired lines were left out.'] }}
        onDismiss={onDismiss}
      />,
    )
    expect(
      screen.getByText(
        'Imported 12 walls from your CAD drawing, at its real scale. 2 short unpaired lines were left out.',
      ),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})
