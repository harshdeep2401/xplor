import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { applyHomeCommand, type HomeCommand, type HomeV1, type Item } from '@xplor/home'
import { API, server } from '../../test/server'
import { useRestyle } from '../../pages/home/useRestyle'
import RestylePanel from './RestylePanel'

vi.mock('../toast/toast', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))
const { toast } = await import('../toast/toast')

const sofa: Item = {
  id: 'sofa-1',
  name: 'Sofa',
  kind: 'model',
  source: '/static/furniture/models/loungeSofa.glb',
  catalogId: 'kenney-loungeSofa',
  baseSize: { x: 2, y: 0.8, z: 0.9 },
  position: { x: 2, y: 0.5, elevation: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
}

// A 4 × 3 m living room with a sofa.
const home: HomeV1 = {
  version: 'home-v1',
  levels: [
    {
      id: 'L1',
      elevation: 0,
      wallHeight: 2.7,
      walls: [
        { id: 'n', start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.1 },
        { id: 'e', start: { x: 4, y: 0 }, end: { x: 4, y: 3 }, thickness: 0.1 },
        { id: 's', start: { x: 4, y: 3 }, end: { x: 0, y: 3 }, thickness: 0.1 },
        { id: 'w', start: { x: 0, y: 3 }, end: { x: 0, y: 0 }, thickness: 0.1 },
      ],
      openings: [],
      labels: [{ id: 'lbl', position: { x: 2, y: 1.5 }, text: 'Lounge' }],
      items: [sofa],
      lights: [],
    },
  ],
}

// The modern sofa that replaces it: the server's plan, one batch command.
const swapCommand: HomeCommand = {
  type: 'batch',
  commands: [
    { type: 'removeObjects', levelId: 'L1', ids: ['sofa-1'] },
    {
      type: 'addItems',
      levelId: 'L1',
      items: [{ ...sofa, name: 'Modern sofa', catalogId: 'pf-sofa', source: '/m.glb' }],
    },
    { type: 'setStyle', style: 'modern' },
  ],
}

// The panel with the real hook over a live document; `dispatch` applies the
// command the way the editor does (and counts the undo steps it makes).
function Harness({ onDoc }: { onDoc: (doc: HomeV1, steps: number) => void }) {
  const [state, setState] = useState({ doc: home, steps: 0 })
  const restyle = useRestyle({
    projectId: 'p1',
    doc: state.doc,
    levelId: 'L1',
    dispatch: (command) => {
      const result = applyHomeCommand(state.doc, command)
      if (result.ok) {
        const next = { doc: result.doc, steps: state.steps + 1 }
        setState(next)
        onDoc(next.doc, next.steps)
      }
      return result
    },
  })
  return (
    <RestylePanel level={state.doc.levels[0]} projectStyle={state.doc.style} restyle={restyle} />
  )
}

function serveRestyle(answer: object, seen: unknown[] = [], status = 200) {
  server.use(
    http.post(`${API}/projects/p1/restyle`, async ({ request }) => {
      seen.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return seen
}

beforeEach(() => vi.mocked(toast.error).mockClear())

describe('RestylePanel', () => {
  test('restyles the whole project: one command applied as one step, and the report', async () => {
    const seen = serveRestyle({
      command: swapCommand,
      swapped: [{ itemId: 'sofa-1', from: 'Sofa', to: 'Modern sofa', role: 'sofa' }],
      kept: [],
      alreadyInStyle: 0,
    })
    const onDoc = vi.fn()
    render(<Harness onDoc={onDoc} />)
    // Whole project and Modern (no project style yet) to start.
    expect(screen.getByRole('combobox', { name: 'Restyle where' })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'Restyle to' })).toHaveValue('modern')

    await userEvent.click(screen.getByRole('button', { name: 'Restyle' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Restyled 1 piece.')
    expect(seen).toEqual([{ home, style: 'modern' }])
    const [doc, steps] = onDoc.mock.calls.at(-1) as [HomeV1, number]
    expect(steps).toBe(1)
    expect(doc.style).toBe('modern')
    expect(doc.levels[0].items[0]).toMatchObject({ id: 'sofa-1', name: 'Modern sofa' })
  })

  test('one room, another style: the room and level are sent; kept pieces are reported', async () => {
    const seen = serveRestyle({
      command: null,
      swapped: [],
      kept: [{ itemId: 'sofa-1', name: 'Sofa', role: 'sofa', reason: 'noMatch' }],
      alreadyInStyle: 0,
    })
    const onDoc = vi.fn()
    render(<Harness onDoc={onDoc} />)
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Restyle where' }),
      'Lounge · 12 m²',
    )
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Restyle to' }), 'Classic')
    await userEvent.click(screen.getByRole('button', { name: 'Restyle' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      '1 piece kept: Sofa (no classic sofa).',
    )
    expect(seen).toEqual([{ home, style: 'classic', roomId: 'room-1', levelId: 'L1' }])
    expect(onDoc).not.toHaveBeenCalled()
  })

  test('a plan the rules refuse now, or a failed request, is a toast and changes nothing', async () => {
    serveRestyle({
      command: {
        type: 'batch',
        commands: [{ type: 'removeObjects', levelId: 'L1', ids: ['gone'] }],
      },
      swapped: [],
      kept: [],
      alreadyInStyle: 0,
    })
    const onDoc = vi.fn()
    render(<Harness onDoc={onDoc} />)
    await userEvent.click(screen.getByRole('button', { name: 'Restyle' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Step 1 of 1: No object with the id gone.', {
        id: 'edit-rejected',
      }),
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    serveRestyle({ message: 'That room is not in the home.', code: 'ROOM_NOT_FOUND' }, [], 404)
    await userEvent.click(screen.getByRole('button', { name: 'Restyle' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That room is not in the home.'))
    expect(onDoc).not.toHaveBeenCalled()
  })
})
