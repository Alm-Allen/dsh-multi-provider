import React from 'react'
import {
  QIANWEN_CACHE_TTLS,
  QIANWEN_IMAGE_DETAILS,
  QIANWEN_QUOTA_SOURCES,
  QIANWEN_REASONING_EFFORTS,
  isQianwenCacheTtl,
  isQianwenImageDetail,
  isQianwenReasoningEffort,
  isQianwenQuotaSource,
  type QianwenQuotaFailureCode,
  type QianwenReasoningEffort,
} from '../../shared/qianwen-token-plan-contracts.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { formatQianwenCredit } from './quota-format.ts'
import { NS_QIANWEN, zh, type QianwenLocaleKey } from './locales.ts'
import { useQianwenSection, type QianwenSectionProps } from './useQianwenSection.ts'

const EFFORT_KEYS: Record<QianwenReasoningEffort, QianwenLocaleKey> = {
  none: 'effortNone', minimal: 'effortMinimal', low: 'effortLow', medium: 'effortMedium',
  high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
function more(title: string, lines: string[]): React.JSX.Element {
  return <details className="dshqw-details"><summary>{title}</summary>{lines.map(line => <p key={line}>{line}</p>)}</details>
}

const QUOTA_FAILURE_KEYS: Record<QianwenQuotaFailureCode, QianwenLocaleKey> = {
  'cli-missing': 'quotaCliMissing',
  'cli-unauthenticated': 'quotaCliUnauthenticated',
  'cli-timeout': 'quotaCliTimeout',
  'cli-failed': 'quotaCliFailed',
  'cli-no-quota': 'quotaCliNoQuota',
  'cookie-missing': 'quotaCookieMissing',
  'cookie-failed': 'quotaCookieFailed',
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
  const quotaOAuthLoggedIn = status?.quotaOAuthConfigured === true
    || view.loginState?.status === 'already' || view.loginState?.status === 'complete'
  return <div className="dsha-page dshqw-page" data-provider="qianwen-token-plan">
    <section className="dsha-group dshqw-account">
      <div className="dsha-grouphead"><h3>{t.title}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <p className="dsha-muted">{t.pageDesc}</p>
      <div className="dsha-pref-row"><div><strong>{t.enabled}</strong></div><input type="checkbox" aria-label={t.enabled} checked={status?.enabled !== false} disabled={busy !== null} onChange={event => void view.update({ enabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      <div className="dsha-empty">{status?.authenticated ? t.keyConfigured : t.keyMissing}</div>
      {status?.authenticated && <div className="dsha-row"><span className="dsha-label">{t.storagePath}</span><span className="dsha-value">{status.storagePath}</span></div>}
      <div className="dshqw-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      <p className="dsha-muted">{status?.serving === false && status.conflict ? t.routeConflict.replace('{detail}', status.conflict) : t.routeOwned}</p>
      {view.connection !== null && <p className={view.connection.connected ? 'dsha-muted' : 'dsha-notice'}>{view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')}</p>}
    </section>

    <section className="dsha-group dshqw-quota">
      <div className="dsha-grouphead"><h3>{t.quotaSection}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={view.quotaLoading} onClick={() => void view.refreshQuota()}>{view.quotaLoading ? t.quotaRefreshing : t.quotaRefresh}</button>
      </div></div>
      <p className="dsha-muted">{t.quotaDesc}</p>
      <div className="dsha-pref-row">
        <div><strong>{t.quotaSourceSection}</strong><p className="dsha-muted">{t.quotaSourceHint}</p></div>
        <select className="dsha-select" aria-label={t.quotaSourceSection} value={status?.quotaSource ?? 'cli'} disabled={busy !== null} onChange={event => { if (isQianwenQuotaSource(event.currentTarget.value)) void view.setQuotaSource(event.currentTarget.value) }}>
          {QIANWEN_QUOTA_SOURCES.map(source => <option key={source} value={source}>{source === 'cli' ? t.quotaSourceCliOption : t.quotaSourceCookieOption}</option>)}
        </select>
      </div>
      {status?.quotaSource === 'cli' && <div className="dshqw-quota-cli-login">
        <p className="dsha-muted">{t.quotaCliLoginDesc}</p>
        <div className="dsha-actions">
          {quotaOAuthLoggedIn
            ? <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.startCliLogin(true)}>{busy === 'cli-login' ? t.quotaCliLoginStarting : t.quotaCliLoginSwitch}</button>
            : <button className="dsha-btn" disabled={busy !== null || view.loginState?.status === 'pending'} onClick={() => void view.startCliLogin()}>{busy === 'cli-login' ? t.quotaCliLoginStarting : t.quotaCliLogin}</button>}
          {view.loginState?.status === 'pending' && view.loginState.authUrl !== undefined && <a href={view.loginState.authUrl} target="_blank" rel="noreferrer">{t.quotaCliLoginOpen}</a>}
        </div>
        {view.loginState?.status === 'pending' && <p className="dsha-notice">{t.quotaCliLoginWaiting}</p>}
        {view.loginState?.status === 'complete' && <p className="dsha-muted">{t.quotaCliLoginComplete}</p>}
        {view.loginState?.status === 'already' && <p className="dsha-notice">{t.quotaCliLoginAlready}</p>}
        {view.loginState?.status === 'error' && view.loginState.error !== undefined && <p className="dsha-notice">{view.loginState.error}</p>}
      </div>}
      {quota?.ok === true && <div className="dshqw-quota-card" data-quota-source={quota.source}>
        <div className="dshqw-quota-main">
          <strong className="dshqw-quota-remaining">{t.quotaRemaining.replace('{credits}', formatQianwenCredit(quota.remainingCredits) ?? '—')}</strong>
          {quota.totalCredits !== null && <span className="dsha-muted">{t.quotaTotal.replace('{credits}', formatQianwenCredit(quota.totalCredits) ?? quota.totalCredits)}</span>}
        </div>
        {quota.usedPercent !== null && <div className="dshqw-quota-meter">
          <span className="dshqw-quota-bar"><span className="dshqw-quota-fill" style={{ width: Math.min(100, Math.max(0, quota.usedPercent)) + '%' }} /></span>
          <span>{t.quotaUsed.replace('{percent}', quotaPercentText(quota.usedPercent))}</span>
        </div>}
        <div className="dshqw-quota-meta">
          {quota.planName !== null && <span>{t.quotaPlan.replace('{plan}', quota.planName)}</span>}
          {quota.status !== null && <span>{t.quotaStatus.replace('{status}', quota.status)}</span>}
          {quota.resetsAt !== null && <span>{t.quotaReset.replace('{time}', new Date(quota.resetsAt).toLocaleString())}</span>}
          <span>{t.quotaChecked.replace('{time}', new Date(quota.checkedAt).toLocaleString())}</span>
          <span>{quota.source === 'cli' ? t.quotaSourceCli : t.quotaSourceCookie}</span>
        </div>
      </div>}
      {quota?.ok === false && <div className="dsha-notice dshqw-quota-unavailable">{t[QUOTA_FAILURE_KEYS[quota.code]]}</div>}
      {status?.quotaSource === 'cookie' && <div className="dshqw-quota-cookie">
        <strong>{t.quotaCookieSection}</strong>
        <p className="dsha-muted">{t.quotaCookieDesc}</p>
        <div className="dsha-empty">{status?.consoleCookieConfigured ? t.quotaCookieConfigured : t.quotaCookieMissing}</div>
        <div className="dshqw-key-row">
          <input className="dsha-select" type="password" autoComplete="off" aria-label={t.quotaCookieLabel} placeholder={t.quotaCookiePlaceholder} value={view.consoleCookieValue} disabled={busy !== null || !status?.authenticated} onChange={event => view.setConsoleCookieValue(event.currentTarget.value)} />
          <button className="dsha-btn" disabled={busy !== null || !status?.authenticated || view.consoleCookieValue.trim() === ''} onClick={() => void view.saveConsoleCookie()}>{busy === 'console-cookie' ? t.quotaCookieSaving : t.quotaCookieSave}</button>
        </div>
        {status?.consoleCookieConfigured && <div className="dsha-actions"><button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeConsoleCookie()}>{busy === 'clear-console-cookie' ? t.quotaCookieRemoving : t.quotaCookieRemove}</button></div>}
      </div>}
    </section>

    <section className="dsha-group dshqw-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3></div>
      <p className="dsha-muted">{t.cacheDesc}</p>
      <div className="dsha-pref-row"><div><strong>{t.cacheEnabled}</strong></div><input type="checkbox" aria-label={t.cacheEnabled} checked={status?.cacheEnabled === true} disabled={busy !== null} onChange={event => void view.update({ cacheEnabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      <div className="dsha-pref-row"><div><strong>{t.cacheTtl}</strong></div><select className="dsha-select" aria-label={t.cacheTtl} value={status?.cacheTtl ?? '5m'} disabled={busy !== null || status?.cacheEnabled !== true} onChange={event => { const value = event.currentTarget.value; if (isQianwenCacheTtl(value)) void view.update({ cacheTtl: value }).catch(() => undefined) }}>
        {QIANWEN_CACHE_TTLS.map(ttl => <option key={ttl} value={ttl}>{ttl === '5m' ? t.ttl5m : t.ttl1h}</option>)}
      </select></div>
      {status?.cacheHint && <p className="dsha-muted">{t.cacheHint.replace('{minutes}', String(Math.floor(status.cacheHint.idleMs / 60_000)))}</p>}
      <div className="dsha-actions"><a href="https://platform.qianwenai.com/home/analytics/token-plan/individual" target="_blank" rel="noreferrer">{t.dashboard}</a></div>
    </section>

    <section className="dsha-group dshqw-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><p className="dsha-muted">{t.effortHint}</p></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isQianwenReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{QIANWEN_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
      <div className="dsha-pref-row"><div><strong>{t.thinkingSummary}</strong><p className="dsha-muted">{t.thinkingSummaryHint}</p></div><input type="checkbox" aria-label={t.thinkingSummary} checked={status?.thinkingSummary === true} disabled={busy !== null} onChange={event => void view.update({ thinkingSummary: event.currentTarget.checked }).catch(() => undefined)} /></div>
    </section>

    <section className="dsha-group dshqw-models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3></div>
      <p className="dsha-muted dsha-models-hint">{t.modelsHint}</p>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
      <p className="dsha-muted">{t.selectionHint}</p>
    </section>

    <section className="dsha-group dshqw-context dsha-context-group">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshqw-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshqw-vision">
      <div className="dsha-grouphead"><h3>{t.visionSection}</h3></div><p className="dsha-muted">{t.visionHint}</p>
      <div className="dsha-pref-row"><div><strong>{t.imageDetail}</strong></div><select className="dsha-select" aria-label={t.imageDetail} value={status?.imageDetail ?? 'auto'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isQianwenImageDetail(value)) void view.setImageDetail(value).catch(() => undefined) }}>
        {QIANWEN_IMAGE_DETAILS.map(detail => <option key={detail} value={detail}>{detail === 'low' ? t.detailLow : detail === 'high' ? t.detailHigh : t.detailAuto}</option>)}
      </select></div>
      <div className="dshqw-key-row dshqw-vision-row"><input className="dsha-select" inputMode="numeric" aria-label={t.maxPixels} placeholder={t.maxPixelsPlaceholder} value={view.pixelsDraft} disabled={busy !== null} onChange={event => view.setPixelsDraft(event.currentTarget.value)} /><button className="dsha-btn" disabled={busy !== null} onClick={() => void view.savePixels()}>{t.maxPixelsSave}</button><button className="dsha-btn" disabled={busy !== null || view.pixelsDraft === ''} onClick={() => { view.setPixelsDraft(''); void view.update({ maxPixels: null }, 'pixels').catch(() => undefined) }}>{t.maxPixelsReset}</button></div>
      {more(t.moreNotes, [t.invalidPixels])}
    </section>
    <LineProxySection line="qianwen-token-plan" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
