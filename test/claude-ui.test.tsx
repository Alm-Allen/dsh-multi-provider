// @vitest-environment jsdom
/**
 * The Claude subscription card and its composer badge.
 *
 * Two behaviours here are the reason this file exists at all, and both are
 * structural rather than cosmetic:
 *
 * 1. NO CONTROL ON THE CARD IS HELD BACK. The sign-in, import, model and quota
 *    controls render ENABLED against a plain status with nothing acknowledged,
 *    and a click reaches the host route — asserted positively, because "not
 *    disabled" alone would also hold for a control wired to nothing;
 * 2. the badge reads `utilization` in the right DIRECTION — the wire reports
 *    PERCENT USED, so the tightest REMAINING window is the interesting one and a
 *    0%-used window is the normal empty state, not an error.
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeWebStatus } from '../src/shared/claude-contracts.ts'
import { ClaudeSection } from '../src/client/claude/ClaudeSection.tsx'
import { formatCapacity, parsePositiveCapacity } from '../src/client/common/format.ts'
import { dictionaries, en, NS_CLAUDE, zh } from '../src/client/claude/locales.ts'
import { accountPoolZh } from '../src/client/common/account-pool-labels.ts'

const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT

/** A signed-in status: two windows, a weekly one tighter than the 5-hour one. */
function status(overrides: Partial<ClaudeWebStatus> = {}): ClaudeWebStatus {
  return {
    enabled: true,
    authenticated: true,
    hasCredentials: true,
    storagePath: 'DPAPI: /tmp/claude-credentials.json.dpapi',
    serving: true,
    conflict: null,
    claudeCodeSignInAvailable: true,
    claudeCodePaths: ['C:/Users/u/.claude/.credentials.json'],
    account: { email: 'user@example.com', subscriptionType: 'max' },
    quota: {
      windows: [
        {
          id: 'five_hour', label: '5-hour', windowMinutes: 300,
          usedFraction: 0.2, usedPercent: 20, remainingPercent: 80,
          resetsAt: new Date(Date.now() + 3_600_000).toISOString(), source: 'usage',
        },
        {
          id: 'seven_day', label: 'Weekly (7 days)', windowMinutes: 10_080,
          usedFraction: 0.71, usedPercent: 71, remainingPercent: 29,
          resetsAt: new Date(Date.now() + 86_400_000).toISOString(), source: 'usage',
        },
      ],
      extraUsage: null,
      fetchedAt: Date.now(),
      observedAt: Date.now(),
      status: null,
      representativeClaim: null,
    },
    lastFetchedAt: Date.now(),
    quotaError: null,
    models: [
      {
        id: 'claude-opus-4-6', name: 'Claude Opus 4.6', enabled: true,
        defaultContextWindow: 200_000, contextWindow: 200_000, defaultMaxTokens: 32_768,
        reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
        canDisableThinking: true, thinkingMode: 'adaptive', supportsImage: true, supportsTemperature: true,
      },
      {
        id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', enabled: false,
        defaultContextWindow: 200_000, contextWindow: 200_000, defaultMaxTokens: 32_768,
        reasoningEfforts: [], canDisableThinking: false, thinkingMode: 'none',
        supportsImage: false, supportsTemperature: true,
      },
    ],
    contextWindowOverrides: {},
    maxTokensOverrides: {},
    defaultReasoningEffort: null,
    // Nothing stored: the route falls back to the subscription's one-hour tier,
    // and to the official five minutes outside the main conversation.
    cacheTtl: null,
    subagentCacheTtl: null,
    fastMode: false,
    cacheKeepalive: false,
    selectedAccountId: null,
    accounts: [
      {
        id: 'claude:primary', alias: 'user@example.com', isPrimary: true,
        email: 'user@example.com', planLabel: 'max', subscriptionType: 'max',
        source: 'managed', adopted: false,
      },
    ],
    activeAccountId: 'claude:primary',
    rotationStrategy: 'sequential',
    ...overrides,
  }
}

let root: Root | null = null
let container: HTMLDivElement | null = null
/**
 * The real fetch, put back after each test.
 *
 * The mock stays installed for the WHOLE test rather than only for the render:
 * the card resolves `fetch` at call time, so restoring it right after mounting
 * would send every click's request to the real one and record nothing.
 */
let realFetch: typeof fetch | undefined

/** Mount the card over a fetch mock that records every request. */
async function mountSection(
  payload: ClaudeWebStatus,
  respond?: (url: string, init?: RequestInit) => Response | undefined,
): Promise<{ node: HTMLDivElement; fetchMock: ReturnType<typeof vi.fn> }> {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  realFetch ??= globalThis.fetch
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const custom = respond?.(url, init)
    if (custom !== undefined) return custom
    return Response.json({ ok: true, value: payload })
  })
  globalThis.fetch = fetchMock as typeof fetch
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(createElement(ClaudeSection, {})))
  return { node: container, fetchMock }
}

