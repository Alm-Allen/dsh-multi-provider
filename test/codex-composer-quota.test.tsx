// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { CodexComposerQuota, formatCodexQuotaPercent, selectCodexComposerQuotaFacts } from '../src/client/CodexComposerQuota.tsx'
import { installStyles } from '../src/client/styles.ts'
import { zh } from '../src/client/locales.ts'
import type { QuotaStatusDto } from '../src/shared/contracts.ts'

const tooltipMock = vi.hoisted(() => ({ labels: [] as string[] }))

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string; children: unknown }) => {
    tooltipMock.labels.push(label)
    return children
  },
}))

function window(usedPercent: number, windowDurationMins: number) {
  return { usedPercent, windowDurationMins, resetsAt: null }
}

function quota(overrides: Partial<QuotaStatusDto> = {}): QuotaStatusDto {
  return {
    state: 'ready',
    buckets: [{ id: 'codex', name: 'Codex', planType: 'plus', primary: null, secondary: null, windows: [window(36, 300), window(12, 10_080)] }],
    credits: null,
    individualLimit: null,
    spendControlReached: null,
    resetCredits: null,
    fetchedAt: Date.parse('2030-06-15T00:00:00Z'),
    stale: false,
    ...overrides,
  }
}

function directoryFor(provider: string | null = 'codex-chatgpt', routable = true, model = 'gpt-5.6-sol') {
  let state: ModelDirectoryState = {
    current: provider === null ? null : { provider, model } as never,
    routable, groups: [], failures: [], status: 'ready', pending: null, error: null,
  }
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next: Partial<ModelDirectoryState>) => {
      state = { ...state, ...next }
      for (const listener of [...listeners]) listener()
    },
  }
}

function descriptionOf(badge: HTMLElement): string {
  const id = badge.getAttribute('aria-describedby')
  return id === null ? '' : document.getElementById(id)?.textContent ?? ''
}

const t = ((key: keyof typeof zh) => zh[key]) as never

describe('Codex composer quota facts', () => {
  it('shows the 5-hour remaining percent and puts the weekly percent in the tooltip', () => {
    const facts = selectCodexComposerQuotaFacts(quota(), 'gpt-5.6-sol')!
    expect(facts.text).toBe('64%')
    expect(facts.remainingPercent).toBe(64)
    expect(facts.weeklyRemainingPercent).toBe(88)
    expect(facts.tooltip).toContain('5 小时剩余 64%')
    expect(facts.tooltip).toContain('每周剩余 88%')
    expect(facts.tooltip).toContain('点击刷新')
  })

  it('always uses the shortest window for the number, even when the weekly window is listed first', () => {
    const value = quota({ buckets: [{ id: 'codex', name: 'Codex', planType: 'plus', primary: null, secondary: null, windows: [window(12, 10_080), window(36, 300)] }] })
    const facts = selectCodexComposerQuotaFacts(value, 'gpt-5.6-sol')!
    expect(facts.text).toBe('64%')
    expect(facts.weeklyRemainingPercent).toBe(88)
  })

  it('rounds remaining percent to a whole number with a percent unit', () => {
    expect(formatCodexQuotaPercent(91.96)).toBe('92%')
    expect(formatCodexQuotaPercent(0)).toBe('0%')
    expect(formatCodexQuotaPercent(100)).toBe('100%')
  })

  it('omits the weekly sentence when only the shortest window exists', () => {
    const value = quota({ buckets: [{ id: 'codex', name: 'Codex', planType: 'plus', primary: null, secondary: null, windows: [window(36, 300)] }] })
    const facts = selectCodexComposerQuotaFacts(value, 'gpt-5.6-sol')!
    expect(facts.weeklyRemainingPercent).toBeNull()
    expect(facts.tooltip).toBe('[ChatGPT 订阅] 5 小时剩余 64% · 点击刷新')
  })

  it('returns no facts for a missing or empty quota', () => {
    expect(selectCodexComposerQuotaFacts(undefined, 'gpt-5.6-sol')).toBeNull()
    expect(selectCodexComposerQuotaFacts(quota({ buckets: [] }), 'gpt-5.6-sol')).toBeNull()
  })
})

