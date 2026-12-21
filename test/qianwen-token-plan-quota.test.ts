import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CredentialStore } from '../src/host/token-store.ts'
import { readQianwenQuota, parseQianwenCliPlanTotal, parseQianwenTokenPlanStatus } from '../src/host/qianwen-token-plan/quota.ts'
import { registerQianwenTokenPlanRoutes } from '../src/host/qianwen-token-plan/routes.ts'
import { QianwenCredentialStore, QianwenSettingsStore, type QianwenCredentials } from '../src/host/qianwen-token-plan/token-store.ts'

class MemoryBackend implements CredentialStore<QianwenCredentials> {
  value: QianwenCredentials | null = null
  async load() { return this.value }
  async save(value: QianwenCredentials) { this.value = value }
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
  const backend = new MemoryBackend()
  const store = new QianwenCredentialStore('/tmp/qianwen-quota-test', backend)
  if (credentials !== null) await store.write(credentials)
  return { backend, store }
}

function envelope(payload: unknown): unknown {
  return { data: { DataV2: { data: payload } } }
}

function gatewayFetch(): { fetchFn: typeof fetch; calls: { url: string; init?: RequestInit }[]; values: Record<string, unknown>[] } {
  const calls: { url: string; init?: RequestInit }[] = []
  const values: Record<string, unknown>[] = []
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, ...(init === undefined ? {} : { init }) })
    if (url === 'https://platform-home.qianwenai.com/tool/user/info.json') {
      return Response.json({ data: { secToken: 'sec-token-value' } })
    }
    if (url.startsWith('https://cs-data.qianwenai.com/data/api.json?')) {
      const body = new URLSearchParams(String(init?.body))
      values.push(Object.fromEntries(body))
      const params = JSON.parse(body.get('params') ?? '{}') as { Api?: string }
      const api = params.Api ?? ''
      if (api.endsWith('/usage')) return Response.json(envelope({ per1MonthPercentage: 0.125, per1MonthResetTime: 1798761600000 }))
      if (api.endsWith('/quota-config')) return Response.json(envelope({ standard: { monthly: 45000 }, lite: { monthly: 10000 } }))
      if (api.endsWith('/subscription')) return Response.json(envelope({ specCode: 'standard', status: 'VALID' }))
      if (api.endsWith('/addon/list')) return Response.json(envelope({ items: [{ quota: 2000 }], total: 1 }))
    }
    throw new Error('unexpected fetch ' + url)
  }) as unknown as typeof fetch
  return { fetchFn, calls, values }
}

const cliStatus = {
  individual: {
    edition: 'individual', status: 'active', name: 'Essential', specCode: 'essential',
    tiers: [{ tier: 'essential', windowType: 'monthly', remainingPct: 70.82864300444444, usedPct: 29.171356995555552, resetAt: '2027-01-14T16:00:00.000Z' }],
    monthlyCredits: { usedPct: 29.171356995555552, remainingPct: 70.82864300444444, resetTime: '2027-01-15T00:00:00.000+08:00' },
    harnessAllowances: [],
  },
  team: { status: 'not_subscribed' },
}
const cliPlanList = {
  sections: [{
    edition: 'individual', currentPlan: 'essential', currentBillingCycle: 'monthly',
    plans: [{ tier: 'essential', billingTerm: 'monthly', quotaWindows: [{ windowType: 'monthly', totalCredits: '45000' }] }],
  }],
}
function cliRunner() {
  return vi.fn(async (args: readonly string[]) => {
    if (args[2] === 'status') return { stdout: JSON.stringify(cliStatus) }
    if (args[2] === 'list') return { stdout: JSON.stringify(cliPlanList) }
    throw new Error('unexpected CLI args ' + args.join(' '))
  })
}

