import { env } from '../../config/env'
import type { Mail } from './index'

// The emails the app sends. Plain text first (always readable), simple HTML second.

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const link = (route: string, token: string) =>
  `${env.APP_URL.replace(/\/+$/, '')}${route}?token=${encodeURIComponent(token)}`

function message(to: string, subject: string, intro: string, url: string, outro: string): Mail {
  return {
    to,
    subject,
    text: `${intro}\n\n${url}\n\n${outro}\n\n— XPLOR`,
    html:
      `<p>${escapeHtml(intro)}</p>` +
      `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` +
      `<p>${escapeHtml(outro)}</p><p>— XPLOR</p>`,
  }
}

export const passwordResetMail = (to: string, token: string): Mail =>
  message(
    to,
    'Reset your XPLOR password',
    'We received a request to reset your XPLOR password. Open this link to choose a new one (it works once, for 1 hour):',
    link('/reset-password', token),
    "If you didn't ask for this, ignore this email; your password stays as it is.",
  )

export const verifyEmailMail = (to: string, token: string): Mail =>
  message(
    to,
    'Confirm your XPLOR email address',
    'Welcome to XPLOR! Open this link to confirm your email address (it works once, for 24 hours):',
    link('/verify-email', token),
    "If you didn't create an XPLOR account, ignore this email.",
  )
