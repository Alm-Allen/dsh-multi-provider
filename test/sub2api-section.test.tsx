// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Sub2ApiSection } from '../src/client/sub2api/Sub2ApiSection.tsx'
import type { Sub2ApiStatusDto } from '../src/shared/sub2api-contracts.ts'

const BASE_URL = 'https://sub2api.example.com'

function webStatus(overrides: Partial<Sub2ApiStatusDto> = {}): Sub2ApiStatusDto {
  return {
    providerId: 'sub2api',
    enabled: true,
    authenticated: true,
    storagePath: 'DPAPI: sub2api-pool.json',
    accounts: [{ id: 'acc_1', alias: '主力账号', isPrimary: true, baseUrl: BASE_URL, protocol: 'auto' }],
    activeAccountId: 'acc_1',
    rotationStrategy: 'sticky',
    models: [{
      id: 'claude-sonnet-5', name: 'Claude Sonnet 5', protocol: 'messages', hint: '200K · text+image · anthropic', enabled: true,
      contextWindow: 200_000, defaultContextWindow: 200_000, maxOutputTokens: 32_000, supportsImages: true, reasoningEfforts: [], defaultReasoningEffort: null, vendor: 'anthropic',
    }],
    contextWindowOverrides: {},
    defaultReasoningEffort: null,
    catalog: { state: 'ready', fetchedAt: 1_700_000_000_000, error: null, count: 1 },
    cacheStats: { requests: 2, inputTokens: 80, cacheReadTokens: 20, cacheWriteTokens: 5, outputTokens: 12, lastAt: 1_700_000_000_000 },
    serving: true,
    conflict: null,
    ...overrides,
  }
}

function response(value: unknown): Response {
  return new Response(JSON.stringify({ ok: true, value }), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('Sub2ApiSection', () => {
  let root: Root
  let container: HTMLDivElement
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const status = webStatus()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/sub2api/api/')) return response(status)
      return response({})
    }))
  })
  afterEach(async () => {
    await act(async () => { root.unmount() })
    container.remove()
    vi.unstubAllGlobals()
  })

  it('renders the shared account shell, deployment URL and cache split without a quota bar', async () => {
    await act(async () => { root.render(<Sub2ApiSection />); await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(container.querySelector('.dsha-account-card')).not.toBeNull()
    expect(container.textContent).toContain('主力账号')
    expect(container.textContent).toContain('https://sub2api.example.com')
    expect(container.textContent).toContain('Claude Sonnet 5')
    expect(container.textContent).toContain('自动识别')
    expect(container.textContent).toContain('19%')
    expect(container.textContent).toContain('缓存读取')
    expect(container.textContent).toContain('缓存写入')
    expect(container.querySelector('.dsha-account-quota')).toBeNull()
    expect(container.textContent).not.toContain('sk_test')
  })

  it('opens the Base URL and password fields from the single heading action', async () => {
    await act(async () => { root.render(<Sub2ApiSection />); await new Promise(resolve => setTimeout(resolve, 0)) })
    const add = [...container.querySelectorAll('button')].find(button => button.textContent === '添加账号')
    expect(add).toBeDefined()
    await act(async () => { add!.click() })
    expect(container.querySelector('#dshs2-base-url')).not.toBeNull()
    expect(container.querySelector<HTMLSelectElement>('#dshs2-protocol')?.value).toBe('auto')
    expect(container.querySelector<HTMLSelectElement>('#dshs2-protocol')?.options).toHaveLength(5)
    const key = container.querySelector<HTMLInputElement>('#dshs2-api-key')
    expect(key?.type).toBe('password')
    expect(key?.value).toBe('')
  })
})
