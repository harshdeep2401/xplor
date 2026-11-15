import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/auth.css'

// The frame the sign-in style pages share: logo, card, title.
export default function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="auth-page">
      <div className="auth-header">
        <Link to="/">XPLOR</Link>
      </div>
      <div className="auth-form-container">
        <div className="auth-card">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  )
}

// A message under the title: errors are announced as alerts, results as status.
export function AuthMessage({
  kind,
  children,
}: {
  kind: 'error' | 'success'
  children: ReactNode
}) {
  return (
    <div
      className={kind === 'error' ? 'error-message' : 'success-message'}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  )
}
