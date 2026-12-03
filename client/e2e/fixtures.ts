// Shared pieces for the end-to-end tests: a signed-in user, projects made
// through the API (fast and exact), and a way to read back what was saved.
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'

type Cookie = Parameters<ReturnType<Page['context']>['addCookies']>[0][number]
import fs from 'fs'
import path from 'path'
import {
  applyHomeCommand,
  type HomeCommand,
  type HomeV1,
  type Level,
  type Style,
} from '@xplor/home'
import { API_URL, serverEnv } from '../playwright.config'

export { expect }

let counter = 0

export interface E2EUser {
  name: string
  email: string
  password: string
  user: { id: string; name: string; email: string; role?: string }
}

// Every e2e email matches e2e-*@example.test: globalTeardown deletes them.
export const e2eEmail = () => `e2e-${Date.now()}-${++counter}@example.test`

// Calls the API as the signed-in user: Playwright's request context keeps the
// httpOnly session cookie the API sets, exactly as a browser would.
// The newest email sent to `to` (the API writes them to a folder in e2e runs):
// the link it carries, e.g. /reset-password?token=...
export async function emailedLink(to: string, timeoutMs = 10_000): Promise<string> {
  const dir = serverEnv.MAIL_OUTBOX_DIR
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).sort().reverse() : []
    for (const file of files) {
      const mail = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
        to: string
        text: string
      }
      const link = mail.to === to ? mail.text.match(/https?:\/\/\S+/)?.[0] : undefined
      if (link) return link
    }
    if (Date.now() > deadline) throw new Error(`No email arrived for ${to}`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

export class Api {
  constructor(private request: APIRequestContext) {}

  // Who the session belongs to; 401 once it has ended.
  me() {
    return this.request.get(`${API_URL}/auth/me`)
  }

  // The session cookie, to hand to a browser context.
  async sessionCookies() {
    return (await this.request.storageState()).cookies
  }

  async signUp(name = 'E2E Tester'): Promise<E2EUser> {
    const email = e2eEmail()
    const password = 'Testing123'
    const res = await this.request.post(`${API_URL}/auth/register`, {
      data: { name, email, password },
    })
    expect(res.status()).toBe(201)
    const body = (await res.json()) as { user: E2EUser['user'] }
    return { name, email, password, user: body.user }
  }

  async createProject(data: Record<string, unknown> = { name: 'E2E plan' }): Promise<string> {
    const res = await this.request.post(`${API_URL}/projects`, { data })
    expect(res.status()).toBe(201)
    return ((await res.json()) as { project: { id: string } }).project.id
  }

  // Give the project the two-room plan (twoRoomPlan), saved as its home document.
  async savePlan(projectId: string) {
    await this.editDocument(projectId, (doc) => ({
      ...doc,
      levels: [{ ...doc.levels[0], ...twoRoomPlan }],
    }))
  }

  // The project's stored home document (F9; metres).
  async home(projectId: string): Promise<HomeV1> {
    const res = await this.request.get(`${API_URL}/projects/${projectId}/document`)
    expect(res.status()).toBe(200)
    return ((await res.json()) as { document: HomeV1 }).document
  }

  // Its first level.
  async level(projectId: string): Promise<Level> {
    return (await this.home(projectId)).levels[0]
  }

  // Save a change to the home document, against the version it has now.
  async editDocument(projectId: string, change: (doc: HomeV1) => HomeV1) {
    const res = await this.request.get(`${API_URL}/projects/${projectId}/document`)
    const { document, version } = (await res.json()) as { document: HomeV1; version: number }
    const saved = await this.request.put(`${API_URL}/projects/${projectId}/document`, {
      data: { document: change(document), version },
    })
    expect(saved.status(), await saved.text()).toBe(200)
  }

  // Restyle the whole project through the API (P5.5) and save the result, as
  // the editor would: the server plans one command, applied here by the same
  // rules. Returns how many pieces were swapped.
  async restyle(projectId: string, style: Style): Promise<number> {
    const home = await this.home(projectId)
    const res = await this.request.post(`${API_URL}/projects/${projectId}/restyle`, {
      data: { home, style },
    })
    expect(res.status(), await res.text()).toBe(200)
    const plan = (await res.json()) as { command: HomeCommand | null; swapped: unknown[] }
    if (plan.command) {
      const applied = applyHomeCommand(home, plan.command)
      if (!applied.ok) throw new Error(`restyle refused: ${JSON.stringify(applied)}`)
      await this.editDocument(projectId, () => applied.doc)
    }
    return plan.swapped.length
  }

  // The view the project opens in next time.
  async setView(projectId: string, view: '2d' | '3d') {
    const res = await this.request.put(`${API_URL}/projects/${projectId}/view`, { data: { view } })
    expect(res.status()).toBe(200)
  }
}

// Sign the browser in as `user` before any page script runs: the session
// cookie the API issued, plus the user details the app keeps in localStorage
// after a successful login.
export async function signInBrowser(page: Page, user: E2EUser, cookies: Cookie[]) {
  await page.context().addCookies(cookies)
  await page.addInitScript((u) => localStorage.setItem('user', JSON.stringify(u)), user.user)
}

// A 5 × 4 m living room next to a 3.6 × 4 m bedroom, joined by a door (metres).
export const twoRoomPlan: Pick<Level, 'wallHeight' | 'walls' | 'openings' | 'labels'> = {
  wallHeight: 2.8,
  walls: [
    { id: 'n1', start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, thickness: 0.1 },
    { id: 'n2', start: { x: 5, y: 0 }, end: { x: 8.6, y: 0 }, thickness: 0.1 },
    { id: 'e', start: { x: 8.6, y: 0 }, end: { x: 8.6, y: 4 }, thickness: 0.1 },
    { id: 's2', start: { x: 8.6, y: 4 }, end: { x: 5, y: 4 }, thickness: 0.1 },
    { id: 's1', start: { x: 5, y: 4 }, end: { x: 0, y: 4 }, thickness: 0.1 },
    { id: 'w', start: { x: 0, y: 4 }, end: { x: 0, y: 0 }, thickness: 0.1 },
    { id: 'mid', start: { x: 5, y: 0 }, end: { x: 5, y: 4 }, thickness: 0.1 },
  ],
  openings: [{ id: 'd1', type: 'door', wallId: 'mid', offset: 0.75, width: 0.9, height: 2.1 }],
  labels: [
    { id: 'l1', position: { x: 2.5, y: 2 }, text: 'Living room' },
    { id: 'l2', position: { x: 6.8, y: 2 }, text: 'Bedroom' },
  ],
}

// Fixtures: `api` (signed in as `user`), `user`, and a `page` already signed in.
export const test = base.extend<{ api: Api; user: E2EUser; consoleErrors: string[] }>({
  api: async ({ request }, use) => {
    await use(new Api(request))
  },
  user: async ({ api, page }, use) => {
    const user = await api.signUp()
    await signInBrowser(page, user, await api.sessionCookies())
    await use(user)
  },
  // Errors the page logs; tests assert there are none.
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return
      const where = msg.location().url
      errors.push(where ? `${msg.text()} (${where})` : msg.text())
    })
    page.on('pageerror', (err) => errors.push(err.message))
    await use(errors)
  },
})
