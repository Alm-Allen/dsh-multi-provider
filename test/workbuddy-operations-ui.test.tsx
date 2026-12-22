// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { WorkBuddySection } from '../src/client/workbuddy/WorkBuddySection.tsx'
import { zh } from '../src/client/workbuddy/locales.ts'
import type { WorkBuddyModelRule } from '../src/shared/workbuddy-contracts.ts'

const NOW = new Date('2026-12-01T04:00:00Z').getTime()
const ACCOUNT = {
  id: 'cn:u1', alias: 'main', isPrimary: true, uin: '100000000001', region: 'cn', source: 'managed',
  removable: true, hidden: false, domain: 'copilot.tencent.com', backend: 'https://copilot.tencent.com',
}
const TASK_SNAPSHOT = {
  fetchedAt: NOW,
  accounts: [{ accountId: 'cn:u1', fetchedAt: NOW, tasks: [
    { code: 'chat_5', name: 'Chat 5', current: 1, target: 5, acceptStatus: 'accepted', claimable: false },
  ] }],
}

function statusPayload(overrides: Record<string, unknown> = {}) {
  return {
    authenticated: true, hasCredentials: true, authDirectory: '/a', storagePath: '/s', managedStoragePath: '/m',
    account: ACCOUNT, quota: null, lastFetchedAt: null,
    models: [{ id: 'model-a', name: 'Model A', contextWindow: 1000, maxOutputTokens: 100, supportsImage: false, enabled: true }],
    contextWindowOverrides: {}, defaultReasoningEffort: null, selectedAccountId: 'cn:u1', accounts: [ACCOUNT], activeAccountId: 'cn:u1',
    rotationStrategy: 'sequential', enabled: true, serving: true, conflict: null, protocol: 'auto', accountProtocols: {},
    checkin: { enabled: true, totalAccounts: 1, doneToday: 0, skippedToday: 0, failedToday: 0, lastRunAt: null },
    guardrails: { reserveCredits: 0, dailyTokens: 0, modelDailyTokens: 0, dailyCredits: 0, quotaSkipPercent: 0 },
    modelRules: [], preferExpiringCredits: false,
    ...overrides,
  }
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let originalFetch: typeof globalThis.fetch
let requests: { url: string; method: string; body: any }[]
let taskFails = false
let ruleSaveFails = false
let taskPending: Promise<Response> | null = null

async function render(overrides: Record<string, unknown> = {}) {
  requests = []
  taskFails = false
  ruleSaveFails = false
  taskPending = null
  globalThis.fetch = vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    requests.push({ url, method, body })
    if (url.endsWith('/automation/tasks') || url.endsWith('/automation/tasks/refresh')) {
      if (taskPending !== null) return taskPending
      return taskFails
        ? Response.json({ ok: false, error: 'scan failed' }, { status: 500 })
        : Response.json({ ok: true, value: TASK_SNAPSHOT })
    }
    if (url === '/workbuddy/api/settings' && body?.modelRules !== undefined && ruleSaveFails) {
      return Response.json({ ok: false, error: 'save failed' }, { status: 500 })
    }
    return Response.json({ ok: true, value: statusPayload(overrides) })
  }) as typeof fetch
  await act(async () => root.render(createElement(WorkBuddySection, {})))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  originalFetch = globalThis.fetch
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function openDetails(testId: string): Promise<HTMLDetailsElement> {
  const details = container.querySelector<HTMLDetailsElement>(`details[data-testid="${testId}"]`)!
  await act(async () => {
    details.open = true
    details.dispatchEvent(new Event('toggle'))
  })
  return details
}

