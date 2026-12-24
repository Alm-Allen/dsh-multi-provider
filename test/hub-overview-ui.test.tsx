// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { HubOverview, cardAnnotation, HUB_SEARCH_DEBOUNCE_MS, fuzzyMatchProvider, HUB_PROVIDER_ORDER_STORAGE_KEY } from '../src/client/hub/HubOverview.tsx'
import { BrandTile, BRAND_ART_RATIO, PROVIDER_BRANDS } from '../src/client/hub/brand-icons.tsx'
import { PROVIDER_LOGOS } from '../src/client/hub/provider-logo-assets.ts'
import { WORKBUDDY_LOGO_SRC } from '../src/client/hub/workbuddy-logo.ts'
import { HUB_PROVIDERS, hubCardName } from '../src/client/hub/providers.tsx'
import { zh } from '../src/client/locales.ts'
import type { HubOverviewDto, HubProviderSummaryDto } from '../src/shared/hub-contracts.ts'

const t = ((key: keyof typeof zh) => zh[key]) as never

function summary(id: string, overrides: Partial<HubProviderSummaryDto> = {}): HubProviderSummaryDto {
  return {
    id,
    providerId: `${id}-provider`,
    canToggle: id !== 'ollama',
    enabled: true,
    accountCount: 0,
    authenticated: false,
    enabledModelCount: null,
    totalModelCount: null,
    ...overrides,
  }
}

function overviewDto(): HubOverviewDto {
  return {
    providers: [
      summary('chatgpt', { accountCount: 2, authenticated: true, enabledModelCount: 2, totalModelCount: 11 }),
      summary('command-code', { enabled: false, accountCount: 1 }),
      summary('kimi-code'),
      summary('minimax-code', { error: true }),
      summary('glm-coding-plan'),
      summary('claude'),
      summary('ollama', { canToggle: false, accountCount: 3, authenticated: true }),
      summary('step-code'),
      summary('cline-pass'),
      summary('qoder'),
      summary('opendesign'),
    ],
  }
}

describe('hub overview card annotation', () => {
  const descriptor = (id: string) => HUB_PROVIDERS.find((provider) => provider.id === id)!

  it('joins accounts and model counts, and leads with the disabled state', () => {
    expect(cardAnnotation(summary('chatgpt', { accountCount: 2, enabledModelCount: 2, totalModelCount: 11 }), descriptor('chatgpt'), t))
      .toBe('2 个账号 · 2/11 个模型可用')
    expect(cardAnnotation(summary('command-code', { enabled: false, accountCount: 1 }), descriptor('command-code'), t))
      .toBe('已停用 · 1 个账号')
    expect(cardAnnotation(summary('kimi-code'), descriptor('kimi-code'), t)).toBe(zh.hubNoAccounts)
    // A line whose summary failed to load says so, in place of guessed counts.
    expect(cardAnnotation(summary('minimax-code', { error: true }), descriptor('minimax-code'), t)).toBe(zh.hubStatusFailed)
    // Nothing loaded yet: a quiet placeholder, not a lie.
    expect(cardAnnotation(undefined, descriptor('chatgpt'), t)).toBe('…')
  })
})
describe('the Qoder card mark', () => {
  it('renders the official app icon instead of the old monogram', () => {
    const markup = renderToStaticMarkup(<BrandTile id="qoder" />)
    // The vendor's own 412×412 PNG, inlined as a data URI. The previous version
    // drew a letter Q because a 73 KB favicon "was too big to inline" — that
    // reading was of a URL that now serves the site's HTML, and the real icon is
    // 5 KB, so the fallback no longer has a reason to exist.
    expect(markup).toContain('data:image/png;base64,')
    expect(markup).toContain('dsh-hub-brand-image')
    expect(markup).not.toContain('dsh-hub-brand-mono')
    expect(markup).toContain('#F3F3F3')
  })
})

