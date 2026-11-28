import http from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROUTE_PREFIX } from '../src/compat.ts'
import { CodexAccountPool, parseCodexPoolData } from '../src/host/codex-account-pool.ts'
import { MAX_CREDENTIAL_IMPORT_BYTES } from '../src/host/codex-file-import.ts'
import { OAuthService } from '../src/host/oauth-service.ts'
import { registerRoutes } from '../src/host/routes.ts'
import { MemoryTokenStore } from '../src/host/token-store.ts'
import { UsageService } from '../src/host/usage-service.ts'
import type { SubscriptionPreferenceStore } from '../src/host/preferences.ts'

const servers: http.Server[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => {
    server.closeAllConnections?.()
    server.close(() => resolve())
  })))
})

/** A JWT-shaped token whose payload this module can actually decode. */
function jwt(claims: Record<string, unknown>): string {
  const segment = (value: object): string => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
  return [segment({ alg: 'RS256', typ: 'JWT' }), segment(claims), 'not-a-signature'].join('.')
}

/** Mirrors the platform backends: JSON on disk, and the parse hook on read. */
class MemoryBackend {
  private data: unknown = null
  constructor(private readonly parse: (value: unknown) => unknown) {}
  async load() { return this.data === null ? null : this.parse(JSON.parse(JSON.stringify(this.data))) }
  async save(data: unknown) { this.data = JSON.parse(JSON.stringify(data)) }
  async clear() { this.data = null }
}

const minimalPreferences: SubscriptionPreferenceStore = {
  status: () => ({
    fastMode: false,
    outputVerbosity: null,
    reasoningSummary: null,
    visibleModelIds: ['gpt-5.6-sol'],
    searchProvider: 'dsh',
    contextWindowOverrides: {},
    proxyMode: 'auto',
    customProxyUrl: null,
    writable: true,
  }),
  update: async () => { throw new Error('unused') },
  watch: () => () => undefined,
}

/**
 * Register the route table over a pool, as the plugin does.
 *
 * The adopt path is a file that does not exist: this suite uploads credential
 * FILES, and pointing the status route at the machine's real Codex CLI sign-in
 * would make the answer depend on whoever runs the tests.
 */
async function harness(): Promise<{ origin: string; pool: CodexAccountPool; dispose: () => void }> {
  const backend = new MemoryBackend(parseCodexPoolData)
  const mirror = new MemoryTokenStore()
  const pool = new CodexAccountPool({ store: mirror, backend: backend as never })
  const oauth = new OAuthService(mirror, { pool, logger: { info: () => undefined, warn: () => undefined } })
  const usage = new UsageService(oauth, {
    fetchFn: (async () => Response.json({ rate_limit: {} })) as unknown as typeof fetch,
  })
  const routes: Array<{ kind: string; path: string; handler: http.RequestListener }> = []
  const ctx = {
    emit: vi.fn(),
    webServer: {
      register(route: { kind: string; path: string; handler: http.RequestListener }) {
        routes.push(route)
        return () => undefined
      },
    },
  }
  const disposeRoutes = registerRoutes(
    ctx as never, oauth, usage, minimalPreferences, undefined, undefined, pool, undefined,
    { adoptPaths: [join(tmpdir(), 'dsh-codex-file-import-none.json')] },
  )
  const served = await serve(routes.find((route) => route.kind === 'prefix')!.handler)
  servers.push(served.server)
  return { origin: served.origin, pool, dispose: () => { disposeRoutes(); oauth.dispose() } }
}

/** One sub2api export carrying the two accounts each test names. */
function sub2apiDocument(accounts: unknown[]): Record<string, unknown> {
  return { exported_at: '2026-05-18T00:00:00Z', proxies: [], accounts }
}

function oauthRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    platform: 'openai',
    type: 'oauth',
    credentials: {
      type: 'codex',
      access_token: jwt({ exp: Math.floor(Date.now() / 1000) + 3_600 }),
      refresh_token: 'imported-refresh',
      chatgpt_account_id: 'file-import-workspace',
      email: 'file-import@example.com',
      ...overrides,
    },
  }
}

