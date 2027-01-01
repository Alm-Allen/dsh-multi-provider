import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint, accountHelp } from '../common/DetailHint.tsx'
import { ApiKeyMaxPixelsControl } from '../common/ApiKeyLineSection.tsx'
import React from 'react'
import {
  QIANWEN_CACHE_TTLS,
  QIANWEN_IMAGE_DETAILS,
  QIANWEN_REASONING_EFFORTS,
  isQianwenCacheTtl,
  isQianwenImageDetail,
  isQianwenReasoningEffort,
  type QianwenQuotaFailureCode,
  type QianwenReasoningEffort,
} from '../../shared/qianwen-token-plan-contracts.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity, remainingPercentFromUsed } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { formatQianwenCredit } from './quota-format.ts'
import { NS_QIANWEN, zh, type QianwenLocaleKey } from './locales.ts'
import { useQianwenSection, type QianwenSectionProps } from './useQianwenSection.ts'

const EFFORT_KEYS: Record<QianwenReasoningEffort, QianwenLocaleKey> = {
  none: 'effortNone', minimal: 'effortMinimal', low: 'effortLow', medium: 'effortMedium',
  high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
const QUOTA_FAILURE_KEYS: Record<QianwenQuotaFailureCode, QianwenLocaleKey> = {
  'cli-missing': 'quotaCliMissing',
  'cli-unauthenticated': 'quotaCliUnauthenticated',
  'cli-timeout': 'quotaCliTimeout',
  'cli-failed': 'quotaCliFailed',
  'cli-no-quota': 'quotaCliNoQuota',
}

function quotaPercentText(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)))
}

