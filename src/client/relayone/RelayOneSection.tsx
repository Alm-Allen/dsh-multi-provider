import React from 'react'
import {
  RELAYONE_PROTOCOLS,
  RELAYONE_REASONING_EFFORTS,
  isRelayOneReasoningEffort,
  type RelayOneReasoningEffort,
} from '../../shared/relayone-contracts.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity } from '../common/format.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { AccountProtocolSelect, LineProtocolSection } from '../common/LineProtocolSection.tsx'
import { isAccountProtocolMode, isProtocolMode } from '../../shared/protocol-preference.ts'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { useLineDict } from '../common/line-locale.ts'
import { NS_RELAYONE, zh, type RelayOneLocaleKey } from './locales.ts'
import { useRelayOneSection, type RelayOneSectionProps } from './useRelayOneSection.ts'
import { relayOneQuotaAccountText } from './quota-format.ts'
import RelayOneQuotaReel from './RelayOneQuotaReel.tsx'

const EFFORT_KEYS: Record<RelayOneReasoningEffort, RelayOneLocaleKey> = {
  none: 'effortNone', minimal: 'effortMinimal', low: 'effortLow', medium: 'effortMedium', high: 'effortHigh', xhigh: 'effortXhigh', max: 'effortMax',
}
export function RelayOneSection(props: RelayOneSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_RELAYONE, zh)
  const view = useRelayOneSection(props)
  const { status, busy } = view
  if (view.loading && status === null) return <div className="dsha-empty">{t.catalogLoading}</div>
  const models = status?.models ?? []
  const media = status?.mediaModels ?? []
  const images = media.filter(model => model.kind === 'image')
  const videos = media.filter(model => model.kind === 'video')
  const enabledModels = models.filter(model => model.enabled)
  const protocolOptions = [
    { value: 'openai-responses', label: t.protocolResponses },
    { value: 'openai-chat', label: t.protocolChat },
    { value: 'anthropic', label: t.protocolAnthropic },
  ]
  return <div className="dsha-page dshro-page" data-provider="relayone">
    <section className="dsha-group dshro-account">
      <div className="dsha-grouphead"><h3>{t.title}</h3><div className="dsha-actions">
        <button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.testConnection()}>{busy === 'connection' ? t.testingConnection : t.testConnection}</button>
        {status?.authenticated && <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.removeKey()}>{busy === 'remove-key' ? t.removingKey : t.removeKey}</button>}
      </div></div>
      <p className="dsha-muted">{t.pageDesc}</p>
      <div className="dsha-pref-row"><div><strong>{t.enabled}</strong></div><input type="checkbox" aria-label={t.enabled} checked={status?.enabled !== false} disabled={busy !== null} onChange={event => void view.update({ enabled: event.currentTarget.checked }).catch(() => undefined)} /></div>
      {status?.authenticated && status.quota !== undefined && status.quota.state !== 'idle' && (
        <div className="dsha-row dshro-quota-row" title={status.quota.error ?? undefined}>
          <span className="dsha-label">{t.quotaLabel}</span>
          <span className="dsha-value"><RelayOneQuotaReel key={status.activeAccountId} text={relayOneQuotaAccountText(status.quota) ?? '—'} /></span>
        </div>
      )}
      <p className="dsha-muted">{status?.serving === false && status.conflict ? t.routeConflict.replace('{detail}', status.conflict) : t.routeOwned}</p>
      {view.connection !== null && <p className={view.connection.connected ? 'dsha-muted' : 'dsha-notice'}>{view.connection.connected
        ? t.connectionOk + ' · ' + t.latency.replace('{ms}', String(view.connection.latencyMs)) + ' · ' + t.modelCount.replace('{count}', String(view.connection.modelCount))
        : t.connectionFailed + ': ' + (view.connection.error ?? '—')}</p>}

      {/* The shared account card every pooled line renders. The extra children
          are this line's own: the paste-a-key form that feeds the pool, and the
          encrypted-storage sentence the pool path replaces. */}
      <AccountPoolSection
        accounts={status?.accounts ?? []}
        activeAccountId={status?.activeAccountId}
        rotationStrategy={status?.rotationStrategy ?? 'sequential'}
        labels={t}
        busy={busy}
        onLogin={() => undefined}
        renderLoginActions={() => (
          <span className="dsha-muted">{status?.authenticated ? t.keyConfigured : t.keyMissing}</span>
        )}
        onSetPrimary={id => void view.accountAction('set-primary', 'set-primary', { accountId: id })}
        onDelete={id => void view.accountAction('delete', 'delete', { accountId: id })}
        onClearCooldown={id => void view.accountAction('clear-cooldown', 'clear-cooldown', { accountId: id })}
        onSetStrategy={() => undefined}
        showStrategy={false}
        omitDetails={['email', 'expires']}
        renderDetails={account => (
          <AccountProtocolSelect
            lineLabel={t.accountProtocol}
            accountLabel={account.alias || account.id}
            inheritLabel={t.accountProtocolInherit}
            autoLabel={t.protocolAuto}
            value={status?.accountProtocols?.[account.id] ?? 'inherit'}
            options={protocolOptions}
            disabled={busy !== null}
            onChange={value => {
              if (isAccountProtocolMode(value, RELAYONE_PROTOCOLS)) void view.setAccountProtocol(account.id, value).catch(() => undefined)
            }}
          />
        )}
        renderAccountActions={account => (
          // Switching keys is the feature: this line never rotates on its own,
          // so the chosen key is what every request uses until it is changed.
          account.id === status?.activeAccountId ? null : (
            <button
              className="dsha-btn dsha-btn-primary"
              disabled={busy !== null}
              onClick={() => void view.accountAction('use:' + account.id, 'use', { accountId: account.id })}
            >
              {busy === 'use:' + account.id ? t.switchingKey : t.useKey}
            </button>
          )
        )}
      >
        <div className="dshro-key-row">
          <input className="dsha-select" type="password" autoComplete="off" aria-label={t.keySection} placeholder={t.keyPlaceholder} value={view.keyValue} disabled={busy !== null} onChange={event => view.setKeyValue(event.currentTarget.value)} onKeyDown={event => { if (event.key === 'Enter') void view.saveKey() }} />
          <button className="dsha-btn" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.testKey()}>{busy === 'test-key' ? t.testingConnection : t.testConnection}</button>
          <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.keyValue.trim() === ''} onClick={() => void view.saveKey()}>{busy === 'key' ? t.savingKey : t.saveKey}</button>
        </div>
        {status?.authenticated && <div className="dsha-row"><span className="dsha-label">{t.storagePath}</span><span className="dsha-value">{status.storagePath}</span></div>}
      </AccountPoolSection>
    </section>

    <LineProtocolSection
      heading={t.protocolSection}
      label={t.protocolLabel}
      hint={t.protocolHint}
      autoLabel={t.protocolAuto}
      value={status?.protocol ?? 'auto'}
      options={protocolOptions}
      disabled={busy !== null}
      onChange={value => {
        if (isProtocolMode(value, RELAYONE_PROTOCOLS)) void view.setProtocol(value).catch(() => undefined)
      }}
    />

    <section className="dsha-group dshro-models">
      <div className="dsha-grouphead"><h3>{t.modelsSection}</h3><div className="dsha-actions"><button className="dsha-btn" disabled={busy !== null || !status?.authenticated} onClick={() => void view.refreshCatalog()}>{busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}</button></div></div>
      <p className="dsha-muted dsha-models-hint">{t.modelsHint}</p>
      {status?.catalog.error && <p className="dsha-notice">{t.catalogError}: {status.catalog.error}</p>}
      {status?.catalog.state === 'stale' && <p className="dsha-muted">{t.catalogStale}</p>}
      {models.length === 0
        ? <div className="dsha-empty">{status?.authenticated ? t.catalogLoading : t.catalogEmpty}</div>
        : <ModelChecklist items={models.map(model => ({ id: model.id, name: model.name, hint: model.hint, enabled: model.enabled }))} busy={busy !== null} onToggle={view.toggleModel} onToggleAll={view.setAllModels} labels={{ selectAll: t.selectAll, clearAll: t.clearAll, list: t.modelsSection }} />}
      <p className="dsha-muted">{t.selectionHint}</p>
    </section>

    <section className="dsha-group dshro-reasoning">
      <div className="dsha-grouphead"><h3>{t.reasoningSection}</h3></div>
      <div className="dsha-pref-row"><div><strong>{t.defaultEffort}</strong><p className="dsha-muted">{t.effortHint}</p></div><select className="dsha-select" aria-label={t.defaultEffort} value={status?.defaultReasoningEffort ?? ''} disabled={busy !== null} onChange={event => { const value = event.currentTarget.value; void view.setDefaultEffort(isRelayOneReasoningEffort(value) ? value : null).catch(() => undefined) }}>
        <option value="">{t.effortDefault}</option>{RELAYONE_REASONING_EFFORTS.map(effort => <option key={effort} value={effort}>{t[EFFORT_KEYS[effort]]}</option>)}
      </select></div>
    </section>

    <section className="dsha-group dshro-media">
      <div className="dsha-grouphead"><h3>{t.mediaSection}</h3></div>
      <p className="dsha-muted">{t.mediaHint}</p>
      {media.length === 0 ? <div className="dsha-empty">{t.mediaEmpty}</div> : <>
        <div className="dsha-pref-row dshro-media-row"><div><strong>{t.imageModel}</strong></div><select className="dsha-select" aria-label={t.imageModel} value={status?.imageModel ?? ''} disabled={busy !== null || images.length === 0} onChange={event => void view.setImageModel(event.currentTarget.value || null).catch(() => undefined)}>
          <option value="">{t.mediaAuto}</option>{images.map(model => <option key={model.id} value={model.id}>{formatModelDisplayName(model.name)}</option>)}
        </select></div>
        <div className="dsha-pref-row dshro-media-row"><div><strong>{t.videoModel}</strong></div><select className="dsha-select" aria-label={t.videoModel} value={status?.videoModel ?? ''} disabled={busy !== null || videos.length === 0} onChange={event => void view.setVideoModel(event.currentTarget.value || null).catch(() => undefined)}>
          <option value="">{t.mediaAuto}</option>{videos.map(model => <option key={model.id} value={model.id}>{formatModelDisplayName(model.name)}</option>)}
        </select></div>
      </>}
      <details className="dshro-details"><summary>{t.moreNotes}</summary><p>{t.protocolNote}</p><p>{t.mediaNote}</p><p><a href="https://z1rry.cyou/docs" target="_blank" rel="noreferrer">{t.docs}</a><a href="https://z1rry.cyou/dashboard" target="_blank" rel="noreferrer">{t.dashboard}</a></p></details>
    </section>

    <section className="dsha-group dshro-context dsha-context-group">

      <ContextWindowEditor title={t.contextSection} hint={t.contextHint} rows={enabledModels.map(model => ({ id: model.id, name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow, draft: view.contextDrafts[model.id] ?? '', meta: model.contextWindow !== model.defaultContextWindow ? formatCapacity(model.contextWindow) : undefined, inputLabel: model.name + ' ' + t.contextSection, hasOverride: status?.contextWindowOverrides[model.id] !== undefined, saving: view.savingModel === model.id }))} labels={{ tokens: t.tokens, save: t.save, saving: t.saving, reset: t.reset, resetAll: t.resetAll, empty: t.contextEmpty }} busy={busy !== null} overrideCount={Object.keys(status?.contextWindowOverrides ?? {}).length} metaClassName="dshro-model-meta" onDraftChange={view.setContextDraft} onCommit={id => view.saveContextWindow(id)} onReset={id => void view.resetContextWindow(id)} onResetAll={() => void view.resetAllContextWindows().catch(() => undefined)} />
    </section>
    <LineProxySection line="relayone" />
    {view.error !== null && <div className="dsha-error">{view.error}</div>}
  </div>
}