beforeEach(() => {
  // jsdom has no window.open; the card calls it for the flow's authorize URL.
  vi.stubGlobal('open', vi.fn())
})

afterEach(async () => {
  if (root !== null) await act(async () => root!.unmount())
  root = null
  container?.remove()
  container = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  if (realFetch !== undefined) globalThis.fetch = realFetch
  realFetch = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('claude card with nothing held back', () => {
  it('renders every section and leaves every control enabled', async () => {
    const { node } = await mountSection(status())

    // The account pool is the first section: the notice block that used to sit
    // above it is gone, and no element on the page carries its class prefix.
    const first = node.querySelector('.dsha-page')?.firstElementChild
    expect(first?.className).not.toContain('consent')
    expect(node.querySelector('[class*="consent"]')).toBeNull()
    // The sections that must survive the removal are all still rendered.
    expect(node.querySelector('.dsh-mcl')).not.toBeNull()
    expect(node.querySelector('.dsha-quota-card')).not.toBeNull()

    // The controls the gate used to disable are live, which is the property the
    // removal is about.
    const signIn = node.querySelector<HTMLButtonElement>(`button[aria-label="${zh.signIn}"]`)
    const importButton = node.querySelector<HTMLButtonElement>(`button[aria-label="${zh.importClaudeCode}"]`)
    expect(signIn).not.toBeNull()
    expect(importButton).not.toBeNull()
    expect(signIn?.disabled).toBe(false)
    expect(importButton?.disabled).toBe(false)
    // No locked-reason tooltip is attached either: it went with the gate.
    expect(signIn?.getAttribute('title')).toBeNull()
    const modelInput = node.querySelector<HTMLButtonElement>('.dsh-mcl-option[role="checkbox"]')
    expect(modelInput?.disabled).toBe(false)
  })

  it('keeps both new toggles in the existing preference-row vocabulary and posts their settings', async () => {
    const { node, fetchMock } = await mountSection(status())
    const enhanced = [...node.querySelectorAll('.dsha-group')]
      .find(section => section.querySelector('h3')?.textContent === zh.enhanced)
    expect(enhanced).not.toBeUndefined()
    const rows = [...enhanced!.querySelectorAll(':scope > .dsha-pref-row')]
    // Default effort, the main-conversation cache tier, the tier outside it, and
    // the two switches.
    expect(rows).toHaveLength(5)
    const fast = enhanced!.querySelector<HTMLInputElement>(`input[aria-label="${zh.fastMode}"]`)
    const keepalive = enhanced!.querySelector<HTMLInputElement>(`input[aria-label="${zh.cacheKeepalive}"]`)
    expect(fast?.type).toBe('checkbox')
    expect(keepalive?.type).toBe('checkbox')
    expect(fast?.disabled).toBe(false)
    expect(keepalive?.disabled).toBe(false)
    expect(fast?.checked).toBe(false)
    expect(keepalive?.checked).toBe(false)
    expect(fast?.closest('.dsha-pref-row')?.querySelector('strong')?.textContent).toBe(zh.fastMode)
    expect(keepalive?.closest('.dsha-pref-row')?.querySelector('strong')?.textContent).toBe(zh.cacheKeepalive)
    expect(enhanced!.querySelector('.dsha-grouphead')?.querySelectorAll('button')).toHaveLength(0)

    await act(async () => { fast?.click() })
    await act(async () => { keepalive?.click() })
    const writes = fetchMock.mock.calls.filter(entry => String(entry[0]).endsWith('/claude/api/settings'))
    expect(writes.map(entry => JSON.parse(String(entry[1]?.body)))).toEqual([{ fastMode: true }, { cacheKeepalive: true }])
  })

  it('starts a sign-in from the click, with no acknowledgement step in front of it', async () => {
    const { node, fetchMock } = await mountSection(status(), (url) => (
      url.endsWith('/claude/api/login') ? Response.json({ ok: true, value: { status: 'pending' } }) : undefined
    ))

    await act(async () => {
      node.querySelector<HTMLButtonElement>(`button[aria-label="${zh.signIn}"]`)?.click()
    })

    // The positive half: the click reaches the host route rather than being
    // swallowed by a disabled control or a card-side gate.
    const call = fetchMock.mock.calls.find((entry) => String(entry[0]).endsWith('/claude/api/login'))
    expect(call).toBeDefined()
    expect(call?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls.some((entry) => String(entry[0]).includes('/consent'))).toBe(false)
  })
})

describe('claude model and context settings', () => {
  it('posts the enabled model ids the toggles produce', async () => {
    const { node, fetchMock } = await mountSection(status())

    // Opus is checked, Haiku is not.
    const rows = [...node.querySelectorAll('.dsh-mcl-option')]
    expect(rows.map((row) => row.querySelector('.dsh-mcl-name')?.textContent)).toEqual(['Claude Opus 4.6', 'Claude Haiku 4.5'])
    expect(rows[0]!.getAttribute('aria-checked')).toBe('true')
    expect(rows[1]!.getAttribute('aria-checked')).toBe('false')
    const haiku = rows[1]! as HTMLButtonElement
    await act(async () => haiku.click())

    const call = fetchMock.mock.calls.find((entry) => String(entry[0]).endsWith('/claude/api/models'))
    expect(call).toBeDefined()
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      enabledModelIds: ['claude-opus-4-6', 'claude-haiku-4-5'],
    })
  })

  it('offers every catalog reasoning level, xhigh included', async () => {
    const { node } = await mountSection(status())
    const select = node.querySelector<HTMLSelectElement>(`.dsha-select[aria-label="${zh.defaultReasoningEffort}"]`)
    expect(select).not.toBeNull()
    expect([...select!.options].map((option) => option.value)).toEqual(['', 'low', 'medium', 'high', 'xhigh', 'max'])
  })

  it('posts a number to save a context window and null to restore the default', async () => {
    const { node, fetchMock } = await mountSection(status({
      contextWindowOverrides: { 'claude-opus-4-6': 500_000 },
      models: status().models.map((model) => model.id === 'claude-opus-4-6'
        ? { ...model, contextWindow: 500_000 }
        : model),
    }))

    const input = node.querySelector<HTMLInputElement>(`input[aria-label="Claude Opus 4.6 context window"]`)
    expect(input?.value).toBe('500K')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '1M')
      input!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      node.querySelector<HTMLButtonElement>('.dsha-context-row .dsha-context-save')?.click()
    })
    let call = fetchMock.mock.calls.find((entry) => String(entry[0]).endsWith('/claude/api/settings'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      contextWindowOverrides: { 'claude-opus-4-6': 1_000_000 },
    })

    // 'Restore default' sends null, which is the host's "delete this override"
    // and survives the route's own normalization.
    const reset = node.querySelector<HTMLButtonElement>(
      `button[aria-label="Claude Opus 4.6 ${zh.contextWindowReset}"]`,
    )
    expect(reset?.disabled).toBe(false)
    await act(async () => reset?.click())
    const settingsCalls = fetchMock.mock.calls.filter((entry) => String(entry[0]).endsWith('/claude/api/settings'))
    expect(JSON.parse(String(settingsCalls[settingsCalls.length - 1]?.[1]?.body))).toEqual({
      contextWindowOverrides: { 'claude-opus-4-6': null },
    })
  })
})

