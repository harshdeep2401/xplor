import { useEffect } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { HomeCommand, HomeV1, Item } from '@xplor/home'
import { API, server } from '../../test/server'
import { useHomeDocument, type HomeEditor } from '../../pages/home/useHomeDocument'
import { useAssistant } from '../../pages/home/useAssistant'
import AssistantPanel from './AssistantPanel'

const sofa: Item = {
  id: 'sofa-1',
  name: 'Sofa',
  kind: 'model',
  source: '/static/furniture/models/loungeSofa.glb',
  catalogId: 'kenney-loungeSofa',
  baseSize: { x: 2, y: 0.8, z: 0.9 },
  position: { x: 2, y: 0.6, elevation: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
}

// A 4 × 3 m room, empty.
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
      labels: [],
      items: [],
      lights: [],
    },
  ],
}

const addSofa: HomeCommand = { type: 'addItems', levelId: 'L1', items: [sofa] }
const changeAnswer = {
  kind: 'change',
  command: addSofa,
  reply: 'I added a sofa to the room.',
  select: 'sofa-1',
}

// The panel with the real hook over the real document and history, as the
// editor page and a view wire them.
function Harness({
  onEditor,
  select = () => {},
  onSuggest = () => {},
  selectedItemId,
}: {
  onEditor: (editor: HomeEditor) => void
  select?: (id: string) => void
  onSuggest?: (roomId: string) => void
  selectedItemId?: string
}) {
  const editor = useHomeDocument()
  const { reset } = editor
  useEffect(() => {
    reset(home)
  }, [reset])
  useEffect(() => {
    onEditor(editor)
  })
  const assistant = useAssistant({ projectId: 'p1', editor })
  return (
    <AssistantPanel
      assistant={assistant}
      onSend={(message) => void assistant.send(message, { selectedItemId, onSuggest })}
      onApply={() => assistant.apply(select)}
    />
  )
}

