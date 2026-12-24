import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { CODEX_CHATGPT_PROVIDER_ID } from '../compat.ts'
import type { QuotaStatusDto } from '../shared/contracts.ts'
import type { SnapshotStore } from './store.ts'
import { useStore } from './common/use-store.ts'
import { createQuotaFollowUp, type QuotaFollowUp } from './common/quota-follow-up.ts'
import { SubscriptionApi } from './api.ts'
import { quotaWindows, selectQuotaForModel } from './quota.ts'
import { NS, zh, type LocaleKey } from './locales.ts'

const QUOTA_POLL_MS = 60_000
const api = new SubscriptionApi()

export interface CodexComposerQuotaFacts {
  text: string
  tooltip: string
  remainingPercent: number
  weeklyRemainingPercent: number | null
}

export function formatCodexQuotaPercent(remainingPercent: number): string {
  if (!Number.isFinite(remainingPercent)) return '—'
  const bounded = Math.max(0, Math.min(100, remainingPercent))
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(bounded)}%`
}

/** 主数字取 5 小时窗口的剩余百分比；比它更长的窗口作为周额度只放进 Tooltip。 */
export function selectCodexComposerQuotaFacts(
  quota: QuotaStatusDto | undefined,
  modelId: string | undefined,
  lookup: (key: LocaleKey) => string = key => zh[key],
): CodexComposerQuotaFacts | null {
  const selected = selectQuotaForModel(quota, modelId)
  if (selected === null || !Number.isFinite(selected.remainingPercent)) return null
  const text = formatCodexQuotaPercent(selected.remainingPercent)
  const weeklyWindow = quotaWindows(selected.bucket).find(window => (window.windowDurationMins ?? 0) > (selected.window.windowDurationMins ?? 0))
  const weeklyRemainingPercent = weeklyWindow === undefined || !Number.isFinite(weeklyWindow.usedPercent)
    ? null
    : Math.max(0, Math.min(100, 100 - weeklyWindow.usedPercent))
  const template = lookup(weeklyRemainingPercent === null ? 'composerQuotaTooltipNoWeekly' : 'composerQuotaTooltip')
  let tooltip = template.replace('{percent}', text)
  if (weeklyRemainingPercent !== null) tooltip = tooltip.replace('{weekly}', formatCodexQuotaPercent(weeklyRemainingPercent))
  if (quota?.stale === true) tooltip += ' · ' + lookup('stale')
  return { text, tooltip, remainingPercent: Math.max(0, Math.min(100, selected.remainingPercent)), weeklyRemainingPercent }
}

function codexQuotaSelectionKey(state: ModelDirectoryState): string | null {
  if (state.routable !== true || state.current?.provider !== CODEX_CHATGPT_PROVIDER_ID) return null
  return state.current.provider + '\u0000' + state.current.model
}

interface QuotaSnapshot {
  /** 读取时的有效选择（provider/model）；只有选择本身变化才让旧额度失效 */
  selectionKey: string
  authenticated: boolean
  quota: QuotaStatusDto | null
  error: string | null
}

interface QuotaCapsuleProps {
  label: string
  text: string
  tooltip: string
  loading: boolean
  alert?: boolean
  onRefresh: () => void
}

function CodexCoinsIcon(): React.JSX.Element {
  // Lucide Coins (ISC)，与 MOSSBRIDGE、WorkBuddy 的 14px 统计栏图标同形
  return <svg className="dsh-codex-composer-quota-icon" data-icon="lucide-coins" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" />
    <path d="M15 6h1v4" />
    <path d="m6.134 14.768.866-.5 2 3.464" />
    <circle cx="16" cy="8" r="6" />
  </svg>
}

function QuotaValue({ text }: { text: string }): React.JSX.Element {
  return <>
    <CodexCoinsIcon />
    <span className="dsh-codex-composer-quota-value" aria-hidden="true">{text}</span>
  </>
}

function QuotaCapsule({ label, text, tooltip, loading, alert = false, onRefresh }: QuotaCapsuleProps): React.JSX.Element {
  const descriptionId = useId()
  return <>
    {/* title 属性会走浏览器默认的气泡，主题和 DSH 不一致；悬停统一用原生 Tooltip */}
    <Tooltip label={tooltip} side="top" delayMs={200} portal maxWidth={360}>
      <button
        type="button"
        className="dsh-codex-composer-quota"
        data-loading={loading ? 'true' : undefined}
        data-alert={alert ? 'true' : undefined}
        aria-busy={loading || undefined}
        aria-label={`${label} ${text}`}
        aria-describedby={descriptionId}
        onMouseDown={(event) => { event.preventDefault() }}
        onClick={onRefresh}
      >
        <QuotaValue text={text} />
      </button>
    </Tooltip>
    <span id={descriptionId} className="dsh-codex-composer-quota-sr" aria-live="polite">{tooltip}</span>
    {/* 同内容隐藏占位抵消插入宽度，其他统计的像素位置不变。 */}
    <span className="dsh-codex-composer-quota-spacer" aria-hidden="true"><QuotaValue text={text} /></span>
  </>
}

type Props = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

/** 选中 ChatGPT 订阅模型时，在输入框下沿显示 5 小时剩余百分比；周额度只在 Tooltip 里。 */
export function CodexComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [snapshot, setSnapshot] = useState<QuotaSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const mountedRef = useRef(false)
  const inFlightRef = useRef<'status' | 'quota' | null>(null)
  const quotaFollowUp = useRef<QuotaFollowUp | null>(null)
  const sequenceRef = useRef(0)
  const stateRef = useRef(modelState)
  stateRef.current = modelState
  const selectionKey = codexQuotaSelectionKey(modelState)
  const isSelected = selectionKey !== null
  const active = snapshot !== null && snapshot.selectionKey === selectionKey ? snapshot : null
  const quota = active?.quota ?? undefined
  const refreshError = active?.error ?? null

  useEffect(() => {
    loadModelDirectory()
  }, [loadModelDirectory])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      sequenceRef.current += 1
    }
  }, [])

  const fetchStatus = useCallback(async (trigger: 'check' | 'poll' | 'click') => {
    if (!mountedRef.current || selectionKey === null) return
    // 手动刷新可以取代尚未返回的普通读取，但不重复发起强制刷新
    if (inFlightRef.current === 'quota') return
    if (inFlightRef.current === 'status' && trigger !== 'click') return
    const context = selectionKey
    const sequence = ++sequenceRef.current
    const isCurrent = () => mountedRef.current && sequence === sequenceRef.current && codexQuotaSelectionKey(stateRef.current) === context
    inFlightRef.current = trigger === 'click' ? 'quota' : 'status'
    setLoading(true)
    try {
      if (trigger === 'click') {
        const next = await api.refreshQuota()
        if (isCurrent()) setSnapshot({ selectionKey: context, authenticated: true, quota: next, error: null })
        return
      }
      const next = await api.status()
      if (isCurrent()) {
        setSnapshot({ selectionKey: context, authenticated: next.authenticated, quota: next.quota, error: null })
        quotaFollowUp.current ??= createQuotaFollowUp()
        quotaFollowUp.current.observe(next.quotaRefreshing === true, () => { void fetchStatus('check') })
      }
    } catch (cause) {
      if (!isCurrent()) return
      const message = cause instanceof Error ? cause.message : String(cause)
      setSnapshot(previous => previous !== null && previous.selectionKey === context
        ? { ...previous, error: message }
        : { selectionKey: context, authenticated: true, quota: null, error: message })
    } finally {
      if (isCurrent()) {
        inFlightRef.current = null
        setLoading(false)
      }
    }
  }, [selectionKey])

  useEffect(() => {
    if (!isSelected) {
      setSnapshot(null)
      setLoading(false)
      inFlightRef.current = null
      quotaFollowUp.current?.cancel()
      return
    }
    void fetchStatus('check')
  }, [fetchStatus, isSelected, modelState])

  useEffect(() => {
    if (!isSelected) return
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void fetchStatus('check')
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchStatus('poll')
    }, QUOTA_POLL_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
      sequenceRef.current += 1
      inFlightRef.current = null
      quotaFollowUp.current?.cancel()
    }
  }, [fetchStatus, isSelected])

  const facts = useMemo(() => selectCodexComposerQuotaFacts(quota, modelState.current?.model, key => t(key)), [quota, modelState.current?.model, t])

  if (!isSelected) return null
  if (active === null) {
    return <QuotaCapsule
      label={t('composerQuotaLabel')}
      text="…"
      tooltip={t('composerQuotaLabel') + ' · ' + t('composerQuotaLoading')}
      loading={true}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  if (!active.authenticated) return null
  if (facts === null) {
    const quotaError = active.quota?.state === 'error' ? active.quota.error?.message ?? '' : ''
    const detail = refreshError ?? quotaError
    const empty = active.quota?.state === 'empty'
    const unavailable = refreshError !== null || active.quota?.state === 'error' || empty
    const message = empty ? t('noQuota') : t(unavailable ? 'composerQuotaUnavailable' : 'composerQuotaLoading')
    const tooltip = t('composerQuotaLabel') + ' · ' + message + (detail === '' ? '' : ' · ' + detail)
    return <QuotaCapsule
      label={t('composerQuotaLabel')}
      text={unavailable ? '—' : '…'}
      tooltip={tooltip}
      loading={loading || !unavailable}
      alert={unavailable}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  const failed = refreshError !== null
  const tooltip = failed ? facts.tooltip + ' · ' + t('composerQuotaRefreshFailed') + ' · ' + refreshError : facts.tooltip
  return <QuotaCapsule
    label={t('composerQuotaLabel')}
    text={facts.text}
    tooltip={tooltip}
    loading={loading}
    alert={failed}
    onRefresh={() => void fetchStatus('click')}
  />
}
