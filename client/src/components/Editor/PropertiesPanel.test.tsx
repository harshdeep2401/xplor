import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { emptyHome, type Item, type Level, type Light } from '@xplor/home'
import PropertiesPanel from './PropertiesPanel'

const sofa: Item = {
  id: 'sofa',
  name: 'Sofa',
  kind: 'model',
  source: '/static/sofa.glb',
  baseSize: { x: 2, y: 0.8, z: 0.9 },
  position: { x: 1, y: 2, elevation: 0 },
  rotation: { x: 0, y: Math.PI / 2, z: 0 },
  scale: { x: 1.5, y: 1.5, z: 1.5 },
}

const lamp: Light = {
  id: 'lamp',
  type: 'point',
  position: { x: 3, y: 1, elevation: 1.2 },
  color: '#fff2cc',
  intensity: 3,
}

const level: Level = { ...emptyHome({ wallHeight: 2.7 }).levels[0], items: [sofa], lights: [lamp] }

function renderPanel(props: Partial<Parameters<typeof PropertiesPanel>[0]> = {}) {
  const handlers = { run: vi.fn(() => true), onTexture: vi.fn(), onEditIn2D: vi.fn() }
  render(
    <PropertiesPanel
      level={level}
      selectedId={null}
      structureName={null}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

const commandOf = (run: ReturnType<typeof vi.fn>) => run.mock.calls.at(-1)?.[0]

describe('3D PropertiesPanel', () => {
  test('nothing selected: a hint', () => {
    renderPanel()
    expect(screen.getByText('Select an object to see its properties.')).toBeInTheDocument()
  })

  test('a wall or floor: comes from the plan, with a way to the 2D view', async () => {
    const h = renderPanel({ selectedId: 'w1', structureName: 'Wall w1' })
    expect(screen.getByText('Wall w1')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Edit in 2D' }))
    expect(h.onEditIn2D).toHaveBeenCalledOnce()
  })

  test('an item: real size, and each field is one command', () => {
    const h = renderPanel({ selectedId: 'sofa' })
    expect(screen.getByText('3.00 × 1.35 m, 1.20 m tall')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Couch' } })
    expect(commandOf(h.run)).toEqual({
      type: 'updateItem',
      levelId: level.id,
      id: 'sofa',
      patch: { name: 'Couch' },
    })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } })
    expect(commandOf(h.run).patch).toEqual({ name: null })

    fireEvent.change(screen.getByLabelText('Color'), { target: { value: '#112233' } })
    expect(commandOf(h.run).patch).toEqual({ color: '#112233' })

    fireEvent.change(screen.getByLabelText('X'), { target: { value: '4' } })
    expect(commandOf(h.run)).toMatchObject({
      type: 'transformItem',
      position: { x: 4, y: 2, elevation: 0 },
    })
    fireEvent.change(screen.getByLabelText('Height'), { target: { value: '0.5' } })
    expect(commandOf(h.run).position).toEqual({ x: 1, y: 2, elevation: 0.5 })
    fireEvent.change(screen.getByLabelText('Z'), { target: { value: '3' } })
    expect(commandOf(h.run).position).toEqual({ x: 1, y: 3, elevation: 0 })

    expect(screen.getByLabelText('Turn (°)')).toHaveValue(90)
    fireEvent.change(screen.getByLabelText('Turn (°)'), { target: { value: '180' } })
    expect(commandOf(h.run).rotation.y).toBeCloseTo(Math.PI)

    fireEvent.change(screen.getByLabelText('Scale'), { target: { value: '2' } })
    expect(commandOf(h.run).scale).toEqual({ x: 2, y: 2, z: 2 })
  })

  test('an item: colour back to the original, texture on and off', async () => {
    const painted = { ...sofa, color: '#ff0000', textureUrl: '/files/wood.png' }
    const h = renderPanel({
      level: { ...level, items: [painted] },
      selectedId: 'sofa',
    })
    await userEvent.click(screen.getByRole('button', { name: 'Original color' }))
    expect(commandOf(h.run).patch).toEqual({ color: null })

    const file = new File(['x'], 'wood.png', { type: 'image/png' })
    await userEvent.upload(screen.getByLabelText('Texture image'), file)
    expect(h.onTexture).toHaveBeenCalledWith('sofa', file)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Texture' }))
    expect(h.onTexture).toHaveBeenLastCalledWith('sofa', null)
  })

  test('an unpainted, untextured item offers neither undo', () => {
    renderPanel({ selectedId: 'sofa' })
    expect(screen.queryByRole('button', { name: 'Original color' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Texture' })).not.toBeInTheDocument()
  })

  test('a light: position, brightness and colour', () => {
    const h = renderPanel({ selectedId: 'lamp' })
    fireEvent.change(screen.getByLabelText('Height'), { target: { value: '2' } })
    expect(commandOf(h.run)).toEqual({
      type: 'updateLight',
      levelId: level.id,
      id: 'lamp',
      patch: { position: { x: 3, y: 1, elevation: 2 } },
    })
    fireEvent.change(screen.getByLabelText('Brightness'), { target: { value: '5' } })
    expect(commandOf(h.run).patch).toEqual({ intensity: 5 })
    fireEvent.change(screen.getByLabelText('Light color'), { target: { value: '#00ff00' } })
    expect(commandOf(h.run).patch).toEqual({ color: '#00ff00' })
  })
})
