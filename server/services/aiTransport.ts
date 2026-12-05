// How the server's calls to the AI service leave this machine.
//
// In production the AI service is private to the tailnet: Render runs tailscaled
// in userspace mode (scripts/render-start.sh), which offers an HTTP proxy; with
// AI_SERVICE_PROXY_URL set, the AI calls (and only those) go through it, so the
// GPU PC is never exposed to the internet. Without it (development, tests) the
// calls go out directly.
import { ProxyAgent } from 'undici'
import { env } from '../config/env'

const proxy = env.AI_SERVICE_PROXY_URL ? new ProxyAgent(env.AI_SERVICE_PROXY_URL) : undefined

// Node's fetch accepts an undici dispatcher (same undici version as Node 24's;
// the package's types and Node's bundled ones differ only in name, hence the
// cast). Proven by aiTransport.test.ts with a real proxy.
export const aiFetch = (url: string, init: RequestInit = {}) =>
  fetch(url, proxy ? ({ ...init, dispatcher: proxy } as unknown as RequestInit) : init)
