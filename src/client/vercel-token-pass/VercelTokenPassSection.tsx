import React from 'react'
import {
  VERCEL_TOKEN_PASS_DASHBOARD_URL,
  VERCEL_TOKEN_PASS_DOCS_URL,
  VERCEL_TOKEN_PASS_IMAGE_DETAILS,
  VERCEL_TOKEN_PASS_REASONING_EFFORTS,
  isVercelTokenPassImageDetail,
  isVercelTokenPassReasoningEffort,
  type VercelTokenPassCatalogSource,
  type VercelTokenPassReasoningEffort,
} from '../../shared/vercel-token-pass-contracts.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { formatEffortName } from '../../shared/effort-display-name.ts'
import { NS_VERCEL_TOKEN_PASS, zh, type VercelTokenPassLocaleKey } from './locales.ts'
import {
  useVercelTokenPassSection,
  vercelTokenPassCacheHitRatio,
  type VercelTokenPassSectionProps,
} from './useVercelTokenPassSection.ts'

const EFFORT_KEYS: Record<VercelTokenPassReasoningEffort, VercelTokenPassLocaleKey> = {
  none: 'effortNone', low: 'effortLow', medium: 'effortMedium', high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
const SOURCE_KEYS: Record<VercelTokenPassCatalogSource, VercelTokenPassLocaleKey> = {
  live: 'catalogLive', snapshot: 'catalogSnapshot', bundled: 'catalogBundled',
}

function more(title: string, lines: string[]): React.JSX.Element {
  return <details className="dshvercel-details"><summary>{title}</summary>{lines.map(line => <p key={line}>{line}</p>)}</details>
}

export function VercelTokenPassSection(props: VercelTokenPassSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_VERCEL_TOKEN_PASS, zh)
  const view = useVercelTokenPassSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const catalog = status?.catalog
  const stats = status?.cacheStats
  const hitRatio = vercelTokenPassCacheHitRatio(stats ?? null)
  const tokenValue = (count: number | undefined): string =>
    count === undefined || !Number.isFinite(count) ? t.cacheNoData : count.toLocaleString() + ' ' + t.tokens
  return <div className="dsha-page dshvercel-page" data-provider="vercel-token-pass">
    <section className="dsha-group dshvercel-account">
      <div className="dsha-grouphead"><h3>{t.title}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <p className="dsha-muted">{t.pageDesc}</p>
      <div className="dsha-pref-row"><div><strong>{t.enabled}</strong></div><input type="checkbox" aria-label={t.enabled} checked={status?.enabled !== false} disabled={busy !== null} onChange={event => void view.update({ enabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      <div className="dsha-empty">{status?.authenticated ? t.keyConfigured : t.keyMissing}</div>
      {status?.authenticated && <div className="dsha-row"><span className="dsha-label">{t.storagePath}</span><span className="dsha-value">{status.storagePath}</span></div>}
      <p className="dsha-notice dshvercel-billing" role="note">{t.billingWarning}</p>
      <div className="dshvercel-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      <p className="dsha-muted">{status?.serving === false && status.conflict ? t.routeConflict.replace('{detail}', status.conflict) : t.routeOwned}</p>
      {view.connection !== null && <p className={view.connection.connected ? 'dsha-muted' : 'dsha-notice'}>{view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')}</p>}
      {more(t.moreNotes, [t.connectionTestNote])}
      <div className="dsha-actions"><a href={VERCEL_TOKEN_PASS_DASHBOARD_URL} target="_blank" rel="noreferrer">{t.dashboard}</a>{' · '}<a href={VERCEL_TOKEN_PASS_DOCS_URL} target="_blank" rel="noreferrer">{t.docsLink}</a></div>
    </section>

    <section className="dsha-group dshvercel-catalog">
      <div className="dsha-grouphead"><h3>{t.catalogSection}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.refreshCatalog()}>{busy === 'catalog' ? t.catalogRefreshing : t.catalogRefresh}</button>
      </div></div>
      <p className="dsha-muted">{t.catalogDesc}</p>
      <div className="dsha-row"><span className="dsha-label">{t.catalogSection}</span><span className="dsha-value">{t[SOURCE_KEYS[catalog?.source ?? 'bundled']] + ' · ' + t.catalogCount.replace('{count}', String(catalog?.count ?? models.length))}</span></div>
      {catalog?.fetchedAt != null && <p className="dsha-muted">{t.catalogFetchedAt.replace('{time}', new Date(catalog.fetchedAt).toLocaleString())}</p>}
      {more(t.moreNotes, [t.catalogRefreshHint])}
    </section>

    <section className="dsha-group dshvercel-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><p className="dsha-muted">{t.effortHint}</p></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isVercelTokenPassReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{VERCEL_TOKEN_PASS_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{formatEffortName(t[EFFORT_KEYS[effort]])}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshvercel-models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3></div>
      <p className="dsha-muted dsha-models-hint">{t.modelsHint}</p>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} onToggleGroup={view.setModelGroup} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
      <p className="dsha-muted">{t.selectionHint}</p>
    </section>

    <section className="dsha-group dshvercel-context dsha-context-group">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshvercel-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshvercel-vision">
      <div className="dsha-grouphead"><h3>{t.visionSection}</h3></div><p className="dsha-muted">{t.visionHint}</p>
      <div className="dsha-pref-row"><div><strong>{t.imageDetail}</strong></div><select className="dsha-select" aria-label={t.imageDetail} value={status?.imageDetail ?? 'auto'} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; if (isVercelTokenPassImageDetail(value)) void view.setImageDetail(value).catch(() => undefined) }}>
        {VERCEL_TOKEN_PASS_IMAGE_DETAILS.map(detail => <option key={detail} value={detail}>{detail === 'low' ? t.detailLow : detail === 'high' ? t.detailHigh : t.detailAuto}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshvercel-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3></div>
      <p className="dsha-muted">{t.cacheDesc}</p>
      <div className="dsha-pref-row"><div><strong>{t.cacheMarkers}</strong><p className="dsha-muted">{t.cacheMarkersHint}</p></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.cacheMarkers} checked={status?.cacheEnabled === true} disabled={busy !== null || status === null} onChange={event => void view.setCacheEnabled(event.currentTarget.checked).catch(() => undefined)} /></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRatio}</span><span className="dsha-value">{hitRatio === null ? t.cacheNoData : Math.round(hitRatio * 100) + '%'}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheReadTokens}</span><span className="dsha-value">{tokenValue(stats?.cacheReadTokens)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheWriteTokens}</span><span className="dsha-value">{tokenValue(stats?.cacheWriteTokens)}</span></div>
      <div className="dsha-actions"><button className="dsha-btn" disabled={busy !== null} onClick={() => void view.resetCache()}>{t.cacheReset}</button></div>
    </section>

    <section className="dsha-group dshvercel-quota" data-quota-supported="false">
      <div className="dsha-grouphead"><h3>{t.quotaSection}</h3></div>
      <div className="dsha-empty">{t.quotaUnsupported}</div>
      {more(t.moreNotes, [t.quotaUnsupportedHint])}
      <div className="dsha-actions"><a href={VERCEL_TOKEN_PASS_DASHBOARD_URL} target="_blank" rel="noreferrer">{t.dashboard}</a></div>
    </section>
    <LineProxySection line="vercel-token-pass" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
