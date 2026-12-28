// @vitest-environment jsdom
/**
 * Qoder（订阅）设置卡片。
 *
 * 覆盖的是本线路在 UI 上必须成立的五件事，每一件都在别的线路里不成立：
 *
 *   1. 卡片能从自己的 /qoder/api 读口渲染出账号区、额度区与模型清单；
 *   2. 区域选择：全球区与中国站的账号区标题行都有浏览器登录按钮；
 *   3. quota 为 null（没登录 / 没读到）时不崩，且说「还没有读到额度」而不是画 0%；
 *   4. 额度桶画**环形占用读数**（同 chat-ux 上下文占用）加绝对量（剩余/总量 + 单位），缺 used 不编百分比；
 *   5. 缓存区**只有 token 维度**：整页不出现任何金额，没样本就是占位符而不是 0%。
 *
 * 全程 mock fetch，且**只在本线路自己的前缀下应答**：越界的请求直接抛错。
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QODER_PROVIDER_ID,
  QODER_ROUTE_PREFIX,
  type QoderAccountSummaryDto,
  type QoderModelOption,
  type QoderQuotaSnapshotDto,
  type QoderStatusDto,
} from '../src/shared/qoder-contracts.ts'
import { QoderSection } from '../src/client/qoder/QoderSection.tsx'
import { zh } from '../src/client/qoder/locales.ts'

const PREFIX = QODER_ROUTE_PREFIX
/** The plugin-level proxy snapshot every line card reads beside its own routes. */
const PROXY_ROUTE = '/api/dsh-multi-provider/proxy'

/** 一个池内账号。区域是凭据的属性。 */
function account(overrides: Partial<QoderAccountSummaryDto> = {}): QoderAccountSummaryDto {
  return {
    id: 'global:u-1',
    alias: 'me@qoder.com',
    isPrimary: true,
    region: 'global',
    origin: 'device',
    accountName: 'Qoder User',
    ...overrides,
  }
}

/** host 由运行时发现的目录给出的模型行；hint 由 host 生成，客户端一个字都不改写。 */
function model(id: string, overrides: Partial<QoderModelOption> = {}): QoderModelOption {
  return {
    id,
    name: id,
    hint: '',
    enabled: false,
    defaultContextWindow: 1_000_000,
    contextWindow: 1_000_000,
    defaultMaxTokens: 131_072,
    reasoningEfforts: ['low', 'high'],
    thinkingDisableable: true,
    supportsImages: false,
    regions: ['global'],
    description: null,
    ...overrides,
  }
}

/** 三桶齐备的快照。 */
function quota(overrides: Partial<QoderQuotaSnapshotDto> = {}): QoderQuotaSnapshotDto {
  return {
    buckets: [
      { kind: 'personal', total: 1500, used: 300, remaining: 1200, unit: 'Credits' },
      { kind: 'add-on', total: 500, used: null, remaining: 500, unit: 'Credits' },
    ],
    expiresAt: Date.now() + 20 * 24 * 3_600_000,
    quotaExceeded: false,
    upgradeUrl: null,
    fetchedAt: Date.now(),
    region: 'global',
    ...overrides,
  }
}

function status(overrides: Partial<QoderStatusDto> = {}): QoderStatusDto {
  return {
    enabled: true,
    authenticated: true,
    hasCredentials: true,
    providerId: QODER_PROVIDER_ID,
    storagePath: 'DPAPI: /tmp/qoder-credentials.json.dpapi',
    region: 'global',
    account: account(),
    quota: quota(),
    lastFetchedAt: Date.now(),
    quotaError: null,
    models: [
      model('Lite', { enabled: true }),
      model('Ultimate', { enabled: true, supportsImages: true }),
      model('Efficient'),
    ],
    // 出厂状态：不过滤（三态的中间那一格）。
    enabledModelIds: null,
    contextWindowOverrides: {},
    maxTokensOverrides: {},
    defaultReasoningEffort: null,
    login: { status: 'idle' },
    accounts: [account()],
    activeAccountId: 'global:u-1',
    rotationStrategy: 'sequential',
    serving: true,
    conflict: null,
    ...overrides,
  }
}