describe('WorkBuddy account operations UI', () => {
  it('auto-previews a chosen import file in a modal and requires confirmation before replacement', async () => {
    await render()
    const file = container.querySelector<HTMLInputElement>('input[type="file"]')!
    const card = file.closest('.dsh-wb-transfer-card')!
    expect(card).not.toBeNull()
    const password = card.querySelector<HTMLInputElement>('input[type="password"]')!
    const button = (label: string) => [...card.querySelectorAll('button')].find(candidate => candidate.textContent === label)!
    const dialog = () => document.querySelector<HTMLElement>('.dsh-wb-transfer-modal')
    const dialogButton = (label: string) => [...(dialog()?.querySelectorAll('button') ?? [])].find(candidate => candidate.textContent === label)!
    const chooseFile = async () => {
      await act(async () => {
        file.dispatchEvent(new Event('change', { bubbles: true }))
        await Promise.resolve()
        await Promise.resolve()
      })
    }
    expect(button(zh.credentialImportStart).disabled).toBe(true)
    const fileClick = vi.spyOn(file, 'click').mockImplementation(() => {})
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(password, 'test passphrase')
      password.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(button(zh.credentialImportStart).disabled).toBe(false)
    await act(async () => button(zh.credentialImportStart).click())
    expect(fileClick).toHaveBeenCalledTimes(1)
    fileClick.mockRestore()
    Object.defineProperty(file, 'files', { value: [{ name: 'sample.wbcred', text: async () => 'mock file' }] })
    const preview = { accounts: [{ ...ACCOUNT, exists: true }], newCount: 0, existingCount: 1 }
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(Response.json({ ok: false, error: 'invalid file' }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ ok: true, value: preview }))
      .mockResolvedValueOnce(Response.json({ ok: false, error: 'write failed' }, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ ok: true, value: preview }))
      .mockResolvedValueOnce(Response.json({ ok: true, value: { importedCount: 0, replacedCount: 0, skippedCount: 1 } }))
    const callsBefore = vi.mocked(globalThis.fetch).mock.calls.length
    await chooseFile()
    expect(vi.mocked(globalThis.fetch).mock.calls.length).toBe(callsBefore + 1)
    expect(card.querySelector('[role="alert"]')?.textContent).toContain('invalid file')
    expect(dialog()).toBeNull()

    await chooseFile()
    expect(card.querySelector('[role="alert"]')).toBeNull()
    const modal = dialog()!
    expect(modal.getAttribute('role')).toBe('dialog')
    expect(modal.getAttribute('aria-modal')).toBe('true')
    expect(modal.textContent).toContain(zh.credentialImportSummary.replace('{newCount}', '0').replace('{existingCount}', '1'))
    expect(modal.textContent).not.toContain('sample.wbcred')
    expect(container.textContent).not.toContain('sample.wbcred')
    await act(async () => modal.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click())
    await act(async () => dialogButton(zh.credentialImportApply).click())
    expect(card.querySelector('[role="alert"]')?.textContent).toContain('write failed')
    expect(dialog()).toBeNull()

    await chooseFile()
    expect(dialog()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false)
    await act(async () => dialogButton(zh.credentialImportApply).click())
    expect(card.querySelector('[role="alert"]')).toBeNull()
    expect(card.querySelector('[role="status"]')?.textContent).toContain('跳过 1')
    expect(dialog()).toBeNull()
    expect(password.value).toBe('')
  })
  it('leaves the export card exactly as it was after a successful export', async () => {
    await render()
    const card = container.querySelector<HTMLElement>('.dsh-wb-transfer-card')!
    const password = card.querySelector<HTMLInputElement>('input[type="password"]')!
    const button = [...card.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === zh.credentialExport)!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(password, 'export passphrase')
      password.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const before = card.innerHTML
    const createObjectURL = vi.fn(() => 'blob:workbuddy-export')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL })
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(Response.json({ ok: true, value: {
      fileName: 'workbuddy-credentials-test.wbcred', content: 'ciphertext', accountCount: 10, accounts: [],
    } }))
    await act(async () => button.click())
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(card.innerHTML).toBe(before)
    expect(password.value).toBe('export passphrase')
    expect(card.querySelector('[role="status"]')).toBeNull()
    anchorClick.mockRestore()
  })

  it('closes the import preview modal with Cancel and Escape without importing', async () => {
    await render()
    const file = container.querySelector<HTMLInputElement>('input[type="file"]')!
    const card = file.closest('.dsh-wb-transfer-card')!
    const password = card.querySelector<HTMLInputElement>('input[type="password"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(password, 'test passphrase')
      password.dispatchEvent(new Event('input', { bubbles: true }))
    })
    Object.defineProperty(file, 'files', { value: [{ name: 'sample.wbcred', text: async () => 'mock file' }] })
    const preview = { accounts: [{ ...ACCOUNT }], newCount: 1, existingCount: 0 }
    const chooseFile = async () => {
      await act(async () => {
        file.dispatchEvent(new Event('change', { bubbles: true }))
        await Promise.resolve()
        await Promise.resolve()
      })
    }
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(Response.json({ ok: true, value: preview }))
    await chooseFile()
    const cancel = [...document.querySelectorAll<HTMLButtonElement>('.dsh-wb-transfer-modal button')].find((node) => node.textContent === zh.credentialImportCancel)!
    expect(cancel).toBeDefined()
    await act(async () => cancel.click())
    expect(document.querySelector('.dsh-wb-transfer-modal')).toBeNull()
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(Response.json({ ok: true, value: preview }))
    await chooseFile()
    expect(document.querySelector('.dsh-wb-transfer-modal')).not.toBeNull()
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(document.querySelector('.dsh-wb-transfer-modal')).toBeNull()
    expect(vi.mocked(globalThis.fetch).mock.calls.some((call) => String(call[0]).endsWith('/accounts/import'))).toBe(false)
  })
  it('loads tasks only on expansion and reports refresh failures inline', async () => {
    await render()
    expect(requests.filter((request) => request.url.includes('/automation/tasks'))).toHaveLength(0)
    const details = container.querySelector<HTMLDetailsElement>('details[data-testid="workbuddy-task-progress"]')!
    expect(details.open).toBe(false)

    await openDetails('workbuddy-task-progress')
    expect(requests.filter((request) => request.url.endsWith('/automation/tasks')).map((request) => request.method)).toEqual(['GET'])
    expect(details.textContent).toContain('Chat 5')
    expect(details.textContent).toContain('1/5')

    taskFails = true
    const refresh = [...details.querySelectorAll('button')].find((button) => button.textContent === zh.taskRefresh)!
    await act(async () => refresh.click())
    expect(requests.some((request) => request.url.endsWith('/automation/tasks/refresh') && request.method === 'POST')).toBe(true)
    expect(details.textContent).toContain('scan failed')
  })

  it('shows every credit expiry with UTC+8 totals inside the account card', async () => {
    await render({ accounts: [{ ...ACCOUNT, creditExpiries: [
      { expiresAt: NOW + 60_000, remainingCredits: 5 },
      { expiresAt: NOW + 2 * 86_400_000, remainingCredits: 7 },
    ] }] })
    const details = await openDetails('workbuddy-credit-expiries')
    expect(details.textContent).toContain('2026-12-01')
    expect(details.textContent).toContain('2026-12-03')
    expect(details.textContent).toContain('5.00 credits')
    expect(details.textContent).toContain('12.00 credits')
  })

  it('drops expired credit batches and refreshes the day totals when the next expiry arrives', async () => {
    await render({ accounts: [{ ...ACCOUNT, creditExpiries: [
      { expiresAt: NOW - 1, remainingCredits: 50 },
      { expiresAt: NOW + 60_000, remainingCredits: 5 },
      { expiresAt: NOW + 24 * 60 * 60 * 1000, remainingCredits: 7 },
    ] }] })
    const details = await openDetails('workbuddy-credit-expiries')
    expect(details.textContent).not.toContain('50.00 credits')
    expect(details.textContent).toContain(zh.creditExpiryToday.replace('{credits}', '5.00'))
    expect(details.textContent).toContain(zh.creditExpiryNext7.replace('{credits}', '12.00'))

    await act(async () => { vi.advanceTimersByTime(120_000) })
    expect(details.textContent).not.toContain('5.00 credits')
    expect(details.textContent).toContain(zh.creditExpiryToday.replace('{credits}', '0.00'))
    expect(details.textContent).toContain(zh.creditExpiryNext7.replace('{credits}', '7.00'))
  })

  it('includes batches entering the seven-day window at UTC+8 midnight', async () => {
    const expiry = NOW + 6 * 24 * 60 * 60 * 1000 + 13 * 60 * 60 * 1000
    await render({ accounts: [{ ...ACCOUNT, creditExpiries: [{ expiresAt: expiry, remainingCredits: 7 }] }] })
    const details = await openDetails('workbuddy-credit-expiries')
    expect(details.textContent).toContain(zh.creditExpiryNext7.replace('{credits}', '0.00'))

    await act(async () => { vi.advanceTimersByTime(12 * 60 * 60 * 1000 + 1_000) })
    expect(details.textContent).toContain(zh.creditExpiryNext7.replace('{credits}', '7.00'))
  })

  it('hides removed preference, guardrail and at-rest controls and cards the transfer help copy', async () => {
    await render()
    expect(container.querySelector(`input[aria-label="${zh.preferExpiringCredits}"]`)).toBeNull()
    expect(container.textContent).not.toContain(zh.preferExpiringCredits)
    expect(container.textContent).not.toContain(zh.guardrailsSection)
    expect(container.textContent).not.toContain(zh.atRestSection)
    expect(container.querySelectorAll('.dsh-wb-transfer-card')).toHaveLength(2)
    expect(container.querySelector('select.dsh-wb-native-select')).not.toBeNull()
    const hints = [...container.querySelectorAll('.dsha-setting-hint')].map((node) => node.textContent ?? '').join(' ')
    expect(hints).toContain(zh.credentialTransferHint)
    expect(hints).toContain(zh.credentialExportHint)
    expect(hints).toContain(zh.credentialImportHint)
    expect(container.textContent).not.toContain(zh.credentialImportChooseFile)
    expect(container.textContent).not.toContain(zh.credentialImportPreview)
  })

  it('keeps task loading independent from another settings operation', async () => {
    await render()
    let resolveTasks!: (value: Response) => void
    taskPending = new Promise<Response>((resolve) => { resolveTasks = resolve })
    await openDetails('workbuddy-task-progress')
    const toggle = [...container.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
      .find((input) => input.closest('.dsha-row')?.textContent?.includes(zh.checkinAuto))!
    await act(async () => toggle.click())
    expect(requests.some((request) => request.url === '/workbuddy/api/settings' && request.body?.checkin?.enabled === false)).toBe(true)
    await act(async () => resolveTasks(Response.json({ ok: true, value: TASK_SNAPSHOT })))
  })
  it('no longer renders the account model rules settings', async () => {
    await render({ modelRules: [{ id: 'rule-1', name: 'Expensive', mode: 'deny', modelIds: ['model-a'], accountIds: ['cn:u1'] }] })
    expect(container.querySelector('details[data-testid="workbuddy-model-rules"]')).toBeNull()
    expect(container.textContent).not.toContain(zh.modelRules)
  })
})
