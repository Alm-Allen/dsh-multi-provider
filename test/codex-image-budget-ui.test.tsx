// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodexSubscriptionSection, formatImageBudgetMb, parseImageBudgetMb } from '../src/client/CodexSubscriptionSection.tsx'
import { zh } from '../src/client/locales.ts'
import { ROUTE_PREFIX } from '../src/compat.ts'
import { DEFAULT_PREFERENCES } from '../src/shared/preferences.ts'

afterEach(() => { vi.unstubAllGlobals() })

describe('Codex 设置卡图片预算', () => {
  it('合法的小额字节预算回显后仍为可保存的正数', () => {
    expect(parseImageBudgetMb(formatImageBudgetMb(1))).toBe(1)
  })

  it('从状态加载 MiB，拦截非法输入，通过偏好 API 保存和恢复默认值', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const preferences = { ...DEFAULT_PREFERENCES, writable: true, maxImageBytes: 8 * 1024 * 1024 }
    const patchList: unknown[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === `${ROUTE_PREFIX}/status`) {
        return Response.json({ ok: true, value: {
          authenticated: false, accounts: [], activeAccountId: null, rotationStrategy: 'sequential',
          storage: { kind: 'memory', encrypted: false, available: true },
          login: { active: false, loginId: null, expiresAt: null },
          quota: { state: 'signed-out', buckets: [], credits: null, individualLimit: null, resetCredits: null },
          preferences,
        } })
      }
      if (String(input) !== `${ROUTE_PREFIX}/preferences/update` || init?.method !== 'POST') {
        throw new Error(`意外的设置请求 ${String(input)}`)
      }
      const patch = JSON.parse(String(init.body))
      patchList.push(patch)
      return Response.json({ ok: true, value: { ...preferences, ...patch } })
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      const t = (key: keyof typeof zh) => zh[key]
      await act(async () => root.render(createElement(CodexSubscriptionSection, { t } as never)))
      const input = container.querySelector<HTMLInputElement>(`input[aria-label="${zh.imageBudget}"]`)!
      const save = container.querySelector<HTMLButtonElement>(`button[aria-label="${zh.imageBudget} ${zh.save}"]`)!
      const reset = container.querySelector<HTMLButtonElement>(`button[aria-label="${zh.imageBudget} ${zh.contextWindowReset}"]`)!
      expect(input.value).toBe('8')
      expect(save.disabled).toBe(true)
      expect(reset.disabled).toBe(false)

      const editBudget = (text: string) => act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await editBudget('0')
      await act(async () => save.click())
      expect(container.textContent).toContain(zh.imageBudgetInvalid)
      expect(patchList).toEqual([])

      await editBudget('1.5')
      await act(async () => save.click())
      expect(patchList).toEqual([{ maxImageBytes: 1_572_864 }])
      expect(container.textContent).not.toContain(zh.imageBudgetInvalid)
      expect(input.value).toBe('1.5')
      expect(save.disabled).toBe(true)

      await act(async () => reset.click())
      expect(patchList).toEqual([{ maxImageBytes: 1_572_864 }, { maxImageBytes: null }])
      expect(input.value).toBe('2')
      expect(reset.disabled).toBe(true)
      expect(save.disabled).toBe(true)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
