import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import type { CredentialStore } from '../src/host/token-store.ts'
import { beginQianwenLogin, getQianwenLoginState, resetQianwenLoginState } from '../src/host/qianwen-token-plan/login.ts'
import { createQianwenPkce, type QianwenOAuthCredential } from '../src/host/qianwen-token-plan/oauth.ts'
import { QianwenOAuthCredentialStore } from '../src/host/qianwen-token-plan/token-store.ts'

class MemoryOAuthBackend implements CredentialStore<QianwenOAuthCredential> {
  value: QianwenOAuthCredential | null = null
  async load() { return this.value }
  async save(value: QianwenOAuthCredential) { this.value = value }
  async clear() { this.value = null }
}

function makeStore(initial: QianwenOAuthCredential | null = null) {
  const backend = new MemoryOAuthBackend()
  const store = new QianwenOAuthCredentialStore('/tmp/qianwen-oauth-login-test', backend)
  backend.value = initial
  return { backend, store }
}

function jsonResponse(payload: unknown): Response {
  return Response.json(payload)
}

afterEach(() => {
  resetQianwenLoginState()
  vi.restoreAllMocks()
})

describe('Qwen built-in official OAuth Device Flow', () => {
  it('generates a PKCE verifier and its S256 challenge', () => {
    const pkce = createQianwenPkce()
    expect(pkce.verifier.length).toBeGreaterThan(20)
    expect(pkce.challenge).toBe(createHash('sha256').update(pkce.verifier).digest('base64url'))
  })

  it('starts the device code with PKCE, exposes the verification URL, then completes without a CLI', async () => {
    const { backend, store } = makeStore()
    let initUrl: URL | undefined
    let tokenUrl: URL | undefined
    let tokenCalls = 0
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname === '/cli/device/code') {
        initUrl = url
        expect(init?.method).toBe('POST')
        expect(new Headers(init?.headers).get('user-agent')).toBe('qianwen-cli/1.13.0')
        return jsonResponse({ Success: true, Data: { Token: 'device-token', VerificationUrl: 'https://account.qianwenai.com/sso/OIDCAuth?auth_token=test', ExpiresIn: 300, Interval: 5 } })
      }
      if (url.pathname === '/cli/device/token') {
        tokenUrl = url
        tokenCalls += 1
        if (tokenCalls === 1) return jsonResponse({ Data: { Status: 'authorization_pending' } })
        return jsonResponse({ Data: { Status: 'complete', Credentials: { AccessToken: 'access-token-value', ExpireTime: 4102444800000, User: { Email: 'user@example.com' } } } })
      }
      throw new Error('unexpected fetch ' + url)
    })
    const started = await beginQianwenLogin(store, { fetchFn, pollIntervalMs: 1, now: () => 1000 })
    expect(started.status).toBe('pending')
    expect(started.authUrl).toContain('account.qianwenai.com')
    await vi.waitFor(() => expect(getQianwenLoginState().status).toBe('complete'))
    expect(getQianwenLoginState().completedAt).toBe(1000)
    expect(backend.value).toEqual({ accessToken: 'access-token-value', expiresAt: 4102444800000, account: 'user@example.com' })
    expect(initUrl?.searchParams.get('code_challenge_method')).toBe('S256')
    expect(initUrl?.searchParams.get('code_challenge')).toBe(createHash('sha256').update(String(tokenUrl?.searchParams.get('code_verifier'))).digest('base64url'))
    expect(tokenUrl?.searchParams.get('token')).toBe('device-token')
    expect(tokenUrl?.searchParams.get('client_id')).toBe(initUrl?.searchParams.get('client_id'))
  })

  it('returns already for a valid stored login without opening a new flow', async () => {
    const { store } = makeStore({ accessToken: 'existing', expiresAt: 5000 })
    const fetchFn = vi.fn(async () => { throw new Error('should not fetch') })
    const result = await beginQianwenLogin(store, { fetchFn, now: () => 1000 })
    expect(result.status).toBe('already')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('restarts the device flow when a stored login exists and relogin is explicit', async () => {
    const { store } = makeStore({ accessToken: 'existing', expiresAt: 5000 })
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname === '/cli/device/code') return jsonResponse({ Success: true, Data: { Token: 'new-device-token', VerificationUrl: 'https://account.qianwenai.com/sso/new', ExpiresIn: 300, Interval: 5 } })
      throw new Error('unexpected fetch ' + url)
    })
    const result = await beginQianwenLogin(store, { fetchFn, relogin: true, pollIntervalMs: 1_000_000, now: () => 1000 })
    expect(result.status).toBe('pending')
    expect(result.authUrl).toBe('https://account.qianwenai.com/sso/new')
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('reports a start failure without exposing raw network output', async () => {
    const { store } = makeStore()
    const fetchFn = vi.fn(async () => { throw new Error('secret-stderr') })
    const result = await beginQianwenLogin(store, { fetchFn })
    expect(result.status).toBe('error')
    expect(result.error).toBeDefined()
    expect(result.error).not.toContain('secret-stderr')
  })

  it('reports a completed device denial as a login failure', async () => {
    const { store } = makeStore()
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname === '/cli/device/code') return jsonResponse({ Success: true, Data: { Token: 't', VerificationUrl: 'https://account.qianwenai.com/sso/x', ExpiresIn: 300, Interval: 5 } })
      if (url.pathname === '/cli/device/token') return jsonResponse({ Data: { Status: 'access_denied' } })
      throw new Error('unexpected')
    })
    await beginQianwenLogin(store, { fetchFn, pollIntervalMs: 1 })
    await vi.waitFor(() => expect(getQianwenLoginState().status).toBe('error'))
    await expect(store.read()).resolves.toBeNull()
  })
})
