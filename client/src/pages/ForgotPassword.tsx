import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthShell, { AuthMessage } from '../components/auth/AuthShell'
import { forgotPasswordRequest } from '../services/authService'
import { getApiErrorMessage } from '../services/errors'

function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sentMessage, setSentMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      setSentMessage(await forgotPasswordRequest(email))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not send the email. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="We'll email you a link to choose a new one.">
      {error && <AuthMessage kind="error">{error}</AuthMessage>}
      {sentMessage ? (
        <AuthMessage kind="success">{sentMessage}</AuthMessage>
      ) : (
        <form onSubmit={handleSubmit}>
          <input
            type="email"
            name="email"
            placeholder="Email Address"
            value={email}
            onChange={(e) => {
              setError('')
              setEmail(e.target.value)
            }}
            required
          />
          <button type="submit" className="auth-btn" disabled={submitting}>
            {submitting ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
      <p className="auth-footer-text">
        <Link to="/login">Back to log in</Link>
      </p>
    </AuthShell>
  )
}

export default ForgotPassword
