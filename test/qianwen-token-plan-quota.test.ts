import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CredentialStore } from '../src/host/token-store.ts'
import { readQianwenQuota } from '../src/host/qianwen-token-plan/quota.ts'
import { parseQianwenOAuthQuotaConfig, parseQianwenOAuthSubscription, parseQianwenOAuthUsage } from '../src/host/qianwen-token-plan/quota-oauth.ts'
import { registerQianwenTokenPlanRoutes } from '../src/host/qianwen-token-plan/routes.ts'
import { QianwenCredentialStore, QianwenOAuthCredentialStore, QianwenSettingsStore, type QianwenCredentials } from '../src/host/qianwen-token-plan/token-store.ts'
import type { QianwenOAuthCredential } from '../src/host/qianwen-token-plan/oauth.ts'

class MemoryBackend<T> implements CredentialStore<T> {
  value: T | null = null
  async load() { return this.value }
  async save(value: T) { this.value = value }
  async clear() { this.value = null }
}

const dirs: string[] = []
afterEach(async () => {
  for (const directory of dirs.splice(0)) {
    for (const name of await fs.readdir(directory).catch(() => [] as string[])) await fs.unlink(path.join(directory, name)).catch(() => undefined)
    await fs.rmdir(directory).catch(() => undefined)
  }
})

async function makeStore(credentials: QianwenCredentials | null = null) {
  const backend = new MemoryBackend<QianwenCredentials>()
  const store = new QianwenCredentialStore('/tmp/qianwen-quota-test', backend)
  if (credentials !== null) await store.write(credentials)
  return { backend, store }
}

async function makeOAuthStore(credential: QianwenOAuthCredential | null = null) {
  const backend = new MemoryBackend<QianwenOAuthCredential>()
  const store = new QianwenOAuthCredentialStore('/tmp/qianwen-oauth-quota-test', backend)
  if (credential !== null) await store.write(credential)
  return { backend, store }
}

function csSuccess(data: unknown): unknown {
  return {
    code: '200', successResponse: true,
    data: { success: true, DataV2: { ret: ['SUCCESS::ok'], data: { code: 'SUCCESS', success: true, ...(data === undefined ? {} : { data }) } } },
  }
}

function oauthQuotaFetch(overrides: { subscription?: unknown; quota?: unknown; usage?: unknown; exchange?: () => Response | Promise<Response> } = {}) {
  const calls: { url: string; init?: RequestInit; body?: unknown }[] = []
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const textUrl = String(input)
    const url = new URL(textUrl)
    if (textUrl === 'https://cli.qianwenai.com/data/v2/api.json') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      calls.push({ url: textUrl, ...(init === undefined ? {} : { init }), body })
      if (overrides.exchange !== undefined) return overrides.exchange()
      return Response.json({ code: '200', successResponse: true, data: { cliAccessToken: 'derived-cli-token' } })
    }
    if (url.origin === 'https://cs-data.qianwenai.com' && url.pathname === '/cli/api.json') {
      const form = new URLSearchParams(String(init?.body))
      const api = url.searchParams.get('api') ?? ''
      calls.push({ url: textUrl, ...(init === undefined ? {} : { init }), body: JSON.parse(form.get('params') ?? '{}') })
      if (api.endsWith('/subscription')) {
        return Response.json(csSuccess('subscription' in overrides ? overrides.subscription : {
          status: 'VALID', specCode: 'standard', instanceCode: 'inst-1', remainingDays: 29,
          startTime: 1, endTime: 4102444800000, autoRenewFlag: false,
        }))
      }
      if (api.endsWith('/quota-config')) {
        return Response.json(csSuccess('quota' in overrides ? overrides.quota : { standard: { monthly: 45000, weekly: 12000 }, lite: { monthly: 10000 } }))
      }
      if (api.endsWith('/usage')) {
        return Response.json(csSuccess('usage' in overrides ? overrides.usage : { per1MonthPercentage: 0.125, per1MonthResetTime: 1798761600000 }))
      }
    }
    throw new Error('unexpected fetch ' + textUrl)
  }) as unknown as typeof fetch
  return { fetchFn, calls }
}