let root: Root | null = null
let container: HTMLDivElement | null = null
let realFetch: typeof fetch | undefined

/**
 * 挂载卡片；只在本线路前缀下应答，越界请求当场抛错。
 *
 * `answered` 可以按路由给出不同的应答：目录补拉那两条用例需要 `/catalog/refresh`
 * 回一份**不同**的状态（真实目录），否则看不出「模型列表被替换了」。
 */
async function mountSection(payload: QoderStatusDto, options: {
  answered?: (input: { url: string; method: string }) => QoderStatusDto
} = {}): Promise<{
  node: HTMLDivElement
  calls: Array<{ url: string; method: string; body?: unknown }>
}> {
  realFetch ??= globalThis.fetch
  // body 也记下来：模型勾选的三态（null / [] / 白名单）就是靠请求体区分的。
  const calls: Array<{ url: string; method: string; body?: unknown }> = []
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    calls.push({
      url,
      method,
      ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) as unknown } : {}),
    })
    // The per-line proxy card reads the plugin-level snapshot; it is the one
    // request this tab makes outside its own prefix, and it is deliberate.
    if (url === PROXY_ROUTE) {
      return Response.json({ ok: true, value: { lineProxies: {}, noProxy: null, detectedProxy: null, activeProxies: {} } })
    }
    if (!url.startsWith(PREFIX)) throw new Error('unexpected request outside ' + PREFIX + ': ' + url)
    const value = options.answered?.({ url, method }) ?? payload
    return Response.json({ ok: true, value })
  }) as typeof fetch
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(createElement(QoderSection, {})))
  return { node: container, calls }
}