function serve(answer: object, seen: unknown[] = [], status = 200) {
  server.use(
    http.post(`${API}/projects/p1/assistant`, async ({ request }) => {
      seen.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return seen
}

function setup(props: Partial<Parameters<typeof Harness>[0]> = {}) {
  const state: { editor: HomeEditor | null } = { editor: null }
  render(<Harness onEditor={(e) => (state.editor = e)} {...props} />)
  const editor = () => state.editor!
  return { editor }
}

async function ask(text: string) {
  await userEvent.type(screen.getByRole('textbox', { name: 'Message to the assistant' }), text)
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
}

const conversation = () => screen.getByRole('list', { name: 'Conversation' })
const lastAnswer = () =>
  within(conversation()).getAllByRole('listitem', { name: 'Assistant' }).at(-1)!

beforeEach(() => server.resetHandlers())

describe('AssistantPanel', () => {
  test('a change is previewed, then applied as one undo step and selected', async () => {
    const seen = serve(changeAnswer)
    const select = vi.fn()
    const { editor } = setup({ select, selectedItemId: 'x-1' })
    expect(screen.getByText(/nothing changes until you press Apply/)).toBeInTheDocument()

    await ask('add a sofa')
    expect(await screen.findByText('I added a sofa to the room.')).toBeInTheDocument()
    expect(seen).toEqual([{ home, message: 'add a sofa', selectedItemId: 'x-1' }])
    expect(within(conversation()).getByRole('listitem', { name: 'You' })).toHaveTextContent(
      'add a sofa',
    )
    // Shown, not done: the document and the history are untouched.
    expect(editor().shown.levels[0].items.map((i) => i.id)).toEqual(['sofa-1'])
    expect(editor().doc.levels[0].items).toEqual([])
    expect(editor().canUndo).toBe(false)
    expect(screen.getByText('Shown in the view.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(editor().doc.levels[0].items.map((i) => i.id)).toEqual(['sofa-1'])
    expect(editor().canUndo).toBe(true)
    expect(select).toHaveBeenCalledWith('sofa-1')
    expect(lastAnswer()).toHaveTextContent('Applied.')
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()

    // One undo takes it back.
    act(() => void editor().undo())
    await waitFor(() => expect(editor().doc.levels[0].items).toEqual([]))
    expect(editor().canUndo).toBe(false)
  })

  test('Discard drops the preview and changes nothing', async () => {
    serve(changeAnswer)
    const { editor } = setup()
    await ask('add a sofa')
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }))
    expect(editor().shown.levels[0].items).toEqual([])
    expect(editor().doc.levels[0].items).toEqual([])
    expect(editor().canUndo).toBe(false)
    expect(lastAnswer()).toHaveTextContent('Discarded.')
  })

  test('a new request discards the pending change', async () => {
    serve(changeAnswer)
    const { editor } = setup()
    await ask('add a sofa')
    await screen.findByRole('button', { name: 'Apply' })
    serve({ kind: 'refuse', reason: 'notInLibrary', reply: "I can't add a piano yet." })
    await ask('add a piano')
    expect(await screen.findByText("I can't add a piano yet.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
    expect(screen.getByText('Discarded.')).toBeInTheDocument()
    expect(editor().shown.levels[0].items).toEqual([])
  })

  test('another edit ends the preview; Show brings it back', async () => {
    serve(changeAnswer)
    const { editor } = setup()
    await ask('add a sofa')
    await screen.findByRole('button', { name: 'Apply' })
    // A gesture's preview replaces it, then ends.
    act(() => {
      editor().preview({ type: 'setWallHeight', levelId: 'L1', metres: 2.8 })
      editor().preview(null)
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }))
    expect(editor().shown.levels[0].items.map((i) => i.id)).toEqual(['sofa-1'])
    expect(screen.getByText('Shown in the view.')).toBeInTheDocument()
  })

  test('a change that no longer fits is said, never applied', async () => {
    serve(changeAnswer)
    const { editor } = setup()
    await ask('add a sofa')
    await screen.findByRole('button', { name: 'Apply' })
    // The same piece added meanwhile: the proposed one would now clash.
    act(() => void editor().dispatch(addSofa))
    await userEvent.click(await screen.findByRole('button', { name: 'Show' }))
    expect(lastAnswer()).toHaveTextContent('It no longer fits the plan:')
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
    expect(editor().doc.levels[0].items).toHaveLength(1)

    // And an answer that doesn't fit when it arrives shows no preview at all.
    await ask('add a sofa')
    expect(await screen.findAllByText(/It no longer fits the plan:/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
  })

  test('suggest opens the room’s suggestions; a refusal is only words', async () => {
    serve({ kind: 'suggest', roomId: 'room-1', reply: 'Here are ideas for the room.' })
    const onSuggest = vi.fn()
    const { editor } = setup({ onSuggest })
    await ask('what should go here?')
    expect(await screen.findByText('Here are ideas for the room.')).toBeInTheDocument()
    expect(onSuggest).toHaveBeenCalledWith('room-1')
    expect(editor().shown).toBe(editor().doc)
  })

  test('not available: the server’s sentence, as an error; the editor is untouched', async () => {
    const message =
      'The assistant is not available right now. Please try again in a few minutes; everything else works as usual.'
    serve({ message, code: 'ASSISTANT_UNAVAILABLE' }, [], 503)
    const { editor } = setup()
    await ask('add a sofa')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(lastAnswer().className).toMatch(/text-danger/)
    expect(editor().canUndo).toBe(false)
    // The field is free again for the next try.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Message to the assistant' })).toHaveValue(''),
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('an empty message is not sent', async () => {
    const seen = serve(changeAnswer)
    setup()
    await userEvent.type(screen.getByRole('textbox', { name: 'Message to the assistant' }), '   ')
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    await userEvent.keyboard('{Enter}')
    expect(seen).toEqual([])
  })
})
