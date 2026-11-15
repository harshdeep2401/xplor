import fs from 'fs'
import os from 'os'
import path from 'path'
import type { NextFunction, Request, Response } from 'express'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { ForbiddenError, NotFoundError } from '../../errors'
import { createLocalDriver, serveLocalUploads } from './local'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xplor-local-driver-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

let clock = 1_000_000_000_000
const driver = createLocalDriver(root, 'secret-one', () => clock)

beforeAll(() => driver.put('a/b.txt', Buffer.from('hello')))

const parse = async (key: string, ttl = 60) => {
  const url = new URL(await driver.signedUrl(key, ttl), 'http://x')
  return { exp: Number(url.searchParams.get('exp')), sig: url.searchParams.get('sig') ?? '' }
}

test('a link verifies for its own key until it expires, and for nothing else', async () => {
  const { exp, sig } = await parse('a/b.txt')
  expect(driver.verify('a/b.txt', exp, sig)).toBe(true)
  expect(driver.verify('a/other.txt', exp, sig)).toBe(false) // another file
  expect(driver.verify('a/b.txt', exp + 1, sig)).toBe(false) // later expiry
  expect(driver.verify('a/b.txt', exp, sig.slice(0, -1))).toBe(false) // truncated
  expect(driver.verify('a/b.txt', exp, '')).toBe(false)
  expect(driver.verify('a/b.txt', Number.NaN, sig)).toBe(false)
  expect(createLocalDriver(root, 'secret-two').verify('a/b.txt', exp, sig)).toBe(false)

  clock += 61_000
  expect(driver.verify('a/b.txt', exp, sig)).toBe(false) // expired
  clock -= 61_000
})

function run(url: string, method = 'GET') {
  const u = new URL(url, 'http://x')
  const req = {
    method,
    path: u.pathname.replace(/^\/uploads/, ''),
    query: Object.fromEntries(u.searchParams),
  } as unknown as Request
  const sendFile = vi.fn((_file: string, _opts: unknown, done: (e?: Error) => void) => done())
  const res = { sendFile } as unknown as Response
  const next = vi.fn()
  const call = () => serveLocalUploads(driver, 3600)(req, res, next as unknown as NextFunction)
  return { call, sendFile, next }
}

test('serves a file to a valid link', async () => {
  const { call, sendFile, next } = run(await driver.signedUrl('a/b.txt', 60))
  call()
  expect(sendFile).toHaveBeenCalledOnce()
  expect(sendFile.mock.calls[0][0]).toBe(path.join(root, 'a', 'b.txt'))
  expect(next).not.toHaveBeenCalled()
})

test('refuses unsigned, forged and malformed links', async () => {
  expect(run('/uploads/a/b.txt').call).toThrow(ForbiddenError)
  expect(run('/uploads/a/b.txt?exp=9999999999&sig=nope').call).toThrow(ForbiddenError)
  expect(run('/uploads/%E0%A4%A?exp=1&sig=x').call).toThrow(ForbiddenError)
})

test('answers 404 when a validly signed file is missing; ignores other methods', async () => {
  const gone = run(await driver.signedUrl('a/missing.txt', 60))
  gone.sendFile.mockImplementation((_f, _o, done) => done(new Error('ENOENT')))
  gone.call()
  expect(gone.next.mock.calls[0][0]).toBeInstanceOf(NotFoundError)

  const post = run('/uploads/a/b.txt', 'POST')
  post.call()
  expect(post.next).toHaveBeenCalledWith()
  expect(post.sendFile).not.toHaveBeenCalled()
})
