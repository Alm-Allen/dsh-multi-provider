/**
 * Coarse categories for the detail page's top-level dsha-groups. A line only
 * gets the categories its own groups actually fill: an API-key line gets an
 * account/credential category, a line with no model list gets no model tab.
 */
export const DETAIL_CATEGORY_ORDER = ['accounts', 'models', 'settings'] as const
export type DetailCategory = typeof DETAIL_CATEGORY_ORDER[number]

const ACCOUNT_TITLE = /账号|账户|凭证|account|credential|аккаунт|уч[её]т/i
const MODEL_TITLE = /模型|model|модел/i

function categoryOf(group: HTMLElement): DetailCategory {
  const declared = group.dataset.hubDetailCategory
  if (declared === 'accounts' || declared === 'models' || declared === 'settings') return declared
  if (group.className.toLowerCase().includes('account')) return 'accounts'
  const heading = group.querySelector(':scope > .dsha-grouphead h3')?.textContent?.trim() ?? ''
  const text = heading === '' ? (group.textContent ?? '') : heading
  if (ACCOUNT_TITLE.test(text)) return 'accounts'
  if (group.querySelector('.dsh-mcl') !== null || MODEL_TITLE.test(text)) return 'models'
  return 'settings'
}

/** Mark every top-level group with its category and return the categories present in display order. */
export function classifyDetailGroups(root: HTMLElement): DetailCategory[] {
  const present = new Set<DetailCategory>()
  for (const group of root.querySelectorAll<HTMLElement>('.dsha-page > .dsha-group')) {
    const category = categoryOf(group)
    group.dataset.hubDetailCategory = category
    present.add(category)
  }
  return DETAIL_CATEGORY_ORDER.filter((category) => present.has(category))
}
