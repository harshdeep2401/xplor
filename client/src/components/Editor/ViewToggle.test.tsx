import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import ViewToggle from './ViewToggle'

test('shows the current view and switches to the other one only', async () => {
  const onChange = vi.fn()
  render(<ViewToggle view="2d" onChange={onChange} />)
  expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: '2D' }))
  expect(onChange).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: '3D' }))
  expect(onChange).toHaveBeenCalledWith('3d')
})
