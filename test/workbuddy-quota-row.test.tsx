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
  },
  {
    id: 'cn:u2',
    alias: '备用账号',
    isPrimary: false,
    region: 'cn',
    source: 'managed',
    removable: true,
    hidden: false,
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

async function render(): Promise<void> {
  globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: statusPayload() })) as typeof fetch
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
  it('leaves quota in the composer even when status includes account and line meters', async () => {
    await render()
    expect(container.querySelectorAll('.dsha-account-card')).toHaveLength(2)
    expect(container.querySelector('.dsha-account-quota, .dsha-meter, [role=progressbar]')).toBeNull()
    expect(container.textContent).not.toContain(accountPoolZh.quotaNone)
    expect([...container.querySelectorAll('h3')].map(node => node.textContent)).not.toContain(zh.quotaSection)
    expect(container.textContent).not.toContain('Free Plan')
    expect(container.textContent).not.toContain('Billing cycle')
    expect(container.textContent).not.toContain('Add-on balance')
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
