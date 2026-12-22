import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DetailHint } from '../common/DetailHint.tsx'

interface WorkBuddyDialogProps {
  title: string
  closeLabel: string
  hint?: string
  action?: ReactNode
  children: ReactNode
  onClose(): void
}

export function WorkBuddyDialog({ title, closeLabel, hint, action, children, onClose }: WorkBuddyDialogProps) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const previous = document.activeElement
    dialog.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = dialog.current
      if (!panel || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const controls = [...panel.querySelectorAll<HTMLElement>('button,input,[tabindex]')]
        .filter(control => control.tabIndex >= 0 && !control.matches(':disabled'))
      const first = controls[0]
      const last = controls[controls.length - 1]
      const current = document.activeElement
      if (!panel.contains(current) || current === panel || current === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return createPortal(
    <div className="dsh-wb-modal-root" role="presentation">
      <div className="dsh-wb-modal-mask" aria-hidden="true" onClick={onClose} />
      <div ref={dialog} className="dsh-wb-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="dsh-wb-modal-head">
          <h2 id={titleId}>{title}</h2>
          {hint && <DetailHint>{hint}</DetailHint>}
          {action}
          <button type="button" className="dsh-wb-modal-close" aria-label={closeLabel} onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 3.5l9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="dsh-wb-modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
