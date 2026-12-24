// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { RelayOneComposerQuota, relayOneQuotaLevel, selectRelayOneBadgeFacts } from '../src/client/relayone/RelayOneComposerQuota.tsx'
import { installRelayOneStyles, STYLE_ID } from '../src/client/relayone/styles.ts'
import { zh } from '../src/client/relayone/locales.ts'
import type { RelayOneQuotaDto, RelayOneStatusDto } from '../src/shared/relayone-contracts.ts'

const tooltipMock = vi.hoisted(() => ({ labels: [] as string[] }))

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string; children: unknown }) => {
    tooltipMock.labels.push(label)
    return children
  },
}))

function quota(overrides: Partial<RelayOneQuotaDto> = {}): RelayOneQuotaDto {
  return {
    state: 'ready', totalGranted: 1_000_000, totalUsed: 250_000, totalAvailable: 750_000,
    remainingPercent: 75, quotaPerUnit: 500_000, expiresAt: null, fetchedAt: Date.now(), error: null,
    ...overrides,
  }
}

function statusOf(quotaValue: RelayOneQuotaDto | undefined, authenticated = true): RelayOneStatusDto {
  return { authenticated, ...(quotaValue === undefined ? {} : { quota: quotaValue }) } as unknown as RelayOneStatusDto
}