describe('claude output limit and the cache tier outside the main conversation', () => {
  /** The section a heading names; both editors share the same row markup. */
  function sectionByHeading(node: HTMLElement, heading: string): HTMLElement {
    const section = [...node.querySelectorAll<HTMLElement>('.dsha-group')]
      .find(candidate => candidate.querySelector('h3')?.textContent === heading)
    if (section === undefined) throw new Error(`no section headed ${heading}`)
    return section
  }

  /** Every settings write the card posted, decoded, in the order it posted them. */
  function settingsWrites(fetchMock: { mock: { calls: unknown[][] } }): unknown[] {
    return fetchMock.mock.calls
      .filter((entry) => String(entry[0]).endsWith('/claude/api/settings'))
      .map((entry) => JSON.parse(String((entry[1] as { body?: string } | undefined)?.body)))
  }

  /** One capacity input, by the aria-label its row gives it. */
  function capacityInput(section: HTMLElement, label: string): HTMLInputElement {
    const input = section.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
    if (input === null) throw new Error(`no capacity input labelled ${label}`)
    return input
  }

  /** One restore button, by the aria-label its row gives it. */
  function restoreButton(section: HTMLElement, label: string): HTMLButtonElement {
    const button = section.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    if (button === null) throw new Error(`no restore button labelled ${label}`)
    return button
  }

  /** The editor's batch restore, the only button in its action row. */
  function batchRestore(section: HTMLElement): HTMLButtonElement {
    const button = [...section.querySelectorAll<HTMLButtonElement>('.dsha-actions button')]
      .find(candidate => candidate.textContent === zh.contextWindowResetAll)
    if (button === undefined) throw new Error('no batch restore button')
    return button
  }

  it('posts the subagent cache duration from its own row, empty meaning follow the official', async () => {
    const { node, fetchMock } = await mountSection(status())
    const enhanced = sectionByHeading(node, zh.enhanced)
    const select = enhanced.querySelector<HTMLSelectElement>(`.dsha-select[aria-label="${zh.subagentCacheTtl}"]`)
    // '' is "follow the official five minutes", which is where a fresh card starts.
    expect(select?.value).toBe('')
    expect(select === null ? [] : [...select.options].map((option) => option.textContent)).toEqual([
      zh.subagentCacheTtlOfficial, zh.cacheTtl1h, zh.cacheTtl5m,
    ])
    // The main conversation keeps a row of its own: one control writes one field.
    const main = enhanced.querySelector<HTMLSelectElement>(`.dsha-select[aria-label="${zh.cacheTtl}"]`)
    expect(main).not.toBeNull()
    expect(main).not.toBe(select)

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, '5m')
      select?.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(settingsWrites(fetchMock)).toEqual([{ subagentCacheTtl: '5m' }])
  })

  it('seeds each row from the model own limit and posts the number a user saves', async () => {
    const { node, fetchMock } = await mountSection(status())
    const section = sectionByHeading(node, zh.maxTokensSection)

    // Nothing is stored, so the row shows the limit the host would send.
    const input = capacityInput(section, 'Claude Opus 4.6 max output tokens')
    expect(input.value).toBe('32768')
    // An unchecked model gets no row, exactly as in the context-window editor.
    expect([...section.querySelectorAll('.dsha-context-row')]).toHaveLength(1)

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '64000')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      section.querySelector<HTMLButtonElement>('.dsha-context-row .dsha-context-save')?.click()
    })
    expect(settingsWrites(fetchMock)).toEqual([{ maxTokensOverrides: { 'claude-opus-4-6': 64_000 } }])
  })

  it('refuses a draft that is not a capacity and writes nothing', async () => {
    const { node, fetchMock } = await mountSection(status())
    const section = sectionByHeading(node, zh.maxTokensSection)
    const input = capacityInput(section, 'Claude Opus 4.6 max output tokens')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'lots')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      section.querySelector<HTMLButtonElement>('.dsha-context-row .dsha-context-save')?.click()
    })

    expect(settingsWrites(fetchMock)).toEqual([])
    expect(node.querySelector('.dsha-error')?.textContent).toBe(zh.maxTokensInvalid.replace('{value}', 'lots'))
  })

  it('restores one model to its own limit and every stored limit at once', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { node, fetchMock } = await mountSection(status({
      maxTokensOverrides: { 'claude-opus-4-6': 64_000, 'claude-haiku-4-5': 16_000 },
    }))
    const section = sectionByHeading(node, zh.maxTokensSection)

    // A stored limit wins over the model's own.
    expect(capacityInput(section, 'Claude Opus 4.6 max output tokens').value).toBe('64K')

    const reset = restoreButton(section, `Claude Opus 4.6 ${zh.maxTokensSection} ${zh.contextWindowReset}`)
    expect(reset.disabled).toBe(false)
    await act(async () => reset.click())
    expect(settingsWrites(fetchMock)).toEqual([{ maxTokensOverrides: { 'claude-opus-4-6': null } }])

    // The batch button counts every stored limit, the unchecked model included.
    const batch = batchRestore(section)
    expect(batch.disabled).toBe(false)
    await act(async () => batch.click())
    expect(confirm).toHaveBeenCalledWith(zh.maxTokensResetAllConfirm)
    expect(settingsWrites(fetchMock)[1]).toEqual({
      maxTokensOverrides: { 'claude-opus-4-6': null, 'claude-haiku-4-5': null },
    })
  })

  it('leaves the batch restore disabled when no limit is stored', async () => {
    const { node } = await mountSection(status())
    expect(batchRestore(sectionByHeading(node, zh.maxTokensSection)).disabled).toBe(true)
  })
})

/** Mount the composer badge over a directory store pinned to one provider. */

describe('claude card helpers and locales', () => {
  it('parses and formats a capacity a user would actually type', () => {
    expect(parsePositiveCapacity('1M')).toBe(1_000_000)
    expect(parsePositiveCapacity('512k')).toBe(512_000)
    expect(parsePositiveCapacity('200_000')).toBe(200_000)
    expect(parsePositiveCapacity('0')).toBeNull()
    expect(parsePositiveCapacity('lots')).toBeNull()
    expect(formatCapacity(1_000_000)).toBe('1M')
    expect(formatCapacity(512_000)).toBe('512K')
    expect(formatCapacity(131_072)).toBe('131072')
  })

  it('carries every shared account-pool label in both dictionaries', () => {
    for (const key of Object.keys(accountPoolZh)) {
      expect(zh).toHaveProperty(key)
      expect(en).toHaveProperty(key)
    }
    // The key sets are identical, so a string added to one language cannot be
    // silently missing from the other.
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    expect(dictionaries.zh).toBe(zh)
    expect(dictionaries['en-US']).toBe(en)
    expect(NS_CLAUDE).toBe('dsh-claude')
  })
})
