import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import SceneModeToggle from './SceneModeToggle'

test('shows the current mode and switches between Edit, Walk and Dollhouse', async () => {
  const onChange = vi.fn()
  const { rerender } = render(<SceneModeToggle mode="edit" onChange={onChange} />)
  const group = screen.getByRole('group', { name: 'View mode' })
  expect(group).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Walk' }))
  expect(onChange).toHaveBeenCalledWith('walk')

  rerender(<SceneModeToggle mode="walk" onChange={onChange} />)
  expect(screen.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
  expect(onChange).toHaveBeenLastCalledWith('edit')
  await userEvent.click(screen.getByRole('button', { name: 'Dollhouse' }))
  expect(onChange).toHaveBeenLastCalledWith('dollhouse')

  rerender(<SceneModeToggle mode="dollhouse" onChange={onChange} />)
  expect(screen.getByRole('button', { name: 'Dollhouse' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Edit' })).toHaveAttribute('aria-pressed', 'false')
})
