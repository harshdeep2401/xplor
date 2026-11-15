import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthShell, { AuthMessage } from '../components/auth/AuthShell'
import { verifyEmailRequest } from '../services/authService'
import { getUser, setSession } from '../services/session'
import { getApiErrorMessage } from '../services/errors'

type State =
  | { status: 'working' }
  | { status: 'done'; message: string }
  | { status: 'failed'; message: string }

// Opened from the link in the confirmation email: /verify-email?token=...
function VerifyEmail() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [state, setState] = useState<State>(
    token
      ? { status: 'working' }
      : {
          status: 'failed',
          message: 'This link is incomplete. Please use the link from your email.',
        },
  )
  // The link works once; React strict mode runs effects twice in development.
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    verifyEmailRequest(token)
      .then((message) => {
        const user = getUser()
        if (user) setSession({ ...user, emailVerified: true })
        setState({ status: 'done', message })
      })
      .catch((err: unknown) =>
        setState({
          status: 'failed',
          message: getApiErrorMessage(err, 'Could not confirm your email. Please try again.'),
        }),
      )
  }, [token])

  return (
    <AuthShell title="Confirm your email">
      {state.status === 'working' && <p role="status">Confirming…</p>}
      {state.status === 'done' && <AuthMessage kind="success">{state.message}</AuthMessage>}
      {state.status === 'failed' && <AuthMessage kind="error">{state.message}</AuthMessage>}
      <p className="auth-footer-text">
        <Link to="/dashboard">Continue to XPLOR</Link>
      </p>
    </AuthShell>
  )
}

export default VerifyEmail
