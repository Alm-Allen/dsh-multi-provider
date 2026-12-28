// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { QianwenTokenPlanComposerQuota, selectQianwenComposerBalanceFacts } from '../src/client/qianwen-token-plan/QianwenTokenPlanComposerQuota.tsx'
import { formatQianwenCredit } from '../src/client/qianwen-token-plan/quota-format.ts'
import { zh } from '../src/client/qianwen-token-plan/locales.ts'
import type { QianwenQuotaDto } from '../src/shared/qianwen-token-plan-contracts.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({ Tooltip: ({ children }: { children: unknown }) => children }))

const quota: QianwenQuotaDto = {
  ok: true, source: 'cli', checkedAt: Date.parse('2030-06-15T00:00:00Z'), planName: 'Essential', status: 'active',
  totalCredits: '45000', remainingCredits: '31872.889352', usedPercent: 29.171356995555552, resetsAt: Date.parse('2030-07-01T00:00:00Z'),
}
const t = ((key: keyof typeof zh) => zh[key]) as never

function directoryFor(provider: string | null) {
  let state: ModelDirectoryState = {
    current: provider === null ? null : { provider, model: 'qwen-model' } as never,
    routable: true, groups: [], failures: [], status: 'ready', pending: null, error: null,
  }
  const listeners = new Set<() => void>()
  return { getSnapshot: () => state, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } } }
}

describe('Qwen plan balance formatting', () => {
  it('rounds to two decimal places and always shows both digits without changing the source text', () => {
    expect(formatQianwenCredit('31872.889352')).toBe('31872.89')
    expect(formatQianwenCredit('1.25')).toBe('1.25')
    expect(formatQianwenCredit('1.005')).toBe('1.01')
    expect(formatQianwenCredit('1.999')).toBe('2.00')
    expect(formatQianwenCredit('45000')).toBe('45000.00')
    expect(formatQianwenCredit('1.0')).toBe('1.00')
    expect(formatQianwenCredit(null)).toBeNull()
  })

  it('builds a bare counter and a tooltip with plan, source, and read time', () => {
    const facts = selectQianwenComposerBalanceFacts(quota)!
    expect(facts.text).toBe('31872.89')
    expect(facts.tooltip).toContain('千问套餐余额')
    expect(facts.tooltip).toContain('套餐：Essential')
    expect(facts.tooltip).toContain('来源：官方 Qwen 登录')
    expect(facts.tooltip).toContain('点击刷新')
    expect(facts.tooltip).toContain('剩余 70.83%')
    expect(selectQianwenComposerBalanceFacts({ ...quota, ok: false, source: 'cli', code: 'cli-no-quota' })).toBeNull()
  })
})

describe('QianwenTokenPlanComposerQuota', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const originalFetch = globalThis.fetch
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  })
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); globalThis.fetch = originalFetch })

  async function mount(provider: string | null) {
    const directory = directoryFor(provider)
    const loadModelDirectory = vi.fn()
    await act(async () => root.render(createElement(QianwenTokenPlanComposerQuota, { directory, loadModelDirectory, t } as never)))
    return { directory, loadModelDirectory }
  }

  it('shows rounded remaining Credits when a Qwen model is selected and hides for other providers', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true, value: quota })) as typeof fetch
    globalThis.fetch = fetchMock
    await mount(null)
    expect(container.querySelector('.dshqw-composer-quota')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetches /quota for a selected Qwen model and shows the two-decimal balance', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true, value: quota })) as typeof fetch
    globalThis.fetch = fetchMock
    await mount('qianwen-token-plan')
    await vi.waitFor(() => expect(container.querySelector('.dshqw-composer-quota-value')?.textContent).toBe('31872.89'))
    expect(fetchMock).toHaveBeenCalledWith('/qianwen-token-plan/api/quota', expect.anything())
    expect(container.querySelector('.dshqw-composer-quota')?.getAttribute('aria-label')).toBe('千问套餐余额 31872.89')
  })
})