/** 按组标题取出本线路的某个区块（卡片是一串 .dsha-group）。 */
function groupOf(node: HTMLElement, heading: string): HTMLElement {
  return [...node.querySelectorAll<HTMLElement>('.dsha-group')]
    .find((group) => group.querySelector('h3')?.textContent === heading)!
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(async () => {
  await act(async () => {
    try {
      root?.unmount()
    } catch {
      // 已经卸载过。
    }
  })
  root = null
  container?.remove()
  container = null
  if (realFetch !== undefined) globalThis.fetch = realFetch
  realFetch = undefined
})

describe('Qoder 设置卡片', () => {
  it('一个 /status 读口渲染出账号区与模型清单，额度已并入账号卡', async () => {
    const snapshot = quota()
    const { node, calls } = await mountSection(status({ quota: snapshot, accounts: [account({ quotaSnapshot: snapshot })] }))

    // 账号区：共享账号池卡片；区域缩成身份行的小徽标，不再重复账号显示名。
    const card = node.querySelector<HTMLElement>('.dsha-account-card')!
    expect(card).not.toBeNull()
    expect(card.textContent).toContain(zh.regionBadgeGlobal)
    expect(card.textContent).not.toContain('Qoder User')

    // 额度：个人桶与加购桶各一行，绝对量与单位，都在账号卡里面。
    expect(card.textContent).toContain(zh.quotaBucketPersonal)
    expect(card.textContent).toContain(zh.quotaBucketAddOn)
    expect(card.textContent).toContain('Credits')
    expect([...node.querySelectorAll('h3')].map((el) => el.textContent)).not.toContain(zh.quotaSection)

    // 模型区：目录里的每一行都在。
    expect(node.querySelectorAll('.dsh-mcl-option')).toHaveLength(3)

    // 一个网络包都不许发到本线路的前缀之外。
    expect(calls.length).toBeGreaterThan(0)
    // Every call is either this line's own route or the shared proxy snapshot.
    expect(calls.every((call) => call.url.startsWith(PREFIX) || call.url === PROXY_ROUTE)).toBe(true)
  })

  it('账号卡保留简洁额度读数，不再显示周期截止、读取时间和区域三块重复信息', async () => {
    const snapshot = quota()
    const { node } = await mountSection(status({ quota: snapshot, accounts: [account({ quotaSnapshot: snapshot })] }))
    const card = node.querySelector<HTMLElement>('.dsha-account-card')!
    expect(card.querySelector('.dshq-fact-grid')).toBeNull()
    expect(card.textContent).not.toContain(zh.quotaExpiresAt)
    expect(card.textContent).not.toContain(zh.quotaReadAt)
    expect(card.textContent).not.toContain(zh.quotaRegion)
    expect(card.textContent).not.toContain(zh.quotaTotal)
    expect(card.textContent).not.toContain(zh.quotaUsed)
  })

  it('上游说额度已用尽时，账号卡里的额度块先说这件事，并给出上游给的升级页', async () => {
    const snapshot = quota({
      // 三只桶都是 0：数字上看不出「用尽了」，只有上游明说的那个事实能说清。
      buckets: [{ kind: 'personal', total: 0, used: 0, remaining: 0, unit: 'Credits' }],
      quotaExceeded: true,
      upgradeUrl: 'https://qoder.com/pricing?client=qoder',
    })
    const { node } = await mountSection(status({ quota: snapshot, accounts: [account({ quotaSnapshot: snapshot })] }))
    const card = node.querySelector<HTMLElement>('.dsha-account-card')!
    expect(card.textContent).toContain(zh.quotaExceeded)
    const link = card.querySelector<HTMLAnchorElement>('a[href="https://qoder.com/pricing?client=qoder"]')
    expect(link).not.toBeNull()
    expect(link!.textContent).toBe(zh.quotaUpgradeLink)
  })

  it('上游没说额度用尽时，账号卡里的额度块不多这句话', async () => {
    const snapshot = quota()
    const { node } = await mountSection(status({ quota: snapshot, accounts: [account({ quotaSnapshot: snapshot })] }))
    const card = node.querySelector<HTMLElement>('.dsha-account-card')!
    expect(card.textContent).not.toContain(zh.quotaExceeded)
    expect(card.querySelector('a')).toBeNull()
  })

  it('每一行模型都带能力摘要：窗口 · 输入模态 · 档位 · 输出预算', async () => {
    const payload = status({
      models: [
        model('Lite', { enabled: true }),
        model('Ultimate', { enabled: true, supportsImages: true }),
        model('Efficient', { reasoningEfforts: [], thinkingDisableable: false }),
        // 用户覆盖过的窗口按覆盖值显示（defaultContextWindow 仍是目录值）。
        model('Overridden', { defaultContextWindow: 1_000_000, contextWindow: 200_000 }),
        model('DefaultFallback', { defaultMaxTokens: 32_000, baseMaxTokens: 32_000, maxTokensSource: 'default' }),
      ],
    })
    const { node } = await mountSection(payload)
    const rows = [...node.querySelectorAll<HTMLElement>('.dsh-mcl-option')]
    const hintOf = (id: string) => rows.find((row) => row.title === id)!.querySelector('.dsh-mcl-hint')?.textContent
    // 文本模型：窗口 1M、单模态、两档、输出 131k。
    expect(hintOf('Lite')).toBe('1M · text+image · 档位 Low/High · 输出 131k')
    // 收图的模型如实写 text+image；不按模型名推断。
    expect(hintOf('Ultimate')).toBe('1M · text+image · 档位 Low/High · 输出 131k')
    // 目录没给档位的模型说「无档位」，不是留空也不是套默认三档。
    expect(hintOf('Efficient')).toBe('1M · text+image · 无档位 · 输出 131k')
    expect(hintOf('Overridden')).toContain('200k ·')
    expect(hintOf('DefaultFallback')).toBe('1M · text+image · 档位 Low/High · 默认输出 32k')
  })

  it('单次输出上限分组位于上下文窗口之后，支持编辑、校验、单项重置与全部重置', async () => {
    let current = status({
      models: [
        model('Kimi-K3.2-Flash', {
          enabled: true,
          defaultMaxTokens: 32_000,
          baseMaxTokens: 32_000,
          maxTokensSource: 'default',
        }),
        model('Lite', {
          enabled: true,
          defaultMaxTokens: 64_000,
          baseMaxTokens: 32_000,
          maxTokensSource: 'override',
        }),
      ],
      maxTokensOverrides: { Lite: 64_000 },
    })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { node, calls } = await mountSection(current, { answered: () => current })
    try {
      const headings = [...node.querySelectorAll<HTMLElement>('h3')].map((el) => el.textContent)
      expect(headings.indexOf(zh.maxTokensSection)).toBeGreaterThan(headings.indexOf(zh.contextWindowSection))
      expect(headings).not.toContain(zh.quotaSection)

      expect(headings.filter(title => title === zh.maxTokensSection)).toHaveLength(1)
      const maxGroup = groupOf(node, zh.maxTokensSection)
      expect(maxGroup.querySelector('.dsha-context-field-label')?.textContent).toBe(zh.maxTokensSection)
      expect(maxGroup.querySelector('.dsha-context-help')?.getAttribute('aria-label')).toBe(zh.maxTokensHelp)
      expect(maxGroup.textContent).toContain('32k')
      expect(maxGroup.textContent).toContain('兜底预算')

      const kimiRow = () => maxGroup.querySelector<HTMLElement>('[data-model="Kimi-K3.2-Flash"]')!
      const kimiInput = () => kimiRow().querySelector<HTMLInputElement>('input')!
      expect(kimiInput().value).toBe('32K')
      expect(kimiRow().querySelector('button.dsha-context-reset')).toBeNull()

      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        const lite = maxGroup.querySelector<HTMLInputElement>('[data-model="Lite"] input')!
        setter.call(lite, '80K')
        lite.dispatchEvent(new Event('input', { bubbles: true }))
        setter.call(kimiInput(), '2M')
        kimiInput().dispatchEvent(new Event('input', { bubbles: true }))
      })
      const saveChanges = [...maxGroup.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent === '保存更改')!
      await act(async () => { saveChanges.click() })
      expect(maxGroup.querySelector('[role="alert"]')?.textContent).toContain('2M')
      const lite = maxGroup.querySelector<HTMLInputElement>('[data-model="Lite"] input')!
      expect(lite.value).toBe('80K')
      await act(async () => {
        setter.call(lite, '64K')
        lite.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(calls.filter((call) => call.url === PREFIX + '/settings')).toHaveLength(0)

      current = status({
        ...current,
        models: [
          model('Kimi-K3.2-Flash', {
            enabled: true,
            defaultMaxTokens: 100_000,
            baseMaxTokens: 32_000,
            maxTokensSource: 'override',
          }),
          current.models[1]!,
        ],
        maxTokensOverrides: { Lite: 64_000, 'Kimi-K3.2-Flash': 100_000 },
      })
      await act(async () => {
        setter.call(kimiInput(), '100k')
        kimiInput().dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => { saveChanges.click() })
      expect(calls.filter((call) => call.url === PREFIX + '/settings').at(-1)?.body)
        .toEqual({ maxTokensOverrides: { 'Kimi-K3.2-Flash': 100_000 } })
      expect(kimiInput().value).toBe('100K')
      expect(kimiRow().querySelector<HTMLButtonElement>('button.dsha-context-reset')?.disabled).toBe(false)

      current = status({
        ...current,
        models: [
          model('Kimi-K3.2-Flash', {
            enabled: true,
            defaultMaxTokens: 32_000,
            baseMaxTokens: 32_000,
            maxTokensSource: 'default',
          }),
          current.models[1]!,
        ],
        maxTokensOverrides: { Lite: 64_000 },
      })
      await act(async () => { kimiRow().querySelector<HTMLButtonElement>('button.dsha-context-reset')!.click() })
      expect(calls.filter((call) => call.url === PREFIX + '/settings').at(-1)?.body)
        .toEqual({ maxTokensOverrides: { 'Kimi-K3.2-Flash': null } })
      expect(kimiInput().value).toBe('32K')

      current = status({
        ...current,
        models: [
          current.models[0]!,
          model('Lite', {
            enabled: true,
            defaultMaxTokens: 32_000,
            baseMaxTokens: 32_000,
            maxTokensSource: 'default',
          }),
        ],
        maxTokensOverrides: {},
      })
      const resetAll = [...maxGroup.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent === zh.contextWindowResetAll)!
      await act(async () => { resetAll.click() })
      expect(confirmSpy).toHaveBeenCalledWith(zh.maxTokensResetAllConfirm)
      expect(calls.filter((call) => call.url === PREFIX + '/settings').at(-1)?.body)
        .toEqual({ maxTokensOverrides: { Lite: null } })
    } finally {
      confirmSpy.mockRestore()
    }
  })

  it('模型勾选走三态：「全不选」提交空数组（全关），「全选」提交全部 id', async () => {
    // 出厂 null = 不过滤：目录里的每一行都勾着，所以「全不选」必须可点。
    const payload = status({ models: ['Lite', 'Ultimate', 'Efficient'].map((id) => model(id, { enabled: true })) })
    const { node, calls } = await mountSection(payload)
    const actions = [...node.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')]
    const clear = actions.find((button) => button.textContent === zh.unselectAll)!
    const select = actions.find((button) => button.textContent === zh.selectAll)!

    expect(clear.disabled).toBe(false)
    expect(select.disabled).toBe(true)

    await act(async () => clear.click())
    const cleared = calls.filter((call) => call.url === PREFIX + '/settings')
    // 空数组是「全部模型都不可用」，不是「回到不过滤」。
    expect(cleared[cleared.length - 1]?.body).toEqual({ enabledModelIds: [] })

  })

  it('「全选」在「全关」状态下提交全部 id，把模型全部恢复', async () => {
    // host 回的是「全关」：状态里的每一行都不勾，此时「全选」才是可点的那一个。
    const payload = status({
      enabledModelIds: [],
      models: ['Lite', 'Ultimate', 'Efficient'].map((id) => model(id, { enabled: false })),
    })
    const { node, calls } = await mountSection(payload)
    const select = [...node.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')]
      .find((button) => button.textContent === zh.selectAll)!
    expect(select.disabled).toBe(false)
    await act(async () => select.click())
    const posts = calls.filter((call) => call.url === PREFIX + '/settings')
    expect(posts[posts.length - 1]?.body).toEqual({ enabledModelIds: payload.models.map((model) => model.id) })
  })

  it('模型行的单勾在「不过滤」时先物化成显式白名单，否则这一勾会被读回全开', async () => {
    const payload = status()
    const { node, calls } = await mountSection(payload)
    await act(async () => node.querySelector<HTMLButtonElement>('.dsh-mcl-option[title="Lite"]')?.click())
    const posts = calls.filter((call) => call.url === PREFIX + '/settings')
    // Lite 原本是勾着的，这一下把它关掉：结果是「其余两个」的显式白名单。
    expect(posts[posts.length - 1]?.body).toEqual({ enabledModelIds: ['Ultimate'] })
  })

  it('账号区标题行只保留浏览器登录按钮，不再有导入本机 CLI 登录态入口', async () => {
    const { node } = await mountSection(status())
    const head = [...node.querySelectorAll<HTMLElement>('.dsha-grouphead')]
      .find((entry) => entry.querySelector('.dsha-account-add-actions'))!
    expect(head).toBeDefined()
    const actions = [...head.querySelectorAll<HTMLButtonElement>('button.dsha-btn')]
    expect(actions.map((button) => button.textContent)).toEqual([zh.addAccount])
    expect(actions).toHaveLength(1)
    expect(node.textContent).not.toContain(zh.adopt)
    // idle 时不渲染登录流程块（临时内容不占版面）。
    expect(node.querySelector('.dshq-flow')).toBeNull()
    // 手动粘贴 PAT 入口也已删除。
    expect(node.querySelector('.dshq-paste')).toBeNull()
    expect(node.textContent).not.toContain(zh.manualPasteSection)
  })

  it('登录完成提示、完成时间和独立额度区都不再渲染', async () => {
    const snapshot = quota()
    const { node } = await mountSection(status({
      quota: snapshot,
      accounts: [account({ quotaSnapshot: snapshot })],
      login: { status: 'complete', region: 'global', uid: 'u-complete', completedAt: Date.now() },
    }))
    expect(node.querySelector('.dshq-flow')).toBeNull()
    expect(node.textContent).not.toContain(zh.loginComplete)
    expect(node.textContent).not.toContain(zh.loginCompletedAt.split('{')[0])
    expect([...node.querySelectorAll('h3')].map((el) => el.textContent)).not.toContain(zh.quotaSection)
  })

  it('中国站也有浏览器登录按钮', async () => {
    // 账号与「下一次登录」都在中国站。
    const { node } = await mountSection(status({
      region: 'cn',
      account: account({ region: 'cn' }),
      accounts: [account({ region: 'cn' })],
    }))
    const head = [...node.querySelectorAll<HTMLElement>('.dsha-grouphead')]
      .find((entry) => entry.querySelector('.dsha-account-add-actions'))!
    const actions = [...head.querySelectorAll<HTMLButtonElement>('button.dsha-btn')]
    expect(actions.map((button) => button.textContent)).toEqual([zh.addAccount])
  })

  it('pending 时只显示简短的“正在登录...”提示，不铺陈进度与过期信息', async () => {
    const { node } = await mountSection(status({
      login: {
        status: 'pending',
        region: 'global',
        authorizeUrl: 'https://qoder.com/device/selectAccounts?sourceType=CLI',
        progress: '等待浏览器授权…（每 2 秒查询一次）',
        pollIntervalSec: 2,
        expiresAt: Date.now() + 600_000,
      },
    }))
    const flow = node.querySelector('.dshq-flow')!
    expect(flow.textContent).toBe('正在登录...')
    expect(flow.textContent).not.toContain('授权页面')
    expect(flow.textContent).not.toContain('qoder.com/device')
    expect(flow.querySelector('a, button, code')).toBeNull()
  })

  it('quota 为 null 时账号卡说「尚无配额数据」而不是画 0%', async () => {
    const { node } = await mountSection(status({ quota: null }))
    expect(node.querySelector('.dsha-page')).not.toBeNull()
    expect(node.querySelectorAll('.dsh-mcl-option')).toHaveLength(3)
    const quota = node.querySelector<HTMLElement>('.dsha-account-quota')!
    expect(quota.textContent).toContain(zh.quotaNone)
    // 「没数据」不得被渲染成「用完了」。
    expect(quota.textContent).not.toContain('0%')
    expect(quota.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('账号卡额度用环形剩余读数：80% 环加绝对量，used 缺失时不画百分比', async () => {
    const snapshot = quota()
    const { node } = await mountSection(status({ quota: snapshot, accounts: [account({ quotaSnapshot: snapshot })] }))
    const quotaGroup = node.querySelector<HTMLElement>('.dsha-account-quota')!
    // 个人桶：1200 / 1500 Credits，已用 20%、剩余 80%。
    expect(quotaGroup.textContent).toContain('1,200')
    expect(quotaGroup.textContent).toContain('1,500')
    const rows = [...quotaGroup.querySelectorAll<HTMLElement>('.dshq-quota-row')]
    const personalRow = rows.find((row) => row.textContent?.includes(zh.quotaBucketPersonal))!
    expect(personalRow.querySelector('.dshq-quota-percent')?.textContent).toBe('80%')
    expect(personalRow.querySelector('.dshq-quota-ring')).not.toBeNull()
    const meter = personalRow.querySelector<HTMLElement>('[role="progressbar"]')!
    expect(meter.getAttribute('aria-valuenow')).toBe('80')
    expect(meter.getAttribute('aria-label')).toContain(zh.quotaRemaining + ' 80%')
    // 加购桶的 used 缺失：不猜百分比，也没有占用环。
    const addOnRow = rows.find((row) => row.textContent?.includes(zh.quotaBucketAddOn))!
    expect(addOnRow.textContent).not.toContain('%')
    expect(addOnRow.querySelector('.dshq-quota-percent')).toBeNull()
    expect(addOnRow.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('两个账号各自显示自己的 quotaSnapshot，不共用同一份', async () => {
    const g = quota({ buckets: [{ kind: 'personal', total: 1000, used: 250, remaining: 750, unit: 'Credits' }], region: 'global' })
    const c = quota({ buckets: [{ kind: 'personal', total: 2000, used: 0, remaining: 2000, unit: 'Credits' }], region: 'cn' })
    const { node } = await mountSection(status({
      quota: null,
      accounts: [account({ id: 'g-1', quotaSnapshot: g }), account({ id: 'c-1', region: 'cn', quotaSnapshot: c })],
    }))
    const cards = [...node.querySelectorAll<HTMLElement>('.dsha-account-card')]
    expect(cards).toHaveLength(2)
    expect(cards[0]!.textContent).toContain('750')
    expect(cards[0]!.textContent).toContain('1,000')
    expect(cards[1]!.textContent).toContain('2,000')
  })

  /**
   * 「进来就自动拿到账号真实可用的模型」的客户端一半。
   *
   * host 的 /status 只读缓存，首屏因此常常拿到随包兜底表；它同时用
   * catalogRefreshing 告诉卡片「真实目录马上到」。卡片要做的不是等 60 秒轮询，
   * 而是静默补拉一次。三条一起钉住：确实补拉了、模型列表被替换了、而且这条
   * 路径上没有 busy 也没有错误。
   */
  it('首屏拿到兜底目录时静默补拉一次，并用真实目录替换模型列表', async () => {
    const bundled = ['Lite', 'Ultimate', 'Efficient'].map((id) => model(id, { enabled: true }))
    const real = ['Qwen3.8-Max', 'Qwen3.7-Plus'].map((id) => model(id, { enabled: true }))
    const { node, calls } = await mountSection(
      status({ models: bundled, catalogRefreshing: true }),
      {
        answered: ({ url }) => (url.endsWith('/catalog/refresh')
          ? status({ models: real, catalogRefreshing: false })
          : status({ models: bundled, catalogRefreshing: true })),
      },
    )

    // 补拉发生了，而且是本线路的目录刷新路由。
    const pulls = calls.filter((call) => call.url === PREFIX + '/catalog/refresh')
    expect(pulls).toHaveLength(1)

    // 模型列表被真实目录替换了。
    expect(node.querySelectorAll('.dsh-mcl-option')).toHaveLength(2)
    expect(node.textContent).toContain('Qwen3.8-Max')

    // 静默：没有弹出任何错误块（这条路径不设 busy、不报错）。
    expect(node.querySelector('.dsha-error')).toBeNull()
  })

  it('已经拉过就不再拉：catalogRefreshing 一直是 true 也只补一次', async () => {
    // 上游目录一直取不到的情形：host 每一拍都说「还在刷新」，而缓存仍然是空的。
    // 没有「只试一次」的护栏，这里会变成每一拍都补拉一次。
    const bundled = [model('Lite', { enabled: true })]
    const { node, calls } = await mountSection(
      status({ models: bundled, catalogRefreshing: true }),
      {
        answered: () => status({ models: bundled, catalogRefreshing: true }),
      },
    )
    expect(calls.filter((call) => call.url === PREFIX + '/catalog/refresh')).toHaveLength(1)

    // 让 60 秒轮询与可见性切换各走一拍：补拉次数必须还是 1。
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    vi.useFakeTimers()
    try {
      await act(async () => {
        vi.advanceTimersByTime(60_000)
      })
    } finally {
      vi.useRealTimers()
    }
    // 这一条断言是上一句的前提：没有它，一次都没轮询过的测试同样「只拉了 1 次」，
    // 那就什么也没证明。
    expect(calls.filter((call) => call.url === PREFIX + '/status').length).toBeGreaterThan(1)
    expect(calls.filter((call) => call.url === PREFIX + '/catalog/refresh')).toHaveLength(1)
    // 卡片没有因为「目录没到」而报错：兜底表继续渲染。
    expect(node.querySelectorAll('.dsh-mcl-option')).toHaveLength(1)
  })

  it('缓存区只有 token 维度：不出现任何金额，没样本就是占位符', async () => {
    const withStats = await mountSection(status({
      cacheStats: { cacheReadTokens: 600, missedInputTokens: 400, cacheWriteTokens: 0, requests: 3 },
    }))
    const cacheGroup = groupOf(withStats.node, zh.cacheSection)
    const text = cacheGroup.textContent ?? ''
    expect(text).toContain(zh.cacheReadTokens)
    expect(text).toContain('600')
    expect(text).toContain('400')
    expect(text).toContain('60%')
    // 整页没有金额：订阅没有公开的 token 单价，$ 符号一个都不该出现。
    expect(text).not.toContain('$')
    await act(async () => root!.unmount())
    root = null
    container?.remove()
    container = null

    const noStats = await mountSection(status())
    const emptyGroup = groupOf(noStats.node, zh.cacheSection)
    expect(emptyGroup.textContent).toContain(zh.cacheEmpty)
    expect(emptyGroup.textContent).not.toContain('0%')
  })

  it('SOTA 开关行画出当前值，点一下就提交一个开关补丁', async () => {
    const { node, calls } = await mountSection(status({ sotaModelsRequireCredits: true }))
    const modelsGroup = groupOf(node, zh.modelsSection)
    const row = [...modelsGroup.querySelectorAll<HTMLElement>('.dshq-switch-row')]
      .find((element) => element.textContent?.includes(zh.sotaModelsRequireCredits))!
    expect(row).toBeDefined()
    expect(row.querySelector('input')?.checked).toBe(true)
    // 说明文字与标题在同一行里：开关说的是什么，用户不用去别处找。
    expect(row.textContent).toContain(zh.sotaModelsRequireCreditsHint)

    await act(async () => {
      row.querySelector('input')!.click()
    })
    const settings = calls.filter((call) => call.url === PREFIX + '/settings')
    expect(settings.at(-1)?.body).toEqual({ sotaModelsRequireCredits: false })
  })

  it('倍率画在模型行尾；上游没声明时整格不画（不补一个 1×），错峰横幅只在有价格时出现', async () => {
    const priced = await mountSection(status({
      models: [
        model('Lite', { enabled: true, priceFactor: 0.16 }),
        model('Free', { enabled: true, priceFactor: 0 }),
        model('Unknown', { enabled: true }),
      ],
    }))
    const metas = [...priced.node.querySelectorAll<HTMLElement>('.dsh-mcl-meta')].map((element) => element.textContent)
    expect(metas).toEqual(['0.16×', zh.modelRowFree])
    // 有价格才谈错峰：这是目录之外的另一半事实。
    expect(priced.node.querySelector('.dshq-promotion')).not.toBeNull()
    await act(async () => root!.unmount())
    root = null
    container?.remove()
    container = null

    const unpriced = await mountSection(status())
    expect(unpriced.node.querySelectorAll('.dsh-mcl-meta')).toHaveLength(0)
    expect(unpriced.node.querySelector('.dshq-promotion')).toBeNull()
  })

  it('签到开启后多出一个「全号池自动领取」开关行，关闭时不渲染', async () => {
    const on = await mountSection(status({ checkinEnabled: true, checkinAutoClaim: true }))
    const checkinGroup = groupOf(on.node, zh.checkinTitle)
    expect(checkinGroup.textContent).toContain(zh.checkinAutoToggle)
    await act(async () => root!.unmount())
    root = null
    container?.remove()
    container = null

    const off = await mountSection(status({ checkinEnabled: false }))
    const offGroup = groupOf(off.node, zh.checkinTitle)
    expect(offGroup.textContent).not.toContain(zh.checkinAutoToggle)
  })
})
