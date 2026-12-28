// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { QoderComposerQuota, formatQoderQuotaAmount, selectQoderComposerFacts } from '../src/client/qoder/QoderComposerQuota.tsx'
import { notifyQoderAccountChanged } from '../src/client/qoder/account-change.ts'
import { zh } from '../src/client/qoder/locales.ts'
import { QODER_PROVIDER_ID, type QoderStatusDto } from '../src/shared/qoder-contracts.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string; children: unknown }) => children,
}))

function status(overrides: Partial<QoderQuotaSnapshot> = {}, statusOverrides: Partial<QoderStatusDto> = {}): QoderStatusDto {
  return {
    authenticated: true,
    quota: {
      buckets: [{ kind: 'personal', total: 1500, used: 300, remaining: 1200, unit: 'Credits' }],
      expiresAt: null,
      quotaExceeded: false,
      upgradeUrl: null,
      fetchedAt: 1_700_000_000_000,
      region: 'global',
      ...overrides,
    },
    account: { id: 'global:u-1', alias: 'me@qoder.com', isPrimary: true, region: 'global', origin: 'device', accountName: 'Me' },
    ...statusOverrides,
  } as QoderStatusDto
}
type QoderQuotaSnapshot = NonNullable<QoderStatusDto['quota']>

function directoryFor(provider: string | null = QODER_PROVIDER_ID, routable = true) {
  let state: ModelDirectoryState = {
    current: provider === null ? null : { provider, model: 'qoder-model' } as never,
    routable, groups: [], failures: [], status: 'ready', pending: null, error: null,
  }
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: (next: Partial<ModelDirectoryState>) => { state = { ...state, ...next }; for (const listener of [...listeners]) listener() },
  }
}
const t = ((key: keyof typeof zh) => zh[key]) as never

describe('Qoder composer quota facts', () => {
  it('shows the personal bucket remaining amount with account and read time', () => {
    const facts = selectQoderComposerFacts(status())!
    expect(facts.text).toBe('1200')
    expect(facts.tooltip).toContain('[Qoder] 剩余额度 1200 Credits')
    expect(facts.tooltip).toContain('账号 Me')
    expect(facts.tooltip).toContain('读取时间')
    expect(facts.tooltip).toContain('点击刷新')
  })
  it('adds add-on sign-in credits to the personal bucket and ignores SOTA packs', () => {
    const facts = selectQoderComposerFacts(status({ buckets: [
      { kind: 'personal', total: 1500, used: 300, remaining: 1200, unit: 'Credits' },
      { kind: 'add-on', total: 300, used: 200, remaining: 100, unit: 'Credits' },
      { kind: 'org', total: 500, used: 100, remaining: 400, unit: 'Credits' },
      { kind: 'sota', total: 10000, used: 0, remaining: 9000, unit: 'Credits', available: true },
    ] }))!
    expect(facts.text).toBe('1700')
    expect(facts.tooltip).toContain('[Qoder] 剩余额度 1700 Credits')
  })
  it('does not count SOTA exclusive credits without ordinary buckets', () => {
    expect(selectQoderComposerFacts(status({ buckets: [
      { kind: 'sota', total: 10000, used: 0, remaining: 9000, unit: 'Credits', available: true },
    ] }))).toBeNull()
  })
  it('formats amounts without currency symbols and treats missing quota as unavailable', () => {
    expect(formatQoderQuotaAmount(12.5)).toBe('12.5')
    expect(formatQoderQuotaAmount(null)).toBeNull()
    expect(selectQoderComposerFacts(status({ buckets: [] }))).toBeNull()
    expect(selectQoderComposerFacts(status({}, { authenticated: false }))).toBeNull()
    expect(selectQoderComposerFacts(null)).toBeNull()
  })
})

describe('QoderComposerQuota', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch
  beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container) })
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); globalThis.fetch = originalFetch; vi.restoreAllMocks() })
  async function mount(provider: string | null = QODER_PROVIDER_ID, routable = true) {
    const directory = directoryFor(provider, routable)
    await act(async () => { root.render(createElement(QoderComposerQuota, { directory: directory as never, loadModelDirectory: vi.fn(), t } as never)) })
    return directory
  }
  it('is absent and never fetches while another provider is selected', async () => {
    const fetchMock = vi.fn(); globalThis.fetch = fetchMock as typeof fetch
    await mount('deepseek-account')
    expect(container.querySelector('.dshq-composer-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('reads /status, shows the balance and refreshes with POST /quota on click', async () => {
    let remaining = 1200
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push((init?.method ?? 'GET') + ' ' + String(input))
      if (init?.method === 'POST') remaining = 987
      return Response.json({ ok: true, value: status({ buckets: [{ kind: 'personal', total: 1500, used: 300, remaining, unit: 'Credits' }] }) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('1200'))
    const badge = container.querySelector<HTMLButtonElement>('.dshq-composer-quota')!
    expect(badge.getAttribute('aria-label')).toBe('剩余额度 1200')
    expect(badge.querySelectorAll('.dshq-composer-quota-digit')).toHaveLength(4)
    expect(badge.querySelector('[data-previous]')).toBeNull()
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('987'))
    expect(badge.querySelector('[data-previous]')).not.toBeNull()
    expect(calls).toEqual(['GET /qoder/api/status', 'POST /qoder/api/quota'])
  })
  it('rolls only the changed digit and keeps the previous digit during the transition', async () => {
    let remaining = 1200
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') remaining = 1201
      return Response.json({ ok: true, value: status({ buckets: [{ kind: 'personal', total: 1500, used: 300, remaining, unit: 'Credits' }] }) })
    }) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('1200'))
    const badge = container.querySelector<HTMLButtonElement>('.dshq-composer-quota')!
    const before = badge.querySelectorAll<HTMLElement>('.dshq-composer-quota-digit')
    expect([...before].map(digit => digit.style.animationDelay)).toEqual(['0ms', '70ms', '140ms', '210ms'])
    await act(async () => { badge.click() })
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('1201'))
    const after = badge.querySelectorAll<HTMLElement>('.dshq-composer-quota-digit')
    expect(after[0]).toBe(before[0])
    expect(after[3]?.querySelector('[data-previous]')?.getAttribute('data-previous')).toBe('0')
    expect(after[3]?.querySelector('.dshq-composer-quota-digit-cell')?.textContent).toBe('1')
  })
  it('re-reads the new account balance after an account change notification', async () => {
    let remaining = 1200
    globalThis.fetch = vi.fn(async () => Response.json({
      ok: true,
      value: status({ buckets: [{ kind: 'personal', total: 1500, used: 300, remaining, unit: 'Credits' }] }),
    })) as typeof fetch
    await mount()
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('1200'))
    remaining = 987
    await act(async () => { notifyQoderAccountChanged() })
    await vi.waitFor(() => expect(container.querySelector('.dshq-composer-quota-value')?.textContent).toBe('987'))
  })
})
