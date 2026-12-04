import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, test, vi } from 'vitest'
import Account from './Account'
import ForgotPassword from './ForgotPassword'
import ResetPassword from './ResetPassword'
import VerifyEmail from './VerifyEmail'
import { getUser, setSession } from '../services/session'
import { API, server } from '../test/server'

// The Firebase sign-out the account page runs after deleting an account.
vi.mock('../firebase', () => ({
  auth: { signOut: vi.fn() },
  provider: {},
  googleSignInEnabled: true,
}))

const linkError = (message = 'This link is invalid or has expired. Please request a new one.') =>
  HttpResponse.json({ message, code: 'INVALID_EMAIL_LINK' }, { status: 400 })

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/account" element={<Account />} />
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/dashboard" element={<p>Dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ForgotPassword', () => {
  test('asks for the email and shows the server’s neutral answer', async () => {
    let sent: unknown
    server.use(
      http.post(`${API}/auth/forgot-password`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ message: 'If that email has an account, we sent a link.' })
      }),
    )
    renderAt('/forgot-password')
    await userEvent.type(screen.getByPlaceholderText('Email Address'), 'ada@example.test')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If that email has an account')
    expect(sent).toEqual({ email: 'ada@example.test' })
  })

  test('shows a rate-limit refusal', async () => {
    server.use(
      http.post(`${API}/auth/forgot-password`, () =>
        HttpResponse.json(
          { message: 'Too many email requests. Please wait 60 minutes.', code: 'RATE_LIMITED' },
          { status: 429 },
        ),
      ),
    )
    renderAt('/forgot-password')
    await userEvent.type(screen.getByPlaceholderText('Email Address'), 'ada@example.test')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many email requests')
  })
})

describe('ResetPassword', () => {
  test('sends the token from the link with the new password, then points to log in', async () => {
    let sent: unknown
    server.use(
      http.post(`${API}/auth/reset-password`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ message: 'Your password has been changed. Please sign in.' })
      }),
    )
    setSession({ id: 'u1' })
    renderAt('/reset-password?token=abc123def456')
    await userEvent.type(screen.getByPlaceholderText('New password'), 'Brand1New')
    await userEvent.type(screen.getByPlaceholderText('Confirm new password'), 'Brand1New')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Your password has been changed')
    expect(sent).toEqual({ token: 'abc123def456', password: 'Brand1New' })
    expect(screen.getByRole('link', { name: 'Go to log in' })).toBeInTheDocument()
    // A reset ends every session, this browser's included.
    expect(getUser()).toBeNull()
  })

  test('checks the password before asking the server', async () => {
    renderAt('/reset-password?token=abc123def456')
    await userEvent.type(screen.getByPlaceholderText('New password'), 'lowercase')
    await userEvent.type(screen.getByPlaceholderText('Confirm new password'), 'lowercase')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('at least one capital letter')

    await userEvent.clear(screen.getByPlaceholderText('New password'))
    await userEvent.type(screen.getByPlaceholderText('New password'), 'Brand1New')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match.')
  })

  test('an expired link says so and offers a new one', async () => {
    server.use(http.post(`${API}/auth/reset-password`, () => linkError()))
    renderAt('/reset-password?token=abc123def456')
    await userEvent.type(screen.getByPlaceholderText('New password'), 'Brand1New')
    await userEvent.type(screen.getByPlaceholderText('Confirm new password'), 'Brand1New')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired')
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument()
  })

  test('without a token in the address there is nothing to submit', () => {
    renderAt('/reset-password')
    expect(screen.getByRole('alert')).toHaveTextContent('This link is incomplete')
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument()
  })
})

describe('VerifyEmail', () => {
  test('confirms the address from the link and updates the stored user', async () => {
    let sent: unknown
    server.use(
      http.post(`${API}/auth/verify-email`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ message: 'Your email address is confirmed.' })
      }),
    )
    setSession({ id: 'u1', emailVerified: false })
    renderAt('/verify-email?token=abc123def456')
    expect(await screen.findByText('Your email address is confirmed.')).toBeInTheDocument()
    expect(sent).toEqual({ token: 'abc123def456' })
    expect(getUser()?.emailVerified).toBe(true)
  })

  test('a used or expired link shows the server’s message', async () => {
    server.use(http.post(`${API}/auth/verify-email`, () => linkError()))
    renderAt('/verify-email?token=abc123def456')
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired')
  })

  test('a link with no token is reported without calling the server', () => {
    renderAt('/verify-email')
    expect(screen.getByRole('alert')).toHaveTextContent('This link is incomplete')
  })
})

describe('Account', () => {
  const me = (emailVerified: boolean) =>
    http.get(`${API}/auth/me`, () =>
      HttpResponse.json({
        user: { id: 'u1', name: 'Ada', email: 'ada@example.test', emailVerified },
      }),
    )

  test('shows whether the email is confirmed and can send the link again', async () => {
    server.use(
      me(false),
      http.post(`${API}/auth/send-verification`, () =>
        HttpResponse.json({ message: 'We have sent you a confirmation link.' }),
      ),
    )
    setSession({ id: 'u1', name: 'Ada', email: 'ada@example.test' })
    renderAt('/account')
    expect(await screen.findByText(/not confirmed yet/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Send me the confirmation link/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Send me/ })).toBeEnabled())
  })

  test('a confirmed email has no resend button', async () => {
    server.use(me(true))
    setSession({ id: 'u1', name: 'Ada', email: 'ada@example.test' })
    renderAt('/account')
    expect(await screen.findByText(/\(confirmed\)/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Send me/ })).not.toBeInTheDocument()
  })

  test('deleting the account sends the email and password, then leaves for the home page', async () => {
    let sent: unknown
    server.use(
      me(true),
      http.delete(`${API}/auth/account`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ message: 'Your account has been deleted.' })
      }),
    )
    setSession({ id: 'u1', name: 'Ada', email: 'ada@example.test' })
    renderAt('/account')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete my account' }))

    const confirm = screen.getByRole('button', { name: 'Delete everything' })
    expect(confirm).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Email address'), 'ada@example.test')
    await userEvent.type(screen.getByLabelText(/^Password/), 'Testing123')
    await userEvent.click(confirm)

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(sent).toEqual({ email: 'ada@example.test', password: 'Testing123' })
    expect(getUser()).toBeNull()
  })

  test('a refused deletion stays on the page, signed in, and says why', async () => {
    server.use(
      me(true),
      http.delete(`${API}/auth/account`, () =>
        HttpResponse.json(
          { message: 'That password is not correct.', code: 'INVALID_PASSWORD' },
          { status: 403 },
        ),
      ),
    )
    setSession({ id: 'u1', name: 'Ada', email: 'ada@example.test' })
    renderAt('/account')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete my account' }))
    await userEvent.type(screen.getByLabelText('Email address'), 'ada@example.test')
    await userEvent.type(screen.getByLabelText(/^Password/), 'Wrong1234')
    await userEvent.click(screen.getByRole('button', { name: 'Delete everything' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That password is not correct.')
    expect(getUser()).not.toBeNull()
  })
})
