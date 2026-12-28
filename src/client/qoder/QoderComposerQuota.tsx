import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { QODER_PROVIDER_ID, type QoderStatusDto } from '../../shared/qoder-contracts.ts'
import type { SnapshotStore } from '../store.ts'
import { useStore } from '../common/use-store.ts'
import { createQuotaFollowUp, type QuotaFollowUp } from '../common/quota-follow-up.ts'
import { subscribeQoderAccountChanged } from './account-change.ts'
import { get, post } from './api.ts'
import { NS_QODER, zh, type QoderLocaleKey } from './locales.ts'
import QoderQuotaReel from './QoderQuotaReel.tsx'

const QUOTA_POLL_MS = 60_000

export interface QoderComposerFacts {
  text: string
  tooltip: string
}

export function formatQoderQuotaAmount(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null
  return String(Math.round(value * 100) / 100)
}

/**
 * 把状态页的快照变成状态栏要显示的事实。
 * 汇总普通可用的桶：personal 的个人额度、add-on 的签到/加购 Credits、org 的组织资源包；SOTA 专属积分不算。
 */
export function selectQoderComposerFacts(
  status: QoderStatusDto | null,
  lookup: (key: QoderLocaleKey) => string = (key) => zh[key],
): QoderComposerFacts | null {
  if (status === null || !status.authenticated || status.quota === null) return null
  let remaining = 0
  let hasRemaining = false
  let unit = ''
  for (const bucket of status.quota.buckets) {
    if (bucket.kind === 'sota' || bucket.remaining === null || !Number.isFinite(bucket.remaining)) continue
    remaining += bucket.remaining
    hasRemaining = true
    if (unit === '' && bucket.unit !== null && bucket.unit !== '') unit = bucket.unit
  }
  if (!hasRemaining) return null
  const text = formatQoderQuotaAmount(remaining)
  if (text === null) return null
  const unitSuffix = unit === '' ? '' : ' ' + unit
  const account = status.account?.accountName?.trim() || status.account?.email?.trim() || status.account?.id || null
  const parts = ['[Qoder] ' + lookup('composerBalanceLabel') + ' ' + text + unitSuffix]
  if (account !== null) parts.push(lookup('composerBalanceAccount').replace('{account}', account))
  if (status.quota.fetchedAt > 0) parts.push(lookup('composerBalanceFetchedAt').replace('{time}', new Date(status.quota.fetchedAt).toLocaleString()))
  if (status.quota.quotaExceeded) parts.push(lookup('quotaExceeded'))
  parts.push(lookup('composerBalanceRefreshHint'))
  return { text, tooltip: parts.join(' · ') }
}

function qoderSelectionKey(state: ModelDirectoryState): string | null {
  if (state.routable !== true || state.current?.provider !== QODER_PROVIDER_ID) return null
  return state.current.provider + '\u0000' + state.current.model
}

interface BalanceSnapshot {
  selectionKey: string
  status: QoderStatusDto | null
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

function QoderCoinsIcon(): React.JSX.Element {
  return <svg className="dshq-composer-quota-icon" data-icon="lucide-coins" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" />
    <path d="M15 6h1v4" />
    <path d="m6.134 14.768.866-.5 2 3.464" />
    <circle cx="16" cy="8" r="6" />
  </svg>
}

function QuotaCapsule({ label, text, tooltip, loading, alert = false, onRefresh }: QuotaCapsuleProps): React.JSX.Element {
  const descriptionId = useId()
  return <>
    <Tooltip label={tooltip} side="top" delayMs={200} portal maxWidth={360}>
      <button
        type="button"
        className="dshq-composer-quota"
        data-loading={loading ? 'true' : undefined}
        data-alert={alert ? 'true' : undefined}
        aria-busy={loading || undefined}
        aria-label={label + ' ' + text}
        aria-describedby={descriptionId}
        onMouseDown={(event) => { event.preventDefault() }}
        onClick={onRefresh}
      >
        <QoderCoinsIcon />
        <span className="dshq-composer-quota-value" aria-hidden="true"><QoderQuotaReel text={text} /></span>
      </button>
    </Tooltip>
    <span id={descriptionId} className="dshq-composer-quota-sr" aria-live="polite">{tooltip}</span>
    <span className="dshq-composer-quota-spacer" aria-hidden="true"><QoderCoinsIcon /><span className="dshq-composer-quota-value"><QoderQuotaReel text={text} /></span></span>
  </>
}

type Props = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS_QODER> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

/** 选中 Qoder 模型时在状态栏显示当前账号的剩余额度；点击强制刷新。 */
export function QoderComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [snapshot, setSnapshot] = useState<BalanceSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [accountRevision, setAccountRevision] = useState(0)
  const mountedRef = useRef(false)
  const inFlightRef = useRef<'status' | 'quota' | null>(null)
  const quotaFollowUp = useRef<QuotaFollowUp | null>(null)
  const sequenceRef = useRef(0)
  const stateRef = useRef(modelState)
  stateRef.current = modelState
  const accountRevisionRef = useRef(accountRevision)
  accountRevisionRef.current = accountRevision
  const modelSelectionKey = qoderSelectionKey(modelState)
  // 账号切换后 provider/model 没变，但额度已属于另一个账号：把修订号编进 key。
  const selectionKey = modelSelectionKey === null ? null : modelSelectionKey + '\u0000account:' + String(accountRevision)
  const isSelected = selectionKey !== null
  const active = snapshot !== null && snapshot.selectionKey === selectionKey ? snapshot : null
  const status = active?.status ?? null
  const refreshError = active?.error ?? null

