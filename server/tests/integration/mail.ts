// Emails the app "sends" during integration tests are kept here instead.
import { setMailer, type Mail } from '../../services/mailer'

export const outbox: Mail[] = []
export const clearOutbox = () => {
  outbox.length = 0
}

setMailer({
  async send(mail) {
    outbox.push(mail)
  },
})

// The token in the link of the most recent email to `to`.
export function tokenFromLastMail(to: string): string {
  const mail = [...outbox].reverse().find((m) => m.to === to)
  const token = mail?.text.match(/token=([^\s]+)/)?.[1]
  if (!token) throw new Error(`No email with a link was sent to ${to}`)
  return decodeURIComponent(token)
}