function directoryFor(provider: string | null, routable = true) {
  let state: ModelDirectoryState = {
    current: provider === null ? null : { provider, model: 'gpt-6-astra' } as never,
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

describe('RelayOne composer quota facts', () => {
  it('shows the remaining amount in dollars and lists granted, used and available in its tooltip', () => {
    const facts = selectRelayOneBadgeFacts(statusOf(quota()))!
    expect(facts.text).toBe('$1.500')
    expect(facts.level).toBe('normal')
    expect(facts.tooltip).toContain('[MOSSBRIDGE]')
    expect(facts.tooltip).toContain('剩余 $1.500')
    expect(facts.tooltip).toContain('已用 $0.500')
    expect(facts.tooltip).toContain('授予 $2.000')
    expect(facts.tooltip).toContain('点击刷新')
  })

  it('falls back to the percentage when the gateway publishes no quota_per_unit', () => {
    expect(selectRelayOneBadgeFacts(statusOf(quota({ quotaPerUnit: null })))?.text).toBe('75%')
  })

  it('grades the remaining share with a text description, not colour alone', () => {
    expect(relayOneQuotaLevel(21)).toBe('normal')
    expect(relayOneQuotaLevel(20)).toBe('warning')
    expect(relayOneQuotaLevel(5)).toBe('danger')
    const warning = selectRelayOneBadgeFacts(statusOf(quota({ remainingPercent: 20 })))!
    const danger = selectRelayOneBadgeFacts(statusOf(quota({ remainingPercent: 5 })))!
    expect(warning.level).toBe('warning')
    expect(danger.level).toBe('danger')
    expect(warning.tooltip).toContain(zh.quotaLevelWarning)
    expect(danger.tooltip).toContain(zh.quotaLevelDanger)
  })

  it('shows infinity for an unlimited key and marks a stale snapshot in the tooltip', () => {
    const unlimited = selectRelayOneBadgeFacts(statusOf(quota({
      state: 'unlimited', totalAvailable: null, totalGranted: 0, totalUsed: 0, remainingPercent: null,
    })))!
    expect(unlimited).toMatchObject({ text: '∞', level: 'normal', stale: false })
    expect(unlimited.tooltip).toContain(zh.quotaUnlimited)
    const stale = selectRelayOneBadgeFacts(statusOf(quota({ state: 'stale', error: 'HTTP 500' })))!
    expect(stale.text).toBe('$1.500')
    expect(stale.stale).toBe(true)
    expect(stale.tooltip).toContain(zh.quotaStale)
  })

  it('returns null for signed-out, missing-quota and failed reads', () => {
    expect(selectRelayOneBadgeFacts(null)).toBeNull()
    expect(selectRelayOneBadgeFacts(statusOf(quota(), false))).toBeNull()
    expect(selectRelayOneBadgeFacts(statusOf(undefined))).toBeNull()
    expect(selectRelayOneBadgeFacts(statusOf(quota({ state: 'error', totalAvailable: null, remainingPercent: null, fetchedAt: null })))).toBeNull()
  })
})

describe('RelayOneComposerQuota', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    tooltipMock.labels.length = 0
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    globalThis.fetch = originalFetch
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function mount(provider: string | null = 'relayone', routable = true, directory = directoryFor(provider, routable)) {
    const loadModelDirectory = vi.fn()
    await act(async () => {
      root.render(createElement(RelayOneComposerQuota, {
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
    expect(container.querySelector('.dshro-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(loadModelDirectory).toHaveBeenCalledTimes(1)
  })

  it('also hides a saved relayone selection that is no longer routable', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    await mount('relayone', false)
    expect(container.querySelector('.dshro-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows a loading capsule immediately, then the fresh balance with accessible descriptions', async () => {
    let releaseRefresh: ((response: Response) => void) | undefined
    const pendingRefresh = new Promise<Response>(resolve => { releaseRefresh = resolve })
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push((init?.method ?? 'GET') + ' ' + url)
      if (url.endsWith('/relayone/api/status')) return Response.json({ ok: true, value: statusOf(quota({ state: 'idle', totalAvailable: null, totalGranted: null, totalUsed: null, remainingPercent: null, quotaPerUnit: null, fetchedAt: null })) })
      return pendingRefresh
    }) as typeof fetch

    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('…'))
    expect(container.querySelector('.dshro-quota')?.getAttribute('data-loading')).toBe('true')
    expect(container.querySelector('.dshro-quota')?.getAttribute('aria-busy')).toBe('true')
    expect(container.querySelector('.dshro-quota')?.textContent).toBe('…')
    expect(container.querySelector('.dshro-quota-dot, .dshro-quota-ring')).toBeNull()
    expect(calls).toEqual([
      'GET /relayone/api/status',
      'POST /relayone/api/quota/refresh',
    ])
    await act(async () => { releaseRefresh?.(Response.json({ ok: true, value: statusOf(quota()) })) })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(badge.tagName).toBe('BUTTON')
    expect(badge.type).toBe('button')
    expect(badge.getAttribute('aria-label')).toBe('余额 $1.500')
    expect(descriptionOf(badge)).toContain('剩余 $1.500')
    expect(descriptionOf(badge)).toContain('点击刷新')
    expect(badge.getAttribute('title')).toBeNull()
    expect(tooltipMock.labels.some(label => label.includes('已用 $0.500'))).toBe(true)
    expect(badge.textContent).toBe('$1.500')
    expect(badge.querySelector('.dshro-quota-dot, .dshro-quota-ring, .dshro-quota-label')).toBeNull()
    const icon = badge.querySelector<SVGSVGElement>('svg.dshro-quota-icon')
    expect(icon).not.toBeNull()
    expect(icon?.getAttribute('data-icon')).toBe('lucide-coins')
    expect(icon?.getAttribute('aria-hidden')).toBe('true')
    expect(badge.querySelector('.dshro-quota-refresh, .dshro-quota-dot, .dshro-quota-ring, .dshro-quota-label')).toBeNull()
    expect(badge.getAttribute('data-loading')).toBeNull()
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    badge.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
    expect(document.querySelector('.dshro-quota-sr')?.getAttribute('aria-live')).toBe('polite')
  })

  it('shows only the amount when the gateway reports no remaining percentage', async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(quota({ remainingPercent: null })) }))
    await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(badge.textContent).toBe('$1.500')
    expect(badge.getAttribute('aria-label')).toBe('余额 $1.500')
    expect([...badge.children].map(child => child.getAttribute('class'))).toEqual(['dshro-quota-icon', 'dshro-quota-value'])
  })

  it('keeps an aria-hidden equal-size spacer so the centred stats do not move', async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(quota()) }))
    await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    const spacer = container.querySelector<HTMLElement>('.dshro-quota-spacer')!
    expect(spacer.tagName).toBe('SPAN')
    expect(spacer.getAttribute('aria-hidden')).toBe('true')
    expect(spacer.textContent).toBe(badge.textContent)
    expect(spacer.querySelector('[data-icon="lucide-coins"]')).not.toBeNull()
    expect(spacer.querySelectorAll('.dshro-quota-digit')).toHaveLength(4)
  })

  it('余额刷新时只让变化位在共用行高的数字槽里跳动，支持进位和精度变化', async () => {
    let totalAvailable = 49_750_000
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(quota({ totalAvailable })) }))
    await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    const before = badge.querySelectorAll<HTMLElement>('.dshro-quota-digit')
    expect(badge.textContent).toBe('$99.500')
    expect([...before].map(digit => digit.style.animationDelay)).toEqual(['0ms', '70ms', '140ms', '210ms', '280ms'])
    expect(badge.querySelector('[data-previous]')).toBeNull()
    expect([...badge.querySelectorAll('.dshro-quota-reel-static')].map(part => part.textContent)).toEqual(['$', '.'])
    expect([...badge.querySelectorAll('.dshro-quota-digit-cell')].map(cell => cell.textContent).join('')).toBe('99500')
    expect(badge.querySelector('svg[data-icon="lucide-coins"]')).not.toBeNull()

    totalAvailable = 99_755_000
    await act(async () => badge.click())
    const after = badge.querySelectorAll<HTMLElement>('.dshro-quota-digit')
    expect(badge.textContent).toBe('$199.51')
    expect(badge.getAttribute('aria-label')).toBe('余额 $199.51')
    expect(after[1]).toBe(before[0])
    expect(after[2]).toBe(before[1])
    expect(after[3]).toBe(before[2])
    expect(badge.querySelectorAll('[data-previous]')).toHaveLength(1)
    expect(after[4]?.querySelector('[data-previous]')?.getAttribute('data-previous')).toBe('0')
    expect(after[4]?.querySelector('.dshro-quota-digit-was')).not.toBeNull()
    expect(after[4]?.querySelector('.dshro-quota-digit-cell')?.textContent).toBe('1')

    await act(async () => badge.click())
    const same = badge.querySelectorAll('.dshro-quota-digit')
    after.forEach((digit, index) => expect(same[index]).toBe(digit))
  })

  it('百分比只轮转数字，无限额度保持静态', async () => {
    let snapshot = quota({ quotaPerUnit: null })
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(snapshot) }))
    await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(badge.textContent).toBe('75%')
    expect(badge.querySelectorAll('.dshro-quota-digit')).toHaveLength(2)
    snapshot = quota({ state: 'unlimited', totalAvailable: null, remainingPercent: null })
    await act(async () => badge.click())
    expect(badge.textContent).toBe('∞')
    expect(badge.querySelector('.dshro-quota-reel')).toBeNull()
    expect(badge.querySelector('svg[data-icon="lucide-coins"]')).not.toBeNull()
  })

  it('polls only the quota every five visible seconds, independent of directory reloads', async () => {
    vi.useFakeTimers()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + String(input))
      return Response.json({ ok: true, value: statusOf(quota({ totalAvailable: init?.method === 'POST' ? 500_000 : 750_000 })) })
    })
    const { directory } = await mount()
    const check = 'GET /relayone/api/status'
    const refresh = 'POST /relayone/api/quota/refresh'
    expect(calls).toEqual([check])
    await act(async () => { await vi.advanceTimersByTimeAsync(4_999) })
    await act(async () => { directory.set({}) })
    expect(calls).toEqual([check, check])
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(calls).toEqual([check, check, refresh])
    expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.000')
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(calls).toEqual([check, check, refresh, refresh])
    visibility.mockReturnValue('hidden')
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(calls).toHaveLength(4)
    visibility.mockReturnValue('visible')
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(calls).toEqual([check, check, refresh, refresh, check])
    await act(async () => { directory.set({ current: null }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(calls).toHaveLength(5)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('lets a manual refresh supersede a pending cache check without accepting its late result', async () => {
    let release: ((response: Response) => void) | undefined
    const cached = new Promise<Response>(resolve => { release = resolve })
    let checks = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/quota/refresh')) return Response.json({ ok: true, value: statusOf(quota({ totalAvailable: 500_000 })) })
      if (++checks === 1) return Response.json({ ok: true, value: statusOf(quota()) })
      return cached
    })
    const { directory } = await mount()
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    await act(async () => { directory.set({}) })
    expect(badge.getAttribute('aria-busy')).toBe('true')
    await act(async () => { badge.click() })
    expect(badge.textContent).toBe('$1.000')
    await act(async () => { release?.(Response.json({ ok: true, value: statusOf(quota()) })) })
    expect(badge.textContent).toBe('$1.000')
  })

  it('skips busy ticks without discarding a slow quota response', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    let release: ((response: Response) => void) | undefined
    const slow = new Promise<Response>(resolve => { release = resolve })
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/status')) return Response.json({ ok: true, value: statusOf(quota()) })
      return slow
    })
    globalThis.fetch = fetchMock
    await mount()
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500')
    await act(async () => { release?.(Response.json({ ok: true, value: statusOf(quota({ totalAvailable: 500_000 })) })) })
    expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.000')
    await act(async () => { root.render(null) })
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('hides for a signed-out status and does not ask for a refresh', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true, value: statusOf(quota(), false) })) as unknown as typeof fetch
    globalThis.fetch = fetchMock
    await mount()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(container.querySelector('.dshro-quota')).toBeNull()
    expect(String((fetchMock as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0])).toContain('/relayone/api/status')
  })

  it('offers a retry placeholder when the first read returns a quota error', async () => {
    const failed = quota({ state: 'error', totalAvailable: null, totalGranted: null, totalUsed: null, remainingPercent: null, quotaPerUnit: null, fetchedAt: null, error: 'HTTP 503' })
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusOf(failed) })) as unknown as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('—'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(descriptionOf(badge)).toContain(zh.quotaUnavailable)
    expect(descriptionOf(badge)).toContain('HTTP 503')
    expect(badge.getAttribute('data-alert')).toBe('true')
  })

  it('turns a rejected first request into a retryable placeholder instead of staying blank', async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error('network down') }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('—'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(descriptionOf(badge)).toContain('network down')
    expect(badge.getAttribute('data-loading')).toBeNull()
    expect(badge.getAttribute('data-alert')).toBe('true')
  })

  it('turns an idle then rejected refresh into a retryable placeholder and recovers on click', async () => {
    let posts = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/relayone/api/status')) return Response.json({ ok: true, value: statusOf(quota({ state: 'idle', totalAvailable: null, totalGranted: null, totalUsed: null, remainingPercent: null, quotaPerUnit: null, fetchedAt: null })) })
      posts += 1
      if (posts === 1) throw new Error('refresh exploded')
      return Response.json({ ok: true, value: statusOf(quota()) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('—'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(descriptionOf(badge)).toContain('refresh exploded')
    expect(badge.getAttribute('data-loading')).toBeNull()
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    expect(container.querySelector<HTMLElement>('.dshro-quota')?.getAttribute('data-alert')).toBeNull()
  })

  it('keeps the last number when a later refresh fails, but marks it and exposes the reason', async () => {
    let posts = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/relayone/api/status')) return Response.json({ ok: true, value: statusOf(quota()) })
      posts += 1
      if (posts === 1) throw new Error('refresh exploded')
      return Response.json({ ok: true, value: statusOf(quota()) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    let badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota')?.getAttribute('data-alert')).toBe('true'))
    badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(badge.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500')
    expect(descriptionOf(badge)).toContain(zh.quotaRefreshFailed)
    expect(descriptionOf(badge)).toContain('refresh exploded')
  })

  it('marks an HTTP-successful stale quota snapshot through state attributes and the accessible description', async () => {
    let posts = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/relayone/api/status')) return Response.json({ ok: true, value: statusOf(quota()) })
      posts += 1
      return Response.json({ ok: true, value: statusOf(quota({ state: 'stale', error: 'HTTP 500' })) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    await act(async () => { badge.click() })
    expect(posts).toBe(1)
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota')?.getAttribute('data-stale')).toBe('true'))
    const staleBadge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    expect(staleBadge.getAttribute('data-level')).toBe('warning')
    expect(staleBadge.getAttribute('data-alert')).toBe('true')
    expect(descriptionOf(staleBadge)).toContain(zh.quotaStale)
    expect(staleBadge.textContent).toBe('$1.500')
    expect(staleBadge.querySelector('.dshro-quota-stale')).toBeNull()
  })

  it('refreshes from a click, keeps the old number during the request and applies the new one', async () => {
    const first = statusOf(quota())
    const second = statusOf(quota({ totalAvailable: 500_000, totalUsed: 500_000, remainingPercent: 50 }))
    let manualRelease: ((response: Response) => void) | undefined
    const manual = new Promise<Response>(resolve => { manualRelease = resolve })
    let posts = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/relayone/api/status')) return Response.json({ ok: true, value: first })
      if (String(input).endsWith('/relayone/api/quota/refresh')) { posts += 1; return manual }
      throw new Error('unexpected ' + String(input))
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    const badge = container.querySelector<HTMLButtonElement>('.dshro-quota')!
    await act(async () => { badge.click() })
    expect(posts).toBe(1)
    expect(badge.getAttribute('data-loading')).toBe('true')
    expect(badge.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500')
    await act(async () => { manualRelease?.(Response.json({ ok: true, value: second })) })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.000'))
    expect(badge.getAttribute('data-loading')).toBeNull()
    expect(badge.textContent).toBe('$1.000')
  })

  it('drops a late response after leaving and shows no old balance when the same provider is selected again', async () => {
    const directory = directoryFor('relayone')
    let releaseOld: ((response: Response) => void) | undefined
    const oldResponse = new Promise<Response>(resolve => { releaseOld = resolve })
    let releaseNew: ((response: Response) => void) | undefined
    const newResponse = new Promise<Response>(resolve => { releaseNew = resolve })
    const calls: string[] = []
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push((init?.method ?? 'GET') + ' ' + url)
      if (calls.filter(call => call.startsWith('GET /relayone/api/status')).length === 1) return oldResponse
      return newResponse
    }) as typeof fetch
    await mount('relayone', true, directory)
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    await act(async () => { directory.set({ current: { provider: 'deepseek-account', model: 'x' } as never, routable: true }) })
    expect(container.querySelector('.dshro-quota')).toBeNull()
    await act(async () => { releaseOld?.(Response.json({ ok: true, value: statusOf(quota({ state: 'idle', totalAvailable: null, totalGranted: null, totalUsed: null, remainingPercent: null, quotaPerUnit: null, fetchedAt: null })) })) })
    expect(calls).toHaveLength(1)
    expect(container.querySelector('.dshro-quota')).toBeNull()
    await act(async () => { directory.set({ current: { provider: 'relayone', model: 'gpt-6-astra' } as never, routable: true }) })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('…'))
    expect(container.querySelector('.dshro-quota-value')?.textContent).not.toBe('$1.500')
    await act(async () => { releaseNew?.(Response.json({ ok: true, value: statusOf(quota({ totalAvailable: 250_000, totalUsed: 750_000, remainingPercent: 25 })) })) })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$0.5000'))
  })

  it('keeps the number on a same-selection directory reload instead of flashing the loading placeholder', async () => {
    const directory = directoryFor('relayone')
    let releaseSecond: ((response: Response) => void) | undefined
    const secondResponse = new Promise<Response>(resolve => { releaseSecond = resolve })
    let gets = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (!String(input).endsWith('/relayone/api/status')) throw new Error('unexpected ' + String(input))
      gets += 1
      if (gets === 1) return Response.json({ ok: true, value: statusOf(quota()) })
      return secondResponse
    }) as typeof fetch
    await mount('relayone', true, directory)
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500'))
    await act(async () => { directory.set({}) })
    await vi.waitFor(() => expect(gets).toBe(2))
    expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$1.500')
    expect(container.querySelector('.dshro-quota')?.getAttribute('data-loading')).toBe('true')
    await act(async () => { releaseSecond?.(Response.json({ ok: true, value: statusOf(quota({ totalAvailable: 250_000, totalUsed: 750_000, remainingPercent: 25 })) })) })
    await vi.waitFor(() => expect(container.querySelector('.dshro-quota-value')?.textContent).toBe('$0.5000'))
  })

  it('uses the plain status-bar treatment without glass effects and installs under the existing relayone sheet', () => {
    installRelayOneStyles()
    const css = document.getElementById(STYLE_ID)?.textContent ?? ''
    expect(css).toContain('.dshro-quota{')
    expect(css).toContain('background:transparent')
    expect(css).toContain('color:var(--dsw-alias-label-tertiary)')
    expect(css).toContain('font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px)')
    expect(css).toContain('.dshro-quota svg{height:14px;width:14px;flex:none}')
    expect(css).toContain('padding:1px 8px')
    expect(css).not.toContain('backdrop-filter')
    expect(css).not.toContain('linear-gradient(')
    expect(css).not.toContain('box-shadow')
    expect(css).not.toContain('var(--dsw-shadow-lv1)')
    expect(css).not.toContain('var(--dsw-alias-state-success-primary)')
    expect(css).not.toContain('var(--dsw-alias-state-warn-primary)')
    expect(css).not.toContain('var(--dsw-alias-state-error-primary)')
    expect(css).not.toContain('dshro-quota-refresh')
    expect(css).not.toContain('dshro-quota-spin')
    expect(css).not.toContain('.dshro-quota-stale{')
    expect(css).toContain('.dshro-quota-sr{')
    expect(css).toContain('@media(hover:hover)')
    // 设置页的 RelayOneQuotaReel 仍使用共享的滚动数字样式，不是状态栏余额。
    expect(css).toContain('.dshro-quota-reel{')
    // 状态栏数字轮的槽位与静态符号共享同一个 20px + 字体差值的行盒。
    expect(css).toContain('--dshro-quota-reel-cell:calc(20px + var(--dsh-content-font-delta-secondary,0px))')
    expect(css).toContain('.dshro-quota-value .dshro-quota-reel{--dshro-quota-reel-cell:calc(20px + var(--dsh-content-font-delta-secondary,0px));--dshro-quota-reel-rise:6px;--dshro-quota-reel-turn:500ms;display:inline-flex;align-items:center;height:var(--dshro-quota-reel-cell);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:var(--dshro-quota-reel-cell);font-variant-numeric:tabular-nums;white-space:nowrap}')
    expect(css).toContain('.dshro-quota-value .dshro-quota-digit{display:block;position:relative;flex:none;height:var(--dshro-quota-reel-cell)}')
    expect(css).toContain('.dshro-quota-value .dshro-quota-digit-cell{display:block;height:100%;line-height:var(--dshro-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshro-quota-in var(--dshro-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}')
    expect(css).toContain('.dshro-quota-value .dshro-quota-digit-was{display:block;position:absolute;inset:0;line-height:var(--dshro-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshro-quota-out var(--dshro-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) both;animation-delay:inherit}')
    expect(css).toContain('.dshro-quota-value .dshro-quota-reel-static{display:block;flex:none;height:var(--dshro-quota-reel-cell);line-height:var(--dshro-quota-reel-cell)}')
    // 余额排在默认 order 0 的 ContextMeter 之后（同一条居中统计栏的末尾），不再绝对贴到整栏最右。
    expect(css).toContain('[data-composer-dock] .dshro-quota{order:1}')
    expect(css).toContain('[data-composer-dock] .dshro-quota-spacer{order:-1}')
    expect(css).toContain('visibility:hidden;pointer-events:none')
    expect(css).not.toContain('[data-composer-dock]:has(.dshro-quota)')
    expect(css).not.toContain('[data-composer-dock] .dshro-quota{position:absolute')
    const reducedMotion = css.split('@media(prefers-reduced-motion:reduce)')[1]
    expect(reducedMotion).toContain('.dshro-quota-digit>span{animation:none}')
    expect(reducedMotion).toContain('.dshro-quota-digit>[data-previous]{display:none}')
    expect(reducedMotion).toContain('.dshro-quota-value .dshro-quota-digit-cell{animation:none}')
    expect(reducedMotion).toContain('.dshro-quota-value .dshro-quota-digit-was{display:none}')
    expect(document.getElementById(STYLE_ID)?.getAttribute('data-plugin-css')).toBe('@alm-allen/dsh-multi-provider/relayone')
  })
})
