import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, test } from 'vitest'
import Dashboard from './Dashboard'
import { getUser, setSession } from '../services/session'
import { getToasts, toast } from '../components/toast/toast'
import { API, server } from '../test/server'

const project = (patch: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Flat A',
  type: '2d',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...patch,
})

// Shows where the router ended up, so a test can see which editor opened.
function Where() {
  const { pathname, state } = useLocation()
  return (
    <p data-testid="where">
      {pathname} {JSON.stringify(state)}
    </p>
  )
}

function renderDashboard() {
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  getToasts().forEach((t) => toast.dismiss(t.id))
  setSession({ id: 'u1', name: 'Ada Lovelace', email: 'ada@example.test' })
})

const listProjects = (projects: unknown[]) =>
  server.use(http.get(`${API}/projects`, () => HttpResponse.json({ projects })))

describe('Dashboard header', () => {
  test('the System status link is for administrators only', async () => {
    listProjects([])
    renderDashboard()
    await screen.findByRole('heading', { name: 'Welcome back, Ada!' })
    expect(screen.queryByRole('link', { name: 'System status' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument()
  })

  test('administrators see it', async () => {
    setSession({ id: 'u1', name: 'Ada Lovelace', role: 'admin' })
    listProjects([])
    renderDashboard()
    expect(await screen.findByRole('link', { name: 'System status' })).toBeInTheDocument()
  })

  test('Log Out ends the session on the server and forgets the user here', async () => {
    let loggedOut = false
    server.use(
      http.post(`${API}/auth/logout`, () => {
        loggedOut = true
        return HttpResponse.json({ message: 'Signed out' })
      }),
    )
    listProjects([])
    renderDashboard()
    await userEvent.click(await screen.findByRole('button', { name: 'Log Out' }))
    await waitFor(() => expect(loggedOut).toBe(true))
    expect(getUser()).toBeNull()
    expect(await screen.findByTestId('where')).toHaveTextContent('/')
  })
})

describe('Dashboard project list', () => {
  test('greets the user and lists their projects', async () => {
    listProjects([project(), project({ id: 'p2', name: 'Loft B', type: '3d' })])
    renderDashboard()

    expect(await screen.findByRole('heading', { name: 'Welcome back, Ada!' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Flat A' })).toBeInTheDocument()
    expect(screen.getByText('2D Project')).toBeInTheDocument()
    expect(screen.getByText('3D Project')).toBeInTheDocument()
  })

  test('shows an empty state', async () => {
    listProjects([])
    renderDashboard()
    expect(await screen.findByText(/No projects yet/)).toBeInTheDocument()
  })

  test('shows why the list could not load', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Database is down', code: 'INTERNAL' }, { status: 500 }),
      ),
    )
    renderDashboard()
    expect((await screen.findAllByText(/could not load|database is down/i)).length).toBeGreaterThan(
      0,
    )
  })

  test('opens a project in the editor', async () => {
    listProjects([project(), project({ id: 'p2', name: 'Loft B', type: '3d' })])
    renderDashboard()
    await userEvent.click(await screen.findByRole('heading', { name: 'Loft B' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/editor/p2')
  })
})

describe('Dashboard create dialogs', () => {
  test('creates a 2D project with the entered name and size', async () => {
    listProjects([])
    let sent: unknown
    server.use(
      http.post(`${API}/projects`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ project: project({ id: 'new2d' }) }, { status: 201 })
      }),
    )
    renderDashboard()
    await userEvent.click(await screen.findByRole('heading', { name: 'Create New 2D Project' }))
    const dialog = screen.getByRole('dialog')
    const name = within(dialog).getByLabelText('Project name')
    await userEvent.clear(name)
    await userEvent.type(name, 'My plan')
    const w = within(dialog).getByLabelText('Canvas width (px)')
    await userEvent.clear(w)
    await userEvent.type(w, '1200')
    const h = within(dialog).getByLabelText('Canvas height (px)')
    await userEvent.clear(h)
    await userEvent.type(h, '800')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create Project' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/editor/new2d'))
    expect(sent).toEqual({ name: 'My plan', canvasWidth: 1200, canvasHeight: 800, type: '2d' })
  })

  test('creates a 3D project as an empty room of the chosen size', async () => {
    listProjects([])
    let sent: unknown
    let document: unknown
    server.use(
      http.post(`${API}/projects`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ project: project({ id: 'new3d', type: '3d' }) }, { status: 201 })
      }),
      http.put(`${API}/projects/new3d/document`, async ({ request }) => {
        document = await request.json()
        return HttpResponse.json({ version: 1 })
      }),
    )
    renderDashboard()
    await userEvent.click(await screen.findByRole('heading', { name: 'Create New 3D Project' }))
    const dialog = screen.getByRole('dialog')
    const width = within(dialog).getByLabelText('Room width (m)')
    await userEvent.clear(width)
    await userEvent.type(width, '6')
    const length = within(dialog).getByLabelText('Room length (m)')
    await userEvent.clear(length)
    await userEvent.type(length, '4')
    const wallHeight = within(dialog).getByLabelText('Wall height (m)')
    await userEvent.clear(wallHeight)
    await userEvent.type(wallHeight, '2.7')
    await userEvent.type(within(dialog).getByLabelText('Project name'), ' 3D')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create Project' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/editor/new3d'))
    expect(sent).toMatchObject({ canvasWidth: 6, canvasHeight: 4, type: '3d' })
    expect(document).toMatchObject({
      version: 0,
      // In the default style (P5.6).
      document: { style: 'modern', levels: [{ wallHeight: 2.7, area: { width: 6, length: 4 } }] },
    })
  })

  test('a failed create shows the error and stays on the dashboard', async () => {
    listProjects([])
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Name is too long', code: 'VALIDATION' }, { status: 400 }),
      ),
    )
    renderDashboard()
    await userEvent.click(await screen.findByRole('heading', { name: 'Create New 2D Project' }))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Create Project' }),
    )
    await waitFor(() => expect(getToasts().map((t) => t.message)).toContain('Name is too long'))
    expect(screen.queryByTestId('where')).not.toBeInTheDocument()
  })

  test('Cancel closes the dialog', async () => {
    listProjects([])
    renderDashboard()
    await userEvent.click(await screen.findByRole('heading', { name: 'Create New 2D Project' }))
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Dashboard floor-plan import', () => {
  const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'plan.png', { type: 'image/png' })

  async function openImport() {
    await userEvent.click(await screen.findByRole('heading', { name: 'Import Floor Plan' }))
    return screen.getByRole('dialog')
  }

  test('Import stays disabled until a file is chosen', async () => {
    listProjects([])
    renderDashboard()
    const dialog = await openImport()
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeDisabled()
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeEnabled()
  })

  test('renaming the project and cancelling work; picking another file clears the error', async () => {
    listProjects([])
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ project: project({ id: 'imp0' }) }, { status: 201 }),
      ),
      http.post(`${API}/projects/imp0/upload-floor-plan`, () =>
        HttpResponse.json({ message: 'Too large', code: 'TOO_LARGE' }, { status: 413 }),
      ),
      http.delete(`${API}/projects/imp0`, () => HttpResponse.json({ message: 'ok' })),
    )
    renderDashboard()
    const dialog = await openImport()
    await userEvent.type(within(dialog).getByLabelText('Project name'), ' scan')
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Too large')

    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('uploads the image, shows the detection progress, then opens the editor', async () => {
    listProjects([])
    let polls = 0
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ project: project({ id: 'imp1' }) }, { status: 201 }),
      ),
      http.post(`${API}/projects/imp1/upload-floor-plan`, () =>
        HttpResponse.json(
          {
            project: project({ id: 'imp1' }),
            job: { id: 'j1', status: 'pending', progress: 0 },
          },
          { status: 202 },
        ),
      ),
      // First "running" with progress, then done.
      http.get(`${API}/jobs/j1`, () => {
        polls += 1
        return HttpResponse.json({
          job:
            polls === 1
              ? { id: 'j1', status: 'processing', progress: 25 }
              : { id: 'j1', status: 'completed', progress: 100, metadata: { wallCount: 7 } },
        })
      }),
    )
    renderDashboard()
    const dialog = await openImport()
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(within(dialog).getByRole('progressbar')).toHaveValue(25))
    // The second poll comes a second later.
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/editor/imp1'), {
      timeout: 4000,
    })
    expect(screen.getByTestId('where')).toHaveTextContent('"wallCount":7')
  })

  test('a failed detection still opens the editor, with the reason', async () => {
    listProjects([])
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ project: project({ id: 'imp2' }) }, { status: 201 }),
      ),
      http.post(`${API}/projects/imp2/upload-floor-plan`, () =>
        HttpResponse.json(
          {
            project: project({ id: 'imp2' }),
            job: { id: 'j2', status: 'pending', progress: 0 },
          },
          { status: 202 },
        ),
      ),
      http.get(`${API}/jobs/j2`, () =>
        HttpResponse.json({
          job: {
            id: 'j2',
            status: 'failed',
            progress: 10,
            errorMessage: 'AI service is offline',
          },
        }),
      ),
    )
    renderDashboard()
    const dialog = await openImport()
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/editor/imp2'))
    expect(screen.getByTestId('where')).toHaveTextContent('AI service is offline')
  })

  test('a rejected upload shows the error and deletes the empty project', async () => {
    listProjects([])
    let deleted = false
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ project: project({ id: 'imp3' }) }, { status: 201 }),
      ),
      http.post(`${API}/projects/imp3/upload-floor-plan`, () =>
        HttpResponse.json({ message: 'Not an image', code: 'BAD_FILE' }, { status: 400 }),
      ),
      http.delete(`${API}/projects/imp3`, () => {
        deleted = true
        return HttpResponse.json({ message: 'ok' })
      }),
    )
    renderDashboard()
    const dialog = await openImport()
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), png())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not an image')
    expect(deleted).toBe(true)
    expect(screen.queryByTestId('where')).not.toBeInTheDocument()
  })
})

