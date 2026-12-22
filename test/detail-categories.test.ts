// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { classifyDetailGroups } from '../src/client/hub/detail-categories.ts'

describe('detail category grouping', () => {
  it('orders the categories a line actually has and tags every top-level group', () => {
    const root = document.createElement('div')
    root.innerHTML = '<div class="dsha-page">'
      + '<section class="dsha-group" data-hub-detail-category="accounts"></section>'
      + '<section class="dsha-group" data-hub-detail-category="models"><div class="dsha-grouphead"><h3>模型</h3></div><div class="dsh-mcl"></div></section>'
      + '<section class="dsha-group"><div class="dsha-grouphead"><h3>网络代理</h3></div></section>'
      + '</div>'
    expect(classifyDetailGroups(root)).toEqual(['accounts', 'models', 'settings'])
    expect([...root.querySelectorAll<HTMLElement>('.dsha-group')].map((group) => group.dataset.hubDetailCategory)).toEqual(['accounts', 'models', 'settings'])
  })

  it('keeps an empty catalog and late sections in their declared category in any locale', () => {
    const root = document.createElement('div')
    root.innerHTML = '<div class="dsha-page"><section class="dsha-group" data-hub-detail-category="models"></section></div>'
    expect(classifyDetailGroups(root)).toEqual(['models'])
    root.firstElementChild!.insertAdjacentHTML('beforeend', '<section class="dsha-group">Model protocol</section>')
    expect(classifyDetailGroups(root, 'models')).toEqual(['models', 'settings'])
    expect(root.querySelector<HTMLElement>('[data-hub-detail-category="settings"]')?.hidden).toBe(true)
    classifyDetailGroups(root, 'settings')
    expect(root.querySelector<HTMLElement>('[data-hub-detail-category="models"]')?.hidden).toBe(true)
  })

  it('omits categories a minimal line does not have', () => {
    const root = document.createElement('div')
    root.innerHTML = '<div class="dsha-page"><section class="dsha-group"><div class="dsha-grouphead"><h3>限额与权限</h3></div></section></div>'
    expect(classifyDetailGroups(root)).toEqual(['settings'])
  })
})
