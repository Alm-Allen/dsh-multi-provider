// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { WorkBuddyComposerQuota, formatWorkBuddyCreditBalance, selectWorkBuddyBalanceFacts } from '../src/client/workbuddy/WorkBuddyComposerQuota.tsx'
import { notifyWorkBuddyAccountChanged } from '../src/client/workbuddy/account-change.ts'
import { installWorkBuddyStyles } from '../src/client/workbuddy/styles.ts'
import { zh } from '../src/client/workbuddy/locales.ts'
import type { WorkBuddyAccountQuota, WorkBuddyWebStatus } from '../src/shared/workbuddy-contracts.ts'

const tooltipMock = vi.hoisted(() => ({ labels: [] as string[] }))

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string; children: unknown }) => {
    tooltipMock.labels.push(label)
    return children
  },
}))

function quota(overrides: Partial<WorkBuddyAccountQuota> = {}): WorkBuddyAccountQuota {
  return {
    account: { id: 'cn:u1', nickname: '小明', uid: 'u1' },
    packageName: 'Free Plan',
    totalCredits: 1000,
    remainingCredits: 400,
    cycleUsedCredits: 200,
    cycleCredits: 500,
    cycleStartsAt: null,
    cycleEndsAt: null,
    meters: [],
    fetchedAt: Date.parse('2030-06-15T00:00:00Z'),
    sources: [],
    ...overrides,
  } as unknown as WorkBuddyAccountQuota
}

function statusOf(quotaValue: WorkBuddyAccountQuota | null | undefined, authenticated = true): WorkBuddyWebStatus {
  return { authenticated, quota: quotaValue ?? null } as unknown as WorkBuddyWebStatus
}

function quotaWithCycleRemaining(remainingCredits: number, overrides: Partial<WorkBuddyAccountQuota> = {}): WorkBuddyAccountQuota {
  return quota({ cycleCredits: 10000 + remainingCredits, cycleUsedCredits: 10000, ...overrides })
}

