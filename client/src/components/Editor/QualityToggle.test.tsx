import { afterEach, expect, test, vi } from 'vitest'
import { render, renderHook, act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QualityToggle from './QualityToggle'
import { QUALITY_KEY, useRenderQuality } from '../../pages/editor3d/useRenderQuality'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

test('shows the quality and switches it', async () => {
  const onChange = vi.fn()
  render(<QualityToggle quality="high" onChange={onChange} />)
  const group = screen.getByRole('group', { name: 'Quality' })
  expect(group).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'High' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Low' }))
  expect(onChange).toHaveBeenCalledWith('low')
})

test('the quality is High by default and remembered in this browser', () => {
  const first = renderHook(() => useRenderQuality())
  expect(first.result.current[0]).toBe('high')
  act(() => first.result.current[1]('low'))
  expect(first.result.current[0]).toBe('low')
  expect(localStorage.getItem(QUALITY_KEY)).toBe('low')
  // Next time (another project, a reload) it starts at Low.
  expect(renderHook(() => useRenderQuality()).result.current[0]).toBe('low')
})

test('a junk stored value or blocked storage falls back to the default', () => {
  localStorage.setItem(QUALITY_KEY, 'ultra')
  expect(renderHook(() => useRenderQuality()).result.current[0]).toBe('high')

  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  const blocked = renderHook(() => useRenderQuality())
  expect(blocked.result.current[0]).toBe('high')
  act(() => blocked.result.current[1]('low'))
  expect(blocked.result.current[0]).toBe('low')
})
