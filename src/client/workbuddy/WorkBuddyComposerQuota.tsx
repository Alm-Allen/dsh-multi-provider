import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkBuddyAccountQuota, WorkBuddyWebStatus } from '../../shared/workbuddy-contracts.ts'
import type { SnapshotStore } from '../store.ts'
import { useStore } from '../common/use-store.ts'
import { createLineApi } from '../common/line-api.ts'
import { createQuotaFollowUp, type QuotaFollowUp } from '../common/quota-follow-up.ts'
import { subscribeWorkBuddyAccountChanged } from './account-change.ts'
import { NS_WORKBUDDY, zh, type WorkBuddyLocaleKey } from './locales.ts'
import WorkBuddyQuotaReel from './WorkBuddyQuotaReel.tsx'
import { formatWorkBuddyCreditBalance } from './credit-format.ts'

export { formatWorkBuddyCreditBalance } from './credit-format.ts'

const WORKBUDDY_PROVIDER_ID = 'workbuddy-subscription'
const QUOTA_POLL_MS = 60_000
const api = createLineApi('/workbuddy/api', 'WorkBuddy')

export interface WorkBuddyBalanceFacts {
  text: string
  tooltip: string
  account: string
  fetchedAt: number
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * 把状态接口返回的已选账号快照变成状态栏要显示的事实。
 * 显示当前周期还剩多少可用积分：cycleCredits - cycleUsedCredits，未提供周期字段时不拿 remainingCredits 充数。
 */
export function workBuddyCycleRemainingCredits(quota: WorkBuddyAccountQuota): number | null {
  if (quota.cycleCredits === null || quota.cycleUsedCredits === null) return null
  if (!Number.isFinite(quota.cycleCredits) || !Number.isFinite(quota.cycleUsedCredits) || quota.cycleCredits <= 0) return null
  return Math.max(0, Math.min(quota.cycleCredits, quota.cycleCredits - quota.cycleUsedCredits))
}

export function selectWorkBuddyBalanceFacts(
  status: WorkBuddyWebStatus | null,
  lookup: (key: WorkBuddyLocaleKey) => string = key => zh[key],
): WorkBuddyBalanceFacts | null {
  if (status === null || !status.authenticated) return null
  const quota = status.quota
  if (quota === null || quota === undefined) return null
  const text = formatWorkBuddyCreditBalance(workBuddyCycleRemainingCredits(quota))
  if (text === null) return null
  const account = quota.account.nickname?.trim() || quota.account.id
  const parts = [
    '[WorkBuddy] ' + lookup('composerBalanceLabel') + ' ' + text,
    lookup('composerBalanceAccount').replace('{account}', account),
    quota.fetchedAt > 0
      ? lookup('composerBalanceFetchedAt').replace('{time}', new Date(quota.fetchedAt).toLocaleString())
      : null,
    lookup('composerBalanceRefreshHint'),
  ]
  const tooltip = parts.filter((part): part is string => part !== null).join(' · ')
  return { text, tooltip, account, fetchedAt: quota.fetchedAt }
}

function workBuddySelectionKey(state: ModelDirectoryState): string | null {
  if (state.routable !== true || state.current?.provider !== WORKBUDDY_PROVIDER_ID) return null
  return state.current.provider + '\u0000' + state.current.model
}

interface BalanceSnapshot {
  /** 读取时的有效选择（provider/model）；只有选择本身变化才让旧余额失效 */
  selectionKey: string
  status: WorkBuddyWebStatus | null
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

function WorkBuddyCoinsIcon(): React.JSX.Element {
  // Lucide Coins (ISC), 24-unit path scaled to the 14px DSH stats-pill size; 1.75 keeps the same optical stroke as the native 1px icons.
  return <svg className="dsh-wb-quota-icon" data-icon="lucide-coins" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" />
    <path d="M15 6h1v4" />
    <path d="m6.134 14.768.866-.5 2 3.464" />
    <circle cx="16" cy="8" r="6" />
  </svg>
}

function QuotaValue({ text }: { text: string }): React.JSX.Element {
  return <>
    <WorkBuddyCoinsIcon />
    <span className="dsh-wb-quota-value" aria-hidden="true"><WorkBuddyQuotaReel text={text} /></span>
  </>
}

function QuotaCapsule({ label, text, tooltip, loading, alert = false, onRefresh }: QuotaCapsuleProps): React.JSX.Element {
  const descriptionId = useId()
  return <>
    {/* title 属性会走浏览器默认的气泡，主题和 DSH 不一致；悬停统一用原生 Tooltip */}
    <Tooltip label={tooltip} side="top" delayMs={200} portal maxWidth={360}>
      <button
        type="button"
        className="dsh-wb-quota"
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
    <span id={descriptionId} className="dsh-wb-quota-sr" aria-live="polite">{tooltip}</span>
    {/* 用同内容的隐藏占位把居中统计行重新配平：视觉余额在 ContextMeter 之后紧邻，其他统计的像素位置不动。 */}
    <span className="dsh-wb-quota-spacer" aria-hidden="true"><QuotaValue text={text} /></span>
  </>
}

type Props = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS_WORKBUDDY> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

/**
 * 选中可用的 WorkBuddy 模型时显示状态接口里已选账号本周期剩余可用积分。
 * 只读 /status 的缓存快照；点击才会用 /quota 强制读一次上游。
 */
export function WorkBuddyComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [snapshot, setSnapshot] = useState<BalanceSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [accountRevision, setAccountRevision] = useState(0)
  const mountedRef = useRef(false)
  const inFlightRef = useRef<'status' | 'quota' | null>(null)
  /** 状态回答带 quotaRefreshing 时，按有限次数追查新的快照 */
  const quotaFollowUp = useRef<QuotaFollowUp | null>(null)
  const sequenceRef = useRef(0)
  const stateRef = useRef(modelState)
  stateRef.current = modelState
  const accountRevisionRef = useRef(accountRevision)
  accountRevisionRef.current = accountRevision
  const modelSelectionKey = workBuddySelectionKey(modelState)
  // The status bar's old snapshot is keyed only by provider/model; switching
  // WorkBuddy's selected account keeps both yet changes whose credits these are.
  const selectionKey = modelSelectionKey === null ? null : modelSelectionKey + '\u0000account:' + String(accountRevision)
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
  useEffect(() => subscribeWorkBuddyAccountChanged(() => { setAccountRevision(value => value + 1) }), [])

