// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { QianwenTokenPlanSection } from '../src/client/qianwen-token-plan/QianwenTokenPlanSection.tsx'
import { qianwenCacheHitRatio } from '../src/client/qianwen-token-plan/useQianwenSection.ts'
import { BrandTile } from '../src/client/hub/brand-icons.tsx'
import { catalogModelOptions } from '../src/host/qianwen-token-plan/model-catalog.ts'
import { defaultQianwenSettings } from '../src/host/qianwen-token-plan/token-store.ts'
import { QIANWEN_TOKEN_PLAN_PROVIDER_ID, type QianwenQuotaDto, type QianwenStatusDto } from '../src/shared/qianwen-token-plan-contracts.ts'

function makeStatus(): QianwenStatusDto {
  const settings = defaultQianwenSettings()
  return {
    providerId: QIANWEN_TOKEN_PLAN_PROVIDER_ID, enabled: true, authenticated: false, hasCredentials: false, quotaOAuthConfigured: false,
    storagePath: 'Keychain: test', models: catalogModelOptions(settings), contextWindowOverrides: {},
    defaultReasoningEffort: null, cacheEnabled: true, cacheTtl: '5m', thinkingSummary: true,
    imageDetail: 'auto', maxPixels: null, serving: true, conflict: null,
  }
}
let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let current: QianwenStatusDto
let currentQuota: QianwenQuotaDto
const originalFetch = globalThis.fetch
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  current = makeStatus()
  currentQuota = { ok: false, source: 'cli', checkedAt: 1700000000000, code: 'cli-missing' }
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/qianwen-token-plan/api/')) {
      const method = init?.method ?? 'GET'
      if (url.endsWith('/credentials') && method === 'PUT') current = { ...current, authenticated: true, hasCredentials: true }
      if (url.endsWith('/credentials') && method === 'DELETE') current = { ...current, authenticated: false, hasCredentials: false }
      if (url.endsWith('/settings') && method === 'POST') {
        const patch = JSON.parse(String(init?.body)) as Record<string, unknown>
        current = { ...current, ...patch }
        if (Array.isArray(patch.enabledModelIds)) {
          const selected = patch.enabledModelIds as string[]
          current.models = current.models.map(model => ({ ...model, enabled: selected.includes(model.id) }))
        }
      }
      if (url.endsWith('/connection')) return Response.json({ ok: true, value: { connected: true, latencyMs: 1, model: 'qwen4-max', checkedAt: Date.now() } })
      if (url.endsWith('/quota') && method === 'GET') return Response.json({ ok: true, value: currentQuota })
      if (url.endsWith('/login') && method === 'POST') return Response.json({ ok: true, value: { status: 'pending', authUrl: 'https://account.qianwenai.com/sso/OIDCAuth?auth_token=test', startedAt: 1 } })
      if (url.endsWith('/login/status') && method === 'GET') return Response.json({ ok: true, value: { status: 'pending', authUrl: 'https://account.qianwenai.com/sso/OIDCAuth?auth_token=test', startedAt: 1 } })
      return Response.json({ ok: true, value: current })
    }
    return Response.json({ ok: true, value: { lineProxies: {}, noProxy: null, detectedProxy: null, activeProxies: {} } })
  }) as typeof fetch
})
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); globalThis.fetch = originalFetch
})
async function render() { await act(async () => root.render(<QianwenTokenPlanSection />)) }
function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Qwen Token Plan settings UI', () => {
  it('renders a single-key card, all reasoning levels, both TTLs and no account-pool/quota fabrication', async () => {
    await render()
    expect(container.querySelector('.dshqw-account')).not.toBeNull()
    expect(container.querySelector('.dsha-account')).toBeNull()
    expect(container.querySelectorAll('.dshqw-account .dsha-grouphead button')).toHaveLength(1)
    const efforts = [...container.querySelectorAll('select')].find(node => node.getAttribute('aria-label') === '默认推理档位')
    expect([...efforts!.querySelectorAll('option')].map(option => option.getAttribute('value'))).toEqual(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
    const ttl = [...container.querySelectorAll('select')].find(node => node.getAttribute('aria-label') === '缓存 TTL')
    expect([...ttl!.querySelectorAll('option')].map(option => option.getAttribute('value'))).toEqual(['5m', '1h'])
    expect(container.textContent).not.toMatch(/剩余 Credits[:：]?\s*\d/)
  })
  it('saves a key only in the credential request body and refreshes the public status', async () => {
    await render()
    const input = container.querySelector<HTMLInputElement>('input[type="password"]')!
    await act(async () => setInput(input, 'sk-sp-test-secret'))
    await act(async () => container.querySelector<HTMLButtonElement>('.dshqw-key-row button')!.click())
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => String(url).endsWith('/credentials'))
    expect(call?.[1]?.method).toBe('PUT')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ apiKey: 'sk-sp-test-secret' })
    expect(container.textContent).not.toContain('sk-sp-test-secret')
    expect(container.textContent).toContain('已配置套餐专属 API Key')
  })
  it('submits the user-selected TTL and exact reasoning level without auto adjustment', async () => {
    await render()
    const ttl = [...container.querySelectorAll('select')].find(node => node.getAttribute('aria-label') === '缓存 TTL')!
    await act(async () => { ttl.value = '1h'; ttl.dispatchEvent(new Event('change', { bubbles: true })) })
    const effort = [...container.querySelectorAll('select')].find(node => node.getAttribute('aria-label') === '默认推理档位')!
    await act(async () => { effort.value = 'minimal'; effort.dispatchEvent(new Event('change', { bubbles: true })) })
    const bodies = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).endsWith('/settings')).map(call => JSON.parse(String(call[1]?.body)))
    expect(bodies).toContainEqual({ cacheTtl: '1h' })
    expect(bodies).toContainEqual({ defaultReasoningEffort: 'minimal' })
  })
  it('keeps an explicitly empty model selection as all-off', async () => {
    await render()
    const clear = [...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')].find(button => button.textContent === '全不选')!
    await act(async () => clear.click())
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => String(url).endsWith('/settings'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ enabledModelIds: [] })
    expect(container.querySelectorAll('.dsh-mcl-option[aria-checked="true"]')).toHaveLength(0)
  })
  it('selects the 1214 snapshot independently of the Flash alias and 1017', async () => {
    current.models = current.models.map(model => ({ ...model, enabled: false }))
    await render()
    const snapshot = container.querySelector<HTMLButtonElement>('.dsh-mcl-option[title="deepseek-v4.1-flash-1214"]')!
    expect(snapshot.textContent).toContain('DeepSeek V4.1 Flash 1214')
    await act(async () => snapshot.click())

    const call = vi.mocked(globalThis.fetch).mock.calls.find(([url]) => String(url).endsWith('/settings'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ enabledModelIds: ['deepseek-v4.1-flash-1214'] })
    expect([...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-option[aria-checked="true"]')].map(button => button.title))
      .toEqual(['deepseek-v4.1-flash-1214'])
  })
  it('renders no local stats block for a zero cache denominator', async () => {
    current.cacheStats = { requests: 1, missedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, outputTokens: 0, reasoningTokens: 0, encryptedReplays: 0, missingEncryptedContent: 0 }
    expect(qianwenCacheHitRatio(current.cacheStats)).toBeNull()
    await render()
    expect(container.querySelector('.dshqw-stats')).toBeNull()
    expect(container.querySelector('.dshqw-cache .dsha-grouphead button')).toBeNull()
    expect(container.querySelector('.dshqw-cache .dsha-grouphead a.dsha-btn')).not.toBeNull()
    expect(container.querySelector('.dshqw-vision-row [role=tooltip]')?.textContent).toContain('65536 至 16777216')
    expect(container.querySelector('.dshqw-cache')?.textContent).not.toContain('0%')
    expect(container.querySelector('.dshqw-cache')?.textContent).not.toContain('缓存命中率')
  })
  it('uses the official Qianwen image and no monogram', () => {
    const markup = renderToStaticMarkup(<BrandTile id="qianwen-token-plan" />)
    expect(markup).toContain('data:image/png;base64,')
    expect(markup).not.toContain('dsh-hub-brand-mono')
  })
  it('shows the official Qwen plan balance rounded to two decimal places', async () => {
    currentQuota = { ok: true, source: 'cli', checkedAt: 1700000000000, planName: 'Token Plan 个人版', status: 'VALID', totalCredits: '63028.84805624', remainingCredits: '52821.30805624', usedPercent: 16.2, resetsAt: 1798761600000 }
    await render()
    const card = container.querySelector('.dshqw-quota-card')
    expect(card?.getAttribute('data-quota-source')).toBe('cli')
    expect(card?.textContent).toContain('剩余额度 52821.31 Credits')
    expect(card?.textContent).toContain('总额度 63028.85 Credits')
    expect(card?.textContent).toContain('剩余 83.8%')
    expect(card?.textContent).not.toContain('已用 16.2%')
    expect(card?.querySelector<HTMLElement>('.dshqw-quota-fill')?.style.width).toBe('83.8%')
    expect(card?.textContent).not.toContain('来源：')
  })
  it('shows the official account failure instead of a fake zero balance', async () => {
    await render()
    expect(container.querySelector('.dshqw-quota-unavailable')?.textContent).toContain('尚未登录官方 Qwen 账号')
    expect(container.querySelector('.dshqw-quota-unavailable')?.textContent).not.toContain('控制台 Cookie')
    expect(container.textContent).not.toMatch(/剩余额度\s*0/)
  })
  it('offers official sign-in and refresh without a source selector or Cookie form', async () => {
    current = { ...current, quotaOAuthConfigured: true }
    await render()
    const section = container.querySelector('.dshqw-quota')!
    expect(section.querySelector('select, input')).toBeNull()
    expect(section.textContent).not.toMatch(/Cookie|余额查询来源/)
    expect(section.textContent).toContain('切换 Qwen 账号')
    expect([...section.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === '切换 Qwen 账号')?.classList.contains('dsha-btn-primary')).toBe(true)
    expect(section.textContent).toContain('刷新余额')
  })
  it('starts the built-in official Qwen device login and exposes the verification link', async () => {
    current = { ...current, authenticated: true, hasCredentials: true }
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await render()
    const button = [...container.querySelectorAll<HTMLButtonElement>('.dshqw-quota-cli-login button')].find(item => item.textContent === '登录官方 Qwen 账号')!
    await act(async () => button.click())
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => String(url).endsWith('/login'))
    expect(call?.[1]?.method).toBe('POST')
    expect(open).toHaveBeenCalledWith('https://account.qianwenai.com/sso/OIDCAuth?auth_token=test', '_blank', 'noopener,noreferrer')
    expect(container.textContent).toContain('请在新打开的 Qwen 登录页完成授权')
    expect(container.querySelector('.dshqw-quota-cli-login a')?.getAttribute('href')).toContain('account.qianwenai.com')
    open.mockRestore()
  })
})
