import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { RELAYONE_PROVIDER_ID, type RelayOneQuotaStatusDto } from '../../shared/relayone-contracts.ts'
import type { SnapshotStore } from '../store.ts'
import { useStore } from '../common/use-store.ts'
import { get, messageOf, post } from './api.ts'
import { relayOneQuotaAmount, relayOneQuotaIsUnlimited, relayOneQuotaText } from './quota-format.ts'
import RelayOneQuotaReel from './RelayOneQuotaReel.tsx'
import { NS_RELAYONE, zh, type RelayOneLocaleKey } from './locales.ts'

const QUOTA_POLL_MS = 5_000

type RelayOneQuotaLevel = 'normal' | 'warning' | 'danger'

export interface RelayOneBadgeFacts {
  text: string
  tooltip: string
  level: RelayOneQuotaLevel
  /** 上游刷新失败但保留旧值时的过期标记 */
  stale: boolean
}

export function relayOneQuotaLevel(remainingPercent: number): RelayOneQuotaLevel {
  return remainingPercent <= 5 ? 'danger' : remainingPercent <= 20 ? 'warning' : 'normal'
}

/**
 * 把宿主已有的额度快照变成输入框胶囊要显示的事实。
 * 优先显示折算后的剩余金额；上游没给 quota_per_unit 时退回原有的百分比或额度数字。
 */
export function selectRelayOneBadgeFacts(
  status: RelayOneQuotaStatusDto | null,
  lookup: (key: RelayOneLocaleKey) => string = key => zh[key],
): RelayOneBadgeFacts | null {
  if (status === null || !status.authenticated) return null
  const quota = status.quota
  if (quota === undefined || quota === null) return null
  const text = relayOneQuotaText(quota)
  if (text === null) return null
  const unlimited = relayOneQuotaIsUnlimited(quota)
  const amount = unlimited || quota.quotaPerUnit === null || quota.quotaPerUnit <= 0
    ? null
    : relayOneQuotaAmount(quota.totalAvailable, quota.quotaPerUnit)
  const available = relayOneQuotaAmount(quota.totalAvailable, quota.quotaPerUnit)
  const used = relayOneQuotaAmount(quota.totalUsed, quota.quotaPerUnit)
  const granted = relayOneQuotaAmount(quota.totalGranted, quota.quotaPerUnit)
  const detail = unlimited
    ? lookup('quotaUnlimited')
    : [
        available === null ? null : lookup('quotaAvailable') + ' ' + available,
        used === null ? null : lookup('quotaUsed') + ' ' + used,
        granted === null ? null : lookup('quotaGranted') + ' ' + granted,
      ].filter((part): part is string => part !== null).join(' · ')
  const stale = quota.state === 'stale'
  const level = unlimited || quota.remainingPercent === null ? 'normal' : relayOneQuotaLevel(quota.remainingPercent)
  const levelNote = level === 'danger' ? lookup('quotaLevelDanger') : level === 'warning' ? lookup('quotaLevelWarning') : ''
  const note = levelNote === '' ? '' : ' · ' + levelNote
  return {
    text: amount ?? text,
    tooltip: '[MOSBRIDGE] ' + detail + (stale ? ' · ' + lookup('quotaStale') : '') + note + ' · ' + lookup('quotaRefreshHint'),
    level,
    stale,
  }
}

function quotaNeedsRefresh(status: RelayOneQuotaStatusDto): boolean {
  if (!status.authenticated) return false
  const quota = status.quota
  if (quota === undefined || quota === null) return false
  if (relayOneQuotaText(quota) === null) return true
  return quota.fetchedAt === null || Date.now() - quota.fetchedAt >= QUOTA_POLL_MS
}

type Props = PropsRuntime<'conversation.input.right'> & PropsLocale<typeof NS_RELAYONE> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

interface QuotaSnapshot {
  /** 读取时的有效选择（provider/model）；只有选择本身变化才让旧余额失效 */
  selectionKey: string
  status: RelayOneQuotaStatusDto | null
  error: string | null
}

function relayOneSelectionKey(state: ModelDirectoryState): string | null {
  if (state.routable !== true || state.current?.provider !== RELAYONE_PROVIDER_ID) return null
  return state.current.provider + '\u0000' + state.current.model
}

interface QuotaCapsuleProps {
  label: string
  text: string
  tooltip: string
  level: RelayOneQuotaLevel
  loading: boolean
  alert?: boolean
  stale?: string
  onRefresh: () => void
}

