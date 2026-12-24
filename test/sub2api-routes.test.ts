import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { Readable } from 'node:stream'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { registerSub2ApiRoutes } from '../src/host/sub2api/routes.ts'
import { Sub2ApiAccountPool, type Sub2ApiPoolAccount } from '../src/host/sub2api/account-pool.ts'
import type { Sub2ApiCatalogManager, Sub2ApiModelEntry } from '../src/host/sub2api/model-catalog.ts'
import { Sub2ApiSettingsStore } from '../src/host/sub2api/token-store.ts'
import type { CredentialStore } from '../src/host/token-store.ts'
import type { PoolData } from '../src/host/common/account-pool.ts'

const BASE_URL = 'https://sub2api.example.com'

function modelEntry(overrides: Partial<Sub2ApiModelEntry> = {}): Sub2ApiModelEntry {
  return { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', vendor: 'anthropic', protocol: 'messages', contextWindow: 200_000, maxOutputTokens: 32_000, supportsImages: true, reasoningEfforts: [], defaultReasoningEffort: null, ...overrides }
}

function memoryBackend(): CredentialStore<PoolData<Sub2ApiPoolAccount>> {
  let data: PoolData<Sub2ApiPoolAccount> | null = null
  return {
    load: async () => data,
    save: async value => { data = structuredClone(value) },
    clear: async () => { data = null },
  }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

describe('Sub2API routes', () => {
  let handler: (request: IncomingMessage, response: ServerResponse) => Promise<void>
  let settingsStore: Sub2ApiSettingsStore
  let filePath: string
  beforeEach(() => { filePath = path.join(tmpdir(), 'sub2api-' + randomUUID() + '.json'); settingsStore = new Sub2ApiSettingsStore(filePath) })
  afterEach(async () => { await fs.unlink(filePath).catch(() => undefined) })

  function fakeCatalog(entries: Sub2ApiModelEntry[] = [modelEntry()]): Sub2ApiCatalogManager {
    return {
      snapshot: () => ({ entries, fetchedAt: 1, scope: 'acc' }),
      restore: async () => entries,
      refresh: async () => entries,
      reset: () => undefined,
      startRefresh: () => undefined,
      startWarm: () => undefined,
      dto: () => ({ state: 'ready', fetchedAt: 1, error: null, count: entries.length }),
    } as unknown as Sub2ApiCatalogManager
  }

  function setup(fetchFn: typeof fetch, catalog = fakeCatalog()): { emit: ReturnType<typeof vi.fn>; pool: Sub2ApiAccountPool } {
    const emit = vi.fn()
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    const ctx = { emit, webServer: { register: (route: { handler: typeof handler }) => { handler = route.handler; return () => undefined } } } as unknown as Context
    registerSub2ApiRoutes(ctx, pool, settingsStore, catalog, { fetchFn })
    return { emit, pool }
  }

  async function call(method: string, url: string, body?: unknown): Promise<{ status: number; json: any }> {
    const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as IncomingMessage
    request.method = method
    request.url = url
    request.headers = { host: 'dsh.local', origin: 'http://dsh.local' }
    let status = 0
    let text = ''
    const response = { writeHead(code: number) { status = code }, end(chunk: string) { text = chunk } } as unknown as ServerResponse
    await handler(request, response)
    return { status, json: text === '' ? null : JSON.parse(text) }
  }

  it('Sub2API 保存、校验并清空独立的压缩阈值', async () => {
    setup(vi.fn())
    const patch = (compactionThresholdPercent: unknown) => call('PATCH', '/sub2api/api/settings', { compactionThresholdPercent })
    expect((await patch(63)).json.value.compactionThresholdPercent).toBe(63)
    expect((await patch(0.5)).status).toBe(400)
    expect((await settingsStore.read()).compactionThresholdPercent).toBe(63)
    expect((await patch(null)).json.value.compactionThresholdPercent).toBeNull()
  })

  it('adds a verified deployment without returning its key and keeps the catalog usable', async () => {
    const { emit, pool } = setup(async url => {
      expect(String(url)).toBe(BASE_URL + '/v1/models')
      return jsonResponse({ data: [{ id: 'claude-sonnet-5', owned_by: 'anthropic' }] })
    })
    const added = await call('POST', '/sub2api/api/accounts', { baseUrl: BASE_URL + '/v1', apiKey: 'sk_secret' })
    expect(added.status).toBe(200)
    expect(JSON.stringify(added.json)).not.toContain('sk_secret')
    expect(added.json.value.accounts).toHaveLength(1)
    expect(added.json.value.accounts[0].baseUrl).toBe(BASE_URL)
    expect(added.json.value.accounts[0]).toMatchObject({ protocol: 'auto' })
    expect(added.json.value.models[0].id).toBe('claude-sonnet-5')
    expect(added.json.value.models[0].protocol).toBe('messages')
    expect(emit).toHaveBeenCalledWith('llm/adapters-updated')
    expect((await pool.read()).accounts[0]?.credentials.baseUrl).toBe(BASE_URL)
    expect((await pool.read()).accounts[0]?.credentials).toMatchObject({ protocol: 'auto' })
  })

  it('applies the tri-state model selection and rejects cross-origin mutation', async () => {
    setup(async () => jsonResponse({ data: [{ id: 'claude-sonnet-5' }] }))
    await call('POST', '/sub2api/api/accounts', { baseUrl: BASE_URL, apiKey: 'sk_secret' })
    const updated = await call('POST', '/sub2api/api/settings', { enabledModelIds: [] })
    expect(updated.json.value.models[0].enabled).toBe(false)
    const request = Readable.from([Buffer.from(JSON.stringify({ enabled: false }))]) as IncomingMessage
    request.method = 'POST'
    request.url = '/sub2api/api/settings'
    request.headers = { host: 'dsh.local', origin: 'https://evil.example' }
    let status = 0
    const response = { writeHead(code: number) { status = code }, end() {} } as unknown as ServerResponse
    await handler(request, response)
    expect(status).toBe(403)
  })

  it('accepts keys from different model groups and lets the adapter skip a key that cannot serve the model', async () => {
    setup(async (_url, init) => {
      const authorization = (init?.headers as Record<string, string>).authorization
      const ids = authorization === 'Bearer sk_a' ? ['a'] : authorization === 'Bearer sk_b' ? ['b'] : ['a', 'b']
      return jsonResponse({ data: ids.map(id => ({ id })) })
    })
    expect((await call('POST', '/sub2api/api/accounts', { baseUrl: BASE_URL, apiKey: 'sk_a' })).status).toBe(200)
    const missing = await call('POST', '/sub2api/api/accounts', { baseUrl: BASE_URL, apiKey: 'sk_b' })
    expect(missing.status).toBe(200)
    expect(missing.json.value.accounts).toHaveLength(2)
    expect((await call('POST', '/sub2api/api/accounts', { baseUrl: BASE_URL, apiKey: 'sk_c' })).status).toBe(200)
  })
})
