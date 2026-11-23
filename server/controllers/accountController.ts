import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { prisma } from '../config/db'
import { BadRequestError, ConflictError, ForbiddenError } from '../errors'
import { consumeAuthToken } from '../services/authTokens'
import {
  reportMailFailure,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from '../services/accountEmails'
import { deleteAccount } from '../services/accountDeletion'
import { recordAudit } from '../services/audit'
import { clearSessionCookie } from '../services/sessionCookie'
import type {
  DeleteAccountBody,
  ForgotPasswordBody,
  ResetPasswordBody,
  VerifyEmailBody,
} from '../schemas/auth'

const BCRYPT_ROUNDS = 12
const invalidLink = () =>
  new BadRequestError(
    'This link is invalid or has expired. Please request a new one.',
    'INVALID_EMAIL_LINK',
  )

// POST /api/auth/forgot-password  Body: { email }
// Always the same answer, whether or not the email has an account, so the form
// can't be used to find out who is registered.
const forgotPassword = async (req: Request<object, unknown, ForgotPasswordBody>, res: Response) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email } })
  if (user) {
    await recordAudit(req, { action: 'auth.password_reset_requested', userId: user.id })
    await sendPasswordResetEmail(user).catch((err: unknown) =>
      reportMailFailure(err, user.id, 'Could not send the password reset email'),
    )
  }
  res
    .status(200)
    .json({ message: 'If that email has an account, we have sent a link to reset the password.' })
}

// POST /api/auth/reset-password  Body: { token, password }
// A reset also signs the account out everywhere (tokenVersion) and proves the
// owner reads that mailbox, so the email counts as verified.
const resetPassword = async (req: Request<object, unknown, ResetPasswordBody>, res: Response) => {
  const userId = await consumeAuthToken(req.body.token, 'password_reset')
  if (!userId) throw invalidLink()

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw invalidLink()
  await prisma.user.update({
    where: { id: userId },
    data: {
      password: await bcrypt.hash(req.body.password, BCRYPT_ROUNDS),
      tokenVersion: { increment: 1 },
      emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      authProvider: user.googleId ? 'local-google' : user.authProvider,
    },
  })
  await recordAudit(req, { action: 'auth.password_reset', userId })
  clearSessionCookie(res)
  res.status(200).json({ message: 'Your password has been changed. Please sign in.' })
}

// POST /api/auth/send-verification (signed in)
const resendVerification = async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user?.id } })
  if (user.emailVerifiedAt) {
    throw new ConflictError('Your email address is already confirmed.', 'ALREADY_VERIFIED')
  }
  await sendVerificationEmail(user)
  res.status(200).json({ message: 'We have sent you a confirmation link.' })
}

// POST /api/auth/verify-email  Body: { token }
// Public: the link is often opened in a browser that isn't signed in.
const verifyEmail = async (req: Request<object, unknown, VerifyEmailBody>, res: Response) => {
  const userId = await consumeAuthToken(req.body.token, 'email_verify')
  if (!userId) throw invalidLink()
  const { count } = await prisma.user.updateMany({
    where: { id: userId, emailVerifiedAt: null },
    data: { emailVerifiedAt: new Date() },
  })
  if (count > 0) await recordAudit(req, { action: 'auth.email_verified', userId })
  res.status(200).json({ message: 'Your email address is confirmed.' })
}

// DELETE /api/auth/account  Body: { email, password? }
// Removes the account, its projects and its stored files. Not undoable, so the
// email is typed again and the password is checked (403, not 401: a wrong
// answer here must not sign the user out).
const deleteMyAccount = async (req: Request<object, unknown, DeleteAccountBody>, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user?.id } })
  if (req.body.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new ForbiddenError(
      'That is not the email address of this account.',
      'CONFIRMATION_MISMATCH',
    )
  }
  if (user.password) {
    const ok = req.body.password ? await bcrypt.compare(req.body.password, user.password) : false
    if (!ok) throw new ForbiddenError('That password is not correct.', 'INVALID_PASSWORD')
  }
  await deleteAccount(user.id)
  // The user row is gone: the event keeps the old id in its metadata.
  await recordAudit(req, {
    action: 'account.deleted',
    userId: null,
    metadata: { deletedUserId: user.id },
  })
  clearSessionCookie(res)
  res.status(200).json({ message: 'Your account has been deleted.' })
}

export { forgotPassword, resetPassword, resendVerification, verifyEmail, deleteMyAccount }
