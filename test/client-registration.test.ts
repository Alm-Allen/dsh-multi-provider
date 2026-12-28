// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

/**
 * The platform primitives, stood in for.
 *
 * In production the shell seeds this module into the frozen module table
 * (`PLATFORM_MODULES` in `@deepseek-ai/dsh-client-web`) and every plugin resolves
 * the same copy through the loader's `require`. Under Vitest there is no shell,
 * and the published package pulls runtime deps (`clsx`, `shiki`) this bundle
 * never touches — so the registration tests only need the module to exist.
 */
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ children }: { children: unknown }) => children,
  IconInfoOutlineRegular: () => null,
}))
import { CODEX_MODEL_CATALOG } from '../src/shared/model-catalog.ts'
import { CodexSubscriptionSection, parseCapacity } from '../src/client/CodexSubscriptionSection.tsx'
import { ProviderHubSection } from '../src/client/ProviderHubSection.tsx'
import { ProviderHubPage } from '../src/client/ProviderHubPage.tsx'
import { ProviderPanelIcon } from '../src/client/ProviderPanelIcon.tsx'
import { apply, inject } from '../src/client/index.tsx'
import { zh } from '../src/client/locales.ts'
import { HUB_PROVIDERS, hubCardName } from '../src/client/hub/providers.tsx'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