  useEffect(() => { loadModelDirectory() }, [loadModelDirectory])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      sequenceRef.current += 1
    }
  }, [])
  useEffect(() => subscribeQoderAccountChanged(() => { setAccountRevision(value => value + 1) }), [])

  const fetchStatus = useCallback(async (trigger: 'check' | 'poll' | 'click') => {
    if (!mountedRef.current || selectionKey === null) return
    if (inFlightRef.current === 'quota') return
    if (inFlightRef.current === 'status' && trigger !== 'click') return
    const context = selectionKey
    const sequence = ++sequenceRef.current
    const isCurrent = () => mountedRef.current && sequence === sequenceRef.current
      && qoderSelectionKey(stateRef.current) + '\u0000account:' + String(accountRevisionRef.current) === context
    inFlightRef.current = trigger === 'click' ? 'quota' : 'status'
    setLoading(true)
    try {
      const next = trigger === 'click' ? await post<QoderStatusDto>('/quota', {}) : await get<QoderStatusDto>('/status')
      if (isCurrent()) {
        setSnapshot({ selectionKey: context, status: next, error: null })
        quotaFollowUp.current ??= createQuotaFollowUp()
        quotaFollowUp.current.observe(next.quotaRefreshing === true, () => { void fetchStatus('check') })
      }
    } catch (cause) {
      if (!isCurrent()) return
      const message = cause instanceof Error ? cause.message : String(cause)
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
      inFlightRef.current = null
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

  const facts = useMemo(() => selectQoderComposerFacts(status, key => t(key)), [status, t])

  if (!isSelected) return null
  if (status === null) {
    const unavailable = refreshError !== null
    const tooltip = '[Qoder] ' + t(unavailable ? 'composerBalanceUnavailable' : 'composerBalanceLoading')
      + (unavailable ? ' · ' + refreshError : '')
    return <QuotaCapsule
      label={t('composerBalanceLabel')}
      text={unavailable ? '—' : '…'}
      tooltip={tooltip}
      loading={loading || !unavailable}
      alert={unavailable}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  if (!status.authenticated) return null
  if (facts === null) {
    const detail = refreshError ?? ''
    const tooltip = '[Qoder] ' + t('composerBalanceUnavailable') + (detail === '' ? '' : ' · ' + detail)
    return <QuotaCapsule
      label={t('composerBalanceLabel')}
      text="—"
      tooltip={tooltip}
      loading={loading}
      alert={refreshError !== null || status.quota?.quotaExceeded === true}
      onRefresh={() => void fetchStatus('click')}
    />
  }
  const failed = refreshError !== null
  const tooltip = failed ? facts.tooltip + ' · ' + t('composerBalanceRefreshFailed') + ' · ' + refreshError : facts.tooltip
  return <QuotaCapsule
    label={t('composerBalanceLabel')}
    text={facts.text}
    tooltip={tooltip}
    loading={loading}
    alert={failed || status.quota?.quotaExceeded === true}
    onRefresh={() => void fetchStatus('click')}
  />
}
