import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint, accountHelp, detailText } from '../common/DetailHint.tsx'
import React from 'react'
import {
  CHATGPT_API_CACHE_TTLS,
  CHATGPT_API_DEFAULT_BASE_URL,
  CHATGPT_API_PROVIDER_ID,
  CHATGPT_API_REASONING_EFFORTS,
  CHATGPT_API_REASONING_SUMMARIES,
  CHATGPT_API_VERBOSITIES,
  isChatGptApiCacheTtl,
  isChatGptApiReasoningEffort,
  isChatGptApiReasoningSummary,
  isChatGptApiVerbosity,
  type ChatGptApiAccountSummaryDto,
  type ChatGptApiBaseUrlError,
  type ChatGptApiCacheTtl,
  type ChatGptApiReasoningEffort,
  type ChatGptApiReasoningSummary,
  type ChatGptApiVerbosity,
} from '../../shared/chatgpt-api-contracts.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { RemoteCompactionThreshold } from '../common/RemoteCompactionThreshold.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, formatTokenCount } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { NS_CHATGPT_API, zh, type ChatGptApiLocaleKey } from './locales.ts'
import { useChatGptApiSection, type ChatGptApiSectionProps } from './useChatGptApiSection.ts'

export type { ChatGptApiSectionProps }

