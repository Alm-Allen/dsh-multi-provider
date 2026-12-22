// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { installSettingHints } from '../src/client/hub/setting-hints.ts'

let root: HTMLDivElement | null = null

afterEach(() => { root?.remove(); root = null })

describe('installSettingHints', () => {
  it('turns a model explanation paragraph into the shared info-hint control', () => {
    root = document.createElement('div')
    root.innerHTML = '<div class="dsha-grouphead"><h3>模型</h3></div><p class="dsha-muted dsha-models-hint">勾选后模型才会出现。</p>'
    document.body.append(root)
    const dispose = installSettingHints(root)
    const hint = root.querySelector<HTMLElement>('.dsha-models-hint')!
    expect(hint.getAttribute('data-dsh-info-hint')).toBe('勾选后模型才会出现。')
    expect(hint.getAttribute('tabindex')).toBe('0')
    expect(hint.parentElement?.classList.contains('dsha-grouphead')).toBe(true)
    expect(hint.previousElementSibling?.tagName).toBe('H3')
    dispose()
  })

  it('decorates a model explanation that appears after the detail section loads', async () => {
    root = document.createElement('div')
    document.body.append(root)
    const dispose = installSettingHints(root)
    const hint = document.createElement('p')
    hint.className = 'dsha-muted dsha-models-hint'
    hint.textContent = '稍后加载的模型说明。'
    root.append(hint)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(hint.getAttribute('data-dsh-info-hint')).toBe('稍后加载的模型说明。')
    expect(hint.getAttribute('tabindex')).toBe('0')
    dispose()
  })
  it('decorates a generic setting hint without moving it', () => {
    root = document.createElement('div')
    root.innerHTML = '<div class="dsha-grouphead dsh-wb-grouphead-hint"><h3>出站身份</h3><p class="dsha-muted dsha-setting-hint">决定请求的客户端身份。</p></div>'
    document.body.append(root)
    const dispose = installSettingHints(root)
    const hint = root.querySelector<HTMLElement>('.dsha-setting-hint')!
    expect(hint.getAttribute('data-dsh-info-hint')).toBe('决定请求的客户端身份。')
    expect(hint.getAttribute('tabindex')).toBe('0')
    expect(hint.previousElementSibling?.tagName).toBe('H3')
    dispose()
  })

})
