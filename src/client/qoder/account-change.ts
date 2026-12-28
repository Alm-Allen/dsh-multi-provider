const listeners = new Set<() => void>()

/** 告诉状态栏额度胶囊：Qoder 的当前账号或额度数据变了。 */
export function notifyQoderAccountChanged(): void {
  for (const listener of [...listeners]) listener()
}

export function subscribeQoderAccountChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