const OAUTH: QianwenOAuthCredential = { accessToken: 'oauth-access-token', expiresAt: 5_000 }

describe('Qwen built-in OAuth quota parsing', () => {
  it('parses the subscription, quota-config and usage shapes', () => {
    expect(parseQianwenOAuthSubscription({ status: 'VALID', specCode: 'standard', instanceCode: 'i', remainingDays: 1, startTime: 1, endTime: 2, autoRenewFlag: false })).toEqual({ status: 'active', specCode: 'standard' })
    expect(parseQianwenOAuthSubscription(null)).toEqual({ status: 'not_subscribed', specCode: null })
    expect(parseQianwenOAuthSubscription({ status: 'EXPIRED' })).toEqual({ status: 'not_subscribed', specCode: null })
    expect(parseQianwenOAuthQuotaConfig({ standard: { monthly: 45000, weekly: 12000 } }, 'standard')).toBe(45000)
    expect(parseQianwenOAuthQuotaConfig({ standard: { weekly: 12000 } }, 'standard')).toBe(12000)
    expect(parseQianwenOAuthUsage({ per1MonthPercentage: 0.125, per1MonthResetTime: 1798761600000 })).toEqual({ cycle: 'monthly', usedRatio: 0.125, resetTime: 1798761600000 })
    expect(parseQianwenOAuthUsage({ per1WeekPercentage: 0.5 })).toEqual({ cycle: 'weekly', usedRatio: 0.5, resetTime: null })
    expect(parseQianwenOAuthUsage({})).toBeNull()
  })

  it('reads the built-in OAuth source: exchange, then subscription/quota-config/usage; never touches a Cookie', async () => {
    const oauth = await makeOAuthStore(OAUTH)
    const { fetchFn, calls } = oauthQuotaFetch()
    const result = await readQianwenQuota({ fetchFn, oauthStore: oauth.store, now: () => 123 })
    expect(result).toMatchObject({
      ok: true, source: 'cli', checkedAt: 123, planName: 'Standard', status: 'active',
      totalCredits: '45000', remainingCredits: '39375', usedPercent: 12.5, resetsAt: 1798761600000,
    })
    expect(calls[0]?.url).toBe('https://cli.qianwenai.com/data/v2/api.json')
    expect(calls[0]?.body).toMatchObject({ product: 'ModelStudioRegional', action: 'GenerateCLIAccessToken', version: '2026-02-10', params: {} })
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe('Bearer oauth-access-token')
    expect(calls.length).toBe(4)
    expect(calls.slice(1).every(call => new Headers(call.init?.headers).get('authorization') === 'Bearer derived-cli-token')).toBe(true)
    expect(calls.every(call => !new Headers(call.init?.headers).has('cookie'))).toBe(true)
  })

  it('reports unauthenticated when the built-in OAuth grant is missing or expired, without any network call', async () => {
    const empty = await makeOAuthStore(null)
    const fetchFn = vi.fn<typeof fetch>()
    expect(await readQianwenQuota({ fetchFn, oauthStore: empty.store, now: () => 1 })).toEqual({ ok: false, source: 'cli', checkedAt: 1, code: 'cli-unauthenticated' })
    const expired = await makeOAuthStore({ accessToken: 'old', expiresAt: 1 })
    expect(await readQianwenQuota({ fetchFn, oauthStore: expired.store, now: () => 2 })).toEqual({ ok: false, source: 'cli', checkedAt: 2, code: 'cli-unauthenticated' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('maps a rejected token exchange to cli-unauthenticated', async () => {
    const oauth = await makeOAuthStore(OAUTH)
    const { fetchFn } = oauthQuotaFetch({ exchange: () => new Response('unauthorized', { status: 401 }) })
    const result = await readQianwenQuota({ fetchFn, oauthStore: oauth.store, now: () => 123 })
    expect(result).toEqual({ ok: false, source: 'cli', checkedAt: 123, code: 'cli-unauthenticated' })
  })

  it('treats a missing subscription as cli-no-quota, without fallback', async () => {
    const oauth = await makeOAuthStore(OAUTH)
    const { fetchFn } = oauthQuotaFetch({ subscription: undefined })
    const result = await readQianwenQuota({ fetchFn, oauthStore: oauth.store, now: () => 1 })
    expect(result).toEqual({ ok: false, source: 'cli', checkedAt: 1, code: 'cli-no-quota' })
    expect(fetchFn).toHaveBeenCalled()
  })

})

describe('Qwen plan balance routes', () => {
  async function setup(initial: QianwenCredentials | null = null, fetchFn?: typeof fetch, withOAuth = true) {
    const { backend, store } = await makeStore(initial)
    const oauth = await makeOAuthStore(withOAuth ? OAUTH : null)
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qwen-quota-route-')); dirs.push(directory)
    const settings = new QianwenSettingsStore(path.join(directory, 'settings.json'))
    let handler: ((req: unknown, res: unknown) => Promise<void>) | undefined
    const ctx = { webServer: { register(def: { handler: (req: unknown, res: unknown) => Promise<void> }) { handler = def.handler; return () => undefined } }, emit: vi.fn() }
    registerQianwenTokenPlanRoutes(ctx as never, store, settings, {
      ...(fetchFn === undefined ? {} : { fetchFn }),
      oauthStore: oauth.store,
      quota: { now: () => 42 },
    })
    const invoke = async (method: string, route: string, body?: unknown, origin = 'http://127.0.0.1:3080') => {
      const req = Object.assign(new EventEmitter(), { method, url: '/qianwen-token-plan/api/' + route, headers: { host: '127.0.0.1:3080', origin }, destroy: vi.fn() })
      let status = 0; let responseBody = ''
      const res = { writeHead(code: number) { status = code }, end(text: string) { responseBody = text } }
      const promise = handler!(req, res)
      if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
      await promise
      return { status, body: JSON.parse(responseBody) }
    }
    return { backend, store, oauth, settings, invoke }
  }

  it('serves GET /quota from the default built-in source and reports the OAuth state without its token', async () => {
    const quotaFetch = oauthQuotaFetch()
    const { invoke } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1 }, quotaFetch.fetchFn)
    const result = await invoke('GET', 'quota')
    expect(result.status).toBe(200)
    expect(result.body.value).toMatchObject({ ok: true, source: 'cli', totalCredits: '45000', remainingCredits: '39375' })
    const status = await invoke('GET', 'status')
    expect(status.body.value.quotaOAuthConfigured).toBe(true)
    expect(JSON.stringify(status.body)).not.toContain('oauth-access-token')
  })

  it('ignores a saved legacy source and reads the plan through the official account', async () => {
    const { fetchFn } = oauthQuotaFetch()
    const { invoke, settings } = await setup(null, fetchFn)
    await fs.writeFile(settings.path(), JSON.stringify({ quotaSource: 'cookie', cacheTtl: '1h' }))
    const status = (await invoke('GET', 'status')).body.value
    expect(status).not.toHaveProperty('quotaSource')
    expect(status).not.toHaveProperty('consoleCookieConfigured')
    expect(status.cacheTtl).toBe('1h')
    expect((await invoke('GET', 'quota')).body.value).toMatchObject({ ok: true, source: 'cli' })
  })

  it('rejects removed quota sources and no longer exposes a console credential route', async () => {
    const { invoke, backend } = await setup({ apiKey: 'sk-sp-old', authenticatedAt: 1 })
    expect((await invoke('POST', 'settings', { quotaSource: 'cookie' })).status).toBe(400)
    expect((await invoke('PUT', 'console-cookie', {})).status).toBe(404)
    expect(backend.value).toEqual({ apiKey: 'sk-sp-old', authenticatedAt: 1 })
  })
})
