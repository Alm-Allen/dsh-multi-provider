// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodexSubscriptionSection } from '../src/client/CodexSubscriptionSection.tsx'
import { LineProxySection } from '../src/client/common/LineProxySection.tsx'
import { zh } from '../src/client/locales.ts'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

const t = ((key: keyof typeof zh) => zh[key]) as never

async function mountSection(status: Record<string, unknown> = {}): Promise<{ container: HTMLElement; teardown: () => Promise<void> }> {
  const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT
  const originalFetch = globalThis.fetch
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: {
    authenticated: false,
    account: null,
    storage: { kind: 'memory', encrypted: false, available: true },
    login: { active: false, loginId: null, expiresAt: null },
    quota: { state: 'signed-out', buckets: [], credits: null, individualLimit: null, spendControlReached: null, resetCredits: null, fetchedAt: null, stale: false },
    preferences: {
      fastMode: false,
      outputVerbosity: null,
      reasoningSummary: null,
      visibleModelIds: ['gpt-5.6-sol'],
      contextWindowOverrides: {},
      proxyMode: 'auto',
      customProxyUrl: null,
      noProxy: null,
      lineProxies: {},
      writable: true,
    },
    ...status,
  } })) as typeof fetch
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => root.render(createElement(CodexSubscriptionSection, { t } as never)))
  return {
    container,
    teardown: async () => {
      await act(async () => root.unmount())
      container.remove()
      globalThis.fetch = originalFetch
      globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
    },
  }
}

describe('removed web provider controls', () => {
  it('does not render a search-provider selector or fetch diagnostics in the settings tab', async () => {
    const harness = await mountSection({
      switcher: { state: 'applied', configuredSearchProvider: 'web-search-free', configuredFetchProvider: 'web-search-free' },
      fetchConfiguration: { fetchMaxBodyChars: 100_000, fetchMaxResponseBytes: 2_097_152 },
    })
    try {
      const { container } = harness
      expect(container.querySelector('.dsh-codex-segments')).toBeNull()
      expect(container.querySelector('[data-fetch-status]')).toBeNull()
      expect(container.textContent).not.toContain('搜索来源')
      expect(container.textContent).not.toContain('抓取来源')
      expect(container.textContent).toContain(zh.outputVerbosity)
    } finally {
      await harness.teardown()
    }
  })
})

describe('per-line proxy card', () => {
  it('renders the three modes and saves only the line it belongs to', async () => {
    const snapshot = {
      lineProxies: { 'codex-chatgpt': { mode: 'direct' as const, customProxyUrl: null } },
      noProxy: 'corp.example',
      detectedProxy: 'http://127.0.0.1:7890',
      activeProxies: { 'codex-chatgpt': null },
    }
    const saved: unknown[] = []
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => {
      root.render(createElement(LineProxySection, {
        line: 'codex-chatgpt',
        snapshot: snapshot as never,
        onSave: async (patch: unknown) => { saved.push(patch) },
      } as never))
    })
    const select = host.querySelector('select[aria-label="' + zh.proxyMode + '"]') as HTMLSelectElement
    expect(select.value).toBe('direct')
    // The bypass list is the shared one, shown on this card too.
    expect((host.querySelector('#codex-chatgpt-no-proxy') as HTMLInputElement).value).toBe('corp.example')
    expect(host.textContent).toContain(zh.proxyDirectActive)

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!
      setter.call(select, 'auto')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(saved).toEqual([{ lineProxies: { 'codex-chatgpt': { mode: 'auto', customProxyUrl: null } } }])
    await act(async () => root.unmount())
    host.remove()
  })

  it('saves the shared bypass list from any line card', async () => {
    const saved: unknown[] = []
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => {
      root.render(createElement(LineProxySection, {
        line: 'kimi-code',
        snapshot: { lineProxies: {}, noProxy: null, detectedProxy: null, activeProxies: { 'kimi-code': 'http://127.0.0.1:7890' } } as never,
        onSave: async (patch: unknown) => { saved.push(patch) },
      } as never))
    })
    const input = host.querySelector('#kimi-code-no-proxy') as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, ' copilot.tencent.com ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const save = host.querySelector('[aria-label="' + zh.saveNoProxy + '"]') as HTMLButtonElement
    await act(async () => { save.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(saved).toEqual([{ noProxy: 'copilot.tencent.com' }])
    await act(async () => root.unmount())
    host.remove()
  })
})

describe('proxy bypass card', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers the bypass list in the proxy section and saves the typed list', async () => {
    const harness = await mountSection()
    try {
      const { container } = harness
      const input = container.querySelector('#codex-chatgpt-no-proxy') as HTMLInputElement | null
      expect(input).not.toBeNull()
      expect(input!.getAttribute('aria-label')).toBe(zh.noProxy)
      expect(input!.getAttribute('placeholder')).toBe(zh.noProxyPlaceholder)
      expect(container.textContent).toContain(zh.noProxyHint)

      const calls: Array<{ url: string; body: unknown }> = []
      const answering = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) })
        return Response.json({ ok: true, value: {
          fastMode: false, outputVerbosity: null, reasoningSummary: null,
          visibleModelIds: ['gpt-5.6-sol'], contextWindowOverrides: {},
          proxyMode: 'auto', customProxyUrl: null, noProxy: 'copilot.tencent.com', lineProxies: {}, writable: true,
        } })
      })
      vi.stubGlobal('fetch', answering)
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, ' copilot.tencent.com ')
        input!.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const save = container.querySelector('[aria-label="' + zh.saveNoProxy + '"]') as HTMLButtonElement | null
      expect(save).not.toBeNull()
      await act(async () => {
        save!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      const posted = calls.find((call) => call.url.endsWith('/preferences/update'))
      expect(posted?.body).toEqual({ noProxy: 'copilot.tencent.com' })
      const field = container.querySelector('#codex-chatgpt-no-proxy') as HTMLInputElement
      expect(field.value).toBe('copilot.tencent.com')
    } finally {
      await harness.teardown()
    }
  })
})
