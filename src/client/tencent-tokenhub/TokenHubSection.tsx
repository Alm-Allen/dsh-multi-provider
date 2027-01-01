import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint, accountHelp, detailText } from '../common/DetailHint.tsx'
import React from 'react'
import {
  TOKENHUB_IMAGE_DETAILS,
  TOKENHUB_DEPLOYMENTS,
  TOKENHUB_REASONING_EFFORTS,
  isTokenHubImageDetail,
  isTokenHubDeployment,
  isTokenHubReasoningEffort,
  type TokenHubDeployment,
  type TokenHubQuotaWindowDto,
  type TokenHubReasoningEffort,
} from '../../shared/tencent-tokenhub-contracts.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity, remainingPercentFromUsed } from '../common/format.ts'
import { useLineDict } from '../common/line-locale.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { NS_TOKENHUB, zh, type TokenHubLocaleKey } from './locales.ts'
import { tokenhubCacheHitRatio, useTokenHubSection, type TokenHubSectionProps } from './useTokenHubSection.ts'

const EFFORT_KEYS: Record<TokenHubReasoningEffort, TokenHubLocaleKey> = { none: 'effortNone', high: 'effortHigh' }
const DEPLOYMENT_KEYS: Record<TokenHubDeployment, TokenHubLocaleKey> = { cn: 'deploymentCn', intl: 'deploymentIntl' }

function quotaLevelOf(percent: number): 'ok' | 'warn' | 'danger' {
  if (percent >= 90) return 'danger'
  return percent >= 70 ? 'warn' : 'ok'
}

function windowLabel(window: TokenHubQuotaWindowDto, t: typeof zh): string {
  if (window.level === 'session') return t.quotaSession
  return window.level === 'weekly' ? t.quotaWeekly : t.quotaMonthly
}

export function TencentTokenHubSection(props: TokenHubSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_TOKENHUB, zh)
  const view = useTokenHubSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const quota = view.quota
  const hitRatio = tokenhubCacheHitRatio(status?.cacheStats ?? null)
  return <div className="dsha-page dshtkh-page" data-provider="tencent-tokenhub">
    <section className="dsha-group dshtkh-account" data-hub-detail-category="accounts">
      <div className="dsha-grouphead"><h3>{t.title}</h3><DetailHint>{accountHelp(t, status, status?.authenticated)}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <div className="dsha-empty">{status?.authenticated ? t.keyConfigured : t.keyMissing}</div>
      <div className="dshtkh-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      <div className="dsha-pref-row"><div><strong>{t.deployment}</strong><DetailHint>{t.deploymentHint}</DetailHint></div><select className="dsha-select" aria-label={t.deployment} value={status?.deployment ?? 'cn'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isTokenHubDeployment(value)) void view.setDeployment(value) }}>
        {TOKENHUB_DEPLOYMENTS.map(deployment => <option key={deployment} value={deployment}>{t[DEPLOYMENT_KEYS[deployment]]}</option>)}
      </select></div>
      {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
      {view.connection && <ConnectionToast result={view.connection} text={view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')} />}
    </section>

    <section className="dsha-group dshtkh-quota-group" data-hub-detail-category="accounts">
      <div className="dsha-grouphead">
        <h3>{t.quotaSection}</h3><DetailHint>{detailText(t.quotaDesc, t.secretKeyDesc, t.secretKeyPairHint)}</DetailHint>
        <div className="dsha-actions">
          <a className="dsha-btn" href="https://console.cloud.tencent.com/tokenhub/tokenplan" target="_blank" rel="noreferrer">{t.dashboard}</a>
          <button className="dsha-btn" disabled={busy !== null || view.quotaLoading || status?.secretKeyConfigured !== true} onClick={() => void view.refreshQuota()}>{view.quotaLoading ? t.quotaRefreshing : t.quotaRefresh}</button>
          {status?.secretKeyConfigured === true && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeSecretKey()}>{busy === 'clear-secret-key' ? t.secretKeyRemoving : t.secretKeyRemove}</button>}
        </div>
      </div>
      {status?.secretKeyConfigured === false && <div className="dsha-empty">{t.quotaMissing}</div>}
      {quota !== null && quota.windows.length > 0 && <div className="dshtkh-quota">
        {quota.windows.map(window => {
          const remainingPercent = remainingPercentFromUsed(window.usedPercent)
          return <div className="dshtkh-quota-row" key={window.level}>
            <span className="dsha-label">{windowLabel(window, t)}</span>
            <span className="dshtkh-quota-bar"><span className="dshtkh-quota-fill" data-level={quotaLevelOf(window.usedPercent)} style={{ width: remainingPercent + '%' }} /></span>
            <span className="dshtkh-quota-meta">{[t.quotaUsedLabel.replace('{percent}', String(Math.round(remainingPercent))), window.resetsAt === null ? '' : t.quotaReset.replace('{time}', new Date(window.resetsAt).toLocaleString())].filter(Boolean).join(' · ')}</span>
          </div>
        })}
      </div>}
      {quota !== null && quota.tier !== null && <p className="dsha-muted">{t.quotaTier.replace('{tier}', quota.tier)}</p>}
      {quota !== null && quota.error !== undefined && <p className="dsha-notice">{t.quotaError.replace('{detail}', quota.error)}</p>}
      {status?.authenticated && <div className="dshtkh-key-row">
        <input className="dsha-select" autoComplete="off" aria-label={t.secretId} placeholder={t.secretIdPlaceholder} value={view.secretId} disabled={busy !== null} onChange={event => view.setSecretId(event.currentTarget.value)} />
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.secretKey} placeholder={t.secretKeyPlaceholder} value={view.secretKey} disabled={busy !== null} onChange={event => view.setSecretKeySecret(event.currentTarget.value)} />
        <button className="dsha-btn" disabled={busy !== null || view.secretId.trim() === '' || view.secretKey.trim() === ''} onClick={() => void view.saveSecretKey()}>{busy === 'access-key' ? t.secretKeySaving : t.secretKeySave}</button>
      </div>}
    </section>

    <section className="dsha-group dshtkh-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><DetailHint>{t.effortHint}</DetailHint></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isTokenHubReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{TOKENHUB_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshtkh-models" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{[t.modelsHint, t.selectionHint].join('\n\n')}</DetailHint></div>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} onToggleGroup={view.setModelGroup} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
    </section>

    <section className="dsha-group dshtkh-context dsha-context-group" data-hub-detail-category="models">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshtkh-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshtkh-vision">
      <div className="dsha-grouphead"><h3>{t.visionSection}</h3><DetailHint>{t.visionHint}</DetailHint></div>
      <div className="dsha-pref-row"><div><strong>{t.imageDetail}</strong></div><select className="dsha-select" aria-label={t.imageDetail} value={status?.imageDetail ?? 'auto'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isTokenHubImageDetail(value)) void view.setImageDetail(value).catch(() => undefined) }}>
        {TOKENHUB_IMAGE_DETAILS.map(detail => <option key={detail} value={detail}>{detail === 'low' ? t.detailLow : detail === 'high' ? t.detailHigh : t.detailAuto}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshtkh-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3><DetailHint>{t.cacheDesc}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || status?.cacheStats === undefined} onClick={() => void view.resetCache()}>{t.cacheReset}</button>
      </div></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRatio}</span><span className="dsha-value">{hitRatio === null ? t.cacheNoData : Math.round(hitRatio * 100) + '%'}</span></div>
    </section>
    <LineProxySection line="tencent-tokenhub" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
