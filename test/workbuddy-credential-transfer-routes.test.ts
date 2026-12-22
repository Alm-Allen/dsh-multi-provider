import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { registerWorkBuddyRoutes } from '../src/host/workbuddy/routes.ts'
import { readWorkBuddyCredentialTransferFile, createWorkBuddyCredentialTransferFile } from '../src/host/workbuddy/credential-transfer.ts'
import { FileModelSettingsStore, type WorkBuddyCredentials } from '../src/host/workbuddy/token-store.ts'
import { WorkBuddyAccountPool, parseWorkBuddyPoolData } from '../src/host/workbuddy/account-pool.ts'
import { createWorkBuddyStore } from './support/workbuddy-fixtures.ts'

const ORIGIN = 'http://127.0.0.1:43120'
const PASSPHRASE = 'correct horse battery staple'
const temporaryDirs: string[] = []
let originalHome: string | undefined

beforeEach(async () => {
  originalHome = process.env.DSH_HOME
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-transfer-home-'))
  temporaryDirs.push(home)
  process.env.DSH_HOME = home
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const dir of temporaryDirs.splice(0)) await fs.rm(dir, { recursive: true, force: true })
  if (originalHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = originalHome
})

function managedCredential(overrides: Partial<WorkBuddyCredentials> = {}): WorkBuddyCredentials {
  return {
    accessToken: 'access-token-1',
    refreshToken: 'refresh-token-1',
    expiresAt: Date.now() + 3_600_000,
    region: 'cn',
    domain: 'copilot.tencent.com',
    backend: 'https://copilot.tencent.com',
    uid: 'uid-1',
    nickname: 'tester',
    uin: '100000000001',
    accountType: 'personal',
    enterpriseId: 'enterprise-1',
    sourceFile: '',
    sourceMtimeMs: 0,
    source: 'managed',
    ...overrides,
  }
}

async function makeStore(): Promise<{ dir: string; store: ReturnType<typeof createWorkBuddyStore> }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-transfer-auth-'))
  temporaryDirs.push(dir)
  return { dir, store: createWorkBuddyStore(dir) }
}

function makeRequest(method: string, url: string, body?: unknown, origin?: string) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  return {
    method,
    url,
    headers: { host: '127.0.0.1:43120', ...(origin === undefined ? {} : { origin }), 'content-type': 'application/json' },
    on(event: string, handler: any) {
      if (event === 'data') for (const chunk of chunks) handler(chunk)
      if (event === 'end') handler()
      return this
    },
    destroy() {},
  } as any
}

function makeResponse() {
  const captured = { status: 0, body: '' }
  return { captured, writeHead(status: number) { captured.status = status; return this }, end(body: string) { captured.body = body } } as any
}

async function makeHandler(store: ReturnType<typeof createWorkBuddyStore>, pool?: WorkBuddyAccountPool) {
  const handlers: any[] = []
  const settingsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-transfer-settings-'))
  temporaryDirs.push(settingsDir)
  const settings = new FileModelSettingsStore(path.join(settingsDir, 'models.json'))
  registerWorkBuddyRoutes({ webServer: { register(route: any) { handlers.push(route); return () => undefined } } } as any, store, settings, undefined, {
    fetchFn: (async () => { throw new Error('unexpected network') }) as unknown as typeof fetch,
    ...(pool === undefined ? {} : { accountPool: pool }),
  })
  return handlers[0]!.handler as (request: any, response: any) => Promise<void>
}

function makePool(store: ReturnType<typeof createWorkBuddyStore>): WorkBuddyAccountPool {
  let data: unknown = null
  const backend = {
    async load() { return data === null ? null : parseWorkBuddyPoolData(JSON.parse(JSON.stringify(data))) },
    async save(value: unknown) { data = JSON.parse(JSON.stringify(value)) },
    async clear() { data = null },
  }
  return new WorkBuddyAccountPool({ store, backend })
}

async function exportThroughRoute(store: ReturnType<typeof createWorkBuddyStore>) {
  const handler = await makeHandler(store)
  const response = makeResponse()
  await handler(makeRequest('POST', '/workbuddy/api/accounts/export', { passphrase: PASSPHRASE }, ORIGIN), response)
  expect(response.captured.status).toBe(200)
  return JSON.parse(response.captured.body).value
}