const EFFORT_KEYS: Record<ChatGptApiReasoningEffort, ChatGptApiLocaleKey> = {
  none: 'effortNone', minimal: 'effortMinimal', low: 'effortLow', medium: 'effortMedium', high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
const SUMMARY_KEYS: Record<ChatGptApiReasoningSummary, ChatGptApiLocaleKey> = {
  auto: 'summaryAuto', concise: 'summaryConcise', detailed: 'summaryDetailed',
}
const VERBOSITY_KEYS: Record<ChatGptApiVerbosity, ChatGptApiLocaleKey> = {
  low: 'verbosityLow', medium: 'verbosityMedium', high: 'verbosityHigh',
}
const CACHE_TTL_KEYS: Record<ChatGptApiCacheTtl, ChatGptApiLocaleKey> = {
  auto: 'cacheTtlAuto', '30m': 'cacheTtl30m', '12h': 'cacheTtl12h', '24h': 'cacheTtl24h',
}
const ENDPOINT_ERROR_KEYS: Record<ChatGptApiBaseUrlError, ChatGptApiLocaleKey> = {
  empty: 'endpointErrorEmpty', invalid: 'endpointErrorInvalid', scheme: 'endpointErrorScheme', credentials: 'endpointErrorCredentials', query: 'endpointErrorQuery',
}
const SEPARATOR = ' · '
const DASH = '—'

function countText(value: number): string {
  return new Intl.NumberFormat().format(value)
}

export function ChatGptApiSection(props: ChatGptApiSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_CHATGPT_API, zh)
  const view = useChatGptApiSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const models = status?.models ?? []
  const enabledModels = models.filter(model => model.enabled)
  const accounts = status?.accounts ?? []
  const cache = status?.cacheStats
  /**
   * 命中率只在有分母时成立：`measuredRequests` 与 `measuredInputTokens` 只累加带
   * `input_tokens_details.cached_tokens` 的请求，所以没有缓存明细的请求进不了分母，
   * 这里也就不会把「没测到」写成 0%。
   */
  const cacheHitRate = cache !== undefined && cache.measuredRequests > 0 && cache.measuredInputTokens > 0
    ? Math.round((cache.cachedTokens / cache.measuredInputTokens) * 100) + '%'
    : t.cacheNoData
  return <div className="dsha-page dshgpt-page" data-provider="chatgpt-api">

    <AccountPoolSection<ChatGptApiAccountSummaryDto>
      description={accountHelp(t, status, false, t.keyHint)}
      accounts={accounts}
      activeAccountId={status?.activeAccountId}
      rotationStrategy={status?.rotationStrategy ?? 'sequential'}
      busy={busy}
      labels={{ ...t, accountPool: t.title }}
      onLogin={view.openAddAccount}
      onSetPrimary={id => void view.accountAction('set-primary', id)}
      onDelete={id => void view.accountAction('delete', id)}
      onClearCooldown={id => void view.accountAction('clear-cooldown', id)}
      onRelogin={id => { const account = accounts.find(entry => entry.id === id); if (account) view.openEditAccount(account) }}
      onSetStrategy={strategy => void view.setStrategy(strategy)}
      omitDetails={['email']}
      renderDetails={entry => <span>{t.endpoint}: {entry.baseUrl}</span>}
      renderAccountActions={entry => <>
        <button className="dsha-btn" disabled={busy !== null} onClick={() => view.openEditAccount(entry)}>{t.editAccount}</button>
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.testConnection(entry.id)}>{busy === 'connection-' + entry.id ? t.testingConnection : t.testConnection}</button>
      </>}
    >
      {view.accountFormOpen && <div className="dshgpt-account-form">
        <div className="dsha-pref-row"><div><strong>{t.accountAlias}</strong></div><input className="dsha-select" type="text" aria-label={t.accountAlias} value={view.aliasValue} disabled={busy !== null} onChange={event => view.setAliasValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveAccount() }} /></div>
        <div className="dsha-pref-row dshgpt-endpoint-row"><div><strong>{t.endpoint}</strong></div><div className="dshgpt-endpoint-control">
          <input className="dsha-select" type="text" inputMode="url" autoComplete="off" spellCheck={false} aria-label={t.endpoint} aria-invalid={view.endpointError !== null} placeholder={status?.defaultBaseUrl ?? CHATGPT_API_DEFAULT_BASE_URL} value={view.endpointDraft} disabled={busy !== null} onChange={event => view.setEndpointDraft(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveAccount() }} />
          <button className="dsha-btn" disabled={busy !== null} onClick={() => view.setEndpointDraft(status?.defaultBaseUrl ?? CHATGPT_API_DEFAULT_BASE_URL)}>{t.restoreEndpoint}</button>
        </div></div>
        {view.endpointError !== null && <p className="dsha-error dshgpt-endpoint-error" role="alert">{t[ENDPOINT_ERROR_KEYS[view.endpointError]]}</p>}
        <div className="dshgpt-key-row">
          <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={view.editingAccountId === null ? t.keyPlaceholder : t.keyKeepPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveAccount() }} />
          <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || (view.editingAccountId === null && view.keyValue.trim() === '')} onClick={() => void view.saveAccount()}>{busy === 'account' ? t.savingKey : t.saveAccount}</button>
          <button className="dsha-btn" disabled={busy !== null} onClick={view.cancelAccountForm}>{t.cancel}</button>
        </div>
      </div>}
      {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
      {view.connection && <ConnectionToast result={view.connection} text={view.connection.connected
        ? t.connectionOk + SEPARATOR + t.latency.replace('{ms}', String(view.connection.latencyMs)) + SEPARATOR + t.modelCount.replace('{count}', String(view.connection.modelCount))
        : t.connectionFailed + ': ' + (view.connection.error ?? DASH)} />}
    </AccountPoolSection>

    <section className="dsha-group dshgpt-models" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{[t.modelsHint, t.selectionHint].join('\n\n')}</DetailHint><div className="dsha-actions"><button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.refreshCatalog()}>{busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}</button></div></div>
      {status?.catalog.error && <p className="dsha-notice">{t.catalogError}: {status.catalog.error}</p>}
      {status?.catalog.state === 'stale' && <p className="dsha-muted">{t.catalogStale}</p>}
      {models.length === 0
        ? <div className="dsha-empty">{status?.authenticated ? t.catalogLoading : t.catalogEmpty}</div>
        : <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} groupByVendor labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />}
    </section>

    <section className="dsha-group dshgpt-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3><DetailHint>{t.cacheHint}</DetailHint></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRate}</span><span className="dsha-value">{cacheHitRate}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheReadTokens}</span><span className="dsha-value">{cache === undefined ? DASH : formatTokenCount(cache.cachedTokens)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheWriteTokens}</span><span className="dsha-value">{cache === undefined ? DASH : formatTokenCount(cache.cacheWriteTokens)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheRequests}</span><span className="dsha-value">{cache === undefined ? DASH : countText(cache.requests) + SEPARATOR + countText(cache.measuredRequests) + ' ' + t.cacheMeasured}</span></div>
    </section>

    <section className="dsha-group dshgpt-reasoning">
      <div className="dsha-grouphead"><h3>{t.reasoningSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><DetailHint>{t.effortHint}</DetailHint></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isChatGptApiReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{CHATGPT_API_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
      <div className="dsha-pref-row"><div><strong>{t.reasoningSummary}</strong><DetailHint>{t.summaryHint}</DetailHint></div><select className="dsha-select" aria-label={t.reasoningSummary} value={status?.reasoningSummary ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setSummary(isChatGptApiReasoningSummary(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.summaryDefault}</option>{CHATGPT_API_REASONING_SUMMARIES.map(summary => <option key={summary} value={summary}>{t[SUMMARY_KEYS[summary]]}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshgpt-options">
      <div className="dsha-grouphead"><h3>{t.optionsSection}</h3><DetailHint>{t.optionsHint}</DetailHint></div>
      <div className="dsha-pref-row"><div><strong>{t.cacheTtl}</strong><DetailHint>{t.cacheTtlHint}</DetailHint></div><select className="dsha-select" aria-label={t.cacheTtl} value={status?.cacheTtl ?? 'auto'} disabled={busy !== null || status === null} onChange={event => { const value = event.currentTarget.value; if (isChatGptApiCacheTtl(value)) void view.setCacheTtl(value).catch(() => undefined) }}>
        {CHATGPT_API_CACHE_TTLS.map(ttl => <option key={ttl} value={ttl}>{t[CACHE_TTL_KEYS[ttl]]}</option>)}
      </select></div>
      <div className="dsha-pref-row"><div><strong>{t.verbosity}</strong><DetailHint>{t.verbosityHint}</DetailHint></div><select className="dsha-select" aria-label={t.verbosity} value={status?.verbosity ?? ''} disabled={busy !== null || status === null} onChange={event => { const value = event.currentTarget.value; void view.setVerbosity(isChatGptApiVerbosity(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.verbosityDefault}</option>{CHATGPT_API_VERBOSITIES.map(verbosity => <option key={verbosity} value={verbosity}>{t[VERBOSITY_KEYS[verbosity]]}</option>)}
      </select></div>
      <div className="dsha-pref-row"><div><strong>{t.fastMode}</strong><DetailHint>{detailText(t.fastModeHint, t.fastModeNote)}</DetailHint></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.fastMode} checked={status?.fastMode === true} disabled={busy !== null || status === null} onChange={event => void view.setFastMode(event.currentTarget.checked).catch(() => undefined)} /></div>
      <div className="dsha-pref-row"><div><strong>{t.serverCompaction}</strong><DetailHint>{detailText(t.serverCompactionHint, t.serverCompactionNote)}</DetailHint></div><input type="checkbox" role="switch" className="dsha-switch" aria-label={t.serverCompaction} checked={status?.serverCompaction === true} disabled={busy !== null || status === null} onChange={event => void view.setServerCompaction(event.currentTarget.checked).catch(() => undefined)} /></div>
    </section>

    <section className="dsha-group dshgpt-context dsha-context-group" data-hub-detail-category="models">

      <RemoteCompactionThreshold
        percent={status?.compactionThresholdPercent}
        disabled={busy !== null || status === null}
        serverCompaction={status?.serverCompaction}
        onSave={compactionThresholdPercent => void view.change({ compactionThresholdPercent }).catch(() => undefined)}
      />
      <ContextWindowEditor title={t.contextSection} hint={t.contextHint}
        rows={enabledModels.map(model => ({
          id: model.id,
          name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow,
          draft: view.contextDrafts[model.id] ?? '',
          meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined,
          inputLabel: model.name + ' ' + t.contextSection,
          hasOverride: status?.contextWindowOverrides[model.id] !== undefined,
          saving: view.savingModel === model.id,
        }))}
        labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }}
        busy={busy !== null}
        overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length}
        metaClassName="dshgpt-model-meta"
        onDraftChange={view.setContextDraft}
        onCommit={id => view.saveContextWindow(id).catch(() => undefined)}
        onReset={id => void view.resetContextWindow(id).catch(() => undefined)}
        onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)}
      />
      {view.capacityInvalid && <div className="dsha-error">{t.invalidCapacity}</div>}
    </section>
    <LineProxySection line={CHATGPT_API_PROVIDER_ID} />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
