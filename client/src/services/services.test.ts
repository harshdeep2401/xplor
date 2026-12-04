import axios from 'axios'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, test, vi } from 'vitest'
import apiClient from './apiClient'
import { getApiErrorCode, getApiErrorMessage } from './errors'
import {
  beginSignOut,
  clearSession,
  getUser,
  isAuthenticated,
  isSigningOut,
  setSession,
} from './session'
import { fetchSuggestions, roomLabel } from './suggestions'
import { askAssistant } from './assistant'
import { resolveServerUrl } from './serverUrl'
import { UnexpectedResponseError } from './apiSchemas'
import { API, server } from '../test/server'

afterEach(() => vi.restoreAllMocks())

describe('apiClient', () => {
  test('lets the browser send the httpOnly session cookie, and sets no token header', async () => {
    let auth: string | null = null
    server.use(
      http.get(`${API}/projects`, ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json({ projects: [] })
      }),
    )
    setSession({ id: 'u1' })
    await apiClient.get('/projects')
    expect(apiClient.defaults.withCredentials).toBe(true)
    expect(auth).toBeNull()
  })

  test('a 401 signs the user out and goes to the login page', async () => {
    const assign = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      pathname: '/dashboard',
      assign,
    })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Expired', code: 'INVALID_TOKEN' }, { status: 401 }),
      ),
    )
    setSession({ id: 'u1' })
    await expect(apiClient.get('/projects')).rejects.toThrow()
    expect(getUser()).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  test('a 401 during a logout does not reload the page (it would abort the logout)', async () => {
    const assign = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      pathname: '/dashboard',
      assign,
    })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Ended', code: 'SESSION_ENDED' }, { status: 401 }),
      ),
    )
    setSession({ id: 'u1' })
    beginSignOut()
    await expect(apiClient.get('/projects')).rejects.toThrow()
    expect(getUser()).toBeNull()
    expect(assign).not.toHaveBeenCalled()

    // Signing in again ends "signing out": a later 401 goes to /login again.
    setSession({ id: 'u1' })
    expect(isSigningOut()).toBe(false)
    await expect(apiClient.get('/projects')).rejects.toThrow()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  test('other errors (e.g. someone else’s project, 404) keep the session', async () => {
    server.use(
      http.get(`${API}/projects/x`, () =>
        HttpResponse.json(
          { message: 'Project not found.', code: 'PROJECT_NOT_FOUND' },
          { status: 404 },
        ),
      ),
    )
    setSession({ id: 'u1' })
    const err = await apiClient.get('/projects/x').catch((e: unknown) => e)
    expect(getUser()).toEqual({ id: 'u1' })
    expect(getApiErrorCode(err)).toBe('PROJECT_NOT_FOUND')
    expect(getApiErrorMessage(err, 'fallback')).toBe('Project not found.')
  })
})

describe('error helpers', () => {
  test('fall back sensibly for non-API errors', async () => {
    expect(getApiErrorMessage(new Error('boom'), 'Could not save.')).toBe('Could not save.')
    expect(getApiErrorCode(new Error('boom'))).toBeUndefined()

    server.use(http.get(`${API}/down`, () => HttpResponse.error()))
    const offline = await axios.get(`${API}/down`).catch((e: unknown) => e)
    expect(getApiErrorMessage(offline, 'x')).toMatch(/^Cannot reach the server/)

    server.use(http.get(`${API}/html`, () => HttpResponse.text('Bad gateway', { status: 502 })))
    const html = await axios.get(`${API}/html`).catch((e: unknown) => e)
    expect(getApiErrorMessage(html, 'Try again.')).toBe('Try again.')
    expect(getApiErrorCode(html)).toBeUndefined()

    const weird = new UnexpectedResponseError('3D scene', new (await import('zod')).z.ZodError([]))
    expect(getApiErrorMessage(weird, 'x')).toBe(
      'The server sent an unexpected 3D scene. Try reloading the page.',
    )
  })
})

describe('session', () => {
  test('stores, reads and clears the user; no token is ever stored', () => {
    setSession({ id: 'u1', name: 'Ada' })
    expect(isAuthenticated()).toBe(true)
    expect(getUser()).toEqual({ id: 'u1', name: 'Ada' })
    expect(localStorage.getItem('token')).toBeNull()
    clearSession()
    expect(getUser()).toBeNull()
    expect(isAuthenticated()).toBe(false)
  })

  test('a corrupt or malformed stored user reads as signed out', () => {
    localStorage.setItem('user', '{not json')
    expect(getUser()).toBeNull()
    localStorage.setItem('user', '"just a string"')
    expect(isAuthenticated()).toBe(false)
  })
})

describe('suggestions service', () => {
  test('fetches and checks the suggestions for the home as it is now', async () => {
    let body: unknown
    server.use(
      http.post(`${API}/projects/p1/suggestions`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({
          recommender: 'rules-v1',
          rooms: [{ roomId: 'r', type: 'kitchen', area: 9.96, suggestions: [] }],
        })
      }),
    )
    const home = { version: 'home-v1' } as never
    const rooms = await fetchSuggestions('p1', home)
    expect(body).toEqual({ home })
    expect(roomLabel(rooms[0], 0)).toBe('Kitchen (room 1) · 10 m²')
    expect(roomLabel({ ...rooms[0], name: 'Galley', type: 'mystery' }, 0)).toBe('Galley · 10 m²')
    expect(roomLabel({ ...rooms[0], type: 'mystery' }, 2)).toBe('Room (room 3) · 10 m²')
  })
})

describe('assistant service', () => {
  test('sends the request and checks the answer; an answer of another shape is refused', async () => {
    let body: unknown
    const answer = { kind: 'suggest', roomId: 'room-1', reply: 'Here are ideas.' }
    server.use(
      http.post(`${API}/projects/p1/assistant`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(answer)
      }),
    )
    const home = { version: 'home-v1' } as never
    expect(await askAssistant('p1', { home, message: 'ideas?' })).toEqual(answer)
    expect(body).toEqual({ home, message: 'ideas?' })

    server.use(
      http.post(`${API}/projects/p1/assistant`, () =>
        HttpResponse.json({ kind: 'change', command: { type: 'explode' }, reply: 'Done.' }),
      ),
    )
    await expect(askAssistant('p1', { home, message: 'x' })).rejects.toBeInstanceOf(
      UnexpectedResponseError,
    )
  })
})

test('server URLs resolve against the API origin; absolute ones pass through', () => {
  expect(resolveServerUrl('/uploads/a.png')).toBe('http://api.test/uploads/a.png')
  expect(resolveServerUrl('https://cdn.example/a.png')).toBe('https://cdn.example/a.png')
  expect(resolveServerUrl('blob:abc')).toBe('blob:abc')
})