describe('the OpenDesign card mark', () => {
  it('renders the official logo-mark and no monogram', () => {
    const markup = renderToStaticMarkup(<BrandTile id="opendesign" />)
    expect(markup).toContain('data:image/svg+xml;base64,')
    expect(markup).toContain('dsh-hub-brand-image')
    expect(markup).not.toContain('dsh-hub-brand-mono')
    expect(markup).toContain('--dsh-hub-brand:#EFF8E9')
    expect(markup).toContain('--dsh-hub-brand-dark-filter:invert(1)')
  })
})

describe('the Claude API card', () => {
  it('sits immediately after the Claude card', () => {
    // The one deliberate mid-list insertion (a user decision): every other line
    // is appended, this one belongs next to the card whose vendor it shares.
    const ids = HUB_PROVIDERS.map((provider) => provider.id)
    expect(ids.indexOf('claude')).toBeGreaterThanOrEqual(0)
    expect(ids.indexOf('claude-api')).toBe(ids.indexOf('claude') + 1)
  })

  it('shares the official Claude logo, tile and dark contrast with its API sibling', () => {
    const markup = renderToStaticMarkup(<BrandTile id="claude-api" />)
    expect(markup).toBe(renderToStaticMarkup(<BrandTile id="claude" />))
    expect(markup).toContain('dsh-hub-brand-image')
    expect(markup).toContain('data:image/svg+xml;base64,')
    expect(markup).toContain('--dsh-hub-brand:#D97757')
    expect(markup).not.toContain('dsh-hub-brand-mono')
    expect(PROVIDER_BRANDS['claude-api'].image?.src).toBe(PROVIDER_BRANDS.claude.image?.src)
  })
})

describe('official provider marks', () => {
  it('covers every provider line with official artwork and leaves no monogram placeholder', () => {
    const missing = HUB_PROVIDERS.filter((provider) =>
      renderToStaticMarkup(<BrandTile id={provider.id} />).includes('dsh-hub-brand-mono'))
    expect(missing.map((provider) => provider.id)).toEqual([])
  })
})

describe('brand artwork sizing', () => {
  it('puts official marks in centered artwork boxes, with only MOSSBRIDGE raised to 75%', () => {
    expect(BRAND_ART_RATIO).toBe(0.6)
    for (const provider of HUB_PROVIDERS) {
      const markup = renderToStaticMarkup(<BrandTile id={provider.id} size={28} />)
      expect(markup).toContain('class="dsh-hub-brand-art"')
      const artBoxSize = provider.id === 'relayone' ? 21 : 17
      expect(markup).toContain(`style="width:${artBoxSize}px;height:${artBoxSize}px`)
    }
    expect(PROVIDER_BRANDS.relayone.artRatio).toBe(0.75)
  })

  it('uses a contain box for every official logo with no crop or transform scaling', () => {
    for (const provider of HUB_PROVIDERS) {
      const markup = renderToStaticMarkup(<BrandTile id={provider.id} size={28} />)
      expect(markup).toContain('dsh-hub-brand-image')
      expect(markup).toContain('object-fit:contain')
      expect(markup).not.toContain('object-fit:cover')
      expect(markup).not.toContain('transform:scale')
      expect(PROVIDER_BRANDS[provider.id].mark).toBeUndefined()
    }
    expect(renderToStaticMarkup(<BrandTile id="qianwen-token-plan" size={28} />)).not.toContain('transform:scale')
  })

  it('applies dark-theme filters only to the official logos that need one', () => {
    expect(renderToStaticMarkup(<BrandTile id="opendesign" size={28} />)).toContain('--dsh-hub-brand-dark-filter:invert(1)')
    expect(renderToStaticMarkup(<BrandTile id="copilot" size={28} />)).toContain('--dsh-hub-brand-dark-filter:invert(1)')
    expect(renderToStaticMarkup(<BrandTile id="alibaba-token-plan" size={28} />)).toContain('--dsh-hub-brand-dark-filter:brightness(7)')
    expect(renderToStaticMarkup(<BrandTile id="chatgpt" size={28} />)).toContain('--dsh-hub-brand-dark-filter:none')
  })

  it('uses the WorkBuddy product logo rather than a model-brand mark', () => {
    expect(PROVIDER_BRANDS.workbuddy.image?.src).toBe(WORKBUDDY_LOGO_SRC)
    expect(PROVIDER_BRANDS.workbuddy.mark).toBeUndefined()
    expect(renderToStaticMarkup(<BrandTile id="workbuddy" size={28} />)).toContain('object-fit:contain')
  })

  it('uses Xiaomi corporate rounded-square mi logo for the Xiaomi line', () => {
    expect(PROVIDER_BRANDS['xiaomi-mimo'].image?.src).toBe(PROVIDER_LOGOS.xiaomi)
    expect(PROVIDER_BRANDS['xiaomi-mimo'].mark).toBeUndefined()
    expect(PROVIDER_LOGOS.xiaomi).toMatch(/^data:image\/png;base64,/)
    const bytes = Buffer.from(PROVIDER_LOGOS.xiaomi.split(',')[1], 'base64')
    expect(bytes.length).toBe(4594)
    expect(bytes.readUInt32BE(16)).toBe(196)
    expect(bytes.readUInt32BE(20)).toBe(196)
  })
})