function upload(origin: string, body: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(origin + ROUTE_PREFIX + '/accounts/import', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', origin, ...headers },
    body,
  })
}

describe('importing CPA and sub2api credential files', () => {
  it('stores managed accounts from a raw upload and rejects cross-origin files', async () => {
    const { origin, pool, dispose } = await harness()
    try {
      const document = sub2apiDocument([
        oauthRecord(),
        // A disabled record is skipped, and the count says so rather than
        // looking like an account that vanished.
        { platform: 'openai', type: 'oauth', credentials: { type: 'codex', disabled: true } },
      ])
      const response = await upload(origin, JSON.stringify(document))
      expect(response.status).toBe(200)
      const responseText = await response.text()
      // Nothing secret crosses the wire back to the browser.
      expect(responseText).not.toContain('imported-refresh')
      const value = JSON.parse(responseText).value
      expect(value).toMatchObject({ format: 'sub2api', imported: 1, skipped: 1 })
      // The refreshed status comes with it, so the card renders the new row from
      // this one answer.
      expect(value.status).toHaveProperty('quota')

      const accounts = (await pool.read()).accounts
      expect(accounts).toHaveLength(1)
      expect(accounts[0]).toMatchObject({
        adopted: false,
        credentials: {
          accountId: 'file-import-workspace',
          email: 'file-import@example.com',
          refreshToken: 'imported-refresh',
        },
      })

      const rejected = await upload(origin, JSON.stringify(document), { origin: 'https://evil.example' })
      expect(rejected.status).toBe(403)
      // A cross-origin upload wrote nothing.
      expect((await pool.read()).accounts).toHaveLength(1)
    } finally {
      dispose()
    }
  })

  it('returns a JSON error for an oversized credential upload', async () => {
    const { origin, pool, dispose } = await harness()
    try {
      const response = await upload(origin, Buffer.alloc(MAX_CREDENTIAL_IMPORT_BYTES + 1))
      expect(response.status).toBe(413)
      expect(await response.json()).toMatchObject({ ok: false, error: { code: 'bad-request' } })
      expect((await pool.read()).accounts).toHaveLength(0)
    } finally {
      dispose()
    }
  })

  it('does not persist a partial batch when the pool capacity is exceeded', async () => {
    const { origin, pool, dispose } = await harness()
    try {
      // One more than a pool may hold: the batch is refused as a whole, so the
      // pool is left exactly as it was instead of holding an arbitrary prefix.
      const accounts = Array.from({ length: 21 }, (_, index) => oauthRecord({
        refresh_token: `refresh-${index}`,
        chatgpt_account_id: `workspace-${index}`,
        email: `person-${index}@example.com`,
      }))
      const response = await upload(origin, JSON.stringify(sub2apiDocument(accounts)))
      expect(response.status).toBe(409)
      expect(await response.json()).toMatchObject({ ok: false, error: { code: 'bad-request' } })
      expect((await pool.read()).accounts).toHaveLength(0)
    } finally {
      dispose()
    }
  })

  it('refuses a body that is not an octet stream, and a file with no usable account', async () => {
    const { origin, pool, dispose } = await harness()
    try {
      const asJson = await fetch(origin + ROUTE_PREFIX + '/accounts/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify(sub2apiDocument([oauthRecord()])),
      })
      expect(asJson.status).toBe(415)

      const empty = await upload(origin, JSON.stringify(sub2apiDocument([])))
      expect(empty.status).toBe(400)
      expect(await empty.json()).toMatchObject({ ok: false, error: { code: 'bad-request' } })
      expect((await pool.read()).accounts).toHaveLength(0)
    } finally {
      dispose()
    }
  })
})

async function serve(handler: http.RequestListener): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer(handler)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('test server has no TCP address')
  return { server, origin: `http://127.0.0.1:${address.port}` }
}
