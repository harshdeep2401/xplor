// The audit trail: who did what to an account, and from where. Security events
// only (sign-ins, sign-outs, password resets, deletions, role changes), written
// to the AuditLog table for investigating an incident: "was this account
// signed into from somewhere else?", "when was it deleted?".
//
// Rules:
//  - Never store a password, token, email address or request body: a user id,
//    the action, the IP address and the browser's user agent, plus small
//    non-personal facts in `metadata` (a reason code, a role).
//  - Recording must never break the request: a failure is logged and reported,
//    and the request carries on.
//  - Rows are kept for AUDIT_RETENTION_DAYS (purgeAuditLog, run daily by
//    server.ts). Deleting a user keeps their rows with userId = null (the
//    relation is SetNull); they age out like the rest.
import type { Prisma } from '@prisma/client'
import { prisma } from '../config/db'
import { env } from '../config/env'
import { logger } from '../config/logger'
import { reportError } from './errorTracking'

export const AUDIT_ACTIONS = [
  'auth.register',
  'auth.login',
  'auth.login_failed',
  'auth.google_login',
  'auth.logout',
  'auth.password_reset_requested',
  'auth.password_reset',
  'auth.email_verified',
  'account.deleted',
  'user.role_changed',
] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export interface AuditEvent {
  action: AuditAction
  // The account concerned; null when there is none (a sign-in with an unknown
  // email) or it no longer exists (a deleted account: see metadata).
  userId: string | null
  metadata?: Record<string, string | number | boolean | null>
}

// User agents are free text a client chooses: keep them to a sane length.
const MAX_USER_AGENT = 512

// What is read from the request: its IP address and user agent.
export interface AuditRequest {
  ip?: string
  get(header: string): string | undefined
}

// Record one event. Scripts (no request) pass null for `req`.
export async function recordAudit(req: AuditRequest | null, event: AuditEvent): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: event.action,
        userId: event.userId,
        metadata: event.metadata as Prisma.InputJsonValue | undefined,
        ipAddress: req?.ip ?? null,
        userAgent: req?.get('user-agent')?.slice(0, MAX_USER_AGENT) ?? null,
      },
    })
  } catch (err) {
    logger.error({ err, action: event.action }, 'Could not write the audit log')
    reportError(err, { tags: { area: 'audit' } })
  }
}

// Delete rows older than the retention period; returns how many went.
export async function purgeAuditLog(days: number = env.AUDIT_RETENTION_DAYS): Promise<number> {
  const before = new Date(Date.now() - days * 24 * 3600 * 1000)
  const { count } = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: before } } })
  return count
}