  const fetchStatus = useCallback(async (trigger: 'check' | 'poll' | 'click') => {
    if (!mountedRef.current || selectionKey === null) return
    // 手动刷新可以取代尚未返回的普通读取，但不重复发起强制刷新
    if (inFlightRef.current === 'quota') return
    if (inFlightRef.current === 'status' && trigger !== 'click') return
    const context = selectionKey
    const sequence = ++sequenceRef.current
    const isCurrent = () => mountedRef.current && sequence === sequenceRef.current
      && workBuddySelectionKey(stateRef.current) + '\u0000account:' + String(accountRevisionRef.current) === context
    inFlightRef.current = trigger === 'click' ? 'quota' : 'status'
    setLoading(true)
    try {
      const next = trigger === 'click'
        ? await api.post<WorkBuddyWebStatus>('/quota')
        : await api.get<WorkBuddyWebStatus>('/status')
      if (isCurrent()) {
        setSnapshot({ selectionKey: context, status: next, error: null })
        quotaFollowUp.current ??= createQuotaFollowUp()
        quotaFollowUp.current.observe(next.quotaRefreshing === true, () => { void fetchStatus('check') })
      }
    } catch (cause) {
      if (!isCurrent()) return
      const message = errorMessage(cause)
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

  const facts = useMemo(() => selectWorkBuddyBalanceFacts(status, key => t(key)), [status, t])

  if (!isSelected) return null
  if (status === null) {
    const unavailable = refreshError !== null
    const tooltip = '[WorkBuddy] ' + t(unavailable ? 'composerBalanceUnavailable' : 'composerBalanceLoading')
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
    const tooltip = '[WorkBuddy] ' + t('composerBalanceUnavailable') + (detail === '' ? '' : ' · ' + detail)
    return <QuotaCapsule
      label={t('composerBalanceLabel')}
      text="—"
      tooltip={tooltip}
      loading={loading}
      alert={refreshError !== null}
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
    alert={failed}
    onRefresh={() => void fetchStatus('click')}
  />
}