describe('the MOSSBRIDGE card mark', () => {
  it('uses the supplied gradient logo instead of the old flat-colour mark', () => {
    const src = PROVIDER_BRANDS.relayone.image?.src ?? ''
    expect(src.startsWith('data:image/svg+xml;base64,')).toBe(true)
    const svg = Buffer.from(src.split(',')[1] ?? '', 'base64').toString('utf8')
    expect(svg).toContain('viewBox="0 0 32 32"')
    expect(svg).toContain('id="wc-brand-back"')
    expect(svg).toContain('id="wc-brand-front"')
    expect(svg).toContain('stroke="#FFFFFF"')
    expect(svg).not.toContain('#55D9B5')
  })
})

describe('provider search', () => {
  it('fuzzy-matches in memory by substring, word order, initials and small typos', () => {
    expect(fuzzyMatchProvider('qwen', 'Qwen Token Plan（千问）', 'qianwen-token-plan')).toBe(true)
    expect(fuzzyMatchProvider('token plan', 'Qwen Token Plan（千问）', 'qianwen-token-plan')).toBe(true)
    expect(fuzzyMatchProvider('gpt api', 'ChatGPT API', 'chatgpt-api')).toBe(true)
    expect(fuzzyMatchProvider('gc', 'GitHub Copilot（订阅）', 'copilot')).toBe(true)
    expect(fuzzyMatchProvider('chatgtp', 'ChatGPT', 'chatgpt')).toBe(true)
    expect(fuzzyMatchProvider('zzzz', 'ChatGPT', 'chatgpt')).toBe(false)
    expect(fuzzyMatchProvider('  ', 'ChatGPT', 'chatgpt')).toBe(true)
  })
})

