const listeners = new Set<() => void>()

/** Tell the composer balance that the selected WorkBuddy account changed. */
export function notifyWorkBuddyAccountChanged(): void {
  for (const listener of [...listeners]) listener()
}

export function subscribeWorkBuddyAccountChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
