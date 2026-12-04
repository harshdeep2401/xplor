import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import SuggestionsPanel from './SuggestionsPanel'
import type {
  FurnitureSuggestion,
  RoomSuggestions,
  SuggestionGroup,
} from '../../services/suggestions'
import { catalogItem } from '../../test/server'

const suggestion = (name: string, reason: string, role = name.toLowerCase()) =>
  ({
    item: catalogItem({ id: `kenney-${role}`, name }),
    score: 1,
    role,
    reason,
    placement: { position: { x: 1, y: 0, z: 2 }, rotationY: 0 },
    alternatives: [],
  }) as FurnitureSuggestion

const bedroomSet: SuggestionGroup = {
  id: 'bedroom-set',
  label: 'Bedroom set',
  reason: 'Bed, 2 nightstands and a wardrobe.',
  score: 1,
  pieces: [
    suggestion('Bed', 'A bedroom usually has a bed.'),
    suggestion('Nightstand', 'Goes with the suggested bed.'),
    suggestion('Nightstand', 'Goes with the suggested bed.'),
    suggestion('Wardrobe', 'A bedroom usually has a wardrobe.'),
  ],
}

const rooms: RoomSuggestions[] = [
  {
    roomId: 'living',
    name: 'Living room',
    type: 'living',
    area: 20.04,
    groups: [],
    suggestions: [
      suggestion('Sofa', 'A living room usually has a sofa.'),
      suggestion('Coffee table', 'Goes with the sofa.', 'coffeeTable'),
    ],
  },
  { roomId: 'bed', type: 'bedroom', area: 12, groups: [], suggestions: [] },
  {
    roomId: 'master',
    name: 'Master bedroom',
    type: 'bedroom',
    area: 14,
    groups: [bedroomSet],
    suggestions: [suggestion('Desk', 'A bedroom this size can take a desk.')],
  },
]

function renderPanel(props: Partial<Parameters<typeof SuggestionsPanel>[0]> = {}) {
  const handlers = { onRoomChange: vi.fn(), onAdd: vi.fn(), onRefresh: vi.fn() }
  render(
    <SuggestionsPanel
      rooms={rooms}
      loading={false}
      error={null}
      roomId={null}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('SuggestionsPanel', () => {
  test('lists the first room’s suggestions with their reasons', () => {
    renderPanel()
    expect(screen.getByRole('heading', { name: 'Suggestions' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Room' })).toHaveDisplayValue('Living room · 20 m²')
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('Sofa')).toBeInTheDocument()
    expect(within(items[0]).getByText('A living room usually has a sofa.')).toBeInTheDocument()
  })

  test('Add hands the whole suggestion (with its spot) to the editor', async () => {
    const { onAdd } = renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Add Coffee table' }))
    expect(onAdd).toHaveBeenCalledWith([rooms[0].suggestions[1]])
  })

  test('a room’s group comes first as one card; Add all hands over every piece', async () => {
    const { onAdd } = renderPanel({ roomId: 'master' })
    const sets = screen.getByRole('list', { name: 'Furniture sets' })
    const card = within(sets).getByRole('listitem', { name: 'Bedroom set' })
    expect(within(card).getByText('Bed, 2 nightstands and a wardrobe.')).toBeInTheDocument()
    // Below it, the single pieces, under their own heading.
    expect(screen.getByText('Single pieces')).toBeInTheDocument()
    const singles = screen.getByRole('list', { name: 'Single pieces' })
    expect(within(singles).getByText('Desk')).toBeInTheDocument()
    expect(sets.compareDocumentPosition(singles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await userEvent.click(within(card).getByRole('button', { name: 'Add all: Bedroom set' }))
    expect(onAdd).toHaveBeenCalledWith(bedroomSet.pieces)
  })

  test('a room with only singles has no sets list and no “Single pieces” heading', () => {
    renderPanel()
    expect(screen.queryByRole('list', { name: 'Furniture sets' })).not.toBeInTheDocument()
    expect(screen.queryByText('Single pieces')).not.toBeInTheDocument()
  })

  test('picking another room asks for it; an unnamed room is labelled by type', async () => {
    const { onRoomChange } = renderPanel()
    const select = screen.getByRole('combobox', { name: 'Room' })
    expect(within(select).getByRole('option', { name: 'Bedroom (room 2) · 12 m²' })).toBeTruthy()
    await userEvent.selectOptions(select, 'bed')
    expect(onRoomChange).toHaveBeenCalledWith('bed')
  })

  test('a room with nothing to add says so', () => {
    renderPanel({ roomId: 'bed' })
    expect(screen.getByText(/this room has what it needs/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  test('refresh, and buttons are disabled while loading', async () => {
    const { onRefresh } = renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' }))
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  test('while loading, nothing can be added twice', () => {
    renderPanel({ loading: true })
    expect(screen.getByRole('button', { name: 'Refresh suggestions' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add Sofa' })).toBeDisabled()
  })

  test('while loading, a set can’t be added either', () => {
    renderPanel({ loading: true, roomId: 'master' })
    expect(screen.getByRole('button', { name: 'Add all: Bedroom set' })).toBeDisabled()
  })

  test('first load, no rooms, and errors each have their own message', () => {
    const { rerender } = render(
      <SuggestionsPanel
        rooms={null}
        loading
        error={null}
        roomId={null}
        onRoomChange={vi.fn()}
        onAdd={vi.fn()}
        onRefresh={vi.fn()}
      />,
    )
    expect(screen.getByText('Looking at your rooms…')).toBeInTheDocument()

    const props = {
      loading: false,
      roomId: null,
      onRoomChange: vi.fn(),
      onAdd: vi.fn(),
      onRefresh: vi.fn(),
    }
    rerender(<SuggestionsPanel {...props} rooms={[]} error={null} />)
    expect(screen.getByText(/Suggestions need rooms/)).toBeInTheDocument()

    rerender(<SuggestionsPanel {...props} rooms={rooms} error="Could not load suggestions." />)
    expect(screen.getByText('Could not load suggestions.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
