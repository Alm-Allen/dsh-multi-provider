import { useId, useLayoutEffect, useRef, useState } from 'react'

type HelpText = string | false | null | undefined

export function detailText(...parts: HelpText[]): string {
  return parts.filter(Boolean).join('\n\n')
}

/** Keep the normal route and optional storage path with the account description. */
export function accountHelp(
  labels: { pageDesc: string; routeOwned: string; storagePath?: string },
  status: { serving?: boolean; conflict?: string | null; storagePath?: string | null } | null | undefined,
  showPath = false,
  ...notes: HelpText[]
): string {
  return detailText(
    labels.pageDesc,
    ...notes,
    !(status?.serving === false && status.conflict != null) && labels.routeOwned,
    showPath && labels.storagePath && status?.storagePath ? `${labels.storagePath}: ${status.storagePath}` : null,
  )
}

interface DetailHintProps {
  children: string
  className?: string
  label?: string
}

// 设置行可能是 label，说明控件不能触发行内开关，也不能移动 React 管理的节点
export const DetailHint = ({ children, className = '', label }: DetailHintProps): React.JSX.Element | null => {
  const id = useId()
  const trigger = useRef<HTMLSpanElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState<'preview' | 'pinned' | null>(null)

  useLayoutEffect(() => {
    const anchor = trigger.current
    const tooltip = bubble.current
    if (!open || !anchor || !tooltip) return
    const rect = anchor.getBoundingClientRect()
    const { width, height } = tooltip.getBoundingClientRect()
    const left = Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - 12)
    const above = rect.bottom + height + 18 > window.innerHeight && rect.top > window.innerHeight - rect.bottom
    const top = above ? rect.top - height - 6 : rect.bottom + 6
    tooltip.style.left = `${Math.max(12, left)}px`
    tooltip.style.top = `${Math.max(12, Math.min(top, window.innerHeight - height - 12))}px`

    const dismiss = (event: Event) => {
      if (event.target instanceof Node && anchor.contains(event.target)) return
      setOpen(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(null)
    }
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, true)
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', dismiss, true)
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, children])

  if (!children) return null
  const toggle = () => setOpen(current => current === 'pinned' ? null : 'pinned')
  return <span
    ref={trigger}
    className={`dsha-muted dsha-setting-hint ${className}`}
    role="button"
    tabIndex={0}
    aria-label={label ?? children}
    aria-expanded={open !== null}
    aria-controls={id}
    data-dsh-info-hint={children}
    onMouseEnter={() => setOpen(current => current ?? 'preview')}
    onMouseLeave={() => setOpen(current => current === 'preview' ? null : current)}
    onFocus={() => setOpen(current => current ?? 'preview')}
    onBlur={() => setOpen(null)}
    onClick={event => {
      event.preventDefault()
      event.stopPropagation()
      if (!bubble.current?.contains(event.target as Node)) toggle()
    }}
    onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      event.stopPropagation()
      toggle()
    }}
  >
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 7V11M8 4.5V5.5" />
    </svg>
    <span id={id} ref={bubble} className="dsha-help-bubble" role="tooltip" hidden={!open}>{children}</span>
  </span>
}
