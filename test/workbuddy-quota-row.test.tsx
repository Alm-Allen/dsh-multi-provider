// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { WorkBuddySection } from '../src/client/workbuddy/WorkBuddySection.tsx'
import { accountPoolZh } from '../src/client/common/account-pool-labels.ts'
import { zh } from '../src/client/workbuddy/locales.ts'

const NOW = Date.now()

const ACCOUNTS = [
  {
    id: 'cn:u1',
    alias: '主力账号',
    isPrimary: true,
    region: 'cn',
    source: 'managed',
    removable: true,
    hidden: false,
    domain: 'copilot.tencent.com',
    backend: 'https://copilot.tencent.com',
    quota: {
      fetchedAt: NOW,
      windows: [{ label: 'Billing cycle', usedPercent: 40, windowDurationMins: null, resetsAt: null }],
    },
    quotaSnapshot: {
      remainingCredits: 400,
      totalCredits: 1000,
      cycleUsedCredits: 200,
      cycleCredits: 500,
    },
  },
  {
    id: 'cn:u2',
    alias: '备用账号',
    isPrimary: false,
    region: 'cn',
    source: 'managed',
    removable: true,
    hidden: false,
    quotaSnapshot: {
      remainingCredits: 1200,
      totalCredits: 2000,
      cycleUsedCredits: 500,
      cycleCredits: 2000,
    },
  },
]

function statusPayload(): Record<string, unknown> {
  return {
    authenticated: true,
    hasCredentials: true,
    authDirectory: '/home/me/auth',
    storagePath: '/home/me/models.json',
    managedStoragePath: '/home/me/accounts.json.dpapi',
    account: { id: 'cn:u1', region: 'cn', source: 'managed' },
    quota: {
      account: { id: 'cn:u1', region: 'cn', source: 'managed' },
      packageName: 'Free Plan',
      totalCredits: 1000,
      remainingCredits: 400,
      cycleUsedCredits: 200,
      cycleCredits: 500,
      cycleStartsAt: null,
      cycleEndsAt: null,
      meters: [
        { id: 'cycle', label: 'Billing cycle', usedFraction: 0.4, remainingFraction: 0.6, used: '200', limit: '500', resetsAt: null, description: 'Credits consumed in the current cycle' },
        { id: 'note', label: 'Add-on balance', usedFraction: null, remainingFraction: null, used: null, limit: '20', resetsAt: null, description: 'Separately purchased credits' },
      ],
      fetchedAt: NOW,
      sources: ['billing/meter/get-user-resource'],
    },
    lastFetchedAt: NOW,
    models: [],
    contextWindowOverrides: {},
    defaultReasoningEffort: null,
    selectedAccountId: 'cn:u1',
    accounts: ACCOUNTS,
    activeAccountId: 'cn:u1',
    rotationStrategy: 'sequential',
    enabled: true,
    serving: true,
    conflict: null,
    checkin: null,
  }
}

let originalFetch: typeof globalThis.fetch
let originalActEnvironment: boolean | undefined
let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

async function render(payload: Record<string, unknown> = statusPayload()): Promise<void> {
  globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: payload })) as typeof fetch
  await act(async () => root.render(createElement(WorkBuddySection, {})))
}

