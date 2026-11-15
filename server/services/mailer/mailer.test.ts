import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, expect, test, vi } from 'vitest'
import { createFileMailer, createLogMailer, createResendMailer } from './index'
import { passwordResetMail, verifyEmailMail } from './messages'

const mail = { to: 'ada@example.test', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-mail-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

test('the resend mailer posts the message with the API key', async () => {
  const fetchFn = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }))
  await createResendMailer('re_key', 'XPLOR <hi@example.test>', fetchFn as never).send(mail)

  const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('https://api.resend.com/emails')
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_key')
  expect(JSON.parse(init.body as string)).toEqual({
    from: 'XPLOR <hi@example.test>',
    to: ['ada@example.test'],
    subject: 'Hi',
    text: 'Hello',
    html: '<p>Hello</p>',
  })
})

test('the resend mailer fails loudly when Resend refuses', async () => {
  const fetchFn = async () => new Response('domain not verified', { status: 403 })
  await expect(createResendMailer('k', 'f', fetchFn as never).send(mail)).rejects.toThrow(
    /Resend answered 403: domain not verified/,
  )
})

test('the file mailer writes each message as JSON; the log mailer just logs', async () => {
  await createFileMailer(path.join(dir, 'outbox')).send(mail)
  const [file] = fs.readdirSync(path.join(dir, 'outbox'))
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'outbox', file), 'utf8'))).toEqual(mail)
  await expect(createLogMailer().send(mail)).resolves.toBeUndefined()
})

test('reset and verification emails link to the app with the token', () => {
  const reset = passwordResetMail('a@example.test', 'tok en/1')
  expect(reset.to).toBe('a@example.test')
  expect(reset.text).toContain('/reset-password?token=tok%20en%2F1')
  expect(verifyEmailMail('a@example.test', 'abc').html).toContain('/verify-email?token=abc')
  // HTML is escaped.
  expect(passwordResetMail('a@example.test', '"><x').html).not.toContain('"><x')
})
