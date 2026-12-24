// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ContextWindowEditor, type ContextWindowRow } from '../src/client/common/ContextWindowEditor.tsx'
import { formatCapacity, parsePositiveCapacity } from '../src/client/common/format.ts'

interface Model { id: string; name: string; def: number }
const MODELS: Model[] = [{ id: 'a', name: 'Alpha', def: 1_000_000 }, { id: 'b', name: 'Beta', def: 1_000_000 }]
const LABELS = { tokens: 'tokens', save: '保存', saving: '保存中...', reset: '重置', resetAll: '全部恢复默认', empty: '没有模型' }

let container: HTMLDivElement
let root: Root
let commits: string[]
let resets: string[]
let resetAlls: number

function Harness({ models = MODELS }: { models?: Model[] }): React.JSX.Element {
  const [contexts, setContexts] = useState<Record<string, number>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({ a: '1M', b: '1M' })
  const rows: ContextWindowRow[] = models.map((model) => ({
    id: model.id, name: model.name, draft: drafts[model.id] ?? formatCapacity(model.def),
    contextWindow: contexts[model.id] ?? model.def, defaultContextWindow: model.def, inputLabel: model.name + ' 上下文窗口',
    hasOverride: contexts[model.id] !== undefined, saving: false,
  }))
  return createElement(ContextWindowEditor, {
    title: '模型上下文窗口', hint: '默认值来自模型目录。',
    rows, labels: LABELS, busy: false, overrideCount: Object.keys(contexts).length,
    onDraftChange: (id: string, draft: string) => setDrafts((current) => ({ ...current, [id]: draft })),
    onCommit: async (id: string) => {
      commits.push(id)
      const parsed = parsePositiveCapacity(drafts[id])
      if (parsed === null) return
      await Promise.resolve()
      setContexts((current) => ({ ...current, [id]: parsed }))
      setDrafts((current) => ({ ...current, [id]: formatCapacity(parsed) }))
    },
    onReset: (id: string) => { resets.push(id); setContexts((current) => { const next = { ...current }; delete next[id]; return next }); setDrafts((current) => ({ ...current, [id]: formatCapacity(MODELS.find((model) => model.id === id)!.def) })) },
    onResetAll: () => { resetAlls += 1; setContexts({}); setDrafts({ a: '1M', b: '1M' }) },
  })
}

function inputFor(name: string): HTMLInputElement {
  return container.querySelector<HTMLInputElement>(`input[aria-label="${name} 上下文窗口"]`)!
}
async function type(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => { setter?.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  commits = []; resets = []; resetAlls = 0
  await act(async () => root.render(createElement(Harness)))
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('ContextWindowEditor DSH editing card', () => {
  it('renders the DSH editing surface with inline help, per-model defaults and footer actions', () => {
    expect(container.querySelector('.dsha-context-editor')?.textContent).toContain('模型上下文窗口')
    expect(container.querySelector('.dsha-context-help')?.textContent).toContain('默认值来自模型目录。')
    expect(container.querySelectorAll('.dsha-context-item')).toHaveLength(2)
    expect(container.querySelector('.dsha-context-scroll')?.getAttribute('tabindex')).toBe('0')
    expect(container.querySelector('.dsha-context-scroll .dsha-context-table .dsha-context-item')).not.toBeNull()
    expect([...container.querySelectorAll('.dsha-context-state')].map((node) => node.textContent)).toEqual(['目录默认 1M', '目录默认 1M'])
    expect(container.querySelector('.dsha-context-field-label')?.textContent).toBe('上下文窗口')
    expect(container.querySelector('.dsha-context-unit')?.textContent).toBe('tokens')
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('未修改')
    expect(container.querySelectorAll('.dsha-context-reset')).toHaveLength(0)
    const footer = [...container.querySelectorAll<HTMLButtonElement>('.dsha-context-footer-button')]
    expect(footer.map((button) => button.disabled)).toEqual([true, true])
  })

  it('places a known model’s logo to the left of its name and leaves unknowns unbranded', async () => {
    await act(async () => root.render(createElement(Harness, { models: [
      { id: 'hy4-flash', name: 'Hy4 Flash', def: 262144 },
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash', def: 262144 },
      { id: 'a', name: 'Alpha', def: 262144 },
    ] })))
    const rows = [...container.querySelectorAll('.dsha-context-model')]
    expect(rows.map(row => row.firstElementChild?.tagName)).toEqual(['svg', 'svg', 'SPAN'])
    expect(rows[0]!.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(rows[0]!.firstElementChild?.innerHTML).not.toBe(rows[1]!.firstElementChild?.innerHTML)
  })

  it('marks drafts dirty, lets undo restore them, and saves the dirty models in catalog order', async () => {
    await type(inputFor('Alpha'), '2M')
    await type(inputFor('Beta'), '3M')
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('有 2 项未保存的修改')
    expect([...container.querySelectorAll('.dsha-context-state')].map((node) => node.textContent)).toEqual(['待保存', '待保存'])
    const save = container.querySelector<HTMLButtonElement>('.dsha-context-footer-button.is-primary')!
    expect(save.disabled).toBe(false)
    await act(async () => save.click())
    expect(commits).toEqual(['a', 'b'])
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('未修改')
    expect([...container.querySelectorAll('.dsha-context-state')].map((node) => node.textContent)).toEqual(['已覆盖', '已覆盖'])
    expect(container.querySelector('.dsha-context-editor-count')?.textContent).toBe('2 项已覆盖')
    expect(container.querySelectorAll('.dsha-context-reset')).toHaveLength(2)
    expect(container.querySelectorAll('.dsha-context-identity .dsha-context-reset')).toHaveLength(2)
    expect(container.querySelector('.dsha-context-item-actions')).toBeNull()
    expect(container.querySelectorAll('.dsha-context-state.dsha-badge')).toHaveLength(2)
    expect(container.querySelector('button.dsha-context-reset')?.textContent).toBe('重置')
    expect(container.querySelector('button.dsha-context-reset')?.getAttribute('aria-label')).toBe('Alpha 重置')
    await act(async () => (container.querySelector('button.dsha-context-reset') as HTMLButtonElement).click())
    expect(resets).toEqual(['a'])
    expect(inputFor('Alpha').value).toBe('1M')
  })

  it('undoes every pending draft without calling a save callback', async () => {
    await type(inputFor('Alpha'), '2M')
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('有 1 项未保存的修改')
    const undo = [...container.querySelectorAll<HTMLButtonElement>('.dsha-context-footer-button')][0]!
    await act(async () => undo.click())
    expect(inputFor('Alpha').value).toBe('1M')
    expect(container.querySelector('.dsha-context-editor-note')?.textContent).toBe('未修改')
    expect(commits).toEqual([])
  })
})