describe('CodexComposerQuota', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    tooltipMock.labels.length = 0
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    installStyles()
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    globalThis.fetch = originalFetch
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function mount(provider: string | null = 'codex-chatgpt', routable = true, directory = directoryFor(provider, routable)) {
    const loadModelDirectory = vi.fn()
    await act(async () => {
      root.render(createElement(CodexComposerQuota, {
        directory: directory as never,
        loadModelDirectory,
        t,
      } as never))
    })
    return { loadModelDirectory, directory }
  }

  function statusResponse(value: QuotaStatusDto, extra: Record<string, unknown> = {}) {
    return Response.json({ ok: true, value: { authenticated: true, quota: value, quotaRefreshing: false, ...extra } })
  }

  it('is absent, silent and never fetches while another provider is selected', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    const { loadModelDirectory } = await mount('deepseek-account')
    expect(container.querySelector('.dsh-codex-composer-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(loadModelDirectory).toHaveBeenCalledTimes(1)
  })

  it('also hides a saved ChatGPT subscription selection that is no longer routable', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    await mount('codex-chatgpt', false)
    expect(container.querySelector('.dsh-codex-composer-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows only the 5-hour percent number and exposes the weekly percent in the Tooltip', async () => {
    globalThis.fetch = vi.fn(async () => statusResponse(quota())) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-codex-composer-quota-value')?.textContent).toBe('64%'))
    const badge = container.querySelector<HTMLButtonElement>('.dsh-codex-composer-quota')!
    expect(badge.tagName).toBe('BUTTON')
    expect(badge.type).toBe('button')
    expect(badge.textContent).toBe('64%')
    expect(badge.getAttribute('aria-label')).toBe('ChatGPT 订阅 5 小时额度 64%')
    expect(badge.getAttribute('title')).toBeNull()
    expect(tooltipMock.labels.some(label => label.includes('每周剩余 88%'))).toBe(true)
    expect(tooltipMock.labels.some(label => label.includes('5 小时剩余 64%'))).toBe(true)
    expect(descriptionOf(badge)).toContain('每周剩余 88%')
    expect(badge.querySelector('svg[data-icon="lucide-coins"]')?.getAttribute('aria-hidden')).toBe('true')
    const spacer = container.querySelector<HTMLElement>('.dsh-codex-composer-quota-spacer')!
    expect(spacer.getAttribute('aria-hidden')).toBe('true')
    expect(spacer.textContent).toBe(badge.textContent)
  })

  it('refreshes with POST /quota/refresh on click and never prints the weekly number in the main line', async () => {
    let current = quota()
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + String(input))
      if (init?.method === 'POST') {
        current = quota({ buckets: [{ id: 'codex', name: 'Codex', planType: 'plus', primary: null, secondary: null, windows: [window(30, 300), window(20, 10_080)] }] })
        return Response.json({ ok: true, value: current })
      }
      return statusResponse(current)
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-codex-composer-quota-value')?.textContent).toBe('64%'))
    const badge = container.querySelector<HTMLButtonElement>('.dsh-codex-composer-quota')!
    expect(badge.textContent).not.toContain('88%')
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dsh-codex-composer-quota-value')?.textContent).toBe('70%'))
    expect(calls).toEqual(['GET /api/dsh-multi-provider/status', 'POST /api/dsh-multi-provider/quota/refresh'])
    expect(badge.textContent).not.toContain('80%')
  })

  it('polls /status every visible sixty seconds and stops when the ChatGPT subscription is no longer selected', async () => {
    vi.useFakeTimers()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return statusResponse(quota())
    }) as typeof fetch
    const { directory } = await mount()
    expect(calls).toEqual(['/api/dsh-multi-provider/status'])
    await act(async () => { await vi.advanceTimersByTimeAsync(59_999) })
    expect(calls).toHaveLength(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(calls).toHaveLength(2)
    visibility.mockReturnValue('hidden')
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(calls).toHaveLength(2)
    visibility.mockReturnValue('visible')
    await act(async () => { directory.set({ current: { provider: 'other', model: 'x' } as never }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(calls).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('follows a quotaRefreshing answer after 1.5 seconds and stops after three attempts', async () => {
    vi.useFakeTimers()
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls += 1
      return statusResponse(quota(), { quotaRefreshing: true })
    }) as typeof fetch
    await mount()
    expect(calls).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_499) })
    expect(calls).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(calls).toBe(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500) })
    expect(calls).toBe(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500) })
    expect(calls).toBe(4)
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500) })
    expect(calls).toBe(4)
  })
})
