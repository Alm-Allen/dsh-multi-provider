import { DetailHint, detailText } from '../common/DetailHint.tsx'
import React, { useCallback, useEffect, useState } from 'react'
import type { AccountRotationStrategy } from '../../shared/account-pool-contracts.ts'
import {
  COPILOT_DEVICE_LOGIN_URL,
  COPILOT_REASONING_EFFORTS,
  type CopilotLoginFlowDto,
  type CopilotReasoningEffort,
  type CopilotSettingsUpdateDto,
  type CopilotWebStatus,
} from '../../shared/copilot-contracts.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ContextWindowEditor, contextDraftsFor } from '../common/ContextWindowEditor.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, parsePositiveCapacity } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { modelVendorGroup, nextGroupSelection } from '../common/model-vendors.ts'
import { get, messageOf, post } from './api.ts'
import { NS_COPILOT, zh, type CopilotLocaleKey } from './locales.ts'

const EFFORT_KEYS: Record<CopilotReasoningEffort, CopilotLocaleKey> = {
  low: 'effortLow', medium: 'effortMedium', high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
/** Device-flow polling cadence; GitHub's device grant uses a five-second interval. */
const LOGIN_POLL_MS = 5_000

export interface CopilotSectionProps {
  onModelChange?: () => void
  /** Injected in tests; production reads the host route. */
  load?: () => Promise<CopilotWebStatus>
}

/**
 * The Copilot settings card.
 *
 * Same shape as every other card in this plugin: the account pool heading row owns the
 * sign-in entry points, models go through the shared checklist, and the reasoning and
 * context controls sit in one row. A flow is process-local, so `idle` with a populated
 * pool renders "the pool already holds n" rather than "signed out".
 */
export function CopilotSection(props: CopilotSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_COPILOT, zh)
  const [status, setStatus] = useState<CopilotWebStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [contextDrafts, setContextDrafts] = useState<Record<string, string>>({})
  const [savingModel, setSavingModel] = useState<string | null>(null)
  const authenticated = status?.authenticated === true
  const injectedLoad = props.load

  const applyStatus = useCallback((next: CopilotWebStatus) => {
    setStatus(next)
    setContextDrafts(contextDraftsFor(next))
  }, [])

  const load = useCallback(async () => {
    try { setError(null); applyStatus(await (injectedLoad ?? (() => get<CopilotWebStatus>('/status')))()) }
    catch (cause) { setError(messageOf(cause)) }
    finally { setLoading(false) }
  }, [applyStatus, injectedLoad])

  useEffect(() => { void load() }, [load])

  const loginStatus = status?.login.status
  useEffect(() => {
    if (loginStatus !== 'pending') return
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async (): Promise<void> => {
      try {
        const next = await post<CopilotLoginFlowDto>('/login/poll', {})
        if (disposed) return
        setError(null)
        if (next.status === 'pending') {
          timer = setTimeout(() => void poll(), LOGIN_POLL_MS)
        } else {
          await load()
        }
      } catch (cause) {
        if (disposed) return
        setError(messageOf(cause))
        timer = setTimeout(() => void poll(), LOGIN_POLL_MS)
      }
    }
    void poll()
    return () => {
      disposed = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [loginStatus, load])

  const commit = useCallback(async (kind: string, action: () => Promise<CopilotWebStatus>, notify = true) => {
    try {
      setBusy(kind); setError(null)
      applyStatus(await action())
      if (notify) props.onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [applyStatus, props.onModelChange])

  const startSignIn = async (): Promise<void> => {
    try {
      setBusy('login'); setError(null)
      const flow = await post<CopilotLoginFlowDto>('/login/start', {})
      // The host never opens the page; this is the only entry point, so one tab appears.
      if (flow.verificationUri !== null) window.open(flow.verificationUri, '_blank', 'noopener')
      await load()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }

  const cancelSignIn = () => commit('cancel', () => post<CopilotWebStatus>('/login/cancel', {}), false)
  const accountAction = (action: string, accountId?: string) => commit('account', () => post<CopilotWebStatus>('/accounts', { action, accountId }))
  const saveSettings = (patch: CopilotSettingsUpdateDto, kind = 'settings') => commit(kind, () => post<CopilotWebStatus>('/settings', patch))

  const setModelGroup = (ids: string[], enabled: boolean) => {
    if (status === null) return
    const current = status.models.filter(model => model.enabled).map(model => model.id)
    void saveSettings({ enabledModelIds: nextGroupSelection(current, ids, enabled) })
  }
  const setAllModels = (enabled: boolean) => {
    if (status !== null) void saveSettings({ enabledModelIds: enabled ? status.models.map(model => model.id) : [] })
  }

  const saveContext = async (id: string): Promise<void> => {
    const draft = contextDrafts[id] ?? ''
    const parsed = parsePositiveCapacity(draft)
    if (parsed === null) { setError(t.invalidCapacity.replace('{value}', draft)); return }
    setSavingModel(id)
    await commit('context', () => post<CopilotWebStatus>('/settings', { contextWindowOverrides: { [id]: parsed } }), false)
    setSavingModel(null)
  }
  const resetContext = async (id: string): Promise<void> => {
    setSavingModel(id)
    await commit('context', () => post<CopilotWebStatus>('/settings', { contextWindowOverrides: { [id]: null } }), false)
    setSavingModel(null)
  }
  const resetAllContexts = async (): Promise<void> => {
    if (status === null || !window.confirm(t.contextWindowResetAllConfirm)) return
    await commit('context', () => post<CopilotWebStatus>('/settings', {
      contextWindowOverrides: Object.fromEntries(Object.keys(status.contextWindowOverrides).map(id => [id, null])),
    }), false)
  }

  if (loading) return <div className="dsha-page"><div className="dsha-empty">{t.loading}</div></div>
  const accounts = status?.accounts ?? []
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const offeredEfforts = COPILOT_REASONING_EFFORTS.filter(effort => enabledModels.some(model => model.reasoningEfforts.includes(effort)))
  const strategyText = (strategy: AccountRotationStrategy): string =>
    strategy === 'round-robin' ? t.strategyRoundRobin : strategy === 'sticky' ? t.strategySticky : t.strategySequential
  const login = status?.login
  const pending = login?.status === 'pending'
  const routeNote = status?.serving === false && status.conflict !== null
    ? t.routeConflict.replace('{detail}', status.conflict)
    : t.routeOwned

  return <div className="dsha-page dshcp-page" data-provider="copilot">
    <AccountPoolSection
      description={detailText(routeNote === t.routeOwned && routeNote, t.riskNote, t.storageNote)}
      accounts={accounts}
      activeAccountId={status?.activeAccountId}
      rotationStrategy={status?.rotationStrategy ?? 'sequential'}
      busy={busy}
      labels={t}
      onLogin={() => void startSignIn()}
      renderLoginActions={() => (
        <div className="dsha-account-add-actions">
          {pending
            ? <button className="dsha-btn" disabled={busy !== null} onClick={() => void cancelSignIn()}>{t.cancelSignIn}</button>
            : <button className="dsha-btn dsha-btn-primary" disabled={busy !== null} onClick={() => void startSignIn()}>{busy === 'login' ? t.signInPending : t.signIn}</button>}
        </div>
      )}
      renderDetails={() => <span>{t.authMethod}: {t.authMethodOauth}</span>}
      onSetPrimary={(accountId) => void accountAction('set-primary', accountId)}
      onDelete={(accountId) => void accountAction('delete', accountId)}
      onClearCooldown={(accountId) => void accountAction('clear-cooldown', accountId)}
      onRelogin={(accountId) => void accountAction('relogin', accountId)}
      // The route table has no strategy action, so the picker is not drawn; the
      // required handler stays as the shared card's inert default, exactly as the
      // relayone card does for a line it cannot switch either.
      onSetStrategy={() => undefined}
      showStrategy={false}
      showQuota
    >
      {/* The host keeps a rotation strategy but `/copilot/api` exposes no action that
          writes one, so the card reports the strategy in force instead of drawing a
          picker whose choice would be silently dropped. */}
      {accounts.length > 1 && <div className="dsha-row"><span className="dsha-label">{t.rotationStrategy}</span><span className="dsha-value">{strategyText(status?.rotationStrategy ?? 'sequential')}</span></div>}
      {pending && <div className="dshcp-login">
        <span className="dsha-label">{t.signInCode}</span>
        <span className="dshcp-code">{login?.userCode ?? ''}</span>
        <a className="dsha-btn" href={login?.verificationUri ?? COPILOT_DEVICE_LOGIN_URL} target="_blank" rel="noreferrer">{t.signInOpen}</a>
      </div>}
      {login?.status === 'error' && login.error !== null && <p className="dsha-notice">{login.error}</p>}
      {status?.quotaError !== null && status?.quotaError !== undefined && <p className="dsha-notice">{status.quotaError}</p>}
      <div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !authenticated} onClick={() => void commit('catalog', () => post<CopilotWebStatus>('/accounts/refresh', {}), false)}>{busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}</button>
        <button className="dsha-btn" disabled={busy !== null || !authenticated} onClick={() => void commit('quota', () => post<CopilotWebStatus>('/accounts/refresh', {}), false)}>{busy === 'quota' ? t.refreshingQuota : t.refreshQuota}</button>
      </div>
      {/* The shared card already says "no accounts yet"; this line explains the
          different state of a pool that a previous process filled. */}
      {accounts.length > 0 && <p className="dsha-muted">{t.poolHolds.replace('{count}', String(accounts.length))}</p>}
    </AccountPoolSection>

    <section className="dsha-group" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{t.modelsHint}</DetailHint></div>
      {models.length === 0
        ? <div className="dsha-empty">{t.signIn}</div>
        : <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled, group: modelVendorGroup(model.id, t.otherGroup) }))} busy={busy !== null} onToggle={(id, enabled) => setModelGroup([id], enabled)} onToggleAll={setAllModels} onToggleGroup={setModelGroup} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.unselectAll, list: t.modelsSection }} />}
    </section>

    <section className="dsha-group">
      <div className="dsha-grouphead"><h3>{t.enhanced}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultReasoningEffort}</strong><DetailHint>{t.defaultReasoningEffortHint}</DetailHint></div>
        <select className="dsha-select" aria-label={t.defaultReasoningEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => {
          const value = event.currentTarget.value
          void saveSettings({ defaultReasoningEffort: value === '' ? null : value as CopilotReasoningEffort })
        }}>
          <option value="">{t.defaultEffortAuto}</option>
          {offeredEfforts.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
        </select>
      </div>

    </section>

    <section className="dsha-group dsha-context-group" data-hub-detail-category="models">
      <ContextWindowEditor title={t.contextWindowSection} hint={t.contextWindowHint}
        rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: contextDrafts[model.id] ?? formatCapacity(model.defaultContextWindow), meta: model.contextWindow > model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: savingModel === model.id }))}
        labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.contextWindowReset, resetAll: t.contextWindowResetAll, empty: t.contextWindowNoneEnabled }}
        busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length}
        onDraftChange={(id, draft) => setContextDrafts(current => ({ ...current, [id]: draft }))}
        onCommit={(id) => saveContext(id)} onReset={(id) => void resetContext(id)} onResetAll={() => void resetAllContexts()}
      />
    </section>

    {status?.serving === false && status.conflict !== null && <p className="dsha-notice" role="alert">{routeNote}</p>}
    <LineProxySection line="copilot" />
    {error !== null && <p className="dsha-error" role="alert">{error}</p>}
  </div>
}

export default CopilotSection
