// @vitest-environment jsdom
import './setup/operation-toast.tsx'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ClaudeApiSection } from '../src/client/claude-api/ClaudeApiSection.tsx'
import { formatCapacity } from '../src/client/common/format.ts'
import { dictionaries, en, NS_CLAUDE_API, zh } from '../src/client/claude-api/locales.ts'
import { installClaudeApiStyles, STYLE_ID } from '../src/client/claude-api/styles.ts'
import { dictionary as ru } from '../src/client/locales-ru/claude-api.ts'
import {
  CLAUDE_API_DEFAULT_BASE_URL,
  CLAUDE_API_PROVIDER_ID,
  type ClaudeApiAccountSummaryDto,
  type ClaudeApiClientVersionSource,
  type ClaudeApiModelDto,
  type ClaudeApiStatusDto,
} from '../src/shared/claude-api-contracts.ts'

function model(id: string, name: string, enabled = true): ClaudeApiModelDto {
  return {
    id, name, hint: '1M / 128K', enabled, contextWindow: 1_000_000, defaultContextWindow: 1_000_000, maxOutputTokens: 128_000,
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'], supportsImages: true, supportsFastMode: false, supportsServerCompaction: true,
  }
}
function account(id: string, alias: string, overrides: Partial<ClaudeApiAccountSummaryDto> = {}): ClaudeApiAccountSummaryDto {
  return { id, alias, isPrimary: false, baseUrl: CLAUDE_API_DEFAULT_BASE_URL, ...overrides }
}
/** One primary key and one spare, so the rotation strategy has something to schedule. */
function twoAccounts(): ClaudeApiAccountSummaryDto[] {
  return [
    account('acc-1', 'main-key', { isPrimary: true }),
    account('acc-2', 'spare-key', { baseUrl: 'https://gw.example' }),
  ]
}
function status(overrides: Partial<ClaudeApiStatusDto> = {}): ClaudeApiStatusDto {
  return {
    providerId: CLAUDE_API_PROVIDER_ID, enabled: true, authenticated: true, storagePath: 'encrypted',
    baseUrl: CLAUDE_API_DEFAULT_BASE_URL, defaultBaseUrl: CLAUDE_API_DEFAULT_BASE_URL,
    accounts: twoAccounts(), activeAccountId: 'acc-1', rotationStrategy: 'sequential',
    models: [model('claude-fable-5-2', 'Claude Fable 5.2'), model('claude-haiku-5-5', 'Claude Haiku 5.5')],
    contextWindowOverrides: {}, defaultReasoningEffort: null,
    cacheTtl: '5m', subagentCacheTtl: '5m', fastMode: false, serverCompaction: true,
    clientVersion: { value: '2.1.330', source: 'npm', fetchedAt: 1, pending: null },
    catalog: { state: 'ready', fetchedAt: 1, error: null },
    serving: true, conflict: null,
    ...overrides,
  }
}
interface Call { url: string; method: string; body?: unknown }
let container: HTMLDivElement
let root: Root
const originalFetch = globalThis.fetch
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  globalThis.fetch = originalFetch
})
interface MockOptions {
  /** Applied to the status the next /status read answers with. */
  background?: () => Partial<ClaudeApiStatusDto>
  /** Keeps one answer back; the answer itself is still built from the state at request time. */
  hold?: (url: string, method: string) => Promise<void> | undefined
  /** What POST /accounts answers with; {} stands for a host that only says "ok". */
  accountAnswer?: unknown
  /** What POST /test answers with. */
  testAnswer?: unknown
}
function deferred() {
  let release!: () => void
  const promise = new Promise<void>(resolve => { release = resolve })
  return { promise, release }
}
/** The account list after one pool action, so the card can re-render from it. */
function applyAccountAction(current: ClaudeApiStatusDto, body: Record<string, unknown>): ClaudeApiStatusDto {
  const accounts = current.accounts
  const accountId = typeof body.accountId === 'string' ? body.accountId : undefined
  const action = typeof body.action === 'string' ? body.action : 'save'
  if (action === 'save') {
    const saved = account(
      accountId ?? 'acc-' + (accounts.length + 1),
      typeof body.alias === 'string' && body.alias !== '' ? body.alias : 'key-' + (accounts.length + 1),
      {
        isPrimary: accountId === undefined ? accounts.length === 0 : accounts.some(entry => entry.id === accountId && entry.isPrimary),
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : CLAUDE_API_DEFAULT_BASE_URL,
      },
    )
    return {
      ...current,
      accounts: accountId === undefined ? [...accounts, saved] : accounts.map(entry => entry.id === accountId ? saved : entry),
      activeAccountId: current.activeAccountId ?? saved.id,
      authenticated: true,
    }
  }
  if (action === 'strategy') {
    return { ...current, rotationStrategy: body.strategy as ClaudeApiStatusDto['rotationStrategy'] }
  }
  if (action === 'set-primary') return { ...current, accounts: accounts.map(entry => ({ ...entry, isPrimary: entry.id === accountId })) }
  if (action === 'delete') {
    const left = accounts.filter(entry => entry.id !== accountId)
    return {
      ...current,
      accounts: left.map((entry, index) => ({ ...entry, isPrimary: entry.isPrimary || index === 0 })),
      ...(current.activeAccountId === accountId ? { activeAccountId: left[0]?.id } : {}),
      authenticated: left.length > 0,
    }
  }
  if (action === 'clear-cooldown') {
    return { ...current, accounts: accounts.map(entry => entry.id === accountId ? { ...entry, cooldownUntil: undefined, cooldownReason: undefined } : entry) }
  }
  if (action === 'clear-auth') {
    return { ...current, accounts: accounts.map(entry => entry.id === accountId ? { ...entry, authStatus: 'ok' as const, authFailedReason: undefined } : entry) }
  }
  return current
}
function mockFetch(initial: ClaudeApiStatusDto, options: MockOptions = {}) {
  let current = initial
  const calls: Call[] = []
  const respond = (input: RequestInfo | URL, init?: RequestInit): Response => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    let body: unknown
    if (typeof init?.body === 'string') body = JSON.parse(init.body)
    calls.push({ url, method, ...(body === undefined ? {} : { body }) })
    const patch = typeof body === 'object' && body !== null ? body as Record<string, unknown> : undefined
    if (url.endsWith('/claude-api/api/settings') && patch !== undefined) {
      if (Array.isArray(patch.enabledModelIds)) {
        const selected = patch.enabledModelIds as string[]
        current = { ...current, models: current.models.map(entry => ({ ...entry, enabled: selected.includes(entry.id) })) }
      }
      if (typeof patch.enabled === 'boolean') current = { ...current, enabled: patch.enabled }
      if (patch.cacheTtl === '5m' || patch.cacheTtl === '1h') current = { ...current, cacheTtl: patch.cacheTtl }
      if (patch.subagentCacheTtl === '5m' || patch.subagentCacheTtl === '1h') current = { ...current, subagentCacheTtl: patch.subagentCacheTtl }
      if (typeof patch.fastMode === 'boolean') current = { ...current, fastMode: patch.fastMode }
      if (typeof patch.serverCompaction === 'boolean') current = { ...current, serverCompaction: patch.serverCompaction }
      if (patch.defaultReasoningEffort === null || typeof patch.defaultReasoningEffort === 'string') {
        current = { ...current, defaultReasoningEffort: patch.defaultReasoningEffort as ClaudeApiStatusDto['defaultReasoningEffort'] }
      }
      if (typeof patch.contextWindowOverrides === 'object' && patch.contextWindowOverrides !== null) {
        const overrides = { ...current.contextWindowOverrides }
        for (const [id, value] of Object.entries(patch.contextWindowOverrides as Record<string, number | null>)) {
          if (value === null) delete overrides[id]
          else overrides[id] = value
        }
        current = { ...current, contextWindowOverrides: overrides }
      }
      return Response.json({ ok: true, value: current })
    }
    if (url.endsWith('/claude-api/api/accounts') && patch !== undefined) {
      current = applyAccountAction(current, patch)
      return Response.json({ ok: true, value: 'accountAnswer' in options ? options.accountAnswer : current })
    }
    if (url.endsWith('/claude-api/api/test')) {
      return Response.json({ ok: true, value: 'testAnswer' in options
        ? options.testAnswer
        : { connected: true, latencyMs: 12, checkedAt: 1, modelCount: current.models.length } })
    }
    if (url.endsWith('/claude-api/api/catalog/refresh')) return Response.json({ ok: true, value: current })
    // What the host's background catalog refresh has produced by the time of this read.
    if (url.endsWith('/claude-api/api/status') && options.background !== undefined) current = { ...current, ...options.background() }
    if (url.includes('/claude-api/api/')) return Response.json({ ok: true, value: current })
    // The shared proxy card reads this plugin's own route.
    return Response.json({ ok: true, value: { lineProxies: {}, noProxy: null, detectedProxy: null, activeProxies: {} } })
  }
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = respond(input, init)
    await options.hold?.(String(input), init?.method ?? 'GET')
    return response
  }) as typeof fetch
  return calls
}
async function render() {
  await act(async () => root.render(createElement(ClaudeApiSection)))
}
const settingsBodies = (calls: Call[]): string[] => calls.filter(call => call.url.endsWith('/claude-api/api/settings')).map(call => JSON.stringify(call.body))
const accountBodies = (calls: Call[]): string[] => calls.filter(call => call.url.endsWith('/claude-api/api/accounts')).map(call => JSON.stringify(call.body))
async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}
async function click(element: Element | null | undefined) {
  expect(element).toBeInstanceOf(HTMLElement)
  await act(async () => (element as HTMLElement).click())
}
const buttonNamed = (scope: ParentNode, text: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === text)
const statusReads = (calls: Call[]): number => calls.filter(call => call.url.endsWith('/claude-api/api/status')).length
const page = (): HTMLElement => container.querySelector<HTMLElement>('.dsha-page.dshca-page[data-provider="claude-api"]')!
/** The pool card: the group whose only distinguishing mark is its own heading. */
const poolCard = (): HTMLElement => [...page().querySelectorAll<HTMLElement>(':scope > section.dsha-group')]
  .find(group => group.className.trim() === 'dsha-group')!