export function QianwenTokenPlanSection(props: QianwenSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_QIANWEN, zh)
  const view = useQianwenSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const quota = view.quota
  const quotaRemainingPercent = quota?.ok === true && quota.usedPercent !== null
    ? remainingPercentFromUsed(quota.usedPercent)
    : null
  const quotaOAuthLoggedIn = status?.quotaOAuthConfigured === true
    || view.loginState?.status === 'already' || view.loginState?.status === 'complete'
  return <div className="dsha-page dshqw-page" data-provider="qianwen-token-plan">
    <section className="dsha-group dshqw-account" data-hub-detail-category="accounts">
      <div className="dsha-grouphead"><h3>{t.title}</h3><DetailHint>{accountHelp(t, status, status?.authenticated)}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <div className="dsha-pref-row dsha-line-enabled"><div><strong>{t.enabled}</strong></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.enabled} checked={status?.enabled !== false} disabled={busy !== null} onChange={event => void view.update({ enabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      <div className="dsha-empty">{status?.authenticated ? t.keyConfigured : t.keyMissing}</div>
      <div className="dshqw-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
      {view.connection && <ConnectionToast result={view.connection} text={view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')} />}
    </section>

    <section className="dsha-group dshqw-quota" data-hub-detail-category="accounts">
      <div className="dsha-grouphead">
        <h3>{t.quotaSection}</h3>
        <DetailHint>{[t.quotaDesc, t.quotaCliLoginDesc].join('\n\n')}</DetailHint>
        <div className="dsha-actions dshqw-quota-cli-login">
          <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.loginState?.status === 'pending'} onClick={() => void view.startCliLogin(quotaOAuthLoggedIn)}>
            {busy === 'cli-login' ? t.quotaCliLoginStarting : quotaOAuthLoggedIn ? t.quotaCliLoginSwitch : t.quotaCliLogin}
          </button>
          {view.loginState?.status === 'pending' && view.loginState.authUrl !== undefined && <a className="dsha-btn" href={view.loginState.authUrl} target="_blank" rel="noreferrer">{t.quotaCliLoginOpen}</a>}
          <button className="dsha-btn" disabled={view.quotaLoading} onClick={() => void view.refreshQuota()}>{view.quotaLoading ? t.quotaRefreshing : t.quotaRefresh}</button>
        </div>
      </div>
      {view.loginState?.status === 'pending' && <p className="dsha-notice">{t.quotaCliLoginWaiting}</p>}
      {view.loginState?.status === 'complete' && <p className="dsha-muted">{t.quotaCliLoginComplete}</p>}
      {view.loginState?.status === 'already' && <p className="dsha-notice">{t.quotaCliLoginAlready}</p>}
      {view.loginState?.status === 'error' && view.loginState.error !== undefined && <p className="dsha-notice">{view.loginState.error}</p>}
      {quota?.ok === true && <div className="dshqw-quota-card" data-quota-source={quota.source}>
        <div className="dshqw-quota-main">
          <strong className="dshqw-quota-remaining">{t.quotaRemaining.replace('{credits}', formatQianwenCredit(quota.remainingCredits) ?? '—')}</strong>
          {quota.totalCredits !== null && <span className="dsha-muted">{t.quotaTotal.replace('{credits}', formatQianwenCredit(quota.totalCredits) ?? quota.totalCredits)}</span>}
        </div>
        {quotaRemainingPercent !== null && <div className="dshqw-quota-meter">
          <span className="dshqw-quota-bar"><span className="dshqw-quota-fill" style={{ width: quotaRemainingPercent + '%' }} /></span>
          <span>{t.quotaUsed.replace('{percent}', quotaPercentText(quotaRemainingPercent))}</span>
        </div>}
        <div className="dshqw-quota-meta">
          {quota.planName !== null && <span>{t.quotaPlan.replace('{plan}', quota.planName)}</span>}
          {quota.status !== null && <span>{t.quotaStatus.replace('{status}', quota.status)}</span>}
          {quota.resetsAt !== null && <span>{t.quotaReset.replace('{time}', new Date(quota.resetsAt).toLocaleString())}</span>}
          <span>{t.quotaChecked.replace('{time}', new Date(quota.checkedAt).toLocaleString())}</span>
        </div>
      </div>}
      {quota?.ok === false && <div className="dsha-notice dshqw-quota-unavailable">{t[QUOTA_FAILURE_KEYS[quota.code]]}</div>}
    </section>

    <section className="dsha-group dshqw-cache">
      <div className="dsha-grouphead">
        <h3>{t.cacheSection}</h3><DetailHint>{t.cacheDesc}</DetailHint>
        <a className="dsha-btn" href="https://platform.qianwenai.com/home/analytics/token-plan/individual" target="_blank" rel="noreferrer">{t.dashboard}</a>
      </div>
      <div className="dsha-pref-row"><div><strong>{t.cacheEnabled}</strong></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.cacheEnabled} checked={status?.cacheEnabled === true} disabled={busy !== null} onChange={event => void view.update({ cacheEnabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      <div className="dsha-pref-row"><div><strong>{t.cacheTtl}</strong>{status?.cacheHint && <DetailHint>{t.cacheHint.replace('{minutes}', String(Math.floor(status.cacheHint.idleMs / 60_000)))}</DetailHint>}</div><select className="dsha-select" aria-label={t.cacheTtl} value={status?.cacheTtl ?? '5m'} disabled={busy !== null || status?.cacheEnabled !== true} onChange={event => { const value = event.currentTarget.value; if (isQianwenCacheTtl(value)) void view.update({ cacheTtl: value }).catch(() => undefined) }}>
        {QIANWEN_CACHE_TTLS.map(ttl => <option key={ttl} value={ttl}>{ttl === '5m' ? t.ttl5m : t.ttl1h}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshqw-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><DetailHint>{t.effortHint}</DetailHint></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isQianwenReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{QIANWEN_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
      <div className="dsha-pref-row"><div><strong>{t.thinkingSummary}</strong><DetailHint>{t.thinkingSummaryHint}</DetailHint></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.thinkingSummary} checked={status?.thinkingSummary === true} disabled={busy !== null} onChange={event => void view.update({ thinkingSummary: event.currentTarget.checked }).catch(() => undefined)} /></div>
    </section>

    <section className="dsha-group dshqw-models" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{[t.modelsHint, t.selectionHint].join('\n\n')}</DetailHint></div>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
    </section>

    <section className="dsha-group dshqw-context dsha-context-group" data-hub-detail-category="models">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshqw-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshqw-vision">
      <div className="dsha-grouphead"><h3>{t.visionSection}</h3><DetailHint>{t.visionHint}</DetailHint></div>
      <div className="dsha-pref-row"><div><strong>{t.imageDetail}</strong></div><select className="dsha-select" aria-label={t.imageDetail} value={status?.imageDetail ?? 'auto'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isQianwenImageDetail(value)) void view.setImageDetail(value).catch(() => undefined) }}>
        {QIANWEN_IMAGE_DETAILS.map(detail => <option key={detail} value={detail}>{detail === 'low' ? t.detailLow : detail === 'high' ? t.detailHigh : t.detailAuto}</option>)}
      </select></div>
      <ApiKeyMaxPixelsControl
        prefix="dshqw" labels={t} busy={busy !== null} draft={view.pixelsDraft}
        onDraftChange={view.setPixelsDraft} onSave={() => void view.savePixels()}
        onReset={() => { view.setPixelsDraft(''); void view.update({ maxPixels: null }, 'pixels').catch(() => undefined) }}
      />
    </section>
    <LineProxySection line="qianwen-token-plan" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
