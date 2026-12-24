// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KimiCodeCacheSettingsDto, KimiCodeWebStatus } from '../src/shared/kimi-code-contracts.ts'
import { KimiCodeSection } from '../src/client/kimi-code/KimiCodeSection.tsx'
import { zh } from '../src/client/kimi-code/locales.ts'

const cacheSettings: KimiCodeCacheSettingsDto = {
  cacheAffinity: true,
  kimiSpeedAffinity: true,
  cacheWaitWarmup: true,
  idleCacheWarmup: false,
  idleCacheWarmupMaxCount: 1,
  idleCacheWarmupMaxMinutes: 60,
  idleCacheWarmupMinTokens: 16384,
}

function status(overrides: Partial<KimiCodeWebStatus> = {}): KimiCodeWebStatus {
  return {
    enabled: true,
    authenticated: true,
    hasCredentials: true,
    storagePath: '/tmp/kimi.json',
    region: 'mainland-cn',
    oauthHost: 'https://auth.kimi.com',
    codingBaseUrl: 'https://api.kimi.com/coding',
    account: null,
    quota: null,
    lastFetchedAt: null,
    credentialsRejected: false,
    cache: null,
    preserveThinking: false,
    models: [],
    contextWindowOverrides: {},
    defaultReasoningEffort: null,
    loginRegion: 'mainland-cn',
    serving: true,
    conflict: null,
    cacheSettings,
    ...overrides,
  }
}

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeEach(() => { vi.stubGlobal('open', vi.fn()) })
afterEach(async () => {
  if (root !== null) await act(async () => root!.unmount())
  root = null
  container?.remove()
  container = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function mountWith(payload: KimiCodeWebStatus, posts: Array<Record<string, unknown>>, onPatch?: (patch: Record<string, unknown>) => void): Promise<HTMLDivElement> {
  let current = payload
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/settings') && init?.method === 'POST') {
      const patch = JSON.parse(String(init.body)) as Record<string, unknown>
      posts.push(patch)
      onPatch?.(patch)
      current = { ...current, cacheSettings: { ...(current.cacheSettings ?? cacheSettings), ...patch } }
    }
    return Response.json({ ok: true, value: current })
  }) as unknown as typeof fetch
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(createElement(KimiCodeSection, {})))
  return container
}

describe('Kimi Code cache settings controls', () => {
  it('renders the cache switches from host status and only shows idle limits when idle warmup is on', async () => {
    const node = await mountWith(status(), [])
    const switchFor = (label: string) => node.querySelector<HTMLInputElement>(`input[role="switch"][aria-label="${label}"]`)
    expect(switchFor(zh.cacheAffinitySettingName)?.checked).toBe(true)
    expect(switchFor(zh.kimiSpeedAffinitySettingName)?.checked).toBe(true)
    expect(switchFor(zh.cacheWaitWarmupSettingName)?.checked).toBe(true)
    expect(switchFor(zh.idleCacheWarmupSettingName)?.checked).toBe(false)
    expect(node.querySelector(`select[aria-label="${zh.idleWarmupMaxCountLabel}"]`)).toBeNull()
  })

  it('posts a toggle patch and reveals the idle limits after enabling idle warmup', async () => {
    const posts: Array<Record<string, unknown>> = []
    const node = await mountWith(status(), posts)
    const idle = node.querySelector<HTMLInputElement>(`input[role="switch"][aria-label="${zh.idleCacheWarmupSettingName}"]`)!
    await act(async () => { idle.click() })
    expect(posts).toEqual([{ idleCacheWarmup: true }])
    const count = node.querySelector<HTMLSelectElement>(`select[aria-label="${zh.idleWarmupMaxCountLabel}"]`)
    expect(count?.value).toBe('1')
    expect(count?.options).toHaveLength(6)
    await act(async () => {
      count!.value = '3'
      count!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(posts.at(-1)).toEqual({ idleCacheWarmupMaxCount: 3 })
  })
})
