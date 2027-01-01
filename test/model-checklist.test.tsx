// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { ModelChecklist, type ModelChecklistItem } from '../src/client/common/ModelChecklist.tsx'

const LABELS = { selectAll: '全选', clearAll: '全不选', countTemplate: '已启用 {count}/{total}', list: '模型' }

const ITEMS: ModelChecklistItem[] = [
  { id: 'gpt-5.6-sol', name: '5.6 Sol', hint: '272K tokens', enabled: true },
  { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', enabled: false },
  { id: 'kimi-for-coding', name: 'Kimi For Coding', enabled: true },
  { id: 'some-unknown-model', name: 'Mystery', enabled: false },
]

describe('ModelChecklist', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  async function render(overrides: Partial<Parameters<typeof ModelChecklist>[0]> = {}) {
    const onToggle = vi.fn()
    const onToggleAll = vi.fn()
    await act(async () => root.render(createElement(ModelChecklist, {
      items: ITEMS,
      busy: false,
      onToggle,
      onToggleAll,
      labels: LABELS,
      ...overrides,
    })))
    return { onToggle, onToggleAll }
  }

  function rows(): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-option')]
  }

  it('renders one row per model with name, hint and checked state', async () => {
    await render()
    expect(rows()).toHaveLength(4)
    expect(rows()[0]!.getAttribute('role')).toBe('checkbox')
    expect(rows()[0]!.getAttribute('aria-checked')).toBe('true')
    expect(rows()[1]!.getAttribute('aria-checked')).toBe('false')
    expect(rows()[0]!.querySelector('.dsh-mcl-name')?.textContent).toBe('5.6 Sol')
    expect(rows()[0]!.querySelector('.dsh-mcl-hint')?.textContent).toBe('272K tokens')
    // A row without a hint renders no hint line at all.
    expect(rows()[1]!.querySelector('.dsh-mcl-hint')).toBeNull()
    // The header counts the enabled share.
    expect(container.querySelector('.dsh-mcl-count')?.textContent).toBe('已启用 2/4')
  })

  it('formats only the visible name and keeps the original id for lookup and toggling', async () => {
    const id = 'deepseek-v4.1-flash'
    const { onToggle } = await render({ items: [{ id, name: `${id} 1214`, enabled: false }] })
    const row = rows()[0]!
    expect(row.querySelector('.dsh-mcl-name')?.textContent).toBe('DeepSeek-V4.1-Flash 1214')
    expect(row.title).toBe(id)
    await act(async () => row.click())
    expect(onToggle).toHaveBeenCalledWith(id, true)
  })

  it('opens extra information without changing the model selection', async () => {
    const { onToggle } = await render({ items: [{ id: 'k3', name: 'K3', enabled: true, details: 'Model notes' }] })
    const info = container.querySelector<HTMLElement>('.dsh-mcl-with-details .dsha-setting-hint')!
    await act(async () => info.click())
    expect(info.querySelector<HTMLElement>('[role=tooltip]')?.hidden).toBe(false)
    expect(onToggle).not.toHaveBeenCalled()
    await act(async () => rows()[0]!.click())
    expect(onToggle).toHaveBeenCalledWith('k3', false)
  })

  it('draws a vendor mark for ids a rule claims and none for the rest', async () => {
    await render()
    expect(rows()[0]!.querySelector('svg')).not.toBeNull() // gpt → openai
    expect(rows()[1]!.querySelector('svg')).not.toBeNull() // claude
    expect(rows()[2]!.querySelector('svg')).not.toBeNull() // kimi
    // An unknown vendor gets no mark rather than a wrong one.
    expect(rows()[3]!.querySelector('svg')).toBeNull()
    expect(rows()[1]!.querySelector('svg')?.getAttribute('data-brand-color')).toBe('true') // claude has color art
    expect(rows()[0]!.querySelector('svg')?.getAttribute('data-brand-color')).toBeNull() // openai is monochrome
  })

  it('uses the colored artwork override for brands whose default mark has only currentColor', async () => {
    await render({ items: [{ id: 'longcat-1', name: 'LongCat', enabled: true }] })
    expect(rows()[0]!.querySelector('svg')?.innerHTML).toContain('#29E154')
  })

  it('renders the DSH-style grouped surface with all vendor sections visible at once', async () => {
    await render()
    expect(container.querySelector('.dsh-mcl-surface')).not.toBeNull()
    expect(container.querySelector('.dsh-mcl-vendors')).toBeNull()
    expect([...container.querySelectorAll('.dsh-mcl-group-label')].map((node) => node.textContent))
      .toEqual(['OpenAI', 'Anthropic', 'Moonshot', '其他'])
    // The unknown row falls under the catch-all bucket, shown last.
    expect([...container.querySelectorAll('.dsh-mcl-group')].at(-1)?.getAttribute('aria-label')).toBe('其他')
    expect(rows()).toHaveLength(4)
    expect(rows()[0]!.querySelector('.dsh-mcl-check')?.innerHTML).not.toBe('')
    expect(rows()[1]!.querySelector('.dsh-mcl-check')?.innerHTML).toBe('')
  })

  it('filters every vendor group through the one search field and clears back', async () => {
    await render()
    const input = container.querySelector<HTMLInputElement>('.dsh-mcl-search')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      setter?.call(input, 'kimi')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(rows().map((row) => row.title)).toEqual(['kimi-for-coding'])
    expect(container.querySelectorAll('.dsh-mcl-group')).toHaveLength(1)
    await act(async () => {
      setter?.call(input, 'no-such-model')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(rows()).toHaveLength(0)
    expect(container.querySelector('.dsh-mcl-empty')?.textContent).toBe('没有匹配的模型')
  })

  it('uses the reference project brand marks for models the old hand-written table missed', async () => {
    const { modelBrandMark } = await import('../src/client/hub/brand-icons.tsx')
    expect(modelBrandMark('Hy4')).toBe('tencent')
    expect(modelBrandMark('Step-5')).toBe('stepfun')
    expect(modelBrandMark('Xiaomi MiMo-V2.6-Pro')).toBe('xiaomimimo')
    expect(modelBrandMark('catalog-alias', 'Claude Opus 4.6')).toBe('claude')
    expect(modelBrandMark('some-unknown-model')).toBeNull()
    const { BRAND_MARKS } = await import('../src/client/hub/brand-svg.ts')
    expect(BRAND_MARKS.xiaomimimo.viewBox).toBe('0 0 24 24')
    expect(BRAND_MARKS.xiaomimimo.body).toContain('fill="#000"')
    expect(BRAND_MARKS.xiaomimimo.body).toContain('d="M12 0C8.016')
    expect(BRAND_MARKS.xiaomimimo.body).not.toContain('M.958 15.936')
    expect(BRAND_MARKS.xiaomimimo.body.match(/<path /g)).toHaveLength(2)
  })

  it('commits a toggle from a row click', async () => {
    const { onToggle } = await render()
    await act(async () => rows()[1]!.click())
    expect(onToggle).toHaveBeenCalledWith('claude-opus-4-6', true)
    await act(async () => rows()[0]!.click())
    expect(onToggle).toHaveBeenCalledWith('gpt-5.6-sol', false)
  })

  it('commits the bulk actions and disables the one that would be a no-op', async () => {
    const { onToggleAll } = await render()
    const [selectAll, clearAll] = [...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')]
    // Two of four are on: both directions are meaningful.
    expect(selectAll!.disabled).toBe(false)
    expect(clearAll!.disabled).toBe(false)
    await act(async () => selectAll!.click())
    expect(onToggleAll).toHaveBeenCalledWith(true)
    await act(async () => clearAll!.click())
    expect(onToggleAll).toHaveBeenCalledWith(false)
  })

  it('disables select-all when everything is enabled, and keeps clear-all live at zero', async () => {
    await render({ items: ITEMS.map((item) => ({ ...item, enabled: true })) })
    let [selectAll, clearAll] = [...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')]
    expect(selectAll!.disabled).toBe(true)
    expect(clearAll!.disabled).toBe(false)

    // "All off" is a legal terminal state (an explicit empty selection), not a
    // no-op: clear-all stays clickable so the commit that produced it is
    // repeatable, and select-all is the way back.
    await render({ items: ITEMS.map((item) => ({ ...item, enabled: false })) })
    ;[selectAll, clearAll] = [...container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')]
    expect(selectAll!.disabled).toBe(false)
    expect(clearAll!.disabled).toBe(false)
  })

  it('disables every control while a commit is in flight', async () => {
    await render({ busy: true })
    for (const row of rows()) expect(row.disabled).toBe(true)
    for (const action of container.querySelectorAll<HTMLButtonElement>('.dsh-mcl-action')) {
      expect(action.disabled).toBe(true)
    }
  })

  it('names the list with the label its section supplies', async () => {
    await render()
    expect(container.querySelector('.dsh-mcl-list')?.getAttribute('aria-label')).toBe('模型')
    // A section that supplies none leaves the group unnamed. That is the state a
    // provider line must not be in: it had a list with an accessible name before
    // this component existed.
    await render({ labels: { selectAll: '全选', clearAll: '全不选' } })
    expect(container.querySelector('.dsh-mcl-list')?.getAttribute('aria-label')).toBeNull()
  })
})
