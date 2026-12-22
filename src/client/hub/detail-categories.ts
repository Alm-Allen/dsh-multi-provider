export const DETAIL_CATEGORY_ORDER = ['accounts', 'models', 'settings'] as const
export type DetailCategory = typeof DETAIL_CATEGORY_ORDER[number]

// 分栏由线路声明，不依赖翻译、模型列表是否为空或账号别名。切换只隐藏分组，保留表单草稿
export function classifyDetailGroups(root: HTMLElement, active: DetailCategory | null = null): DetailCategory[] {
  const groups = root.querySelectorAll<HTMLElement>('.dsha-page > .dsha-group')
  const present = new Set<DetailCategory>()
  for (const group of groups) {
    const declared = group.dataset.hubDetailCategory
    const category = declared === 'accounts' || declared === 'models' ? declared : 'settings'
    group.dataset.hubDetailCategory = category
    present.add(category)
  }
  const categories = DETAIL_CATEGORY_ORDER.filter(category => present.has(category))
  const selected = active && present.has(active) ? active : categories[0]
  for (const group of groups) group.hidden = group.dataset.hubDetailCategory !== selected
  return categories
}
