import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint, accountHelp, detailText } from '../common/DetailHint.tsx'
import React, { useMemo } from 'react'
import {
  SUB2API_REASONING_EFFORTS,
  type Sub2ApiAccountSummaryDto,
  type Sub2ApiConnectionDto,
  type Sub2ApiProtocol,
  type Sub2ApiReasoningEffort,
  type Sub2ApiResolvedProtocol,
} from '../../shared/sub2api-contracts.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { RemoteCompactionThreshold } from '../common/RemoteCompactionThreshold.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, formatDate, formatTokenCount } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useLineDict } from '../common/line-locale.ts'
import { modelVendorGroup } from '../common/model-vendors.ts'
import { AccountProtocolSelect, LineProtocolSection } from '../common/LineProtocolSection.tsx'
import type { AccountProtocolMode } from '../../shared/protocol-preference.ts'
import { NS_SUB2API, zh, type Sub2ApiLocaleKey } from './locales.ts'
import { sub2ApiCacheHitRatio, useSub2ApiSection, type Sub2ApiSectionProps } from './useSub2ApiSection.ts'

export type { Sub2ApiSectionProps }

type Dict = Record<Sub2ApiLocaleKey, string>

const PROTOCOL_KEYS: Record<Sub2ApiProtocol, Sub2ApiLocaleKey> = {
  auto: 'protocolAuto',
  responses: 'protocolResponses',
  chat: 'protocolChat',
  messages: 'protocolMessages',
  gemini: 'protocolGemini',
}
const PROTOCOL_OPTIONS = ['responses', 'chat', 'messages', 'gemini'] as const
const EFFORT_KEYS: Record<Sub2ApiReasoningEffort, Sub2ApiLocaleKey> = {
  none: 'effortNone',
  minimal: 'effortMinimal',
  low: 'effortLow',
  medium: 'effortMedium',
  high: 'effortHigh',
  xhigh: 'effortXhigh',
  max: 'effortMax',
}
const SEPARATOR = ' · '
const DASH = '—'

/** 账号实际生效的协议；选“自动”时宿主已经把探测结果解析成这四个之一。 */
function protocolLabel(protocol: Sub2ApiProtocol, t: Dict): string {
  return t[PROTOCOL_KEYS[protocol]]
}

function countText(value: number): string {
  return new Intl.NumberFormat().format(value)
}

function connectionText(result: Sub2ApiConnectionDto, t: Dict): string {
  return result.connected
    ? t.connectionOk + SEPARATOR + t.latency.replace('{ms}', String(result.latencyMs)) + SEPARATOR + t.modelCount.replace('{count}', String(result.modelCount))
    : t.connectionFailed + ': ' + (result.error ?? DASH)
}