describe('WorkBuddy credential transfer routes', () => {
  it('exports only managed accounts and never puts a plaintext token in the response', async () => {
    const { dir, store } = await makeStore()
    await store.addManaged(managedCredential())
    await fs.writeFile(path.join(dir, 'workbuddy-desktop.info'), JSON.stringify({
      account: { uid: 'desktop-only', nickname: 'desktop' },
      auth: { accessToken: 'desktop-access', refreshToken: 'desktop-refresh', expiresAt: Date.now() + 3_600_000, domain: 'copilot.tencent.com' },
    }), 'utf8')
    const handler = await makeHandler(store)
    const response = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/export', { passphrase: PASSPHRASE }, ORIGIN), response)
    expect(response.captured.status).toBe(200)
    const raw = response.captured.body
    expect(raw).not.toContain('access-token-1')
    expect(raw).not.toContain('refresh-token-1')
    expect(raw).not.toContain('desktop-access')
    const value = JSON.parse(raw).value
    expect(value.accountCount).toBe(1)
    expect(value.fileName).toMatch(/^workbuddy-credentials-.*\.wbcred$/)
    expect(value.accounts).toEqual([{ id: 'cn:uid-1', nickname: 'tester', region: 'cn', expiresAt: expect.any(Number) }])
    const restored = await readWorkBuddyCredentialTransferFile(value.content, PASSPHRASE)
    expect(restored.map((credential) => credential.accessToken)).toEqual(['access-token-1'])
  })

  it('requires same-origin and rejects weak export passphrases', async () => {
    const { store } = await makeStore()
    await store.addManaged(managedCredential())
    const handler = await makeHandler(store)
    const crossOrigin = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/export', { passphrase: PASSPHRASE }, 'https://evil.example'), crossOrigin)
    expect(crossOrigin.captured.status).toBe(403)
    const weak = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/export', { passphrase: 'short' }, ORIGIN), weak)
    expect(weak.captured.status).toBe(400)
    expect(JSON.parse(weak.captured.body).error).toMatch(/at least 8/i)
  })

  it('previews without writing, then imports into the managed store and pool', async () => {
    const source = await makeStore()
    await source.store.addManaged(managedCredential())
    const exported = await exportThroughRoute(source.store)

    const destination = await makeStore()
    const pool = makePool(destination.store)
    const handler = await makeHandler(destination.store, pool)
    const previewRes = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import/preview', { content: exported.content, passphrase: PASSPHRASE }, ORIGIN), previewRes)
    expect(previewRes.captured.status).toBe(200)
    const preview = JSON.parse(previewRes.captured.body).value
    expect(preview.newCount).toBe(1)
    expect(preview.existingCount).toBe(0)
    expect(preview.accounts[0]).toMatchObject({ id: 'cn:uid-1', nickname: 'tester', region: 'cn', exists: false })
    expect(await destination.store.list()).toHaveLength(0)

    const importRes = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import', { content: exported.content, passphrase: PASSPHRASE }, ORIGIN), importRes)
    expect(importRes.captured.status).toBe(200)
    expect(JSON.parse(importRes.captured.body).value).toMatchObject({ importedCount: 1, replacedCount: 0, skippedCount: 0 })
    const imported = await destination.store.list()
    expect(imported).toHaveLength(1)
    expect(imported[0]).toMatchObject({ accessToken: 'access-token-1', refreshToken: 'refresh-token-1', source: 'managed', uid: 'uid-1' })
    const poolAccounts = await pool.listAccounts()
    expect(poolAccounts.map((account) => [account.id, account.source])).toEqual([['cn:uid-1', 'managed']])
  })

  it('skips an account already on this computer unless replacement is explicitly requested', async () => {
    const source = await makeStore()
    await source.store.addManaged(managedCredential({ accessToken: 'new-access', refreshToken: 'new-refresh' }))
    const exported = await exportThroughRoute(source.store)
    const destination = await makeStore()
    await destination.store.addManaged(managedCredential({ accessToken: 'old-access', refreshToken: 'old-refresh' }))
    const handler = await makeHandler(destination.store)

    const previewRes = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import/preview', { content: exported.content, passphrase: PASSPHRASE }, ORIGIN), previewRes)
    expect(JSON.parse(previewRes.captured.body).value).toMatchObject({ newCount: 0, existingCount: 1 })

    const skippedRes = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import', { content: exported.content, passphrase: PASSPHRASE }, ORIGIN), skippedRes)
    expect(JSON.parse(skippedRes.captured.body).value).toMatchObject({ importedCount: 0, replacedCount: 0, skippedCount: 1 })
    expect((await destination.store.list())[0]!.accessToken).toBe('old-access')

    const replacedRes = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import', { content: exported.content, passphrase: PASSPHRASE, replaceExisting: true }, ORIGIN), replacedRes)
    expect(JSON.parse(replacedRes.captured.body).value).toMatchObject({ importedCount: 1, replacedCount: 1, skippedCount: 0 })
    expect((await destination.store.list())[0]!.accessToken).toBe('new-access')
  })

  it('returns 400 for an invalid file or wrong passphrase without writing anything', async () => {
    const { store } = await makeStore()
    const handler = await makeHandler(store)
    const malformed = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import/preview', { content: 'not-json', passphrase: PASSPHRASE }, ORIGIN), malformed)
    expect(malformed.captured.status).toBe(400)
    const content = await createWorkBuddyCredentialTransferFile([managedCredential()], PASSPHRASE)
    const wrong = makeResponse()
    await handler(makeRequest('POST', '/workbuddy/api/accounts/import', { content, passphrase: 'not the passphrase' }, ORIGIN), wrong)
    expect(wrong.captured.status).toBe(400)
    expect(JSON.parse(wrong.captured.body).error).toMatch(/passphrase is wrong|modified/i)
    expect(await store.list()).toHaveLength(0)
  })
})
