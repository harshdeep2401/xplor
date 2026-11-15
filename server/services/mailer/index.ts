import fs from 'fs'
import path from 'path'
import { env } from '../../config/env'
import { logger } from '../../config/logger'

// Sending email. Callers use `sendMail`; MAIL_DRIVER picks what happens:
//   log     the message is printed (development: copy the link from the log)
//   file    the message is written as JSON to MAIL_OUTBOX_DIR (end-to-end tests)
//   resend  the message is sent through Resend (https://resend.com)

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

export interface Mailer {
  send(mail: Mail): Promise<void>
}

export function createLogMailer(): Mailer {
  return {
    async send(mail) {
      logger.info({ to: mail.to, subject: mail.subject }, `Email (not sent):\n${mail.text}`)
    },
  }
}

export function createFileMailer(dir: string): Mailer {
  return {
    async send(mail) {
      await fs.promises.mkdir(dir, { recursive: true })
      const file = path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`)
      await fs.promises.writeFile(file, JSON.stringify(mail, null, 2))
    },
  }
}

export function createResendMailer(
  apiKey: string,
  from: string,
  fetchFn: typeof fetch = fetch,
): Mailer {
  return {
    async send(mail) {
      const res = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [mail.to],
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`)
    },
  }
}

function fromEnv(): Mailer {
  if (env.MAIL_DRIVER === 'file') return createFileMailer(env.MAIL_OUTBOX_DIR ?? '')
  if (env.MAIL_DRIVER === 'resend')
    return createResendMailer(env.RESEND_API_KEY ?? '', env.MAIL_FROM)
  return createLogMailer()
}

let mailer: Mailer | undefined

// Replace the mailer (tests capture messages this way); no argument restores
// the one MAIL_DRIVER selects.
export function setMailer(replacement?: Mailer): void {
  mailer = replacement
}

export async function sendMail(mail: Mail): Promise<void> {
  mailer ??= fromEnv()
  await mailer.send(mail)
}
