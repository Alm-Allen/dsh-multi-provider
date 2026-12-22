/**
 * Turn the muted hint copy under a setting label into a DSH-style info control.
 * The line sections keep their copy as ordinary text; this shared decorator only
 * attaches the presentation hook, so every provider gets the same behaviour.
 */
const HINT_SELECTOR = '.dsha-pref-row .dsha-muted, .dsh-codex-check small'
const HINT_ATTRIBUTE = 'data-dsh-info-hint'

export function installSettingHints(root: HTMLElement): () => void {
  const decorate = (): void => {
    for (const hint of root.querySelectorAll<HTMLElement>(HINT_SELECTOR)) {
      const text = hint.textContent?.trim() ?? ''
      if (text === '') continue
      if (hint.getAttribute(HINT_ATTRIBUTE) !== text) hint.setAttribute(HINT_ATTRIBUTE, text)
      if (!hint.hasAttribute('tabindex')) hint.setAttribute('tabindex', '0')
    }
  }
  decorate()
  const observer = new MutationObserver(decorate)
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  return () => { observer.disconnect() }
}