function QuotaCapsule({ label, text, tooltip, level, loading, alert = false, stale = '', onRefresh }: QuotaCapsuleProps): React.JSX.Element {
  const descriptionId = useId()
  return <>
    <button
      type="button"
      className="dshro-quota"
      data-level={level}
      data-loading={loading ? 'true' : undefined}
      data-alert={alert ? 'true' : undefined}
      aria-busy={loading || undefined}
      aria-label={`${label} ${text}`}
      aria-describedby={descriptionId}
      title={tooltip}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={onRefresh}
    >
      <span className="dshro-quota-value" aria-hidden="true"><RelayOneQuotaReel text={text} /></span>
      {stale !== '' && <span className="dshro-quota-stale">{stale}</span>}
      {alert && <span className="dshro-quota-alert" aria-hidden="true">!</span>}
    </button>
    <span id={descriptionId} className="dshro-quota-sr" aria-live="polite">{tooltip}</span>
  </>
}

/**
 * 选中可用的 MOSBRIDGE 模型时先读本地快照，定时和手动刷新只查额度
 * 同一模型的目录重载不重置轮询周期，切换模型后丢弃旧响应
 */
export function RelayOneComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [snapshot, setSnapshot] = useState<QuotaSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const mountedRef = useRef(false)
  const inFlightRef = useRef<'status' | 'quota' | null>(null)
  const sequenceRef = useRef(0)
  const stateRef = useRef(modelState)
  stateRef.current = modelState
  const selectionKey = relayOneSelectionKey(modelState)
  const isSelected = selectionKey !== null
  const active = snapshot !== null && snapshot.selectionKey === selectionKey ? snapshot : null
  const status = active?.status ?? null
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
    // 手动刷新可以取代尚未返回的缓存读取，但不重复发起上游查询
    if (inFlightRef.current === 'quota') return
    if (inFlightRef.current === 'status' && trigger !== 'click') return
    const context = selectionKey
    const sequence = ++sequenceRef.current
    const isCurrent = () => mountedRef.current && sequence === sequenceRef.current && relayOneSelectionKey(stateRef.current) === context
    setLoading(true)
    try {
      if (trigger === 'check') {
        inFlightRef.current = 'status'
        const cached = await get<RelayOneQuotaStatusDto>('/status')
        if (!isCurrent()) return
        setSnapshot({ selectionKey: context, status: cached, error: null })
        if (!quotaNeedsRefresh(cached)) return
      }
      inFlightRef.current = 'quota'
      const next = await post<RelayOneQuotaStatusDto>('/quota/refresh')
      if (isCurrent()) setSnapshot({ selectionKey: context, status: next, error: null })
    } catch (cause) {
      if (!isCurrent()) return
      const message = messageOf(cause)
      setSnapshot(previous => previous !== null && previous.selectionKey === context
        ? { ...previous, error: message }
        : { selectionKey: context, status: null, error: message })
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
    }
  }, [fetchStatus, isSelected])

  const facts = useMemo(() => selectRelayOneBadgeFacts(status, key => t(key)), [status, t])

  if (!isSelected) return null
  if (status === null) {
    const unavailable = refreshError !== null
    const tooltip = '[MOSBRIDGE] ' + t(unavailable ? 'quotaUnavailable' : 'quotaLoading')
      + (unavailable ? ' · ' + refreshError : '')
    return <QuotaCapsule
      label={t('composerLabel')}
      text={unavailable ? '—' : '…'}
      tooltip={tooltip}
      level={unavailable ? 'danger' : 'normal'}
      loading={loading || !unavailable}
      alert={unavailable}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  if (!status.authenticated || status.quota === undefined) return null
  if (facts === null) {
    const unavailable = refreshError !== null || status.quota.state === 'error'
    const detail = refreshError ?? (status.quota.state === 'error' ? status.quota.error ?? '' : '')
    const tooltip = '[MOSBRIDGE] ' + t(unavailable ? 'quotaUnavailable' : 'quotaLoading') + (detail === '' ? '' : ' · ' + detail)
    return <QuotaCapsule
      label={t('composerLabel')}
      text={unavailable ? '—' : '…'}
      tooltip={tooltip}
      level={unavailable ? 'danger' : 'normal'}
      loading={loading || !unavailable}
      alert={unavailable}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  const failed = refreshError !== null
  const tooltip = failed ? facts.tooltip + ' · ' + t('quotaRefreshFailed') + ' · ' + refreshError : facts.tooltip
  const shownLevel = failed ? 'danger' : facts.level === 'normal' && facts.stale ? 'warning' : facts.level
  return <QuotaCapsule
    label={t('composerLabel')}
    text={facts.text}
    tooltip={tooltip}
    level={shownLevel}
    loading={loading}
    alert={failed || facts.level !== 'normal' || facts.stale}
    stale={facts.stale ? t('quotaStaleShort') : ''}
    onRefresh={() => void fetchStatus('click')}
  />
}