describe('Qwen quota parse and explicit source selection', () => {
  it('parses the real subscription tokenplan status shape without rounding', () => {
    expect(parseQianwenTokenPlanStatus(JSON.stringify(cliStatus))).toEqual({
      kind: 'quota',
      value: {
        planName: 'Essential', status: 'active', totalCredits: null,
        remainingCredits: null, usedPercent: 29.171356995555552, resetsAt: Date.parse('2027-01-14T16:00:00.000Z'),
      },
    })
    expect(parseQianwenTokenPlanStatus(JSON.stringify({ individual: { status: 'not_subscribed' } }))).toEqual({ kind: 'no-quota' })
    expect(parseQianwenTokenPlanStatus('not json')).toEqual({ kind: 'invalid' })
    expect(parseQianwenCliPlanTotal(JSON.stringify(cliPlanList), 'essential')).toBe('45000')
  })

  it('reads only the selected CLI source and never touches a configured Cookie', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'login_secret=never-public' })
    const runCli = cliRunner()
    const fetchFn = vi.fn<typeof fetch>()
    const result = await readQianwenQuota(store, 'cli', { runCli, fetchFn, now: () => 123 })
    expect(runCli).toHaveBeenNthCalledWith(1, ['subscription', 'tokenplan', 'status', '--format', 'json'])
    expect(runCli).toHaveBeenNthCalledWith(2, ['subscription', 'tokenplan', 'list', '--format', 'json'])
    expect(fetchFn).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: true, source: 'cli', checkedAt: 123, planName: 'Essential', status: 'active', totalCredits: '45000', remainingCredits: '31872.889352', usedPercent: 29.171356995555552 })
    expect(result).not.toHaveProperty('fallback')
    expect(JSON.stringify(result)).not.toContain('login_secret')
  })

  it('does not fall back to a stored Cookie when the selected CLI source fails', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'login_secret=never-public' })
    const runCli = vi.fn(async () => { throw Object.assign(new Error('timeout'), { killed: true }) })
    const fetchFn = vi.fn<typeof fetch>()
    const result = await readQianwenQuota(store, 'cli', { runCli, fetchFn, now: () => 9 })
    expect(result).toEqual({ ok: false, source: 'cli', checkedAt: 9, code: 'cli-timeout' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('reads only the selected Cookie source, never calls the CLI, and computes remaining Credits', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'login_secret=never-public; cna=anon' })
    const runCli = cliRunner()
    const { fetchFn, values } = gatewayFetch()
    const result = await readQianwenQuota(store, 'cookie', { runCli, fetchFn, now: () => 456 })
    expect(runCli).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      ok: true, source: 'cookie', checkedAt: 456, planName: 'Standard', status: 'VALID',
      totalCredits: '47000', remainingCredits: '41125', usedPercent: 12.5, resetsAt: 1798761600000,
    })
    expect(result).not.toHaveProperty('fallback')
    expect(values.length).toBe(4)
    expect(values.every(value => value.sec_token === 'sec-token-value')).toBe(true)
    expect(values.some(value => String(value.params).includes('/tokenplan/personal/api/v2/usage'))).toBe(true)
    expect(JSON.stringify(result)).not.toContain('login_secret')
  })

  it('reports a missing Cookie for the Cookie source without consulting the CLI', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const runCli = cliRunner()
    const result = await readQianwenQuota(store, 'cookie', { runCli, now: () => 9 })
    expect(result).toEqual({ ok: false, source: 'cookie', checkedAt: 9, code: 'cookie-missing' })
    expect(runCli).not.toHaveBeenCalled()
  })

  it('treats individual.status=not_subscribed as CLI no-quota and never falls through to Cookie', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'login_secret=never-public' })
    const runCli = vi.fn(async () => ({ stdout: JSON.stringify({ individual: { status: 'not_subscribed' } }) }))
    const fetchFn = vi.fn<typeof fetch>()
    const result = await readQianwenQuota(store, 'cli', { runCli, fetchFn, now: () => 1 })
    expect(result).toEqual({ ok: false, source: 'cli', checkedAt: 1, code: 'cli-no-quota' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('marks an expired/unusable Cookie as a coded failure without trying CLI', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'expired=secret' })
    const runCli = cliRunner()
    const fetchFn = vi.fn(async () => Response.json({ data: {} })) as unknown as typeof fetch
    const result = await readQianwenQuota(store, 'cookie', { runCli, fetchFn, now: () => 9 })
    expect(result).toEqual({ ok: false, source: 'cookie', checkedAt: 9, code: 'cookie-failed' })
    expect(runCli).not.toHaveBeenCalled()
  })

  it('classifies a CLI auth exit code separately from a generic CLI failure', async () => {
    const { store } = await makeStore({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const runCli = vi.fn(async () => { throw Object.assign(new Error('exit 2'), { code: 2 }) })
    const result = await readQianwenQuota(store, 'cli', { runCli, now: () => 9 })
    expect(result).toEqual({ ok: false, source: 'cli', checkedAt: 9, code: 'cli-unauthenticated' })
  })
})