const accountCards = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.dsha-account-card')]
const cardFor = (alias: string): HTMLElement => {
  const card = accountCards().find(entry => entry.querySelector('.dsha-account-title')?.textContent === alias)
  expect(card, 'no account card titled ' + alias).toBeDefined()
  return card!
}
const badgeTexts = (card: HTMLElement): string[] => [...card.querySelectorAll('.dsha-badge')].map(badge => badge.textContent ?? '')
const accountForm = (): HTMLElement | null => container.querySelector<HTMLElement>('.dshca-account-form')
/** The alias and endpoint fields of the account form, in document order. */
const formTextInputs = (): HTMLInputElement[] => [...accountForm()!.querySelectorAll<HTMLInputElement>('input[type="text"]')]
const formKeyInput = (): HTMLInputElement => accountForm()!.querySelector<HTMLInputElement>('input[type="password"]')!
const openAddForm = async () => {
  await click(buttonNamed(poolCard(), zh.addAccount))
  expect(accountForm()).not.toBeNull()
}
// Only the timers the card itself arms are faked, so fetch and React keep their own scheduling.
const useCardFakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('Claude API settings section', () => {
  it('draws the line settings, the shared account pool and the four option groups', async () => {
    mockFetch(status())
    await render()
    expect(page()).not.toBeNull()
    const groups = [...page().querySelectorAll<HTMLElement>(':scope > section.dsha-group')]
    // The pool card carries no class of its own: it is the same shared card every
    // line renders, and its heading comes from the lines' own dictionary.
    const described = groups.map(group => group.className.replace('dsha-group', '').trim()
      || (group.getAttribute('data-line-proxy') !== null ? 'line-proxy' : 'account-pool'))
    expect(described).toEqual(['dshca-line', 'account-pool', 'dshca-models', 'dshca-reasoning', 'dshca-options', 'dshca-context dsha-context-group', 'line-proxy'])
    for (const group of groups) {
      if (group.classList.contains('dshca-context')) {
        expect(group.querySelector(':scope > .dsha-context-editor > .dsha-context-editor-head > .dsha-context-editor-title')).not.toBeNull()
        continue
      }
      expect(group.querySelector(':scope > .dsha-grouphead > h3')).not.toBeNull()
    }
    // Adding a key is the pool card's own header action, so the line group keeps one.
    expect([...page().querySelectorAll('.dshca-line .dsha-grouphead button')].map(button => button.textContent)).toEqual([zh.testConnection])
    expect(poolCard().querySelector('.dsha-grouphead h3')?.textContent).toContain(zh.accounts)
    expect(poolCard().querySelector('.dsha-grouphead button')?.textContent).toBe(zh.addAccount)
    expect(container.textContent).toContain('Claude Fable 5.2')
    expect(container.textContent).toContain('1M / 128K')
  })
  it('lists every key with the primary, active, cooldown and auth-failure badges', async () => {
    mockFetch(status({
      accounts: [
        account('acc-1', 'main-key', { isPrimary: true }),
        account('acc-2', 'spare-key', { baseUrl: 'https://gw.example', cooldownUntil: Date.now() + 120_000, cooldownReason: '429' }),
        account('acc-3', 'dead-key', { authStatus: 'invalid', authFailedReason: 'this key was revoked' }),
      ],
    }))
    await render()
    expect(accountCards()).toHaveLength(3)
    expect(badgeTexts(cardFor('main-key'))).toContain(zh.primaryAccount)
    expect(badgeTexts(cardFor('main-key'))).toContain(zh.activeAccount)
    const cooling = cardFor('spare-key').querySelector('.dsha-badge.cooldown')
    expect(cooling?.textContent).toContain(zh.cooling)
    expect(badgeTexts(cardFor('dead-key'))).toContain(zh.needsRelogin)
    expect(cardFor('dead-key').textContent).toContain('this key was revoked')
    // Each account states the endpoint it talks to, because the endpoint rides on
    // the account rather than on the line.
    expect(cardFor('spare-key').textContent).toContain('https://gw.example')
    expect(container.textContent).toContain(zh.accountCount.replace('{count}', '3'))
  })
  it('clears a cooldown from its own row', async () => {
    const calls = mockFetch(status({
      accounts: [account('acc-1', 'main-key', { isPrimary: true }), account('acc-2', 'spare-key', { cooldownUntil: Date.now() + 120_000 })],
    }))
    await render()
    await click(buttonNamed(cardFor('spare-key'), zh.clearCooldown))
    expect(accountBodies(calls)).toEqual(['{"action":"clear-cooldown","accountId":"acc-2"}'])
    expect(cardFor('spare-key').querySelector('.dsha-badge.cooldown')).toBeNull()
  })
  it('clears an auth failure from its own row without deleting the account', async () => {
    const calls = mockFetch(status({
      accounts: [account('acc-1', 'main-key', { isPrimary: true }), account('acc-2', 'spare-key', { authStatus: 'invalid', authFailedReason: 'revoked' })],
    }))
    await render()
    // The shared card words this slot as "sign in again"; an API-key line rewords it.
    expect(zh.relogin).not.toBe(en.relogin)
    await click(buttonNamed(cardFor('spare-key'), zh.relogin))
    expect(accountBodies(calls)).toEqual(['{"action":"clear-auth","accountId":"acc-2"}'])
    expect(accountCards()).toHaveLength(2)
    expect(cardFor('spare-key').querySelector('.dsha-badge.danger')).toBeNull()
  })
  it('moves the primary badge with set-primary', async () => {
    const calls = mockFetch(status())
    await render()
    expect(buttonNamed(cardFor('main-key'), zh.setPrimary)).toBeUndefined()
    await click(buttonNamed(cardFor('spare-key'), zh.setPrimary))
    expect(accountBodies(calls)).toEqual(['{"action":"set-primary","accountId":"acc-2"}'])
    expect(badgeTexts(cardFor('spare-key'))).toContain(zh.primaryAccount)
    expect(badgeTexts(cardFor('main-key'))).not.toContain(zh.primaryAccount)
  })
  it('deletes one account from its own row', async () => {
    const calls = mockFetch(status())
    await render()
    await click(buttonNamed(cardFor('spare-key'), zh.deleteAccount))
    expect(accountBodies(calls)).toEqual(['{"action":"delete","accountId":"acc-2"}'])
    expect(accountCards()).toHaveLength(1)
    expect(container.textContent).not.toContain('spare-key')
  })
  it('offers the rotation strategy only while more than one key is pooled', async () => {
    const calls = mockFetch(status())
    await render()
    const select = poolCard().querySelector<HTMLSelectElement>('select')!
    expect(select.getAttribute('aria-label')).toBe(zh.rotationStrategy)
    expect(select.value).toBe('sequential')
    expect([...select.options].map(option => option.value)).toEqual(['sequential', 'round-robin', 'sticky'])
    await act(async () => { select.value = 'round-robin'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(accountBodies(calls)).toEqual(['{"action":"strategy","strategy":"round-robin"}'])
    expect(poolCard().querySelector<HTMLSelectElement>('select')!.value).toBe('round-robin')

    await act(async () => root.unmount())
    container.innerHTML = ''
    root = createRoot(container)
    mockFetch(status({ accounts: [account('acc-1', 'main-key', { isPrimary: true })] }))
    await render()
    expect(poolCard().querySelector('select')).toBeNull()
  })
  it('adds an account through the pool form, carrying its own endpoint and key', async () => {
    const calls = mockFetch(status({ accounts: [], authenticated: false }))
    await render()
    expect(container.textContent).toContain(zh.noAccounts)
    await openAddForm()
    const [alias, endpoint] = formTextInputs()
    expect(alias!.getAttribute('aria-label')).toBe(zh.accountAlias)
    expect(endpoint!.getAttribute('aria-label')).toBe(zh.endpoint)
    expect(endpoint!.value).toBe(CLAUDE_API_DEFAULT_BASE_URL)
    expect(formKeyInput().placeholder).toBe(zh.keyPlaceholder)
    // A key is what a new account cannot do without; the button says so.
    expect(buttonNamed(accountForm()!, zh.saveAccount)!.disabled).toBe(true)
    await type(alias!, 'backup-key')
    await type(formKeyInput(), '  sk-ant-test  ')
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(accountBodies(calls)).toEqual([
      '{"action":"save","alias":"backup-key","baseUrl":"https://api.anthropic.com","apiKey":"sk-ant-test"}',
    ])
    expect(accountForm()).toBeNull()
    expect(cardFor('backup-key')).not.toBeNull()
  })
  it('refuses an invalid endpoint in the form and restores the default there', async () => {
    const calls = mockFetch(status())
    await render()
    await openAddForm()
    await type(formKeyInput(), 'sk-ant-test')
    const endpoint = formTextInputs()[1]!
    await type(endpoint, 'ftp://gateway.example')
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(accountBodies(calls)).toEqual([])
    expect(accountForm()!.querySelector('.dshca-endpoint-error')?.textContent).toBe(zh.endpointErrorScheme)

    await type(endpoint, 'https://user:pw@gateway.example')
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(accountForm()!.querySelector('.dshca-endpoint-error')?.textContent).toBe(zh.endpointErrorCredentials)

    // Restoring is local: the form goes back to the line's default endpoint.
    await click(buttonNamed(accountForm()!, zh.restoreEndpoint))
    expect(formTextInputs()[1]!.value).toBe(CLAUDE_API_DEFAULT_BASE_URL)

    await type(formTextInputs()[1]!, '  http://gateway.example:8080/proxy/v1/  ')
    expect(accountForm()!.querySelector('.dshca-endpoint-error')).toBeNull()
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(accountBodies(calls).at(-1)).toBe('{"action":"save","alias":"","baseUrl":"http://gateway.example:8080/proxy","apiKey":"sk-ant-test"}')
  })
  it('edits an account and keeps its stored key while the key field stays empty', async () => {
    const calls = mockFetch(status())
    await render()
    await click(buttonNamed(cardFor('spare-key'), zh.editAccount))
    expect(accountForm()).not.toBeNull()
    const [alias, endpoint] = formTextInputs()
    expect(alias!.value).toBe('spare-key')
    expect(endpoint!.value).toBe('https://gw.example')
    // An edit is not a rotation: an empty key field means "keep the one it has".
    expect(formKeyInput().placeholder).toBe(zh.keyKeepPlaceholder)
    expect(buttonNamed(accountForm()!, zh.saveAccount)!.disabled).toBe(false)
    await type(alias!, 'renamed-key')
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(accountBodies(calls)).toEqual([
      '{"action":"save","accountId":"acc-2","alias":"renamed-key","baseUrl":"https://gw.example"}',
    ])
    expect(cardFor('renamed-key')).not.toBeNull()
  })
  it('tests one account from its own row', async () => {
    const calls = mockFetch(status())
    await render()
    await click(buttonNamed(cardFor('spare-key'), zh.testConnection))
    expect(calls.filter(call => call.url.endsWith('/claude-api/api/test')).map(call => JSON.stringify(call.body))).toEqual(['{"accountId":"acc-2"}'])
    expect(calls.at(-1)?.url).toBe('/claude-api/api/status')
    expect(container.textContent).not.toContain(zh.connectionOk)
    expect(document.querySelector('[data-toast="success"]')?.textContent).toContain(zh.connectionOk)
  })
  it('re-reads the status when the account route does not answer with one', async () => {
    const calls = mockFetch(status({ accounts: [], authenticated: false }), { accountAnswer: {} })
    await render()
    await openAddForm()
    await type(formKeyInput(), 'sk-ant-test')
    await click(buttonNamed(accountForm()!, zh.saveAccount))
    expect(calls.at(-1)).toEqual({ url: '/claude-api/api/status', method: 'GET' })
    const stored = container.textContent ?? ''
    expect(stored).toContain(zh.storagePath)
  })
  it('re-reads the status about 2 s and 6 s after an account save, so the background catalog shows up without the 60 s poll', async () => {
    useCardFakeTimers()
    try {
      let landed = false
      const calls = mockFetch(status({ accounts: [], authenticated: false }), {
        background: () => landed ? { models: [...status().models, model('claude-opus-5', 'Claude Opus 5')] } : {},
      })
      await render()
      expect(statusReads(calls)).toBe(1)
      await openAddForm()
      await type(formKeyInput(), 'sk-ant-test')
      await click(buttonNamed(accountForm()!, zh.saveAccount))
      // The account route answered with a status (the built-in table); nothing was re-read yet.
      expect(statusReads(calls)).toBe(1)
      expect(container.textContent).not.toContain('Claude Opus 5')
      landed = true
      await advance(1_999)
      expect(statusReads(calls)).toBe(1)
      await advance(1)
      expect(statusReads(calls)).toBe(2)
      expect(container.textContent).toContain('Claude Opus 5')
      await advance(3_999)
      expect(statusReads(calls)).toBe(2)
      await advance(1)
      expect(statusReads(calls)).toBe(3)
      // Two follow-ups, then silence until the regular poll.
      await advance(30_000)
      expect(statusReads(calls)).toBe(3)
    } finally { vi.useRealTimers() }
  })
  it('schedules the same follow-up reads after a catalog refresh, restarts them on a new change and drops them on unmount', async () => {
    useCardFakeTimers()
    try {
      const calls = mockFetch(status())
      await render()
      expect(statusReads(calls)).toBe(1)
      const refresh = buttonNamed(container.querySelector('.dshca-models')!, zh.refreshCatalog)

      await click(refresh)
      expect(calls.filter(call => call.url.endsWith('/claude-api/api/catalog/refresh')).map(call => JSON.stringify(call.body))).toEqual(['{}'])
      await advance(2_000)
      expect(statusReads(calls)).toBe(2)
      await advance(4_000)
      expect(statusReads(calls)).toBe(3)
      // A second refresh before the 6 s read replaces the pending one instead of stacking on it.
      await click(refresh)
      await advance(2_000)
      expect(statusReads(calls)).toBe(4)
      await advance(2_000)
      expect(statusReads(calls)).toBe(4)
      await advance(2_000)
      expect(statusReads(calls)).toBe(5)

      // A plain option change is answered with the final state: no follow-up.
      await click(container.querySelector('.dshca-options input[type="checkbox"]'))
      await advance(7_000)
      expect(statusReads(calls)).toBe(5)

      await click(refresh)
      await act(async () => root.unmount())
      root = createRoot(container)
      await advance(10_000)
      expect(statusReads(calls)).toBe(5)
    } finally { vi.useRealTimers() }
  })
  it('keeps an unsaved context-window draft and an open account form across the follow-up reads', async () => {
    useCardFakeTimers()
    try {
      let landed = false
      const calls = mockFetch(status(), {
        background: () => landed ? { models: [...status().models, model('claude-opus-5', 'Claude Opus 5')] } : {},
      })
      await render()
      await click(buttonNamed(container.querySelector('.dshca-models')!, zh.refreshCatalog))
      const contextInputs = () => [...container.querySelectorAll<HTMLInputElement>('.dshca-context .dsha-context-item input')]
      await type(contextInputs()[0]!, '640K')
      await openAddForm()
      await type(formTextInputs()[1]!, 'https://draft.example')
      landed = true
      await advance(2_000)
      expect(statusReads(calls)).toBe(2)
      expect(container.textContent).toContain('Claude Opus 5')
      // The typed rows survive; untouched rows, the new model's included, are seeded from the fresh status.
      expect(contextInputs().map(input => input.value)).toEqual(['640K', formatCapacity(1_000_000), formatCapacity(1_000_000)])
      expect(formTextInputs()[1]!.value).toBe('https://draft.example')
      await advance(4_000)
      expect(statusReads(calls)).toBe(3)
      expect(contextInputs()[0]!.value).toBe('640K')
      expect(formTextInputs()[1]!.value).toBe('https://draft.example')
    } finally { vi.useRealTimers() }
  })
  it('drops a follow-up answer that started before a later change, so the newer result stays on screen', async () => {
    useCardFakeTimers()
    try {
      const gate = deferred()
      let holdReads = false
      const calls = mockFetch(status(), { hold: url => holdReads && url.endsWith('/claude-api/api/status') ? gate.promise : undefined })
      await render()
      await click(buttonNamed(container.querySelector('.dshca-models')!, zh.refreshCatalog))
      holdReads = true
      await advance(2_000)
      // In flight now, carrying the state from before the change below.
      expect(statusReads(calls)).toBe(2)
      const firstModel = () => container.querySelector('.dshca-models [role="checkbox"]')!
      expect(firstModel().getAttribute('aria-checked')).toBe('true')
      await click(firstModel())
      expect(settingsBodies(calls)).toEqual(['{"enabledModelIds":["claude-haiku-5-5"]}'])
      expect(firstModel().getAttribute('aria-checked')).toBe('false')
      await act(async () => gate.release())
      expect(firstModel().getAttribute('aria-checked')).toBe('false')
      holdReads = false
      await advance(4_000)
      expect(statusReads(calls)).toBe(3)
      expect(firstModel().getAttribute('aria-checked')).toBe('false')
    } finally { vi.useRealTimers() }
  })
  it('saves the dirty context windows through the footer one at a time, in order', async () => {
    const gate = deferred()
    let settingsPosts = 0
    const calls = mockFetch(status(), { hold: url => url.endsWith('/claude-api/api/settings') && settingsPosts++ === 0 ? gate.promise : undefined })
    await render()
    const rows = () => [...container.querySelectorAll('.dshca-context .dsha-context-item')]
    const resetDisabled = () => rows().map(row => row.querySelector<HTMLButtonElement>('.dsha-context-reset')?.disabled ?? true)
    expect(resetDisabled()).toEqual([true, true])
    await type(rows()[0]!.querySelector<HTMLInputElement>('input')!, '500000')
    await type(rows()[1]!.querySelector<HTMLInputElement>('input')!, '300000')
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('有 2 项未保存的修改')
    await act(async () => { container.querySelector<HTMLButtonElement>('.dshca-context .dsha-context-footer-button.is-primary')!.click() })
    // The editor saves the first dirty model; the second waits for that answer.
    expect(settingsBodies(calls)).toEqual(['{"contextWindowOverrides":{"claude-fable-5-2":500000}}'])
    await act(async () => { gate.release(); await Promise.resolve() })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(settingsBodies(calls)).toEqual([
      '{"contextWindowOverrides":{"claude-fable-5-2":500000}}', '{"contextWindowOverrides":{"claude-haiku-5-5":300000}}',
    ])
    expect(resetDisabled()).toEqual([false, false])
  })

  it('skips a follow-up read while another request of the card is still in flight', async () => {
    useCardFakeTimers()
    try {
      const gate = deferred()
      const calls = mockFetch(status(), { hold: url => url.endsWith('/claude-api/api/test') ? gate.promise : undefined })
      await render()
      await click(buttonNamed(container.querySelector('.dshca-models')!, zh.refreshCatalog))
      await click(buttonNamed(container.querySelector('.dshca-line')!, zh.testConnection))
      expect(calls.at(-1)).toEqual({ url: '/claude-api/api/test', method: 'POST', body: {} })
      await advance(2_000)
      expect(statusReads(calls)).toBe(1)
      // The connection test reads the status itself once it is answered.
      await act(async () => gate.release())
      expect(statusReads(calls)).toBe(2)
      await advance(4_000)
      expect(statusReads(calls)).toBe(3)
    } finally { vi.useRealTimers() }
  })
  it('posts exactly one field for each request option', async () => {
    const calls = mockFetch(status())
    await render()
    const options = container.querySelector('.dshca-options')!
    const [cacheSelect] = [...options.querySelectorAll<HTMLSelectElement>('select')]
    expect([...cacheSelect!.options].map(option => option.value)).toEqual(['5m', '1h'])
    await act(async () => { cacheSelect!.value = '1h'; cacheSelect!.dispatchEvent(new Event('change', { bubbles: true })) })
    const [fast, compaction] = [...options.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    expect(fast!.checked).toBe(false)
    expect(compaction!.checked).toBe(true)
    await click(fast)
    await click(compaction)
    expect(settingsBodies(calls)).toEqual(['{"cacheTtl":"1h"}', '{"fastMode":true}', '{"serverCompaction":false}'])
    expect(cacheSelect!.value).toBe('1h')
    expect(options.querySelector(':scope > .dsha-grouphead .dsha-setting-hint')?.getAttribute('data-dsh-info-hint')).toBe(zh.optionsHint)
    expect(options.querySelector('details')).toBeNull()
    const hints = [...options.querySelectorAll('.dsha-pref-row [role=tooltip]')].map(note => note.textContent)
    expect(hints).toEqual(expect.arrayContaining([zh.cacheTtlNote, zh.fastModeNote, zh.serverCompactionNote]))
  })
  it('offers the subagent cache tier as its own two-option select', async () => {
    const calls = mockFetch(status({ subagentCacheTtl: '5m' }))
    await render()
    const selects = [...container.querySelectorAll<HTMLSelectElement>('.dshca-options select')]
    expect(selects).toHaveLength(2)
    const subagent = selects[1]!
    expect(subagent.getAttribute('aria-label')).toBe(zh.subagentCacheTtl)
    // Two tiers exist on the wire; the shorter one is the official client's own
    // behaviour, which is what its label has to say.
    expect([...subagent.options].map(option => option.value)).toEqual(['5m', '1h'])
    expect([...subagent.options].map(option => option.textContent)).toEqual([zh.subagentCacheTtl5m, zh.subagentCacheTtl1h])
    expect(subagent.value).toBe('5m')
    expect(container.textContent).toContain(zh.subagentCacheTtlHint)
    await act(async () => { subagent.value = '1h'; subagent.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(settingsBodies(calls)).toEqual(['{"subagentCacheTtl":"1h"}'])
    expect(subagent.value).toBe('1h')
  })
  it('commits an explicit all-off selection through the shared checklist', async () => {
    const calls = mockFetch(status())
    await render()
    await click(buttonNamed(container.querySelector('.dshca-models .dsh-mcl')!, zh.clearAll))
    expect(settingsBodies(calls)).toEqual(['{"enabledModelIds":[]}'])
    await click(container.querySelector('.dshca-models [role="checkbox"]'))
    expect(settingsBodies(calls).at(-1)).toBe('{"enabledModelIds":["claude-fable-5-2"]}')
  })
  it('keeps a key pool but stays without quota, media and sign-in controls', async () => {
    mockFetch(status())
    await render()
    // Keys are accounts, so the pool card is here; the rest of the line is not.
    expect(container.textContent).toContain(zh.accounts)
    expect(container.querySelector('[class*="quota"]')).toBeNull()
    expect(container.querySelector('[class*="media"]')).toBeNull()
    expect(container.querySelector('[class*="login"]')).toBeNull()
    // The shared proxy card words its own hint with some of these terms, so the
    // text check covers the sections this line owns.
    const own = [...container.querySelectorAll('section[class*="dshca-"]')].map(section => section.textContent).join('')
    expect(own).toContain(zh.optionsSection)
    // media, sign-in (escaped: this file stays ASCII)
    for (const word of ['媒体', '登录']) expect(own).not.toContain(word)
  })
  it('renders the client version and its source as one single-line value', async () => {
    const labels: Record<ClaudeApiClientVersionSource, string> = {
      env: zh.versionSourceEnv, npm: zh.versionSourceNpm, cached: zh.versionSourceCached, default: zh.versionSourceDefault,
    }
    for (const source of Object.keys(labels) as ClaudeApiClientVersionSource[]) {
      mockFetch(status({ clientVersion: { value: '2.1.330', source, fetchedAt: null, pending: null } }))
      await render()
      const value = container.querySelector('.dshca-line > .dsha-row.dshca-version-row > .dsha-value')
      expect(value?.textContent).toBe('2.1.330 · ' + labels[source])
      expect(value?.childElementCount).toBe(0)
      expect(value?.classList.contains('dshca-version')).toBe(true)
      await act(async () => root.unmount())
      root = createRoot(container)
    }
    installClaudeApiStyles()
    expect(document.getElementById(STYLE_ID)?.textContent).toMatch(/.dshca-version{[^}]*white-space:nowrap/)
  })
  it('appends the pending-version note on the same single line only when pending is set', async () => {
    mockFetch(status({ clientVersion: { value: '2.1.330', source: 'npm', fetchedAt: 1, pending: '2.2.0' } }))
    await render()
    const value = container.querySelector('.dshca-line > .dsha-row.dshca-version-row > .dsha-value')
    expect(value?.textContent).toBe('2.1.330 · ' + zh.versionSourceNpm + ' · ' + zh.versionPending.replace('{version}', '2.2.0'))
    expect(value?.childElementCount).toBe(0)
    await act(async () => root.unmount())
    root = createRoot(container)
    mockFetch(status())
    await render()
    const plain = container.querySelector('.dshca-line > .dsha-row.dshca-version-row > .dsha-value')
    expect(plain?.textContent).toBe('2.1.330 · ' + zh.versionSourceNpm)
  })
  it('keeps zh, en and ru on one key set under the line namespace', () => {
    const keys = Object.keys(zh).sort()
    expect(NS_CLAUDE_API).toBe('dsh-claude-api')
    expect(dictionaries).toEqual({ zh, en })
    expect(Object.keys(en).sort()).toEqual(keys)
    expect(Object.keys(ru).sort()).toEqual(keys)
    for (const dict of [zh, en, ru] as Record<string, string>[]) for (const key of keys) expect(dict[key].trim()).not.toBe('')
  })
  it('pins the account-form and key-grid rules, the style ownership tag, and declares no shared class', () => {
    installClaudeApiStyles()
    const style = document.getElementById(STYLE_ID)
    const css = style?.textContent ?? ''
    expect(STYLE_ID).toBe('dsh-claude-api-settings-style')
    // alias, endpoint, then the key field with its save and cancel pair
    expect(css).toMatch(/.dshca-key-row{[^}]*grid-template-columns:minmax\(0,1fr\) auto auto[^}]*width:100%/)
    expect(css).toMatch(/.dshca-key-row input\{[^}]*max-width:none/)
    expect(css).toMatch(/\.dshca-account-form\{[^}]*padding-top:10px/)
    expect(css).not.toMatch(/(^|[},])\s*\.dsha-/m)
    expect(style?.getAttribute('data-plugin-css')).toBe('@alm-allen/dsh-multi-provider/claude-api')
  })
})

describe('Claude API cache-duration keepalive wording', () => {
  it('explains the 1h wait keepalive in zh, en and ru on one unchanged key set', () => {
    const keys = Object.keys(zh).sort()
    expect(Object.keys(en).sort()).toEqual(keys)
    expect(Object.keys(ru).sort()).toEqual(keys)
    // zh: subagents, background tasks, 55 minutes, and the 5-minute exemption.
    expect(zh.cacheTtlNote).toContain('55')
    expect(zh.cacheTtlNote).toContain('子代理')
    expect(zh.cacheTtlNote).toContain('后台')
    expect(zh.cacheTtlNote).toContain('5 分钟')
    expect(en.cacheTtlNote).toContain('55 minutes')
    expect(en.cacheTtlNote).toContain('subagents or background tasks')
    expect(en.cacheTtlNote).toContain('5-minute duration never does this')
    // ru: subagents and background tasks, same 55-minute figure.
    expect(ru.cacheTtlNote).toContain('55')
    expect(ru.cacheTtlNote).toContain('субагент')
    expect(ru.cacheTtlNote).toContain('фонов')
    expect(ru.cacheTtlNote).toContain('5 минут')
  })
})
