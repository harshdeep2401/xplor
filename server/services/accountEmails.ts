import { logger } from '../config/logger'
import { issueAuthToken } from './authTokens'
import { reportError } from './errorTracking'
import { sendMail } from './mailer'
import { passwordResetMail, verifyEmailMail } from './mailer/messages'

// Issue a token and email it: the two messages account flows send.
export async function sendVerificationEmail(user: { id: string; email: string }): Promise<void> {
  const token = await issueAuthToken(user.id, 'email_verify')
  await sendMail(verifyEmailMail(user.email, token))
}

export async function sendPasswordResetEmail(user: { id: string; email: string }): Promise<void> {
  const token = await issueAuthToken(user.id, 'password_reset')
  await sendMail(passwordResetMail(user.email, token))
}

// A mail that could not be sent: the request carries on (the user can ask
// again), but someone should know.
export function reportMailFailure(err: unknown, userId: string, message: string): void {
  logger.error({ err, userId }, message)
  reportError(err, { userId, tags: { area: 'mail' } })
}