describe('Qwen quota and console Cookie routes', () => {
  async function setup(initial: QianwenCredentials | null = null, fetchFn?: typeof fetch) {
    const { backend, store } = await makeStore(initial)
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qwen-quota-route-')); dirs.push(directory)
    const settings = new QianwenSettingsStore(path.join(directory, 'settings.json'))
    let handler: ((req: unknown, res: unknown) => Promise<void>) | undefined
    const ctx = { webServer: { register(def: { handler: (req: unknown, res: unknown) => Promise<void> }) { handler = def.handler; return () => undefined } }, emit: vi.fn() }
    registerQianwenTokenPlanRoutes(ctx as never, store, settings, {
      ...(fetchFn === undefined ? {} : { fetchFn }),
      quota: { runCli: cliRunner(), now: () => 42 },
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
    return { backend, store, settings, invoke }
  }

  it('serves GET /quota from the default CLI source', async () => {
    const { invoke } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const result = await invoke('GET', 'quota')
    expect(result.status).toBe(200)
    expect(result.body.value).toMatchObject({ ok: true, source: 'cli', totalCredits: '45000', remainingCredits: '31872.889352' })
  })

  it('switches to the Cookie source only after the user chooses it', async () => {
    const gateway = gatewayFetch()
    const { invoke } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'login_secret=never-public' }, gateway.fetchFn)
    const chosen = await invoke('POST', 'settings', { quotaSource: 'cookie' })
    expect(chosen.status).toBe(200)
    expect(chosen.body.value.quotaSource).toBe('cookie')
    const result = await invoke('GET', 'quota')
    expect(result.body.value).toMatchObject({ ok: true, source: 'cookie', remainingCredits: '41125' })
    expect(gateway.calls.length).toBeGreaterThan(0)
  })

  it('rejects an unknown quota source without changing the setting', async () => {
    const { invoke, settings } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const result = await invoke('POST', 'settings', { quotaSource: 'magic' })
    expect(result.status).toBe(400)
    expect((await settings.read()).quotaSource).toBe('cli')
  })

  it('saves and deletes the console Cookie behind same-origin checks without echoing it in status', async () => {
    const { backend, invoke } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const cookie = 'login_aliyunid_pk=secret-user; session=very-secret'
    expect((await invoke('PUT', 'console-cookie', { cookie }, 'https://attacker.example')).status).toBe(403)
    expect(backend.value?.consoleCookie).toBeUndefined()
    const saved = await invoke('PUT', 'console-cookie', { cookie })
    expect(saved.status).toBe(200)
    expect(saved.body.value.consoleCookieConfigured).toBe(true)
    expect(JSON.stringify(saved.body)).not.toContain('very-secret')
    expect(backend.value?.consoleCookie).toBe(cookie)
    const removed = await invoke('DELETE', 'console-cookie')
    expect(removed.body.value.consoleCookieConfigured).toBe(false)
    expect(backend.value?.consoleCookie).toBeUndefined()
  })

  it('rejects a newline in the Cookie and keeps the old Cookie untouched', async () => {
    const { backend, invoke } = await setup({ apiKey: 'sk-sp-test', authenticatedAt: 1, consoleCookie: 'old=1' })
    const result = await invoke('PUT', 'console-cookie', { cookie: 'bad=1\r\nX-Injected: yes' })
    expect(result.status).toBe(400)
    expect(backend.value?.consoleCookie).toBe('old=1')
  })

  it('preserves the console Cookie when a new API key is saved', async () => {
    const { backend, invoke } = await setup({ apiKey: 'sk-sp-old', authenticatedAt: 1, consoleCookie: 'keep=1' })
    const result = await invoke('PUT', 'credentials', { apiKey: 'sk-sp-new' })
    expect(result.status).toBe(200)
    expect(backend.value).toMatchObject({ apiKey: 'sk-sp-new', consoleCookie: 'keep=1' })
  })
})