function directoryFor(provider: string | null, routable = true) {
  let state: ModelDirectoryState = {
    current: provider === null ? null : { provider, model: 'workbuddy-model' } as never,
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

describe('WorkBuddy composer balance facts', () => {
  it('shows the current cycle’s remaining credits rather than the account total, rounded to two decimals and named in the tooltip', () => {
    const facts = selectWorkBuddyBalanceFacts(statusOf(quotaWithCycleRemaining(4321, { remainingCredits: 9999 })))!
    expect(facts.text).toBe('4321.00')
    expect(facts.account).toBe('小明')
    expect(facts.text).not.toMatch(/[$¥￥€£]/)
    expect(facts.tooltip).toContain('[WorkBuddy] ' + zh.composerBalanceLabel + ' 4321.00')
    expect(facts.tooltip).toContain('账号：小明')
    expect(facts.tooltip).toContain('读取于 ')
    expect(facts.tooltip).toContain('点击刷新')
  })

  it('formats zero, decimals and excess digits to exactly two places', () => {
    expect(formatWorkBuddyCreditBalance(0)).toBe('0.00')
    expect(formatWorkBuddyCreditBalance(12.5)).toBe('12.50')
    expect(formatWorkBuddyCreditBalance(1774.44000014)).toBe('1774.44')
    expect(formatWorkBuddyCreditBalance(1.005)).toBe('1.01')
    expect(formatWorkBuddyCreditBalance(1.999)).toBe('2.00')
    expect(formatWorkBuddyCreditBalance(null)).toBeNull()
    expect(selectWorkBuddyBalanceFacts(statusOf(quotaWithCycleRemaining(0)))?.text).toBe('0.00')
    expect(selectWorkBuddyBalanceFacts(statusOf(quota({ cycleCredits: 500, cycleUsedCredits: 600 })))?.text).toBe('0.00')
  })

  it('uses the account id when the snapshot has no nickname', () => {
    const noNickname = quota({ account: { id: 'cn:u2', nickname: null } as never })
    expect(selectWorkBuddyBalanceFacts(statusOf(noNickname))?.tooltip).toContain('账号：cn:u2')
  })

  it('does not fall back to the account total or invent a balance from a percentage or an empty snapshot', () => {
    expect(selectWorkBuddyBalanceFacts(statusOf(quota({ cycleCredits: null, cycleUsedCredits: null, remainingCredits: 999 })))).toBeNull()
    expect(selectWorkBuddyBalanceFacts(statusOf(quota({ cycleCredits: null, cycleUsedCredits: null, meters: [{ id: 'cycle', label: 'Billing cycle', usedFraction: 0.4, remainingFraction: 0.6, used: null, limit: null, resetsAt: null, description: null }] })))).toBeNull()
    expect(selectWorkBuddyBalanceFacts(statusOf(quota({ cycleCredits: 0, cycleUsedCredits: 0 })))).toBeNull()
    expect(selectWorkBuddyBalanceFacts(statusOf(null))).toBeNull()
    expect(selectWorkBuddyBalanceFacts(statusOf(quota(), false))).toBeNull()
    expect(selectWorkBuddyBalanceFacts(null)).toBeNull()
  })
})

describe('WorkBuddyComposerQuota', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    tooltipMock.labels.length = 0
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    installWorkBuddyStyles()
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    globalThis.fetch = originalFetch
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function mount(provider: string | null = 'workbuddy-subscription', routable = true, directory = directoryFor(provider, routable)) {
    const loadModelDirectory = vi.fn()
    await act(async () => {
      root.render(createElement(WorkBuddyComposerQuota, {
        directory: directory as never,
        loadModelDirectory,
        t,
      } as never))
    })
    return { loadModelDirectory, directory }
  }

  it('is absent, silent and never fetches while another provider is selected', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    const { loadModelDirectory } = await mount('deepseek-account')
    expect(container.querySelector('.dsh-wb-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(loadModelDirectory).toHaveBeenCalledTimes(1)
  })

  it('also hides a saved WorkBuddy selection that is no longer routable', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    await mount('workbuddy-subscription', false)
    expect(container.querySelector('.dsh-wb-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the two-decimal cycle balance with an accessible description and an equal-size spacer', async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(4321)) })) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('4321.00'))
    const badge = container.querySelector<HTMLButtonElement>('.dsh-wb-quota')!
    expect(badge.tagName).toBe('BUTTON')
    expect(badge.type).toBe('button')
    expect(badge.getAttribute('aria-label')).toBe(zh.composerBalanceLabel + ' 4321.00')
    expect(badge.querySelector('.dsh-wb-quota-caption')).toBeNull()
    expect(badge.getAttribute('title')).toBeNull()
    expect(tooltipMock.labels.some(label => label.includes('账号：小明'))).toBe(true)
    expect(tooltipMock.labels.some(label => label.includes(zh.composerBalanceLabel + ' 4321.00'))).toBe(true)
    expect(descriptionOf(badge)).toContain('读取于 ')
    expect(badge.textContent).not.toMatch(/[$¥￥€£]/)
    expect(badge.querySelector('svg[data-icon="lucide-coins"]')?.getAttribute('aria-hidden')).toBe('true')
    const spacer = container.querySelector<HTMLElement>('.dsh-wb-quota-spacer')!
    expect(spacer.getAttribute('aria-hidden')).toBe('true')
    expect(spacer.textContent).toBe(badge.textContent)
    expect(container.querySelectorAll('.dsh-wb-quota-digit').length).toBeGreaterThan(0)
  })

  it('refreshes with POST /quota on click, never showing a currency symbol', async () => {
    let remaining = 4321
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + String(input))
      if (init?.method === 'POST') remaining = 9876
      return Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(remaining)) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('4321.00'))
    const badge = container.querySelector<HTMLButtonElement>('.dsh-wb-quota')!
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('9876.00'))
    expect(calls).toEqual(['GET /workbuddy/api/status', 'POST /workbuddy/api/quota'])
    expect(container.querySelector('.dsh-wb-quota')?.textContent).not.toMatch(/[$¥￥€£]/)
  })

  it('polls /status every visible sixty seconds and stops when WorkBuddy is no longer selected', async () => {
    vi.useFakeTimers()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return Response.json({ ok: true, value: statusOf(quota()) })
    }) as typeof fetch
    const { directory } = await mount()
    expect(calls).toEqual(['/workbuddy/api/status'])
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
      return Response.json({ ok: true, value: { ...statusOf(quota()), quotaRefreshing: true } })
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

  it('lets a manual refresh supersede a pending ordinary read without accepting its late result', async () => {
    let release: ((response: Response) => void) | undefined
    const delayed = new Promise<Response>(resolve => { release = resolve })
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(777)) })
      return delayed
    }) as typeof fetch
    await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dsh-wb-quota')!
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('777.00'))
    await act(async () => { release?.(Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(111)) })) })
    expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('777.00')
  })

  it('invalidates the old balance and re-reads when the WorkBuddy account switches', async () => {
    let remaining = 4321
    const fetchMock = vi.fn(async () => Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(remaining)) })) as typeof fetch
    globalThis.fetch = fetchMock
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('4321.00'))
    remaining = 9876
    await act(async () => { notifyWorkBuddyAccountChanged() })
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('9876.00'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('turns a failed first read into a retryable dash and recovers on click', async () => {
    let attempts = 0
    globalThis.fetch = vi.fn(async () => {
      attempts += 1
      if (attempts === 1) throw new Error('network down')
      return Response.json({ ok: true, value: statusOf(quotaWithCycleRemaining(321)) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('—'))
    const badge = container.querySelector<HTMLButtonElement>('.dsh-wb-quota')!
    expect(descriptionOf(badge)).toContain('network down')
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dsh-wb-quota-value')?.textContent).toBe('321.00'))
  })
})
