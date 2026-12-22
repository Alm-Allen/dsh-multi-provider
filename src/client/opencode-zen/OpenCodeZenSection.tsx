import React from 'react'
import {
  OPENCODE_ZEN_PROTOCOLS,
  OPENCODE_ZEN_REASONING_EFFORTS,
  isOpenCodeZenReasoningEffort,
  type OpenCodeZenReasoningEffort,
} from '../../shared/opencode-zen-contracts.ts'
import { LineProtocolSection } from '../common/LineProtocolSection.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatEffortName } from '../../shared/effort-display-name.ts'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { NS_OPENCODE_ZEN, zh, type ZenLocaleKey } from './locales.ts'
import { useZenSection, zenCacheHitRatio, type ZenSectionProps } from './useZenSection.ts'

const EFFORT_KEYS: Record<OpenCodeZenReasoningEffort, ZenLocaleKey> = {
  minimal: 'effortMinimal', low: 'effortLow', medium: 'effortMedium', high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
function more(title: string, lines: string[]): React.JSX.Element {
  return <details className="dshzen-details"><summary>{title}</summary>{lines.map(line => <p key={line}>{line}</p>)}</details>
}
/** Free models are what a keyless install runs on, so the row says so before the id. */
function modelHint(free: boolean, hint: string, freeTag: string): string {
  if (!free) return hint
  return hint === '' ? freeTag : hint + ' · ' + freeTag
}

export function OpenCodeZenSection(props: ZenSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_OPENCODE_ZEN, zh)
  const view = useZenSection(props)
  const { status, busy } = view
  const protocolOptions = OPENCODE_ZEN_PROTOCOLS.map(value => ({
    value,
    label: value === 'chat-completions' ? t.protocolChatCompletions : value === 'responses' ? t.protocolResponses : t.protocolMessages,
  }))
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const hitRatio = zenCacheHitRatio(status?.cacheStats ?? null)
  // A keyless install is a supported state, not a signed-out one: the host reports
  // keyless=true for the free models, and only a stored key can make it false.
  const hasKey = status?.hasCredentials === true
  return <div className="dsha-page dshzen-page" data-provider="opencode-zen">
    <section className="dsha-group dshzen-account">
      <div className="dsha-grouphead"><h3>{t.title}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {hasKey && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <p className="dsha-muted">{t.pageDesc}</p>
      <div className="dsha-muted">{hasKey ? t.keyConfigured : t.keyMissing}</div>
      <div className="dshzen-key-row">
        <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
        <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
      </div>
      {hasKey && <div className="dsha-row"><span className="dsha-label">{t.storagePath}</span><span className="dsha-value">{status?.storagePath}</span></div>}
      <p className="dsha-muted">{status?.serving === false && status.conflict ? t.routeConflict.replace('{detail}', status.conflict) : t.routeOwned}</p>
      {view.connection !== null && <p className={view.connection.connected ? 'dsha-muted' : 'dsha-notice'}>{view.connection.connected ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) : t.connectionFailed + ': ' + (view.connection.error ?? '—')}</p>}
      {more(t.moreNotes, [t.keyNote, t.secureNote, t.freeHint])}
    </section>

    <LineProtocolSection
      heading={t.apiProtocol}
      label={t.lineProtocol}
      hint={t.apiProtocolHint}
      autoLabel={t.protocolAuto}
      value={status?.protocol ?? 'auto'}
      options={protocolOptions}
      disabled={busy !== null}
      onChange={value => { void view.updateProtocol(value) }}
    />

    <section className="dsha-group dshzen-thinking">
      <div className="dsha-grouphead"><h3>{t.thinkingSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><p className="dsha-muted">{t.effortHint}</p></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isOpenCodeZenReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{OPENCODE_ZEN_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{formatEffortName(t[EFFORT_KEYS[effort]])}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshzen-models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.refreshModels()}>{busy === 'models' ? t.refreshingModels : t.refreshModels}</button>
      </div></div>
      <p className="dsha-muted dsha-models-hint">{t.modelsHint}</p>
      <p className="dsha-muted dshzen-free">{t.freeModelCount.replace('{count}', String(status?.freeModelCount ?? 0))}</p>
      <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: modelHint(model.free, model.hint, t.freeModelTag), enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} onToggleGroup={view.setModelGroup} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />
      <p className="dsha-muted">{t.selectionHint}</p>
      {more(t.moreNotes, [t.catalogNote])}
    </section>

    <section className="dsha-group dshzen-context dsha-context-group">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshzen-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>

    <section className="dsha-group dshzen-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || status?.cacheStats === undefined} onClick={() => void view.resetCache()}>{t.cacheReset}</button>
      </div></div>
      <p className="dsha-muted">{t.cacheDesc}</p>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRatio}</span><span className="dsha-value">{hitRatio === null ? t.cacheNoData : Math.round(hitRatio * 100) + '%'}</span></div>
      <div className="dsha-actions"><a href="https://opencode.ai/docs/zen" target="_blank" rel="noreferrer">{t.dashboard}</a></div>
    </section>
    <LineProxySection line="opencode-zen" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
