import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { QianwenQuotaDto, QianwenQuotaFailureCode } from '../../shared/qianwen-token-plan-contracts.ts'
import type { SnapshotStore } from '../store.ts'
import { useStore } from '../common/use-store.ts'
import { get } from './api.ts'
import { formatQianwenCredit } from './quota-format.ts'
import { NS_QIANWEN, zh, type QianwenLocaleKey } from './locales.ts'

const PROVIDER_ID = 'qianwen-token-plan'
const QUOTA_POLL_MS = 60_000

const FAILURE_KEYS: Record<QianwenQuotaFailureCode, QianwenLocaleKey> = {
  'cli-missing': 'quotaCliMissing',
  'cli-unauthenticated': 'quotaCliUnauthenticated',
  'cli-timeout': 'quotaCliTimeout',
  'cli-failed': 'quotaCliFailed',
  'cli-no-quota': 'quotaCliNoQuota',
  'cookie-missing': 'quotaCookieMissing',
  'cookie-failed': 'quotaCookieFailed',
}

export interface QianwenComposerBalanceFacts {
  text: string
  tooltip: string
}

/** Turn a successful quota answer into the composer's bare remaining-Credit number and tooltip. */
export function selectQianwenComposerBalanceFacts(
  quota: QianwenQuotaDto | null,
  lookup: (key: QianwenLocaleKey) => string = key => zh[key],
): QianwenComposerBalanceFacts | null {
  if (quota === null || !quota.ok) return null
  const text = formatQianwenCredit(quota.remainingCredits)
  if (text === null) return null
  const parts = ['[千问 Token Plan] ' + lookup('composerBalanceLabel') + ' ' + text + ' Credits']
  if (quota.planName !== null) parts.push(lookup('quotaPlan').replace('{plan}', quota.planName))
  if (quota.usedPercent !== null) parts.push(lookup('quotaUsed').replace('{percent}', String(Number(quota.usedPercent.toFixed(2)))))
  parts.push(quota.source === 'cli' ? lookup('quotaSourceCli') : lookup('quotaSourceCookie'))
  parts.push(lookup('quotaChecked').replace('{time}', new Date(quota.checkedAt).toLocaleString()))
  parts.push(lookup('composerBalanceRefreshHint'))
  return { text, tooltip: parts.join(' · ') }
}

function qianwenSelectionKey(state: ModelDirectoryState): string | null {
  if (state.routable !== true || state.current?.provider !== PROVIDER_ID) return null
  return state.current.provider + '\u0000' + state.current.model
}

interface BalanceSnapshot {
  selectionKey: string
  quota: QianwenQuotaDto | null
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

function QianwenCoinsIcon(): React.JSX.Element {
  return <svg className="dshqw-composer-quota-icon" data-icon="lucide-coins" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
        className="dshqw-composer-quota"
        data-loading={loading ? 'true' : undefined}
        data-alert={alert ? 'true' : undefined}
        aria-busy={loading || undefined}
        aria-label={label + ' ' + text}
        aria-describedby={descriptionId}
        onMouseDown={event => { event.preventDefault() }}
        onClick={onRefresh}
      >
        <QianwenCoinsIcon />
        <span className="dshqw-composer-quota-value" aria-hidden="true">{text}</span>
      </button>
    </Tooltip>
    <span id={descriptionId} className="dshqw-composer-quota-sr" aria-live="polite">{tooltip}</span>
    <span className="dshqw-composer-quota-spacer" aria-hidden="true"><QianwenCoinsIcon /><span className="dshqw-composer-quota-value">{text}</span></span>
  </>
}

type Props = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS_QIANWEN> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

/** Show the selected Qwen Token Plan's remaining Credits in the composer dock. */
export function QianwenTokenPlanComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [snapshot, setSnapshot] = useState<BalanceSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const mountedRef = useRef(false)
  const inFlightRef = useRef(false)
  const sequenceRef = useRef(0)
  const stateRef = useRef(modelState)
  stateRef.current = modelState
  const selectionKey = qianwenSelectionKey(modelState)
  const isSelected = selectionKey !== null
  const active = snapshot !== null && snapshot.selectionKey === selectionKey ? snapshot : null
  const quota = active?.quota ?? null
  const refreshError = active?.error ?? null

  useEffect(() => { loadModelDirectory() }, [loadModelDirectory])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; sequenceRef.current += 1 }
  }, [])

  const fetchQuota = useCallback(async () => {
    if (!mountedRef.current || selectionKey === null || inFlightRef.current) return
    const context = selectionKey
    const sequence = ++sequenceRef.current
    const isCurrent = () => mountedRef.current && sequence === sequenceRef.current && qianwenSelectionKey(stateRef.current) === context
    inFlightRef.current = true
    setLoading(true)
    try {
      const next = await get<QianwenQuotaDto>('/quota')
      if (isCurrent()) setSnapshot({ selectionKey: context, quota: next, error: null })
    } catch (cause) {
      if (!isCurrent()) return
      setSnapshot(previous => previous !== null && previous.selectionKey === context
        ? { ...previous, error: cause instanceof Error ? cause.message : String(cause) }
        : { selectionKey: context, quota: null, error: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      if (isCurrent()) { inFlightRef.current = false; setLoading(false) }
    }
  }, [selectionKey])

  useEffect(() => {
    if (!isSelected) { setSnapshot(null); setLoading(false); inFlightRef.current = false; return }
    void fetchQuota()
  }, [fetchQuota, isSelected])

  useEffect(() => {
    if (!isSelected) return
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void fetchQuota() }
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void fetchQuota() }, QUOTA_POLL_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
      sequenceRef.current += 1
      inFlightRef.current = false
    }
  }, [fetchQuota, isSelected])

  const facts = useMemo(() => selectQianwenComposerBalanceFacts(quota, key => t(key)), [quota, t])
  if (!isSelected) return null
  if (quota === null) {
    const failed = refreshError !== null
    return <QuotaCapsule
      label={t('composerBalanceLabel')}
      text={failed ? '—' : '…'}
      tooltip={'[千问 Token Plan] ' + t(failed ? 'composerBalanceUnavailable' : 'composerBalanceLoading') + (failed ? ' · ' + refreshError : '')}
      loading={loading || !failed}
      alert={failed}
      onRefresh={() => void fetchQuota()}
    />
  }
  if (!quota.ok || facts === null) {
    const detail = quota.ok ? t('composerBalanceUnavailable') : t(FAILURE_KEYS[quota.code])
    return <QuotaCapsule
      label={t('composerBalanceLabel')}
      text="—"
      tooltip={'[千问 Token Plan] ' + detail}
      loading={loading}
      alert={true}
      onRefresh={() => void fetchQuota()}
    />
  }
  const tooltip = refreshError === null ? facts.tooltip : facts.tooltip + ' · ' + t('composerBalanceRefreshFailed') + ' · ' + refreshError
  return <QuotaCapsule
    label={t('composerBalanceLabel')}
    text={facts.text}
    tooltip={tooltip}
    loading={loading}
    alert={refreshError !== null}
    onRefresh={() => void fetchQuota()}
  />
}
