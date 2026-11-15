import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthShell, { AuthMessage } from '../components/auth/AuthShell'
import { resetPasswordRequest } from '../services/authService'
import { clearSession } from '../services/session'
import { getApiErrorMessage } from '../services/errors'

function ResetPassword() {
  // The link in the email: /reset-password?token=...
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')
    if (!/^(?=.*[A-Z]).{6,}$/.test(password)) {
      setError(
        'Password must be at least 6 characters long and contain at least one capital letter.',
      )
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      setDone(await resetPasswordRequest(token, password))
      // A reset signs the account out everywhere, this browser included.
      clearSession()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not change the password. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  if (!token) {
    return (
      <AuthShell title="Choose a new password">
        <AuthMessage kind="error">
          This link is incomplete. Please use the link from your email, or request a new one.
        </AuthMessage>
        <p className="auth-footer-text">
          <Link to="/forgot-password">Request a new link</Link>
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Choose a new password">
      {error && <AuthMessage kind="error">{error}</AuthMessage>}
      {done ? (
        <>
          <AuthMessage kind="success">{done}</AuthMessage>
          <p className="auth-footer-text">
            <Link to="/login">Go to log in</Link>
          </p>
        </>
      ) : (
        <>
          <form onSubmit={handleSubmit}>
            <input
              type="password"
              name="password"
              placeholder="New password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setError('')
                setPassword(e.target.value)
              }}
              required
            />
            <input
              type="password"
              name="confirmPassword"
              placeholder="Confirm new password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setError('')
                setConfirm(e.target.value)
              }}
              required
            />
            <button type="submit" className="auth-btn" disabled={submitting}>
              {submitting ? 'Saving…' : 'Change password'}
            </button>
          </form>
          <p className="auth-footer-text">
            <Link to="/forgot-password">Request a new link</Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}

export default ResetPassword
