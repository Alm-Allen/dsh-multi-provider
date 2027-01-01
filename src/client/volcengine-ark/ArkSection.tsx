import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint, accountHelp, detailText } from '../common/DetailHint.tsx'
import React from 'react'
import {
  ARK_IMAGE_DETAILS,
  ARK_PLAN_IDS,
  ARK_REASONING_EFFORTS,
  isArkImageDetail,
  isArkPlanId,
  isArkReasoningEffort,
  type ArkPlanId,
  type ArkQuotaWindowDto,
  type ArkReasoningEffort,
} from '../../shared/volcengine-ark-contracts.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity, remainingPercentFromUsed } from '../common/format.ts'
import { useLineDict } from '../common/line-locale.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { NS_ARK, zh, type ArkLocaleKey } from './locales.ts'
import { arkCacheHitRatio, useArkSection, type ArkSectionProps } from './useArkSection.ts'

const EFFORT_KEYS: Record<ArkReasoningEffort, ArkLocaleKey> = { none: 'effortNone', high: 'effortHigh' }
const PLAN_KEYS: Record<ArkPlanId, ArkLocaleKey> = { coding: 'planCoding', agent: 'planAgent' }

function quotaLevelOf(percent: number): 'ok' | 'warn' | 'danger' {
  if (percent >= 90) return 'danger'
  return percent >= 70 ? 'warn' : 'ok'
}

function windowLabel(window: ArkQuotaWindowDto, t: typeof zh): string {
  if (window.level === 'session') return t.quotaSession
  return window.level === 'weekly' ? t.quotaWeekly : t.quotaMonthly
}

export function VolcengineArkSection(props: ArkSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_ARK, zh)
  const view = useArkSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const quota = view.quota
  const hitRatio = arkCacheHitRatio(status?.cacheStats ?? null)
  return <div className="dsha-page dshark-page" data-provider="volcengine-ark">
    <section className="dsha-group dshark-account" data-hub-detail-category="accounts">
      <div className="dsha-grouphead"><h3>{t.title}</h3><DetailHint>{accountHelp(t, status, status?.authenticated)}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <div className="dsha-empty">{status?.authenticated ? t.keyConfigured : t.keyMissing}</div>
      <div className="dshark-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      <div className="dsha-pref-row"><div><strong>{t.plan}</strong><DetailHint>{t.planHint}</DetailHint></div><select className="dsha-select" aria-label={t.plan} value={status?.plan ?? 'coding'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isArkPlanId(value)) void view.setPlan(value) }}>
        {ARK_PLAN_IDS.map(plan => <option key={plan} value={plan}>{t[PLAN_KEYS[plan]]}</option>)}
      </select></div>
      {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
      {view.connection && <ConnectionToast result={view.connection} text={view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')} />}
    </section>

    <section className="dsha-group dshark-quota-group" data-hub-detail-category="accounts">
      <div className="dsha-grouphead">
        <h3>{t.quotaSection}</h3><DetailHint>{detailText(t.quotaDesc, t.accessKeyDesc, t.accessKeyPairHint)}</DetailHint>
        <div className="dsha-actions">
          <a className="dsha-btn" href="https://console.volcengine.com/ark" target="_blank" rel="noreferrer">{t.dashboard}</a>
          <button className="dsha-btn" disabled={busy !== null || view.quotaLoading || status?.accessKeyConfigured !== true} onClick={() => void view.refreshQuota()}>{view.quotaLoading ? t.quotaRefreshing : t.quotaRefresh}</button>
          {status?.accessKeyConfigured === true && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeAccessKey()}>{busy === 'clear-access-key' ? t.accessKeyRemoving : t.accessKeyRemove}</button>}
        </div>
      </div>
      {status?.accessKeyConfigured === false && <div className="dsha-empty">{t.quotaMissing}</div>}
      {quota !== null && quota.windows.length > 0 && <div className="dshark-quota">
        {quota.windows.map(window => {
          const remainingPercent = remainingPercentFromUsed(window.usedPercent)
          return <div className="dshark-quota-row" key={window.level}>
            <span className="dsha-label">{windowLabel(window, t)}</span>
            <span className="dshark-quota-bar"><span className="dshark-quota-fill" data-level={quotaLevelOf(window.usedPercent)} style={{ width: remainingPercent + '%' }} /></span>
            <span className="dshark-quota-meta">{[t.quotaUsedLabel.replace('{percent}', String(Math.round(remainingPercent))), window.resetsAt === null ? '' : t.quotaReset.replace('{time}', new Date(window.resetsAt).toLocaleString())].filter(Boolean).join(' · ')}</span>
          </div>
        })}
      </div>}
      {quota !== null && quota.tier !== null && <p className="dsha-muted">{t.quotaTier.replace('{tier}', quota.tier)}</p>}
      {quota !== null && quota.error !== undefined && <p className="dsha-notice">{t.quotaError.replace('{detail}', quota.error)}</p>}
      {status?.authenticated && <div className="dshark-key-row">
        <input className="dsha-select" autoComplete="off" aria-label={t.accessKeyId} placeholder={t.accessKeyIdPlaceholder} value={view.accessKeyId} disabled={busy !== null} onChange={event => view.setAccessKeyId(event.currentTarget.value)} />
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.accessKeySecret} placeholder={t.accessKeySecretPlaceholder} value={view.accessKeySecret} disabled={busy !== null} onChange={event => view.setAccessKeySecret(event.currentTarget.value)} />
        <button className="dsha-btn" disabled={busy !== null || view.accessKeyId.trim() === '' || view.accessKeySecret.trim() === ''} onClick={() => void view.saveAccessKey()}>{busy === 'access-key' ? t.accessKeySaving : t.accessKeySave}</button>
      </div>}
    </section>

    <section className="dsha-group dshark-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><DetailHint>{t.effortHint}</DetailHint></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isArkReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{ARK_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshark-models" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{[t.modelsHint, t.selectionHint].join('\n\n')}</DetailHint></div>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} onToggleGroup={view.setModelGroup} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
    </section>

    <section className="dsha-group dshark-context dsha-context-group" data-hub-detail-category="models">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshark-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshark-vision">
      <div className="dsha-grouphead"><h3>{t.visionSection}</h3><DetailHint>{t.visionHint}</DetailHint></div>
      <div className="dsha-pref-row"><div><strong>{t.imageDetail}</strong></div><select className="dsha-select" aria-label={t.imageDetail} value={status?.imageDetail ?? 'auto'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isArkImageDetail(value)) void view.setImageDetail(value).catch(() => undefined) }}>
        {ARK_IMAGE_DETAILS.map(detail => <option key={detail} value={detail}>{detail === 'low' ? t.detailLow : detail === 'high' ? t.detailHigh : t.detailAuto}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshark-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3><DetailHint>{t.cacheDesc}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || status?.cacheStats === undefined} onClick={() => void view.resetCache()}>{t.cacheReset}</button>
      </div></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRatio}</span><span className="dsha-value">{hitRatio === null ? t.cacheNoData : Math.round(hitRatio * 100) + '%'}</span></div>
    </section>
    <LineProxySection line="volcengine-ark" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