export function Sub2ApiSection(props: Sub2ApiSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_SUB2API, zh)
  const view = useSub2ApiSection(props)
  const { status, busy } = view
  const models = useMemo(() => status?.models ?? [], [status])
  const groups = useMemo(() => new Map(models.map(model => [model.id, modelVendorGroup(model.vendor ?? model.id, t.otherGroup)])), [models, t.otherGroup])
  const protocolOptions = PROTOCOL_OPTIONS.map(value => ({ value, label: t[PROTOCOL_KEYS[value]] }))
  if (view.loading && status === null) return <div className="dsha-empty">{t.loading}</div>
  const enabledModels = models.filter(model => model.enabled)
  const offeredEfforts = SUB2API_REASONING_EFFORTS.filter(effort => enabledModels.some(model => model.reasoningEfforts.includes(effort)))
  const cacheRatio = status === null ? null : sub2ApiCacheHitRatio(status.cacheStats)
  const catalog = status?.catalog
  const catalogState = catalog === undefined || catalog.fetchedAt === null
    ? t.catalogIdle
    : catalog.state === 'ready' ? t.catalogLive : t.catalogSnapshot
  const editor = view.editor
  return <div className="dsha-page dshs2-page" data-provider="sub2api">

    <AccountPoolSection<Sub2ApiAccountSummaryDto>
      description={accountHelp(t, status)}
      accounts={status?.accounts ?? []}
      activeAccountId={status?.activeAccountId}
      rotationStrategy={status?.rotationStrategy ?? 'sequential'}
      labels={t}
      busy={busy}
      onLogin={view.openAdd}
      onSetPrimary={view.setPrimary}
      onDelete={view.removeAccount}
      onClearCooldown={view.clearCooldown}
      onRelogin={view.clearAuth}
      onSetStrategy={view.setStrategy}
      showQuota={false}
      showStrategy
      renderAccountActions={account => <>
        <button className="dsha-btn" disabled={busy !== null} onClick={() => view.openEdit(account.id)}>{t.editAccount}</button>
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.testConnection(account.id)}>{busy === 'test:' + account.id ? t.testingConnection : t.testConnection}</button>
      </>}
      renderDetails={account => <>
        <span>{account.baseUrl}</span>
        <AccountProtocolSelect
          lineLabel={t.accountProtocol}
          accountLabel={account.alias || account.id}
          inheritLabel={t.protocolInherit}
          autoLabel={t.protocolAuto}
          value={status?.accountProtocols[account.id] ?? 'inherit'}
          options={protocolOptions}
          disabled={busy !== null}
          onChange={value => void view.saveSettings({ accountProtocols: { [account.id]: value as AccountProtocolMode<Sub2ApiResolvedProtocol> } })}
        />
        {view.connection !== null && view.connection.accountId === account.id
          && <ConnectionToast result={view.connection.result} text={connectionText(view.connection.result, t)} />}
      </>}
    >
      {editor !== null && <div className="dshs2-editor">
        <div className="dshs2-field">
          <label htmlFor="dshs2-base-url">{t.baseUrl} <DetailHint>{t.baseUrlHint}</DetailHint></label>
          <input id="dshs2-base-url" className="dsha-select" value={editor.baseUrl} placeholder={t.baseUrlPlaceholder} disabled={busy !== null} spellCheck={false} onChange={event => view.setEditor({ ...editor, baseUrl: event.currentTarget.value })} />
        </div>
        <div className="dshs2-field">
          <label htmlFor="dshs2-api-key">{t.apiKey} {editor.accountId !== undefined && <DetailHint>{t.apiKeyEditHint}</DetailHint>}</label>
          <input id="dshs2-api-key" className="dsha-select" type="password" autoComplete="off" value={editor.apiKey} placeholder={t.apiKeyPlaceholder} disabled={busy !== null} onChange={event => view.setEditor({ ...editor, apiKey: event.currentTarget.value })} />
        </div>
        <div className="dshs2-field">
          <label htmlFor="dshs2-alias">{t.alias}</label>
          <input id="dshs2-alias" className="dsha-select" value={editor.alias} placeholder={t.aliasPlaceholder} disabled={busy !== null} onChange={event => view.setEditor({ ...editor, alias: event.currentTarget.value })} />
        </div>
        <div className="dsha-actions dshs2-editor-actions">
          <button className="dsha-btn" disabled={busy !== null} onClick={view.cancelEditor}>{t.cancel}</button>
          <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || editor.baseUrl.trim() === ''} onClick={() => void view.saveAccount()}>{busy === 'account' ? t.savingAccount : t.saveAccount}</button>
        </div>
      </div>}
    </AccountPoolSection>

    <LineProtocolSection
      heading={t.protocolSection}
      label={t.protocol}
      hint={t.protocolHint}
      autoLabel={t.protocolAuto}
      value={status?.protocol ?? 'auto'}
      options={protocolOptions}
      disabled={busy !== null}
      onChange={value => void view.saveSettings({ protocol: value as Sub2ApiProtocol })}
    />

    {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}

    <section className="dsha-group dshs2-catalog" data-hub-detail-category="models">
      <div className="dsha-grouphead">
        <h3>{t.catalogSection}</h3><DetailHint>{t.catalogDesc}</DetailHint>
        <div className="dsha-actions">
          <a className="dsha-btn" href="https://github.com/Wei-Shaw/sub2api" target="_blank" rel="noreferrer">{t.docsLink}</a>
          <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.refreshCatalog()}>{busy === 'catalog' ? t.catalogRefreshing : t.catalogRefresh}</button>
        </div>
      </div>
      <div className="dsha-row"><span className="dsha-label">{t.catalogSection}</span><span className="dsha-value">{catalogState}{SEPARATOR}{t.catalogCount.replace('{count}', String(catalog?.count ?? 0))}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.catalogFetchedAt}</span><span className="dsha-value">{formatDate(catalog?.fetchedAt ?? null)}</span></div>
      {catalog?.error != null && <p className="dsha-notice">{t.catalogFailed}{SEPARATOR}{catalog.error}</p>}
    </section>

    <section className="dsha-group dshs2-models" data-hub-detail-category="models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{t.modelsHint}</DetailHint></div>
      <div className="dsha-row">
        <span className="dsha-label">{t.defaultReasoning}<DetailHint>{t.defaultReasoningHint}</DetailHint></span>
        <span className="dsha-value">
          <select
            className="dsha-select"
            aria-label={t.defaultReasoning}
            value={status?.defaultReasoningEffort ?? ''}
            disabled={busy !== null || offeredEfforts.length === 0}
            onChange={event => view.setDefaultReasoningEffort(event.currentTarget.value === '' ? null : event.currentTarget.value as Sub2ApiReasoningEffort)}
          >
            <option value="">{t.reasoningDefault}</option>
            {offeredEfforts.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
          </select>
        </span>
      </div>
      {models.length === 0
        ? <div className="dsha-empty">{t.catalogIdle}</div>
        : <ModelChecklist
          items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled, group: groups.get(model.id) }))}
          busy={busy !== null}
          onToggle={view.toggleModel}
          onToggleAll={view.setAllModels}
          onToggleGroup={view.toggleGroup}
          groupByVendor
          labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }}
        />}
    </section>

    <section className="dsha-group dshs2-context dsha-context-group" data-hub-detail-category="models">

      <RemoteCompactionThreshold
        percent={status?.compactionThresholdPercent}
        disabled={busy !== null || status === null}
        onSave={compactionThresholdPercent => void view.saveSettings({ compactionThresholdPercent })}
      />
      <ContextWindowEditor title={t.contextSection} hint={t.contextHint}
        rows={enabledModels.map(model => ({
          id: model.id,
          name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow,
          draft: view.contextDrafts[model.id] ?? formatCapacity(model.defaultContextWindow),
          meta: model.contextWindow > model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined,
          inputLabel: model.name + ' ' + t.contextSection,
          hasOverride: status?.contextWindowOverrides[model.id] !== undefined,
          saving: view.savingModel === model.id,
        }))}
        labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }}
        busy={busy !== null}
        overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length}
        metaClassName="dshs2-model-meta"
        onDraftChange={view.setContextDraft}
        onCommit={id => view.saveContext(id)}
        onReset={id => void view.resetContext(id)}
        onResetAll={() => void view.resetAllContexts()}
      />
      {view.invalidCapacity && <div className="dsha-error">{t.invalidCapacity}</div>}
    </section>

    <section className="dsha-group dshs2-cache">
      <div className="dsha-grouphead"><h3>{t.cacheSection}</h3><DetailHint>{detailText(t.cacheDesc, t.cacheNote)}</DetailHint><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.resetCache()}>{busy === 'cache' ? t.saving : t.cacheReset}</button>
      </div></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheHitRatio}</span><span className="dsha-value">{cacheRatio === null ? t.cacheNoData : Math.round(cacheRatio * 100) + '%'}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheReads}</span><span className="dsha-value">{formatTokenCount(status?.cacheStats.cacheReadTokens ?? 0)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheWrites}</span><span className="dsha-value">{formatTokenCount(status?.cacheStats.cacheWriteTokens ?? 0)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheRequests}</span><span className="dsha-value">{countText(status?.cacheStats.requests ?? 0)}</span></div>
      <div className="dsha-row"><span className="dsha-label">{t.cacheTtl}</span><span className="dsha-value">{t.cacheTtlManaged}</span></div>
    </section>

    <section className="dsha-group dshs2-quota" data-hub-detail-category="accounts">
      <div className="dsha-grouphead"><h3>{t.quotaSection}</h3><DetailHint>{t.quotaUnavailableHint}</DetailHint></div>
      <div className="dsha-empty">{t.quotaUnavailable}</div>
    </section>

    <LineProxySection line="sub2api" />
    {view.error !== null && <p className="dsha-error" role="alert">{view.error}</p>}
  </div>
}
