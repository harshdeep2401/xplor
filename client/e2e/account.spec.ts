import type { Page } from '@playwright/test'
import { API_URL, APP_PORT } from '../playwright.config'
import { e2eEmail, emailedLink, expect, test } from './fixtures'

async function signUpInBrowser(page: Page, email: string) {
  await page.goto('/signup')
  await page.getByPlaceholder('Full Name').fill('Ada Lovelace')
  await page.getByPlaceholder('Email Address').fill(email)
  await page.getByPlaceholder('Phone Number').fill('7700900000')
  await page.getByPlaceholder('Password', { exact: true }).fill('Testing123')
  await page.getByPlaceholder('Confirm Password').fill('Testing123')
  await page.getByRole('button', { name: 'Create Account' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

test('the session is an httpOnly cookie: page scripts cannot read it', async ({ page }) => {
  await signUpInBrowser(page, e2eEmail())

  const cookies = await page.context().cookies()
  const session = cookies.find((c) => c.name === 'xplor_session')
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' })

  const visibleToScripts = await page.evaluate(() => ({
    cookie: document.cookie,
    storage: JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
  }))
  expect(visibleToScripts.cookie).not.toContain('xplor_session')
  expect(visibleToScripts.storage).not.toMatch(/eyJ|token|xplor_session/)

  // The page still works with it, and survives a reload.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Welcome back, Ada!' })).toBeVisible()
})

test('logging out ends the session on the server, not just in the browser', async ({
  page,
  playwright,
}) => {
  await signUpInBrowser(page, e2eEmail())
  const stolen = (await page.context().cookies()).find((c) => c.name === 'xplor_session')!

  await page.getByRole('button', { name: /log ?out/i }).click()
  await expect(page).toHaveURL(/\/$|\/login$/)
  expect((await page.context().cookies()).some((c) => c.name === 'xplor_session')).toBe(false)

  // Replaying the old cookie by hand is refused.
  const replay = await playwright.request.newContext({
    extraHTTPHeaders: { Cookie: `xplor_session=${stolen.value}` },
  })
  const res = await replay.get(`${API_URL}/auth/me`)
  expect(res.status()).toBe(401)
  expect(((await res.json()) as { code: string }).code).toBe('SESSION_ENDED')
  await replay.dispose()
})

test('forgot password: the emailed link sets a new password and ends old sessions', async ({
  browser,
  api,
  user,
}) => {
  // `user` is signed in through `api`; the reset happens in a separate, signed-out browser.
  const guestContext = await browser.newContext({ baseURL: `http://localhost:${APP_PORT}` })
  const guest = await guestContext.newPage()
  await guest.goto('/login')
  await guest.getByRole('link', { name: 'Forgot your password?' }).click()
  await guest.getByPlaceholder('Email Address').fill(user.email)
  await guest.getByRole('button', { name: 'Send reset link' }).click()
  await expect(guest.getByRole('status')).toContainText('If that email has an account')

  const link = await emailedLink(user.email)
  await guest.goto(link)
  await guest.getByPlaceholder('New password', { exact: true }).fill('Brand1New')
  await guest.getByPlaceholder('Confirm new password').fill('Brand1New')
  await guest.getByRole('button', { name: 'Change password' }).click()
  await expect(guest.getByRole('status')).toContainText('Your password has been changed')

  // The link is single use.
  await guest.goto(link)
  await guest.getByPlaceholder('New password', { exact: true }).fill('Another1Pass')
  await guest.getByPlaceholder('Confirm new password').fill('Another1Pass')
  await guest.getByRole('button', { name: 'Change password' }).click()
  await expect(guest.getByRole('alert')).toContainText('invalid or has expired')

  // The old password is dead, the new one works.
  await guest.goto('/login')
  await guest.getByPlaceholder('Email Address').fill(user.email)
  await guest.getByPlaceholder('Password').fill(user.password)
  await guest.getByRole('button', { name: 'Log In' }).click()
  await expect(guest.getByRole('alert')).toHaveText('Incorrect email or password.')
  await guest.getByPlaceholder('Password').fill('Brand1New')
  await guest.getByRole('button', { name: 'Log In' }).click()
  await expect(guest).toHaveURL(/\/dashboard$/)
  await guestContext.close()

  // The session that was open before the reset is gone.
  expect((await api.me()).status()).toBe(401)
})

test('the confirmation email confirms the address', async ({ page }) => {
  const email = e2eEmail()
  await signUpInBrowser(page, email)

  await page.goto('/account')
  await expect(page.getByText('(not confirmed yet)')).toBeVisible()

  await page.goto(await emailedLink(email))
  await expect(page.getByRole('status')).toContainText('Your email address is confirmed.')

  await page.goto('/account')
  await expect(page.getByText('(confirmed)')).toBeVisible()
})

test('deleting the account removes it and signs the user out', async ({ page }) => {
  const email = e2eEmail()
  await signUpInBrowser(page, email)

  await page.goto('/account')
  await page.getByRole('button', { name: 'Delete my account' }).click()
  const dialog = page.getByRole('dialog')

  // A wrong password is refused, and the user stays signed in.
  await dialog.getByLabel('Email address').fill(email)
  await dialog.getByLabel(/^Password/).fill('Wrong1234')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('That password is not correct.')
  await expect(page).toHaveURL(/\/account$/)

  await dialog.getByLabel(/^Password/).fill('Testing123')
  await dialog.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page).toHaveURL(/\/$/)

  await page.goto('/login')
  await page.getByPlaceholder('Email Address').fill(email)
  await page.getByPlaceholder('Password').fill('Testing123')
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password.')
})

test('only administrators see system status; other sites cannot act for a user', async ({
  page,
  api,
  user,
  playwright,
}) => {
  void user
  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: 'System status' })).toHaveCount(0)
  await page.goto('/status')
  await expect(page.getByText('Only administrators can see this.')).toBeVisible()

  // A request carrying the user's cookie but coming from another site is refused.
  const cookie = (await api.sessionCookies()).find((c) => c.name === 'xplor_session')!
  const evil = await playwright.request.newContext({
    extraHTTPHeaders: {
      Cookie: `xplor_session=${cookie.value}`,
      Origin: 'https://evil.example',
    },
  })
  const res = await evil.post(`${API_URL}/projects`, { data: { name: 'Planted' } })
  expect(res.status()).toBe(403)
  expect(((await res.json()) as { code: string }).code).toBe('CROSS_SITE_REQUEST')
  await evil.dispose()
})