describe('client registration', () => {
  it('parses context capacities within the GPT-5.6 provider limit', () => {
    expect(parseCapacity('128K')).toBe(128_000)
    expect(parseCapacity('256,000')).toBe(256_000)
    expect(parseCapacity('1M')).toBe(1_000_000)
    expect(parseCapacity('1000001')).toBeNull()
    expect(parseCapacity('128.5K')).toBe(128_500)
    expect(parseCapacity('invalid')).toBeNull()
  })

  it('enforces the GPT-6 family subscription context limit', () => {
    expect(parseCapacity('872K', 872_000)).toBe(872_000)
    expect(parseCapacity('872001', 872_000)).toBeNull()
    expect(parseCapacity('1M', 872_000)).toBeNull()
  })

  /**
   * Mount the ChatGPT tab over a fake host that applies preference patches the
   * way the real route does: a `null` override deletes that model's key.
   */
  async function mountCodexSection(options: {
    visibleModelIds: string[]
    contextWindowOverrides?: Record<string, number>
    /** Pooled accounts as the host reports them, quota included. */
    accounts?: Array<Record<string, unknown>>
    activeAccountId?: string
    quota?: Record<string, unknown>
  }): Promise<{ container: HTMLElement; fetchMock: ReturnType<typeof vi.fn>; teardown: () => Promise<void> }> {
    const preferences = {
      visibleModelIds: [...options.visibleModelIds],
      contextWindowOverrides: { ...(options.contextWindowOverrides ?? {}) },
    }
    const payload = (): Record<string, unknown> => ({
      fastMode: false,
      outputVerbosity: null,
      reasoningSummary: null,
      visibleModelIds: preferences.visibleModelIds,
      searchProvider: 'dsh',
      contextWindowOverrides: preferences.contextWindowOverrides,
      proxyMode: 'auto',
      customProxyUrl: null,
      writable: true,
    })
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const patch = JSON.parse(String(init.body)) as {
          visibleModelIds?: string[]
          contextWindowOverrides?: Record<string, number | null>
        }
        if (patch.visibleModelIds !== undefined) preferences.visibleModelIds = patch.visibleModelIds
        for (const [model, value] of Object.entries(patch.contextWindowOverrides ?? {})) {
          if (value === null) delete preferences.contextWindowOverrides[model]
          else preferences.contextWindowOverrides[model] = value
        }
        return Response.json({ ok: true, value: payload() })
      }
      return Response.json({ ok: true, value: {
        authenticated: false,
        account: null,
        accounts: options.accounts ?? [],
        ...(options.activeAccountId === undefined ? {} : { activeAccountId: options.activeAccountId }),
        rotationStrategy: 'sequential',
        storage: { kind: 'memory', encrypted: false, available: true },
        login: { active: false, loginId: null, expiresAt: null },
        quota: options.quota ?? { state: 'signed-out', buckets: [], credits: null, individualLimit: null, spendControlReached: null, resetCredits: null, fetchedAt: null, stale: false },
        preferences: payload(),
      } })
    })
    const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT
    const originalFetch = globalThis.fetch
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    globalThis.fetch = fetchMock as typeof fetch
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const t = ((key: keyof typeof zh) => zh[key]) as never
    await act(async () => root.render(createElement(CodexSubscriptionSection, { t } as never)))
    return {
      container,
      fetchMock,
      teardown: async () => {
        await act(async () => root.unmount())
        container.remove()
        globalThis.fetch = originalFetch
        globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
      },
    }
  }

  it.each([
    ['gpt-5.6-sol', '5.6 Sol'],
    ['gpt-6-astra', '6 Astra'],
    ['gpt-6.1-sol', '6.1 Sol'],
    ['gpt-6.1-terra', '6.1 Terra'],
    ['gpt-6-sol', '6 Sol'],
    ['gpt-6-luna', '6 Luna'],
    ['gpt-6.2-astra', '6.2 Astra'],
    ['gpt-6.2-sol', '6.2 Sol'],
  ] as const)('keeps %s context options rendered while typing a numeric draft', async (model, modelName) => {
    const harness = await mountCodexSection({ visibleModelIds: CODEX_MODEL_CATALOG.map((entry) => entry.id) })
    try {
      const { container, fetchMock } = harness
      const input = container.querySelector<HTMLInputElement>(`input[aria-label="${modelName} 上下文窗口"]`)
      expect(input).not.toBeNull()
      const modelChecks = container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-option[role="checkbox"]')
      // Derived rather than pinned: adding a catalog entry must not require
      // editing a count in a test about rendering.
      expect(modelChecks).toHaveLength(CODEX_MODEL_CATALOG.length)
      // One row per checked model, so checking everything shows the whole catalog.
      expect(container.querySelectorAll('.dsha-context-item')).toHaveLength(CODEX_MODEL_CATALOG.length)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '5')
        input!.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(input?.value).toBe('5')
      const save = container.querySelector<HTMLButtonElement>('.dsha-context-editor .dsha-context-footer-button.is-primary')
      expect(save).not.toBeNull()
      expect(save?.disabled).toBe(false)
      await act(async () => save?.click())
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ contextWindowOverrides: { [model]: 5 } })
      expect(save?.disabled).toBe(true)
      if (model === 'gpt-6-astra') {
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '1M')
          input!.dispatchEvent(new Event('input', { bubbles: true }))
        })
        await act(async () => save?.click())
        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(container.textContent).toContain(zh.contextWindowInvalid)
      }
    } finally {
      await harness.teardown()
    }
  })

  it('puts each account its own quota, and leaves only facts on the quota block', async () => {
    const readAt = Date.parse('2030-06-15T00:00:00Z')
    const harness = await mountCodexSection({
      visibleModelIds: ['gpt-5.6-sol'],
      activeAccountId: 'acc_1',
      accounts: [
        { id: 'acc_1', alias: '主账号', isPrimary: true, quota: { fetchedAt: readAt, windows: [{ label: '', usedPercent: 42, windowDurationMins: 300, resetsAt: null }] } },
        { id: 'acc_2', alias: '备用账号', isPrimary: false },
      ],
      quota: {
        state: 'ready',
        buckets: [{ id: 'codex', name: 'Codex', planType: 'plus', primary: null, secondary: null, windows: [{ usedPercent: 42, windowDurationMins: 300, resetsAt: null }] }],
        credits: { hasCredits: true, unlimited: false, balance: '12.50' },
        individualLimit: null,
        spendControlReached: null,
        resetCredits: null,
        fetchedAt: readAt,
        stale: false,
      },
    })
    try {
      const { container } = harness
      // The progress bar is drawn inside the account it belongs to…
      const row = container.querySelector('.dsha-account-card .dsha-account-quota-row')
      expect(row).not.toBeNull()
      expect(row!.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('42')
      expect(row!.textContent).toContain('42%')
      // …the account nobody has read says exactly that…
      expect(container.textContent).toContain(zh.quotaNone)
      // …and the page-level block keeps the facts and says whose they are.
      const block = [...container.querySelectorAll('.dsha-group')].find((group) => group.textContent?.includes(zh.quota))!
      expect(block.textContent).toContain(zh.quotaFactsScope)
      expect(block.textContent).toContain('plus')
      expect(block.textContent).toContain('12.50')
    } finally {
      await harness.teardown()
    }
  })

  it('lists a context row only for the models checked under Available models', async () => {
    const harness = await mountCodexSection({ visibleModelIds: ['gpt-5.6-sol', 'gpt-5.6-terra'] })
    try {
      const { container, fetchMock } = harness
      expect([...container.querySelectorAll('.dsha-context-item .dsha-context-model')].map((label) => label.textContent)).toEqual(['5.6 Sol', '5.6 Terra'])
      expect(container.querySelector('input[aria-label="6 Astra 上下文窗口"]')).toBeNull()
      // Nothing is overridden yet, so there is nothing to restore.
      expect(container.querySelector('.dsha-context-editor .dsha-context-reset')).toBeNull()
      expect([...container.querySelectorAll('.dsha-context-editor button')].some(button => button.textContent === zh.contextWindowResetAll)).toBe(false)

      const astraCheck = container.querySelector<HTMLButtonElement>('.dsh-mcl-option[title="gpt-6-astra"]')
      expect(astraCheck?.getAttribute('aria-checked')).toBe('false')
      await act(async () => astraCheck?.click())
      expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
        visibleModelIds: ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-6-astra'],
      })
      // The freshly checked model gets a row showing its catalog value, not an empty box.
      expect(container.querySelector<HTMLInputElement>('input[aria-label="6 Astra 上下文窗口"]')?.value).toBe('272K')
      expect(container.querySelectorAll('.dsha-context-item')).toHaveLength(3)
    } finally {
      await harness.teardown()
    }
  })

  it('restores one modified model context window to its default', async () => {
    const harness = await mountCodexSection({
      visibleModelIds: ['gpt-5.6-sol', 'gpt-5.6-terra'],
      contextWindowOverrides: { 'gpt-5.6-sol': 500_000 },
    })
    try {
      const { container, fetchMock } = harness
      expect(container.querySelector<HTMLInputElement>('input[aria-label="5.6 Sol 上下文窗口"]')?.value).toBe('500K')
      const modified = container.querySelector<HTMLButtonElement>('button[aria-label="5.6 Sol 重置"]')
      const untouched = container.querySelector<HTMLButtonElement>('button[aria-label="5.6 Terra 重置"]')
      expect(modified?.className).toContain('dsha-context-reset')
      expect(modified?.disabled).toBe(false)
      expect(untouched).toBeNull()

      await act(async () => modified?.click())
      expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ contextWindowOverrides: { 'gpt-5.6-sol': null } })
      expect(container.querySelector<HTMLInputElement>('input[aria-label="5.6 Sol 上下文窗口"]')?.value).toBe('272K')
      expect(container.querySelector<HTMLButtonElement>('button[aria-label="5.6 Sol 重置"]')).toBeNull()
    } finally {
      await harness.teardown()
    }
  })

  it('restores every modified context window at once', async () => {
    const confirmMock = vi.fn(() => true)
    const originalConfirm = window.confirm
    window.confirm = confirmMock
    // The second override belongs to a model that is not checked, and is cleared too.
    const harness = await mountCodexSection({
      visibleModelIds: ['gpt-5.6-sol'],
      contextWindowOverrides: { 'gpt-5.6-sol': 500_000, 'gpt-5.4': 300_000 },
    })
    try {
      const { container, fetchMock } = harness
      const resetAll = [...container.querySelectorAll<HTMLButtonElement>('.dsha-context-editor button')].find((button) => button.textContent === zh.contextWindowResetAll)
      expect(resetAll?.textContent).toBe(zh.contextWindowResetAll)
      expect(resetAll?.disabled).toBe(false)
      await act(async () => resetAll?.click())
      expect(confirmMock).toHaveBeenCalledWith(zh.contextWindowResetAllConfirm)
      expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
        contextWindowOverrides: { 'gpt-5.6-sol': null, 'gpt-5.4': null },
      })
      expect([...container.querySelectorAll<HTMLButtonElement>('.dsha-context-editor button')].find((button) => button.textContent === zh.contextWindowResetAll)).toBeUndefined()
    } finally {
      await harness.teardown()
      window.confirm = originalConfirm
    }
  })

  it('contributes the subscription hub as the 代理 global panel and the MOSSBRIDGE composer balance slot', () => {
    const injectedSlots: string[] = []
    const registrations: Array<Record<string, unknown>> = []
    const slotComponents: Array<{ name: unknown; component: unknown }> = []
    const localeNamespaces: string[] = []
    const disposers: Array<() => void> = []
    const compactionDefinitions: Array<{ kind: string }> = []
    const directoryStore = {}
    const directoryLoad = vi.fn(async () => undefined)
    const directoryFor = vi.fn(() => ({ store: directoryStore, load: directoryLoad }))
    const ctx = {
      effect(factory: () => void | (() => void)) {
        const dispose = factory()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
      locale: {
        register(ns: string) { localeNamespaces.push(ns); return () => undefined },
        bind() { return (key: keyof typeof zh) => zh[key] },
      },
      slots: {
        inject(name: string, callback: () => () => void) {
          injectedSlots.push(name)
          disposers.push(callback())
        },
        register(options: Record<string, unknown>, component?: unknown) {
          registrations.push(options)
          if (component !== undefined) slotComponents.push({ name: options.name, component })
          return () => undefined
        },
      },
      // The real context proxy throws for a service that was not injected; the
      // read-without-requirement is `ctx.reflect.get`. This stand-in answers
      // `undefined` for anything nobody provides, which is what an absent
      // settings service looks like.
      reflect: { get: (_name: string): unknown => undefined },
      modelDirectories: { directoryFor },
      inject(_deps: string[], callback: (scope: unknown) => void) { callback(this) },
      uiConversation: { events: { register(definition: { kind: string }) { compactionDefinitions.push(definition); return () => undefined } } },
    }

    apply(ctx as never)

    expect(localeNamespaces).toContain('dsh-claude-api')
    expect(localeNamespaces).toContain('dsh-multi-provider-compaction')
    expect(document.getElementById('dsh-claude-api-settings-style')).not.toBeNull()

    // MOSSBRIDGE, WorkBuddy, Qoder, Qwen and ChatGPT subscription quotas sit in the ambient status-bar dock next
    // to activity and usage; the only remaining toolbar contribution is Vercel's quota.
    expect(injectedSlots).toEqual(['main', 'sidebar.panellist', 'conversation.composer.dock', 'conversation.composer.dock', 'conversation.composer.dock', 'conversation.composer.dock', 'conversation.composer.dock', 'conversation.input.right', 'conversation.chat.node'])
    expect(compactionDefinitions.map(definition => definition.kind)).toEqual(['dsh-multi-provider-compaction'])
    // The hub is a global panel reached from the sidebar: its id is shared by
    // the sidebar entry and the main keyed slot, with Plugins (order 0) before it.
    expect(registrations.filter((registration) => registration.name === 'settings.section')).toEqual([])
    expect(registrations.filter((registration) => registration.name === 'plugins.bundle.config')).toEqual([])
    expect(registrations.filter((registration) => registration.name === 'plugins.row.config')).toEqual([])
    expect(registrations.filter((registration) => registration.name === 'main')).toEqual([
      expect.objectContaining({ name: 'main', key: 'dsh-multi-provider', locale: 'dsh-multi-provider' }),
    ])
    const providerEntry = registrations.find((registration) => registration.name === 'sidebar.panellist')
    expect(providerEntry).toEqual(expect.objectContaining({
      name: 'sidebar.panellist', id: 'dsh-multi-provider', order: 5, locale: 'dsh-multi-provider',
    }))
    expect((providerEntry?.label as () => string)()).toBe('代理')
    expect(slotComponents.find((slot) => slot.name === 'sidebar.panellist')?.component).toBe(ProviderPanelIcon)
    expect(slotComponents.find((slot) => slot.name === 'main')?.component).toEqual(expect.any(Function))
    expect(document.querySelector('style[data-plugin-css="@alm-allen/dsh-multi-provider/hub"]')?.textContent).toContain('.dsh-hub-panel-scroll')
    const quota = registrations.find((registration) => registration.name === 'conversation.composer.dock' && registration.id === 'relayone-quota')
    expect(quota).toEqual(expect.objectContaining({
      name: 'conversation.composer.dock', id: 'relayone-quota', order: 2, locale: 'dsh-relayone',
    }))
    const workbuddyQuota = registrations.find((registration) => registration.name === 'conversation.composer.dock' && registration.id === 'workbuddy-quota')
    expect(workbuddyQuota).toEqual(expect.objectContaining({
      name: 'conversation.composer.dock', id: 'workbuddy-quota', order: 3, locale: 'dsh-workbuddy',
    }))
    const qoderQuota = registrations.find((registration) => registration.name === 'conversation.composer.dock' && registration.id === 'qoder-quota')
    expect(qoderQuota).toEqual(expect.objectContaining({
      name: 'conversation.composer.dock', id: 'qoder-quota', order: 6, locale: 'dsh-qoder',
    }))
    const qianwenQuota = registrations.find((registration) => registration.name === 'conversation.composer.dock' && registration.id === 'qianwen-token-plan-quota')
    expect(qianwenQuota).toEqual(expect.objectContaining({
      name: 'conversation.composer.dock', id: 'qianwen-token-plan-quota', order: 4, locale: 'dsh-qianwen-token-plan',
    }))
    const codexQuota = registrations.find((registration) => registration.name === 'conversation.composer.dock' && registration.id === 'codex-quota')
    expect(codexQuota).toEqual(expect.objectContaining({
      name: 'conversation.composer.dock', id: 'codex-quota', order: 5, locale: 'dsh-multi-provider',
    }))
    expect(registrations.filter((registration) => registration.name === 'conversation.composer.dock')).toHaveLength(5)
    expect(registrations.filter((registration) => registration.name === 'conversation.input.right')).toEqual([
      expect.objectContaining({ name: 'conversation.input.right', id: 'vercel-token-pass-quota', order: 64, locale: 'dsh-vercel-token-pass' }),
    ])
    const injected = (quota!.inject as (sessionId: string) => Record<string, unknown>)('session-1')
    expect(directoryFor).toHaveBeenCalledWith('session-1')
    expect(injected.directory).toBe(directoryStore)
    ;(injected.loadModelDirectory as () => void)()
    expect(directoryLoad).toHaveBeenCalledTimes(1)
    const workbuddyInjected = (workbuddyQuota!.inject as (sessionId: string) => Record<string, unknown>)('session-2')
    expect(directoryFor).toHaveBeenLastCalledWith('session-2')
    expect(workbuddyInjected.directory).toBe(directoryStore)
    ;(workbuddyInjected.loadModelDirectory as () => void)()
    expect(directoryLoad).toHaveBeenCalledTimes(2)
    const codexInjected = (codexQuota!.inject as (sessionId: string) => Record<string, unknown>)('session-3')
    expect(directoryFor).toHaveBeenLastCalledWith('session-3')
    expect(codexInjected.directory).toBe(directoryStore)
    ;(codexInjected.loadModelDirectory as () => void)()
    expect(directoryLoad).toHaveBeenCalledTimes(3)
    expect(inject).not.toContain('configForms')
    expect(document.querySelector('style[data-plugin="@alm-allen/dsh-multi-provider"]')).not.toBeNull()
    for (const dispose of disposers.reverse()) dispose()
  })

  it('gives the 代理 global panel its own heading, scroll shell and sidebar icon', () => {
    const t = ((key: keyof typeof zh) => zh[key]) as never
    const pageMarkup = renderToStaticMarkup(createElement(ProviderHubPage, { t } as never))
    expect(pageMarkup).toContain('data-testid="provider-hub-page"')
    expect(pageMarkup).toContain('<h1>代理</h1>')
    expect(pageMarkup).toContain('dsh-hub-panel-scroll')
    expect(pageMarkup).toContain('dsh-hub-overview')

    const iconMarkup = renderToStaticMarkup(createElement(ProviderPanelIcon, { size: 18, active: true } as never))
    expect(iconMarkup).toContain('width="18"')
    expect(iconMarkup).toContain('height="18"')
    expect(iconMarkup).toContain('data-icon="dsh-multi-provider-panel"')
    expect(iconMarkup).toContain('aria-hidden="true"')
  })

  it('hosts every subscription provider behind an overview hub on one plugin page', async () => {
    const TAB_IDS = ['chatgpt', 'command-code', 'kimi-code', 'minimax-code', 'glm-coding-plan', 'claude', 'claude-api', 'ollama', 'step-code', 'cline-pass', 'qoder', 'opendesign', 'workbuddy', 'qianwen-token-plan', 'relayone', 'opencode-go', 'composio'] as const
    const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const originalFetch = globalThis.fetch
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/dsh-multi-provider/hub/overview')) {
        return Response.json({ ok: true, value: {
          providers: TAB_IDS.map((id, index) => ({
            id,
            providerId: `${id}-provider`,
            canToggle: id !== 'ollama',
            enabled: true,
            accountCount: index % 3,
            authenticated: index % 3 > 0,
            enabledModelCount: id === 'chatgpt' ? 2 : null,
            totalModelCount: id === 'chatgpt' ? CODEX_MODEL_CATALOG.length : null,
          })),
        } })
      }
      // MiniMax Code mounts under its own `/minimax-code/api` prefix like every
      // sibling line, and its card treats a missing quota as "this line exposes
      // no usage endpoint".
      if (url.startsWith('/minimax-code/api/accounts')) {
        return Response.json({ ok: true, value: {
          accounts: [{
            id: 'acc_1',
            alias: 'mini@example.com',
            isPrimary: true,
            email: 'mini@example.com',
            removable: false,
          }],
          activeAccountId: 'acc_1',
          rotationStrategy: 'sequential',
        } })
      }
      if (url.startsWith('/minimax-code/api')) {
        return Response.json({ ok: true, value: {
          enabled: true,
          authenticated: false,
          account: null,
          region: 'cn',
          storage: { kind: 'minimax-native', path: '/tmp/minimax-auth.json' },
          models: [{
            id: 'MiniMax-M3',
            name: 'MiniMax M3',
            enabled: true,
            defaultContextWindow: 200_000,
            contextWindow: 200_000,
            defaultMaxTokens: 128_000,
            thinking: 'toggle',
            description: 'flagship',
          }],
          contextWindowOverrides: {},
          defaultReasoningEffort: null,
          serving: true,
          conflict: null,
          ownedByPlugin: false,
        } })
      }
      if (url.startsWith('/glm-coding-plan/api')) {
        // GLM mounts under its own prefix like every sibling line, and reads one
        // /status carrying the whole card: pool, models, quota and the login flow.
        return Response.json({ ok: true, value: {
          enabled: true,
          authenticated: false,
          hasCredentials: false,
          providerId: 'glm-coding-plan',
          storagePath: 'DPAPI: /tmp/glm-credentials.json.dpapi',
          region: 'cn',
          account: null,
          quota: null,
          lastFetchedAt: null,
          models: [],
          contextWindowOverrides: {},
          defaultReasoningEffort: null,
          login: { status: 'idle' },
          accounts: [],
          rotationStrategy: 'sequential',
          serving: true,
          conflict: null,
        } })
      }
      if (url.startsWith('/ollama/api')) {
        // Ollama's card is the shared account card over an API-key pool, so the
        // payload is the pool slice plus a synced catalog.
        return Response.json({ ok: true, value: {
          pool: {
            accounts: [{ id: 'ok_1', alias: 'Ollama 账号 1', isPrimary: true }],
            activeAccountId: 'ok_1',
            rotationStrategy: 'sequential',
          },
          models: [{ id: 'gpt-oss:120b-cloud' }],
          usable: true,
          catalogSynced: true,
        } })
      }
      if (url.startsWith('/step-code/api')) {
        // Step Code mounts under its own prefix like every sibling line, and reads
        // one /status carrying the whole card: pool, models, quota, cache and the
        // login flow. Signed out with no quota here, so the card renders its empty
        // branches rather than a fake plan.
        return Response.json({ ok: true, value: {
          enabled: true,
          authenticated: false,
          hasCredentials: false,
          providerId: 'step-code',
          storagePath: 'DPAPI: /tmp/step-code-credentials.json.dpapi',
          profile: 'step_plan',
          account: null,
          quota: null,
          lastFetchedAt: null,
          models: [],
          contextWindowOverrides: {},
          defaultReasoningEffort: null,
          login: { status: 'idle' },
          accounts: [],
          rotationStrategy: 'sequential',
          cacheRequestParams: false,
          serving: true,
          conflict: null,
        } })
      }
      if (url.startsWith('/claude/api') || url.startsWith('/command-code/api') || url.startsWith('/kimi-code/api')) {
        return Response.json({ ok: true, value: {
          authenticated: false,
          account: null,
          quota: null,
          models: [],
          contextWindowOverrides: {},
          defaultReasoningEffort: '',
          authDirectory: '/tmp/auth',
          claudeCodeSignInAvailable: false,
          claudeCodePaths: [],
        } })
      }
      return Response.json({ ok: true, value: {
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
          searchProvider: 'dsh',
          contextWindowOverrides: {},
          writable: true,
        },
      } })
    })
    globalThis.fetch = fetchMock as typeof fetch
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const t = ((key: keyof typeof zh) => zh[key]) as never
    try {
      sessionStorage.removeItem('dsh-multi-provider:hub-view')
      await act(async () => root.render(createElement(ProviderHubSection, { t, view: 'page' } as never)))

      // The opening screen groups enabled lines first, then a three-column directory.
      const cards = [...container.querySelectorAll<HTMLElement>('.dsh-hub-card')]
      const cardName = (card: HTMLElement): string | undefined => card.querySelector('.dsh-hub-card-name, .dsh-hub-directory-name')?.textContent ?? undefined
      const allNames = ['ChatGPT', 'Command Code', 'Kimi Code', 'MiniMax Code', 'GLM（ZCode 账号）', 'Claude', 'Claude API', 'Ollama', 'Step Code（Step Plan 订阅）', 'Cline Pass', 'Qoder（订阅）', 'OpenDesign', 'WorkBuddy', 'Qwen Token Plan（千问）', 'MOSSBRIDGE', 'OpenCode Go（订阅）', 'LongCat', '千帆 Token Plan（百度）', 'Xiaomi MiMo Token Plan（小米）', '腾讯 TokenHub（Token Plan）', '阿里云百炼（Token Plan）', '火山方舟（Ark 套餐）', 'OpenCode Zen', 'GitHub Copilot（订阅）', 'Sub2API', 'ChatGPT API', 'Grok', '华为云 CodeArts（码道）', 'Vercel Token Pass', 'Composio Sandbox（实验）']
      expect(new Set(cards.map(cardName))).toEqual(new Set(allNames))
      expect(container.querySelectorAll('.dsh-hub-active-grid .dsh-hub-card')).toHaveLength(TAB_IDS.length)
      expect(container.querySelectorAll('.dsh-hub-directory .dsh-hub-card')).toHaveLength(HUB_PROVIDERS.length - TAB_IDS.length)
      expect(container.querySelector('.dsh-hub-detail')).toBeNull()
      expect(container.querySelector('#dsh-codex-title')).toBeNull()
      // Every toggleable line renders a switch on its card; Ollama, which has
      // no enable switch on the host, renders none. Step Code joins the toggleable
      // side (it posts enabled to its own /settings like every other line).
      expect(container.querySelectorAll('.dsh-hub-card [role="switch"]')).toHaveLength(29)
      const ollamaCard = cards.find((card) => cardName(card) === 'Ollama')!
      expect(ollamaCard.querySelector('[role="switch"]')).toBeNull()
      // The card is name + logo only: no old account/model sentence is visible.
      expect(container.querySelector('.dsh-hub-overview')?.textContent).not.toContain('个账号')
      expect(container.querySelector('.dsh-hub-overview')?.textContent).not.toContain('个模型可用')

      const cardFor = (id: string): HTMLElement => {
        const name = hubCardName(HUB_PROVIDERS.find((provider) => provider.id === id)!, ((key: keyof typeof zh) => zh[key]) as never)
        const found = [...container.querySelectorAll<HTMLElement>('.dsh-hub-card')].find((card) => cardName(card) === name)
        if (found === undefined) throw new Error('missing card ' + id)
        return found
      }

      // Drilling in replaces the overview with that line's section, mounted
      // under the back bar; leaving the page means the section unmounts.
      for (const [id, apiPrefix] of [['command-code', '/command-code/api/status'], ['kimi-code', '/kimi-code/api/status'], ['minimax-code', '/minimax-code/api/status'], ['glm-coding-plan', '/glm-coding-plan/api/status'], ['claude', '/claude/api/status']] as const) {
        fetchMock.mockClear()
        await act(async () => { cardFor(id).click() })
        expect(container.querySelector('.dsh-hub-overview')).toBeNull()
        expect(container.querySelector('.dsh-hub-detail .dsha-page')).not.toBeNull()
        expect(container.querySelector('.dsh-hub-backbar-name')?.textContent?.length).toBeGreaterThan(0)
        expect(container.querySelector('.dsh-hub-back')?.textContent).toContain('返回代理商页')
        expect(container.querySelector('.dsh-hub-detail-main-title')?.textContent).toBe('账号')
        expect(container.querySelector('.dsh-hub-detail-side')).not.toBeNull()
        const sidehead = container.querySelector('.dsh-hub-detail-side > .dsh-hub-detail-sidehead')
        expect(sidehead?.firstElementChild?.classList.contains('dsh-hub-detail-brand')).toBe(true)
        expect(sidehead?.lastElementChild?.querySelector('.dsh-hub-back')).not.toBeNull()
        expect(container.querySelector('.dsh-hub-detail-side > .dsh-hub-backbar')).toBeNull()
        expect(container.querySelector('.dsh-hub-detail-main-title')?.textContent?.length).toBeGreaterThan(0)
        const detailNavButtons = [...container.querySelectorAll<HTMLButtonElement>('.dsh-hub-detail-navbtn')]
        expect(detailNavButtons.map((button) => button.textContent)).toEqual(['账号', '模型', '设置'])
        expect(detailNavButtons[0]?.getAttribute('aria-current')).toBe('page')
        const detailGroups = [...container.querySelectorAll<HTMLElement>('.dsh-hub-detail .dsha-group')]
        expect(detailGroups.length).toBeGreaterThan(1)
        expect(new Set(detailGroups.filter((group) => !group.hidden).map((group) => group.dataset.hubDetailCategory))).toEqual(new Set(['accounts']))
        await act(async () => { detailNavButtons[1]?.click() })
        expect(detailNavButtons[1]?.getAttribute('aria-current')).toBe('page')
        expect(new Set(detailGroups.filter((group) => !group.hidden).map((group) => group.dataset.hubDetailCategory))).toEqual(new Set(['models']))
        const settingHints = [...container.querySelectorAll<HTMLElement>('.dsh-hub-detail-body .dsha-pref-row .dsha-muted')]
        const visibleSettingHints = settingHints.filter((hint) => (hint.textContent?.trim() ?? '') !== '')
        expect(visibleSettingHints.length).toBeGreaterThan(0)
        expect(visibleSettingHints.every((hint) => hint.getAttribute('data-dsh-info-hint') === hint.textContent?.trim())).toBe(true)
        expect(visibleSettingHints.every((hint) => hint.getAttribute('tabindex') === '0')).toBe(true)
        const visibleModelHints = [...container.querySelectorAll<HTMLElement>('.dsh-hub-detail-body .dsha-models-hint')]
          .filter((hint) => (hint.textContent?.trim() ?? '') !== '')
        expect(visibleModelHints.length).toBeGreaterThan(0)
        expect(visibleModelHints.every((hint) => hint.getAttribute('data-dsh-info-hint') === hint.textContent?.trim())).toBe(true)
        expect(visibleModelHints.every((hint) => hint.getAttribute('tabindex') === '0')).toBe(true)
        expect(container.querySelector('.dsha-context-editor')?.closest('.dsha-group')?.getAttribute('data-hub-detail-category')).toBe('models')
        await act(async () => { detailNavButtons[2]?.click() })
        expect(container.querySelector('.dsh-hub-detail-main-title')?.textContent).toBe('设置')
        expect(new Set(detailGroups.filter(group => !group.hidden).map(group => group.dataset.hubDetailCategory))).toEqual(new Set(['settings']))
        expect(fetchMock.mock.calls.some((call) => String(call[0]).startsWith(apiPrefix))).toBe(true)
        await act(async () => { container.querySelector<HTMLButtonElement>('.dsh-hub-back')?.click() })
        expect(container.querySelector('.dsh-hub-overview')).not.toBeNull()
        expect(container.querySelector('.dsh-hub-detail')).toBeNull()
      }

      // ChatGPT uses the shared page heading and names its section for screen readers.
      fetchMock.mockClear()
      await act(async () => { cardFor('chatgpt').click() })
      expect(container.querySelector('.dsh-hub-detail .dsha-page')).not.toBeNull()
      expect(container.querySelector('.dsh-hub-detail .dsha-page')?.getAttribute('aria-label')).toBe(zh.title)
      expect(container.querySelector('.dsh-hub-detail .dsha-grouphead')?.textContent).toContain(zh.accountPool)
      await act(async () => { container.querySelector<HTMLButtonElement>('.dsh-hub-back')?.click() })

      // The MiniMax detail renders its OWN dictionary, not the hub's locale seat.
      // The hub's local t is bound to the ChatGPT namespace, whose key set is not a
      // superset of this card's: using it resolved 35 keys to their literal names
      // and 8 others to ChatGPT wording (the sign-in button literally read
      // "使用 ChatGPT 登录"). Resolve t the way the real LocaleFace does — an
      // unknown key falls through to the key itself — and assert no key leaks.
      await act(async () => { cardFor('minimax-code').click() })
      const minimaxText = container.querySelector('.dsh-hub-detail .dsha-page')?.textContent ?? ''
      expect(minimaxText).not.toContain('使用 ChatGPT 登录')
      expect(minimaxText).not.toContain(zh.signIn)
      // A literal key name would appear as a camelCase word with no CJK context.
      for (const key of ['pageDesc', 'accountLabel', 'storagePath', 'quotaSection', 'regionCn']) {
        expect(minimaxText).not.toContain(key)
      }
      expect(minimaxText).toContain('MiniMax Code')
      await act(async () => { container.querySelector<HTMLButtonElement>('.dsh-hub-back')?.click() })

      // The detail the user was last on survives a remount of the plugin page.
      await act(async () => { cardFor('claude').click() })
      expect(container.querySelector('.dsh-hub-backbar-name')?.textContent).toBe('Claude')
      await act(async () => root.unmount())
      const remountRoot = createRoot(container)
      await act(async () => remountRoot.render(createElement(ProviderHubSection, { t, view: 'page' } as never)))
      expect(container.querySelector('.dsh-hub-backbar-name')?.textContent).toBe('Claude')
      expect(container.querySelector('.dsh-hub-detail .dsha-page')).not.toBeNull()
      await act(async () => remountRoot.unmount())
    } finally {
      // The remount check above may have unmounted the first root already.
      await act(async () => { try { root.unmount() } catch { /* already unmounted */ } })
      container.remove()
      globalThis.fetch = originalFetch
      globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
    }
  })

  it('safely mounts in a real Cordis Context with strict inject checks', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const rootCtx = new Context()
    rootCtx.provide('slots', {
      inject: () => () => undefined,
      register: () => () => undefined,
    })
    rootCtx.provide('locale', {
      register: () => () => undefined,
      bind: () => (key: string) => key,
    })
    rootCtx.provide('modelDirectories', {
      directoryFor: () => ({ store: {}, load: async () => {} }),
    })
    rootCtx.provide('conversation', {
      resolveImage: async () => '',
    })
    rootCtx.provide('sessions', {} as any)
    rootCtx.provide('remote', { session: {} } as any)
    rootCtx.provide('remote:session', {} as any)

    const errors: unknown[] = []
    ;(rootCtx as any).on('internal/error', (err: unknown) => { errors.push(err) })
    const fiber = rootCtx.plugin({
      inject,
      apply,
    })
    await fiber
    expect(errors).toEqual([])
    expect(fiber.state).toBe(2)
  })

  it('activates cleanly in a real Cordis Context beside the optional remote services it injects', async () => {
    const { Context, Service } = await import('@deepseek-ai/cordis')
    const rootCtx = new Context()
    const errors: unknown[] = []
    ;(rootCtx as any).on('internal/error', (err: unknown) => { errors.push(err) })

    rootCtx.provide('slots', {
      inject: () => () => undefined,
      register: () => () => undefined,
    })
    rootCtx.provide('locale', {
      register: () => () => undefined,
      bind: () => (key: string) => key,
    })
    rootCtx.provide('modelDirectories', {
      directoryFor: () => ({ store: {}, load: async () => {} }),
    })
    rootCtx.provide('conversation', {
      resolveImage: async () => '',
    })
    rootCtx.provide('sessions', {} as any)

    class MockRemoteService extends Service {
      constructor(ctx: any) {
        super(ctx, 'remote')
      }
    }
    class MockRemoteSessionService extends Service {
      constructor(ctx: any) {
        super(ctx, 'remote:session')
      }
    }
    await rootCtx.plugin(MockRemoteService)
    await rootCtx.plugin(MockRemoteSessionService)

    const fiber = rootCtx.plugin({
      inject,
      apply,
    })
    await fiber

    // Regression check: uninjected property reads (`ctx.remote`,
    // `ctx.remote.session`) on real Cordis Services throw synchronously in
    // `apply` and put the plugin fiber into state 3 (FAILED), which fails
    // `bootClient` with `web boot: 1 entry did not activate`.
    expect(errors).toEqual([])
    expect(fiber.state).toBe(2)
  })

  it('allows accessing remote.session through client context inject', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const rootCtx = new Context()
    rootCtx.provide('slots', {
      inject: () => () => undefined,
      register: () => () => undefined,
    })
    rootCtx.provide('locale', {
      register: () => () => undefined,
      bind: () => (key: string) => key,
    })
    rootCtx.provide('modelDirectories', {
      directoryFor: () => ({ store: {}, load: async () => {} }),
    })
    rootCtx.provide('conversation', {
      resolveImage: async () => '',
    })
    rootCtx.provide('sessions', {} as any)
    rootCtx.provide('remote', { session: {} } as any)
    rootCtx.provide('remote:session', {} as any)

    let capturedCtx: any
    await rootCtx.plugin({
      inject,
      apply(ctx) {
        capturedCtx = ctx
      },
    })

    expect(capturedCtx.remote.session).toBeDefined()
    expect(capturedCtx.sessions).toBeDefined()
  })

  it('allows modelDirectories.directoryFor to access remote.session without throwing', async () => {
    const { Context, Service } = await import('@deepseek-ai/cordis')
    const rootCtx = new Context()
    rootCtx.provide('slots', {
      inject: () => () => undefined,
      register: () => () => undefined,
    })
    rootCtx.provide('locale', {
      register: () => () => undefined,
      bind: () => (key: string) => key,
    })
    rootCtx.provide('conversation', {
      resolveImage: async () => '',
    })
    rootCtx.provide('sessions', {
      scope: () => ({}),
      binding: () => ({ session: { projections: { faceOf: () => ({}) } } }),
      subagentAddress: () => undefined,
    } as any)
    rootCtx.provide('remote', { session: { modelCatalog: async () => ({}) } } as any)
    rootCtx.provide('remote:session', { modelCatalog: async () => ({}) } as any)

    class MockModelDirectoryResolver extends Service {
      constructor(ctx: any) {
        super(ctx, 'modelDirectories')
      }
      directoryFor(sessionId: string) {
        const session = (this.ctx as any).remote.session
        return { session, store: {}, load: async () => {} }
      }
    }
    new MockModelDirectoryResolver(rootCtx)

    let capturedCtx: any
    await rootCtx.plugin({
      inject,
      apply(ctx) {
        capturedCtx = ctx
      },
    })

    expect(() => {
      const dir = capturedCtx.modelDirectories.directoryFor('test-session')
      expect(dir.session).toBeDefined()
    }).not.toThrow()
  })
})
