import { ConnectionToast } from '../common/operation-toast.tsx'
import { DetailHint } from '../common/DetailHint.tsx'
import React from 'react'
import type { CodeartsAccountSummaryDto } from '../../shared/codearts-contracts.ts'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, formatDate } from '../common/format.ts'
import { useLineDict } from '../common/line-locale.ts'
import { NS_CODEARTS, zh } from './locales.ts'
import { useCodeartsSection, type CodeartsSectionProps } from './useCodeartsSection.ts'

export function CodeartsSection({ onModelChange }: CodeartsSectionProps = {}): React.JSX.Element {
  const t = useLineDict(NS_CODEARTS, zh)
  const view = useCodeartsSection({ onModelChange })
  const { status, loading, busy, error, connection, contextDrafts, savingModel, login } = view
  if (loading) return <div className="dsha-page"><div className="dsha-empty">{t.loading}</div></div>

  // 读取失败单独列一行：额度或目录读不到不该让整张卡片看起来是坏的
  const diagnostics = [
    status?.quotaError !== undefined && status.quotaError !== '' ? t.quotaErrorLabel + ': ' + status.quotaError : null,
    status?.catalogError !== undefined && status.catalogError !== '' ? t.catalogErrorLabel + ': ' + status.catalogError : null,
  ].filter((line): line is string => line !== null)

  return <div className="dsha-page">

    <AccountPoolSection<CodeartsAccountSummaryDto>
      description={t.pageDesc}
      accounts={view.accounts}
      activeAccountId={status?.activeAccountId}
      rotationStrategy={status?.rotationStrategy ?? 'sequential'}
      labels={t}
      busy={busy}
      showQuota
      onLogin={() => void view.startLogin()}
      onSetPrimary={(accountId) => void view.accountAction('set-primary', accountId)}
      onDelete={(accountId) => void view.accountAction('delete', accountId)}
      onClearCooldown={(accountId) => void view.accountAction('clear-cooldown', accountId)}
      onRelogin={(accountId) => void view.accountAction('relogin', accountId)}
      onSetStrategy={(strategy) => void view.setStrategy(strategy)}
      renderLoginActions={() => (
        <div className="dsha-account-add-actions">
          <button className="dsha-btn dsha-btn-primary" disabled={busy !== null} onClick={() => void view.startLogin()}>
            {busy === 'login:start' ? t.signingIn : t.addAccount}
          </button>
          <button className="dsha-btn" disabled={busy !== null || !view.authenticated} onClick={() => void view.refreshQuota()}>
            {busy === 'quota' ? t.quotaRefreshing : t.quotaRefresh}
          </button>
        </div>
      )}
      renderDetails={(account) => <>
        {account.userName !== undefined && account.userName !== '' ? <span>{account.userName}</span> : null}
        {account.domainId !== undefined && account.domainId !== '' ? <span className="dshcodearts-mono">{account.domainId}</span> : null}
        {account.planName !== undefined && account.planName !== '' ? <span>{account.planName}</span> : null}
      </>}
    >
      {/* 登录进度是临时内容：idle 时不渲染，休息状态的卡片就只剩标题与账号列表 */}
      {login !== null && login.status !== 'idle' && <div className="dshcodearts-flow">
        {login.status === 'pending' && <>
          <p className="dsha-muted">{t.loginPending}</p>
          {login.authorizeUrl !== undefined && login.authorizeUrl !== '' && <>
            <span className="dsha-label">{t.authorizeUrl}</span>
            <code className="dshcodearts-flow-url">{login.authorizeUrl}</code>
          </>}
          {login.expiresAt !== undefined && <p className="dsha-muted">{t.loginExpiresAt.replace('{time}', formatDate(login.expiresAt))}</p>}
          <div className="dsha-actions">
            {login.authorizeUrl && (
              <a className="dsha-btn" href={login.authorizeUrl} target="_blank" rel="noreferrer noopener">{t.openAuthorizeUrl}</a>
            )}
            <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.cancelLogin()}>
              {busy === 'login:cancel' ? t.cancelLoginBusy : t.cancelLogin}
            </button>
          </div>
          <details className="dshcodearts-callback">
            <summary>{t.manualCallback} <DetailHint>{t.manualCallbackHint}</DetailHint></summary>
            <div className="dshcodearts-callback-row">
              <input
                type="text"
                aria-label={t.manualCallback}
                placeholder={t.manualCallbackPlaceholder}
                value={view.callbackUrl}
                disabled={busy !== null}
                onChange={(event) => view.setCallbackUrl(event.currentTarget.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') void view.submitCallback(view.callbackUrl) }}
              />
              <button className="dsha-btn dsha-btn-primary" disabled={busy !== null || view.callbackUrl.trim() === ''} onClick={() => void view.submitCallback(view.callbackUrl)}>
                {busy === 'login:callback' ? t.manualCallbackSubmitting : t.manualCallbackSubmit}
              </button>
            </div>
          </details>
        </>}

        {login.status === 'complete' && (view.authenticated
          ? <>
              <p className="dsha-notice">{t.loginComplete}{login.userName !== undefined && login.userName !== '' ? ' ' + login.userName : ''}</p>
              {login.completedAt !== undefined && <p className="dsha-muted">{t.loginCompletedAt.replace('{time}', formatDate(login.completedAt))}</p>}
            </>
          : <p className="dsha-muted">{t.loginCompleteNoAccount}</p>)}

        {login.status === 'error' && <div className="dsha-error">
          <div>{login.error !== undefined && login.error !== '' ? t.loginError + ' ' + login.error : t.loginError}</div>
          <div>{login.retryable === true ? t.loginRetryable : t.loginNotRetryable}</div>
        </div>}
      </div>}
    </AccountPoolSection>

    {diagnostics.length > 0 && <p className="dsha-muted dshcodearts-diagnostics">{t.diagnostics}: {diagnostics.join(' · ')}</p>}

    <section className="dsha-group" data-hub-detail-category="models">
      <div className="dsha-grouphead">
        <h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{t.modelsHint}</DetailHint>
        <button className="dsha-btn" disabled={busy !== null} onClick={() => void view.refreshCatalog()}>
          {busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}
        </button>
      </div>
      {view.models.length === 0
        ? <div className="dsha-empty">{t.modelsUnavailable}</div>
        : <ModelChecklist
            items={view.models.map((model) => ({
              id: model.id,
              name: model.name,
              hint: model.hint === '' ? undefined : model.hint,
              enabled: model.enabled,
            }))}
            busy={busy !== null}
            onToggle={view.toggleModel}
            onToggleAll={view.setAllModels}
            onToggleGroup={view.setModelGroup}
            groupByVendor
            labels={{ selectAll: t.selectAll, clearAll: t.unselectAll, countTemplate: t.modelChecklistCount, list: t.modelsSection }}
          />}
    </section>

    <section className="dsha-group dsha-context-group" data-hub-detail-category="models">

      <ContextWindowEditor title={t.contextWindowSection} hint={t.contextWindowHint}
        rows={view.contextModels.map((model) => ({
          id: model.id,
          name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow,
          draft: contextDrafts[model.id] ?? '',
          meta: model.defaultContextWindow < model.contextWindow ? formatCapacity(model.contextWindow) : undefined,
          inputLabel: model.name + ' ' + t.contextWindowSection,
          hasOverride: status?.contextWindowOverrides[model.id] !== undefined,
          saving: savingModel === model.id,
        }))}
        labels={{
          tokens: t.tokens, save: t.save, saving: t.saving, reset: t.contextWindowReset,
          resetAll: t.contextWindowResetAll, empty: t.contextWindowNoneEnabled,
        }}
        busy={busy !== null}
        overrideCount={view.overrideCount}
        metaClassName="dshcodearts-model-meta"
        onDraftChange={view.setContextDraft}
        onCommit={(id) => view.saveContextWindow(id)}
        onReset={(id) => void view.resetContextWindow(id)}
        onResetAll={() => void view.resetAllContextWindows()}
      />
    </section>

    <section className="dsha-group">
      <div className="dsha-grouphead"><h3>{t.connection}</h3>{!(status?.serving === false && status.conflict !== null) && <DetailHint>{t.routeOwned}</DetailHint>}  <button className="dsha-btn" disabled={busy !== null || !view.authenticated} onClick={() => void view.testConnection()}>
          {busy === 'connection' ? t.testingConnection : t.testConnection}
        </button>
      </div>
      {status?.serving === false && status.conflict !== null && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
      {connection && <ConnectionToast result={connection} text={connection.connected
          ? [t.connectionOk, t.connectionLatency.replace('{ms}', String(connection.latencyMs)), connection.model ? formatModelDisplayName(connection.model) : null]
              .filter((part): part is string => part !== null && part !== '').join(' · ')
          : t.connectionFailed.replace('{detail}', connection.error ?? '—')} />}
    </section>

    <LineProxySection line="codearts" />

    {error !== null && <div className="dsha-error"><div>{error}</div></div>}
  </div>
}
