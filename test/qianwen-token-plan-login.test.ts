import { afterEach, describe, expect, it, vi } from 'vitest'
import { beginQianwenLogin, getQianwenLoginState, isQianwenAlreadyAuthenticated, parseQianwenLoginInit, resetQianwenLoginState } from '../src/host/qianwen-token-plan/login.ts'

const initOutput = JSON.stringify({ events: [{ event: 'device_code', verification_url: 'https://account.qianwenai.com/sso/OIDCAuth?auth_token=test', expires_in: 300 }] })

afterEach(() => resetQianwenLoginState())

describe('Qwen official CLI device login', () => {
  it('parses only the device-code verification URL from CLI JSON', () => {
    expect(parseQianwenLoginInit(initOutput)).toBe('https://account.qianwenai.com/sso/OIDCAuth?auth_token=test')
    expect(parseQianwenLoginInit('{"events":[]}')).toBeNull()
    expect(parseQianwenLoginInit('http://example.test')).toBeNull()
  })

  it('starts --init-only once, exposes the login URL, then completes through the official CLI', async () => {
    let finishComplete!: (value: { stdout: string }) => void
    const completion = new Promise<{ stdout: string }>(resolve => { finishComplete = resolve })
    const runner = vi.fn(async (args: readonly string[], options?: { timeoutMs?: number }) => {
      if (args.includes('--init-only')) return { stdout: initOutput }
      expect(args).toEqual(['auth', 'login', '--complete', '--format', 'json'])
      expect(options?.timeoutMs).toBe(310_000)
      return completion
    })
    const started = await beginQianwenLogin(runner)
    expect(started.status).toBe('pending')
    expect(started.authUrl).toContain('account.qianwenai.com')
    expect(runner).toHaveBeenCalledTimes(2)
    finishComplete({ stdout: '{}' })
    await vi.waitFor(() => expect(getQianwenLoginState().status).toBe('complete'))
    expect(getQianwenLoginState().completedAt).toBeTypeOf('number')
  })

  it('reports a start failure without exposing CLI output', async () => {
    const runner = vi.fn(async () => { throw new Error('spawn qianwen ENOENT secret-stderr') })
    const result = await beginQianwenLogin(runner)
    expect(result.status).toBe('error')
    expect(result.error).toBeDefined()
    expect(result.error).not.toContain('secret-stderr')
  })

  it('recognizes already_authenticated instead of calling it a start failure', async () => {
    const already = JSON.stringify({ events: [{ event: 'already_authenticated', authenticated: true, source: 'encrypted_file' }] })
    expect(isQianwenAlreadyAuthenticated(already)).toBe(true)
    expect(isQianwenAlreadyAuthenticated(initOutput)).toBe(false)
    const runner = vi.fn(async () => ({ stdout: already }))
    const result = await beginQianwenLogin(runner)
    expect(result).toMatchObject({ status: 'already' })
    expect(result.error).toBeUndefined()
    expect(runner).toHaveBeenCalledTimes(1)
  })

  it('explicitly logs out the old CLI session before starting a replacement device flow', async () => {
    const already = JSON.stringify({ events: [{ event: 'already_authenticated', authenticated: true }] })
    const calls: (readonly string[])[] = []
    let initCalls = 0
    const runner = vi.fn(async (args: readonly string[]) => {
      calls.push(args)
      if (args.includes('--complete')) return { stdout: '{}' }
      if (args.includes('--init-only')) return { stdout: initCalls++ === 0 ? already : initOutput }
      return { stdout: '{}' }
    })
    const result = await beginQianwenLogin(runner, { relogin: true })
    expect(result.status).toBe('pending')
    expect(result.authUrl).toContain('account.qianwenai.com')
    expect(calls.slice(0, 3)).toEqual([
      ['auth', 'login', '--init-only', '--format', 'json'],
      ['auth', 'logout', '--format', 'json'],
      ['auth', 'login', '--init-only', '--format', 'json'],
    ])
  })
})
