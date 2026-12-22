// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DetailHint } from '../src/client/common/DetailHint.tsx'

it('keeps explanations collapsed, keyboard accessible and independent from the enclosing switch', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<label><input type="checkbox" /><DetailHint>说明</DetailHint></label>))
    const hint = container.querySelector<HTMLElement>('[role=button]')!
    const bubble = container.querySelector<HTMLElement>('[role=tooltip]')!
    expect(bubble.hidden).toBe(true)
    await act(async () => hint.focus())
    expect(bubble.hidden).toBe(false)
    await act(async () => hint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(bubble.hidden).toBe(true)
    await act(async () => hint.click())
    expect(bubble.hidden).toBe(false)
    expect(container.querySelector('input')?.checked).toBe(false)
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(bubble.hidden).toBe(true)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
