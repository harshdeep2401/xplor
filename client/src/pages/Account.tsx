import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button'
import { buttonClass } from '../components/ui/buttonClass'
import Field from '../components/ui/Field'
import Modal from '../components/ui/Modal'
import { toast } from '../components/toast/toast'
import {
  deleteAccountRequest,
  getMeRequest,
  resendVerificationRequest,
} from '../services/authService'
import { getApiErrorMessage } from '../services/errors'
import { clearSession, getUser, setSession } from '../services/session'
import type { SessionUser } from '../services/session'

// Account settings: the email address and its confirmation, and deleting the
// account (the projects and every stored file with it).
function Account() {
  const navigate = useNavigate()
  const [user, setUser] = useState<SessionUser | null>(getUser())
  const [sending, setSending] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  // The stored copy can be out of date (the email may have been confirmed since).
  useEffect(() => {
    let cancelled = false
    getMeRequest()
      .then((fresh) => {
        if (cancelled) return
        setSession(fresh)
        setUser(fresh)
      })
      .catch(() => undefined) // a 401 already signed the user out
    return () => {
      cancelled = true
    }
  }, [])

  const resend = async () => {
    setSending(true)
    try {
      toast.success(await resendVerificationRequest())
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not send the email. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  const closeDelete = () => {
    setDeleteOpen(false)
    setPassword('')
    setEmail('')
    setDeleteError('')
  }

  const confirmDelete = async () => {
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteAccountRequest(email, password || undefined)
      clearSession()
      void import('../firebase').then(({ auth }) => auth?.signOut())
      navigate('/')
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Could not delete the account. Please try again.'))
      setDeleting(false)
    }
  }

  if (!user) return null

  return (
    <div className="min-h-screen bg-app px-6 py-10 text-ink">
      <div className="mx-auto max-w-xl space-y-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Account</h1>
          <Link to="/dashboard" className={buttonClass('ghost', 'sm')}>
            Back to dashboard
          </Link>
        </div>

        <section className="space-y-3 rounded-2xl border border-solid border-line bg-surface p-6">
          <h2 className="text-lg font-semibold">Profile</h2>
          <p className="text-sm text-ink-soft">{user.name}</p>
          <p className="text-sm text-ink-soft">
            {user.email}{' '}
            <span className="text-muted">
              {user.emailVerified ? '(confirmed)' : '(not confirmed yet)'}
            </span>
          </p>
          {!user.emailVerified && (
            <Button size="sm" onClick={() => void resend()} loading={sending}>
              Send me the confirmation link
            </Button>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-solid border-line bg-surface p-6">
          <h2 className="text-lg font-semibold">Delete account</h2>
          <p className="text-sm text-ink-soft">
            This permanently deletes your account, all your projects and every file you uploaded. It
            cannot be undone.
          </p>
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            Delete my account
          </Button>
        </section>
      </div>

      <Modal
        open={deleteOpen}
        title="Delete your account?"
        onClose={closeDelete}
        busy={deleting}
        footer={
          <>
            <Button onClick={closeDelete} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmDelete()}
              loading={deleting}
              disabled={!email}
            >
              Delete everything
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">
          Type your email address{user.email ? ` (${user.email})` : ''} to confirm.
        </p>
        <Field
          label="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          hint="Leave empty if you only ever signed in with Google."
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {deleteError && (
          <p role="alert" className="text-sm text-red-400">
            {deleteError}
          </p>
        )}
      </Modal>
    </div>
  )
}

export default Account