describe('Dashboard CAD (DXF) import', () => {
  const dxf = () => new File(['0\nSECTION\n'], 'flat.dxf', { type: '' })
  const summary = {
    layers: [
      { name: 'A-DOOR', segments: 2, inserts: 1, texts: 0, guess: 'doors' },
      { name: 'A-FURN', segments: 40, inserts: 0, texts: 0, guess: null },
      { name: 'A-TEXT', segments: 0, inserts: 0, texts: 2, guess: 'labels' },
      { name: 'A-WALL', segments: 18, inserts: 0, texts: 0, guess: 'walls' },
    ],
    units: { header: null, guess: 'mm' },
    size: { width: 8000, height: 5000 },
  }
  const imported = {
    document: {
      version: 'home-v1',
      levels: [
        {
          id: 'level-1',
          name: 'Ground floor',
          elevation: 0,
          wallHeight: 2.7,
          walls: [
            { id: 'w1', start: { x: 1, y: 1 }, end: { x: 9, y: 1 }, thickness: 0.25 },
            { id: 'w2', start: { x: 9, y: 1 }, end: { x: 9, y: 6 }, thickness: 0.25 },
          ],
          openings: [],
          labels: [],
          items: [],
          lights: [],
        },
      ],
    },
    version: 1,
    notes: ['12 short unpaired lines (wall ends) were left out.'],
  }

  // The `mapping` field of a multipart request, if any. (Reading the body as
  // text: jsdom's File objects are not ones undici's formData() accepts.)
  const mappingOf = async (request: Request): Promise<unknown> => {
    const field = (await request.text()).match(/name="mapping"\r\n\r\n(.*)\r\n/)
    return field ? JSON.parse(field[1]) : undefined
  }

  async function chooseDxf(id: string) {
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ project: project({ id }) }, { status: 201 }),
      ),
    )
    await userEvent.click(await screen.findByRole('heading', { name: 'Import Floor Plan' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.upload(within(dialog).getByLabelText(/^Floor plan/), dxf())
    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeEnabled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
  }

  test('reads the layers, lets the user choose, imports and opens the editor', async () => {
    listProjects([])
    const sent: { mapping?: unknown }[] = []
    server.use(
      http.post(`${API}/projects/cad1/import-dxf`, async ({ request }) => {
        const mapping = await mappingOf(request)
        sent.push({ mapping })
        return HttpResponse.json(mapping ? imported : summary)
      }),
    )
    renderDashboard()
    await chooseDxf('cad1')

    const dialog = await screen.findByRole('dialog', { name: 'Import CAD Plan' })
    expect(within(dialog).getByText(/flat\.dxf/)).toBeInTheDocument()
    // Guesses pre-filled; the furniture layer is left out.
    expect(within(dialog).getByLabelText('Use of layer A-WALL')).toHaveValue('walls')
    expect(within(dialog).getByLabelText('Use of layer A-FURN')).toHaveValue('ignore')
    expect(within(dialog).getByText('18 lines')).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        /Guessed from the drawing's size\. At these units the plan is 8\.0 × 5\.0 m/,
      ),
    ).toBeInTheDocument()

    // Change of mind: the text layer is left out, the units are centimetres.
    await userEvent.selectOptions(within(dialog).getByLabelText('Use of layer A-TEXT'), 'ignore')
    await userEvent.selectOptions(within(dialog).getByLabelText('Drawing units'), 'cm')
    expect(within(dialog).getByText(/the plan is 80 × 50 m/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/editor/cad1'))
    expect(screen.getByTestId('where')).toHaveTextContent('"status":"cad","wallCount":2')
    expect(screen.getByTestId('where')).toHaveTextContent('wall ends')
    expect(sent).toEqual([
      { mapping: undefined },
      {
        mapping: { walls: ['A-WALL'], doors: ['A-DOOR'], windows: [], labels: [], units: 'cm' },
      },
    ])
  })

  test('Import needs a wall layer; a refused import shows why and stays', async () => {
    listProjects([])
    server.use(
      http.post(`${API}/projects/cad2/import-dxf`, async ({ request }) => {
        return (await mappingOf(request))
          ? HttpResponse.json(
              { message: 'The chosen wall layers hold no lines.', code: 'DXF_NO_WALLS' },
              { status: 422 },
            )
          : HttpResponse.json(summary)
      }),
    )
    renderDashboard()
    await chooseDxf('cad2')
    const dialog = await screen.findByRole('dialog', { name: 'Import CAD Plan' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Use of layer A-WALL'), 'ignore')
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeDisabled()
    expect(within(dialog).getByText('Choose at least one layer as Walls.')).toBeInTheDocument()

    await userEvent.selectOptions(within(dialog).getByLabelText('Use of layer A-FURN'), 'walls')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('hold no lines')
    expect(screen.queryByTestId('where')).not.toBeInTheDocument()
  })

  test('Cancel in the layer choice deletes the project made for it', async () => {
    listProjects([])
    let deleted = false
    server.use(
      http.post(`${API}/projects/cad3/import-dxf`, () => HttpResponse.json(summary)),
      http.delete(`${API}/projects/cad3`, () => {
        deleted = true
        return HttpResponse.json({ message: 'ok' })
      }),
    )
    renderDashboard()
    await chooseDxf('cad3')
    const dialog = await screen.findByRole('dialog', { name: 'Import CAD Plan' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(deleted).toBe(true))
  })

  test('a file the server can’t read shows why and deletes the empty project', async () => {
    listProjects([])
    let deleted = false
    server.use(
      http.post(`${API}/projects/cad4/import-dxf`, () =>
        HttpResponse.json(
          { message: 'This is a binary DXF. Save it as ASCII.', code: 'DXF_BINARY' },
          { status: 422 },
        ),
      ),
      http.delete(`${API}/projects/cad4`, () => {
        deleted = true
        return HttpResponse.json({ message: 'ok' })
      }),
    )
    renderDashboard()
    await chooseDxf('cad4')
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('binary DXF')
    expect(deleted).toBe(true)
  })
})