describe('HubOverview', () => {
  function installMemoryStorage(): void {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      get length() { return values.size },
      clear: () => { values.clear() },
      getItem: (key: string) => values.get(key) ?? null,
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => { values.delete(key) },
      setItem: (key: string, value: string) => { values.set(key, String(value)) },
    })
  }

  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    installMemoryStorage()
    root = createRoot(container)
    localStorage.clear()
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    globalThis.fetch = originalFetch
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mockFetch(overview: HubOverviewDto | null = overviewDto()) {
    const calls: Array<{ url: string; body?: unknown }> = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, ...(init?.body === undefined ? {} : { body: JSON.parse(String(init.body)) }) })
      if (url.includes('/hub/overview')) {
        if (overview === null) return Response.json({ ok: false, error: { code: 'internal', message: 'boom' } }, { status: 500 })
        return Response.json({ ok: true, value: overview })
      }
      return Response.json({ ok: true, value: {} })
    }) as typeof fetch
    return calls
  }

  async function render(onOpen = vi.fn()) {
    await act(async () => root.render(createElement(HubOverview, { t, onOpen } as never)))
    return onOpen
  }

  function cards(): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>('.dsh-hub-card')]
  }

  function cardNamed(name: string): HTMLElement {
    const card = cards().find((entry) => entry.querySelector('.dsh-hub-card-name, .dsh-hub-directory-name')?.textContent === name)
    if (card === undefined) throw new Error('missing card: ' + name)
    return card
  }

  function names(): string[] {
    return cards().map((card) => card.querySelector('.dsh-hub-card-name, .dsh-hub-directory-name')?.textContent ?? '')
  }

  async function setSearch(value: string): Promise<void> {
    const input = container.querySelector<HTMLInputElement>('.dsh-hub-search input')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    await act(async () => { input.dispatchEvent(new Event('input', { bubbles: true })) })
  }

  async function waitForDebounce(): Promise<void> {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, HUB_SEARCH_DEBOUNCE_MS + 25)) })
  }

  it('puts enabled lines in the top tier and the rest in a three-column directory, with names only and no sort controls', async () => {
    mockFetch()
    await render()
    expect(cards()).toHaveLength(HUB_PROVIDERS.length)
    expect(new Set(names())).toEqual(new Set(HUB_PROVIDERS.map((provider) => hubCardName(provider, t as (key: string) => string))))
    expect(container.querySelectorAll('.dsh-hub-active-grid .dsh-hub-card')).toHaveLength(10)
    expect(container.querySelectorAll('.dsh-hub-directory .dsh-hub-card')).toHaveLength(HUB_PROVIDERS.length - 10)
    expect(container.querySelectorAll('.dsh-hub-brand-tile')).toHaveLength(HUB_PROVIDERS.length)
    expect(container.querySelectorAll('.dsh-hub-brand-mono')).toHaveLength(0)
    expect(container.querySelector('.dsh-hub-hint')).toBeNull()
    expect(container.querySelectorAll('.dsh-hub-card-note')).toHaveLength(0)
    expect(container.textContent).not.toContain('个账号')
    expect(container.textContent).not.toContain('暂无账号')
    expect(container.textContent).not.toContain('个模型可用')
    expect(container.textContent).not.toContain('已停用')
    expect(container.textContent).not.toContain('管理排序')
    expect(container.querySelector('.dsh-hub-sort-toggle')).toBeNull()
    expect(container.querySelectorAll('.dsh-hub-drag-handle')).toHaveLength(0)
    expect(container.querySelectorAll('.dsh-hub-proxy-select')).toHaveLength(0)
    expect(cardNamed('Ollama').querySelector('[role="switch"]')).toBeNull()
    expect(container.querySelectorAll('[role="switch"]')).toHaveLength(HUB_PROVIDERS.length - 1)
    // The search field is its own centered row; no control shares it.
    expect(container.querySelector('.dsh-hub-searchbar > .dsh-hub-search')).not.toBeNull()
    expect(container.querySelector('.dsh-hub-searchbar')?.querySelectorAll('button')).toHaveLength(0)
  })

  it('debounces by 200ms and fuzzy-filters both sections; clearing restores all lines', async () => {
    mockFetch()
    await render()
    await setSearch('qwen')
    // Typing changes only the input; the list is still the unfiltered set until the debounce fires.
    expect(container.querySelector<HTMLInputElement>('.dsh-hub-search input')!.value).toBe('qwen')
    expect(cards()).toHaveLength(HUB_PROVIDERS.length)
    await waitForDebounce()
    expect(names()).toEqual(['Qwen Token Plan（千问）'])
    await setSearch('chatgtp')
    await waitForDebounce()
    expect(names()).toEqual(['ChatGPT', 'ChatGPT API'])
    await setSearch('zzzz')
    await waitForDebounce()
    expect(container.querySelector('.dsh-hub-empty')?.textContent).toContain(zh.hubNoMatches)
    const clear = container.querySelector<HTMLButtonElement>('.dsh-hub-empty button')!
    await act(async () => clear.click())
    expect(cards()).toHaveLength(HUB_PROVIDERS.length)
    expect(container.querySelector<HTMLInputElement>('.dsh-hub-search input')!.value).toBe('')
  })

  it('only applies the latest debounced query when input changes quickly', async () => {
    mockFetch()
    await render()
    await setSearch('qwen')
    await setSearch('grok')
    await waitForDebounce()
    expect(names()).toEqual(['Grok'])
  })

  it('drills into the detail page from a card click', async () => {
    mockFetch()
    const onOpen = await render()
    await act(async () => cardNamed('Kimi Code').click())
    expect(onOpen).toHaveBeenCalledWith('kimi-code')
  })

  it('flips the switch optimistically without drilling in', async () => {
    let chatgptEnabled = true
    const calls: Array<{ url: string; body?: unknown }> = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, ...(init?.body === undefined ? {} : { body: JSON.parse(String(init.body)) }) })
      if (url.includes('/hub/overview')) {
        const dto = overviewDto()
        dto.providers[0]!.enabled = chatgptEnabled
        return Response.json({ ok: true, value: dto })
      }
      if (url.includes('/preferences/update')) chatgptEnabled = (JSON.parse(String(init?.body)) as { enabled: boolean }).enabled
      return Response.json({ ok: true, value: {} })
    }) as typeof fetch
    const onOpen = await render()
    const toggle = cardNamed('ChatGPT').querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    await act(async () => toggle.click())
    expect(calls.find((call) => call.url === '/api/dsh-multi-provider/preferences/update')?.body).toEqual({ enabled: false })
    expect(onOpen).not.toHaveBeenCalled()
    expect(cardNamed('ChatGPT').querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('rolls the switch back and keeps the error message as a title when the commit fails', async () => {
    const overview = overviewDto()
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/hub/overview')) return Response.json({ ok: true, value: overview })
      if (url.includes('/settings') || url.includes('/preferences')) return Response.json({ ok: false, error: { code: 'internal', message: 'disk full' } }, { status: 500 })
      return Response.json({ ok: true, value: {} })
    }) as typeof fetch
    await render()
    const toggle = cardNamed('ChatGPT').querySelector<HTMLButtonElement>('[role="switch"]')!
    await act(async () => toggle.click())
    await act(async () => Promise.resolve())
    expect(cardNamed('ChatGPT').querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('true')
    expect(cardNamed('ChatGPT').getAttribute('title')).toContain('disk full')
    expect(cardNamed('ChatGPT').dataset.error).toBe('true')
  })

  it('offers a retry when the overview itself fails to load', async () => {
    const calls = mockFetch(null)
    await render()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('boom')
    const retry = container.querySelector<HTMLButtonElement>('[role="alert"] button')!
    expect(retry.textContent).toBe(zh.retry)
    mockFetch()
    await act(async () => retry.click())
    expect(cards()).toHaveLength(HUB_PROVIDERS.length)
    expect(calls.some((call) => call.url.includes('/hub/overview'))).toBe(true)
  })

  it('still reads a previously saved order, but offers no way to change order on the page', async () => {
    localStorage.setItem(HUB_PROVIDER_ORDER_STORAGE_KEY, JSON.stringify(['kimi-code', 'removed-line', 'kimi-code']))
    mockFetch()
    await render()
    expect(container.querySelector('.dsh-hub-active-grid .dsh-hub-card-name')?.textContent).toBe('Kimi Code')
    expect(names()).toHaveLength(HUB_PROVIDERS.length)
    expect(container.querySelector('.dsh-hub-sort-toggle')).toBeNull()
  })
})
