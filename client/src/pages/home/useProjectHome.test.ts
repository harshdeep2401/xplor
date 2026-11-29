import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { emptyHome, type HomeCommand, type HomeV1 } from '@xplor/home'
import { API, server } from '../../test/server'
import { toast } from '../../components/toast/toast'
import { useHomeDocument } from './useHomeDocument'
import { useProjectHome } from './useProjectHome'

vi.mock('../../components/toast/toast', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const project = { name: 'Flat', type: '2d', canvasWidth: 1000, canvasHeight: 800 }
const saved: HomeV1 = emptyHome({ wallHeight: 2.6 })

interface Calls {
  saves: { document: HomeV1; version: number }[]
  views: unknown[]
}

function serve(lastView: '2d' | '3d', save?: () => Response): Calls {
  const calls: Calls = { saves: [], views: [] }
  server.use(
    http.get(`${API}/projects/p1`, () => HttpResponse.json({ project })),
    http.get(`${API}/projects/p1/document`, () =>
      HttpResponse.json({ document: saved, version: 4, lastView, derived: false, notes: [] }),
    ),
    http.put(`${API}/projects/p1/document`, async ({ request }) => {
      calls.saves.push((await request.json()) as Calls['saves'][number])
      return save?.() ?? HttpResponse.json({ version: 4 + calls.saves.length })
    }),
    http.put(`${API}/projects/p1/view`, async ({ request }) => {
      calls.views.push(await request.json())
      return HttpResponse.json({ lastView: 'x' })
    }),
  )
  return calls
}

function renderPage() {
  return renderHook(() => {
    const editor = useHomeDocument()
    const home = useProjectHome('p1', editor)
    return { editor, home }
  })
}

const addLabel = (text: string): HomeCommand => ({
  type: 'addLabels',
  levelId: saved.levels[0].id,
  labels: [{ id: `l-${text}`, position: { x: 1, y: 1 }, text }],
})

beforeEach(() => vi.mocked(toast.error).mockClear())

describe('useProjectHome', () => {
  test('loads the project and its document, opening in the view it was left in', async () => {
    serve('3d')
    const { result } = renderPage()
    await waitFor(() => expect(result.current.editor.loaded).toBe(true))
    expect(result.current.home.project).toMatchObject({ name: 'Flat' })
    expect(result.current.home.view).toBe('3d')
    expect(result.current.editor.doc).toEqual(saved)
    expect(result.current.home.saveStatus).toBe('Saved')
  })

  test('switching views remembers it on the server, and a failure there is harmless', async () => {
    const calls = serve('2d')
    const { result } = renderPage()
    await waitFor(() => expect(result.current.editor.loaded).toBe(true))
    act(() => result.current.home.setView('3d'))
    expect(result.current.home.view).toBe('3d')
    await waitFor(() => expect(calls.views).toEqual([{ view: '3d' }]))

    server.use(http.put(`${API}/projects/p1/view`, () => HttpResponse.error()))
    act(() => result.current.home.setView('2d'))
    expect(result.current.home.view).toBe('2d')
  })

  test('autosaves edits against the loaded version; Save saves at once', async () => {
    const calls = serve('2d')
    const { result } = renderPage()
    await waitFor(() => expect(result.current.editor.loaded).toBe(true))
    // Nothing changed: nothing to save.
    await act(async () => expect(await result.current.home.saveNow()).toBe(true))
    expect(calls.saves).toHaveLength(0)

    act(() => void result.current.editor.dispatch(addLabel('Hall')))
    await waitFor(() => expect(calls.saves).toHaveLength(1), { timeout: 3000 })
    expect(calls.saves[0].version).toBe(4)
    expect(calls.saves[0].document.levels[0].labels[0].text).toBe('Hall')
    await waitFor(() => expect(result.current.home.saveStatus).toBe('Saved'))

    act(() => void result.current.editor.dispatch(addLabel('Den')))
    await act(async () => expect(await result.current.home.saveNow()).toBe(true))
    expect(calls.saves[1].version).toBe(5)
  })

  test('a failed save says so and keeps trying; the next success says so too', async () => {
    let fail = true
    serve('2d', () =>
      fail
        ? HttpResponse.json({ message: 'Down', code: 'INTERNAL' }, { status: 500 })
        : HttpResponse.json({ version: 9 }),
    )
    const { result } = renderPage()
    await waitFor(() => expect(result.current.editor.loaded).toBe(true))
    act(() => void result.current.editor.dispatch(addLabel('Hall')))
    await act(async () => expect(await result.current.home.saveNow()).toBe(false))
    expect(result.current.home.saveStatus).toBe('Error saving')
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/retried on your next edit/), {
      id: 'autosave',
      duration: 0,
    })
    fail = false
    await act(async () => expect(await result.current.home.saveNow()).toBe(true))
    expect(toast.success).toHaveBeenCalledWith('Saved. Your changes are safe again.', {
      id: 'autosave',
    })
  })

  test('a project changed elsewhere is never overwritten: saving stops', async () => {
    const calls = serve('2d', () =>
      HttpResponse.json({ message: 'Stale', code: 'DOCUMENT_CONFLICT' }, { status: 409 }),
    )
    const { result } = renderPage()
    await waitFor(() => expect(result.current.editor.loaded).toBe(true))
    act(() => void result.current.editor.dispatch(addLabel('Hall')))
    await act(async () => expect(await result.current.home.saveNow()).toBe(false))
    expect(result.current.home.saveStatus).toBe('Not saved')
    act(() => void result.current.editor.dispatch(addLabel('Den')))
    await act(async () => expect(await result.current.home.saveNow()).toBe(false))
    expect(calls.saves).toHaveLength(1)
  })

  test('a project that cannot be opened reports why', async () => {
    server.use(
      http.get(`${API}/projects/p1`, () =>
        HttpResponse.json({ message: 'Project not found.', code: 'NOT_FOUND' }, { status: 404 }),
      ),
      http.get(`${API}/projects/p1/document`, () => HttpResponse.json({})),
    )
    const { result } = renderPage()
    await waitFor(() => expect(result.current.home.loadError).toBe('Project not found.'))
    expect(toast.error).toHaveBeenCalledWith('Project not found.')
    expect(result.current.editor.loaded).toBe(false)
  })
})