beforeEach(() => {
  originalFetch = globalThis.fetch
  originalActEnvironment = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  globalThis.fetch = originalFetch
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('WorkBuddy account details', () => {
  it('shows an account’s own credit balance and remaining percentage without re-exposing the line quota meters', async () => {
    await render()
    const cards = [...container.querySelectorAll<HTMLElement>('.dsha-account-card')]
    expect(cards).toHaveLength(2)
    const balance = cards[0]!.querySelector<HTMLElement>('.dsh-wb-account-balance')!
    expect(balance.textContent).toContain(zh.accountBalance)
    expect(balance.textContent).toContain('400.00')
    expect(balance.textContent).toContain(zh.credits)
    expect(balance.querySelector('.dsh-wb-account-balance-percent')?.textContent).toBe('60%')
    expect(balance.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('60')
    expect(balance.querySelector<SVGCircleElement>('.dsh-wb-account-balance-ring-fill')?.getAttribute('stroke-dasharray')).toBe(`${2 * Math.PI * 8 * 0.6} ${2 * Math.PI * 8}`)
    // 每个账号都显示自己的余额，不是只有当前使用的那一个。
    const secondBalance = cards[1]!.querySelector<HTMLElement>('.dsh-wb-account-balance')!
    expect(secondBalance.textContent).toContain('1200.00')
    expect(secondBalance.querySelector('.dsh-wb-account-balance-percent')?.textContent).toBe('75%')
    expect(secondBalance.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('75')
    expect(container.querySelectorAll('.dsh-wb-account-balance')).toHaveLength(2)
    // 余额和账号协议在同一个 .dsha-account-details 行里，协议不再折叠。
    const protocol = cards[0]!.querySelector<HTMLElement>('.dsha-account-protocol')!
    expect(protocol.parentElement).toBe(balance.parentElement)
    expect(protocol.closest('details')).toBeNull()
    expect(balance.parentElement?.classList.contains('dsha-account-details')).toBe(true)
    expect(container.querySelector('.dsha-account-quota, .dsha-meter')).toBeNull()
    expect(container.textContent).not.toContain(accountPoolZh.quotaNone)
    expect([...container.querySelectorAll('h3')].map(node => node.textContent)).not.toContain(zh.quotaSection)
    expect(container.textContent).not.toContain('Free Plan')
    expect(container.textContent).not.toContain('Billing cycle')
    expect(container.textContent).not.toContain('Add-on balance')
  })

  it('draws a full ring when unused and an empty ring when used up', async () => {
    const payload = statusPayload()
    const accounts = payload.accounts as Array<{ quotaSnapshot: Record<string, number | null> }>
    accounts[0]!.quotaSnapshot = { remainingCredits: 500, totalCredits: 500, cycleUsedCredits: 0, cycleCredits: 500 }
    accounts[1]!.quotaSnapshot = { remainingCredits: 0, totalCredits: 500, cycleUsedCredits: 500, cycleCredits: 500 }
    await render(payload)
    const cards = [...container.querySelectorAll<HTMLElement>('.dsha-account-card')]
    expect(cards[0]!.querySelector('.dsh-wb-account-balance-percent')?.textContent).toBe('100%')
    expect(cards[0]!.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100')
    expect(cards[0]!.querySelector<SVGCircleElement>('.dsh-wb-account-balance-ring-fill')?.getAttribute('stroke-dasharray')).toBe(`${2 * Math.PI * 8} ${2 * Math.PI * 8}`)
    expect(cards[1]!.querySelector('.dsh-wb-account-balance-percent')?.textContent).toBe('0%')
    expect(cards[1]!.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0')
    expect(cards[1]!.querySelector('.dsh-wb-account-balance-ring-fill')).toBeNull()
  })

  it('reloads shortly after a status answer says other account quotas are still refreshing', async () => {
    vi.useFakeTimers()
    const urls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return Response.json({ ok: true, value: { ...statusPayload(), quotaRefreshing: urls.length === 1 } })
    }) as typeof fetch
    await act(async () => root.render(createElement(WorkBuddySection, {})))
    const statusCalls = () => urls.filter((url) => url.endsWith('/status')).length
    expect(statusCalls()).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1600) })
    expect(statusCalls()).toBeGreaterThan(1)
  })

  it('re-reads the status every 60 seconds while the tab is visible', async () => {
    // The card refreshed only when the tab became visible again, so it sat on
    // the account list it read when the tab was opened: a cooldown that had
    // since lifted, or a model park that had since appeared, stayed on screen
    // until the page was reloaded by hand. Every sibling tab polls on this
    // rhythm already.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    await render()
    const before = vi.mocked(globalThis.fetch).mock.calls.length
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(vi.mocked(globalThis.fetch).mock.calls.length).toBeGreaterThan(before)
  })
})
