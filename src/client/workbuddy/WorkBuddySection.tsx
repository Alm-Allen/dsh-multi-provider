/**
 * The WorkBuddy subscription settings card.
 *
 * Markup only: every piece of state, every effect and every request this card
 * makes lives in 'useWorkBuddySection.ts', which returns one named shape the JSX
 * below reads. The two files are the split of a single 885-line component — the
 * behaviour is unchanged, and this one should stay render-shaped.
 *
 * Three line-private facts are drawn here rather than taught to a shared
 * component, because none of them belongs to any other line:
 *
 *   - the whole-pool pause. A pause is a decision about the POOL — nothing is
 *     routable — and no per-account field can express it, so it is stated before
 *     the account list and never softened into "3 accounts available";
 *   - the per-model park. The upstream refuses one MODEL (429) while the account
 *     keeps serving the rest, so the row names the model and when it lifts;
 *   - the account-scoped restriction, which bars the account itself.
 */
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { formatEffortName } from '../../shared/effort-display-name.ts'
import type {
  WorkBuddyAccountRestrictionDto,
  WorkBuddyAccountSummaryDto,
  WorkBuddyCreditExpiry,
  WorkBuddyCredentialImportPreviewDto,
  WorkBuddyPoolStateDto,
  WorkBuddyModelCredits,
  WorkBuddyModelProtocol,
  WorkBuddyModelOption,
  WorkBuddyOutboundSetting,
  WorkBuddyReasoningEffort,
  WorkBuddyRegion,
} from '../../shared/workbuddy-contracts.ts'
import { WORKBUDDY_PROTOCOLS, liveWorkBuddyModelCooldowns } from '../../shared/workbuddy-contracts.ts'
import { isAccountProtocolMode, isProtocolMode } from '../../shared/protocol-preference.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { AccountProtocolSelect, LineProtocolSection } from '../common/LineProtocolSection.tsx'
import { AccountQuota } from '../common/account-quota.tsx'
import { formatPoolLabel } from '../common/account-pool-labels.ts'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, formatDate, formatReset } from '../common/format.ts'
import { useLineDict } from '../common/line-locale.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { useWorkBuddySection, type WorkBuddySectionProps } from './useWorkBuddySection.ts'
import { NS_WORKBUDDY, zh } from './locales.ts'
import { WorkBuddyTaskDetails } from './WorkBuddyTaskDetails.tsx'
import { formatWorkBuddyCreditBalance } from './credit-format.ts'
import { WorkBuddyCreditExpiryDetails } from './WorkBuddyCreditExpiryDetails.tsx'

/**
 * Display label per reasoning level. The locale dictionary only accepts flat
 * string values, so this nested table lives with the control that renders it.
 */
const EFFORT_LABELS: Record<WorkBuddyReasoningEffort, string> = {
  // Not a rung of any ladder: the measured spelling that switches the trace off
  // on the models whose catalog entry allows it.
  none: 'Off',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'X-High',
  max: 'Max',
}

/**
 * The consumption rate of one model, as the settings row states it.
 *
 * The gateway publishes one rate per region and the official CodeBuddy picker
 * spells it beside a model as `6.67x`; the row uses the same shape behind the
 * section's own label. Which rates reach the row depends on what the card knows
 * about the account, and the two cases are deliberately different:
 *
 * - A KNOWN region shows that region's rate and nothing else. Borrowing the
 *   sibling region's number would state a price this account never pays —
 *   measured 2026-10-09, `deepseek-v4.1-flash` is `0.11` on cn against `0.00`
 *   on intl, and the backends reject a model asked of the wrong region anyway.
 * - An UNKNOWN region (no account read back yet) shows both rates when the
 *   backends disagree, so the row is honest about the range instead of picking
 *   one of them. When they agree there is nothing to disambiguate.
 *
 * The two-region form is assembled entirely from the caller's labels: the
 * qualifier comes from `labels.region(value, key)` and the join from
 * `labels.pair(first, second)`, so the dictionary owns the region nouns, the
 * bracket glyphs AND the separator. Nothing about the two-region string is
 * spelled in this file, which is the point — the glyphs differ per language
 * (`倍率 0.11x（国区） / 0.00x（国际区）` in Chinese,
 * `Multiplier 0.11x (China) / 0.00x (International)` in English) and a
 * separator chosen here would be right in at most one of them.
 *
 * `null` means "this row states no rate"; the caller drops it from the hint
 * array rather than rendering a placeholder, because a guessed rate on a spend
 * figure is worse than a missing one. `'0.00'` is a declaration — this model
 * consumes no allowance — so it renders like any other value.
 */
export function creditMultiplierHint(
  credits: WorkBuddyModelCredits | undefined,
  region: WorkBuddyRegion | null,
  labels: {
    multiplier: string
    region: (value: string, key: WorkBuddyRegion) => string
    pair: (first: string, second: string) => string
  },
): string | null {
  // An empty string is the shape a catalog entry takes when its publisher
  // declared no rate: the host's parser already turns it into an absent key,
  // and a client running against a host that did not must not print `倍率 x`.
  const rate = (key: WorkBuddyRegion): string | null => {
    const value = credits?.[key]
    return typeof value === 'string' && value !== '' ? value : null
  }

  if (region !== null) {
    const value = rate(region)
    return value === null ? null : `${labels.multiplier} ${value}x`
  }

  const cn = rate('cn')
  const intl = rate('intl')
  if (cn === null) return intl === null ? null : `${labels.multiplier} ${intl}x`
  if (intl === null || intl === cn) return `${labels.multiplier} ${cn}x`
  // Both regions, cn first, each qualified: an unqualified pair would read as
  // one rate with a stray number beside it. The join comes from `labels.pair`
  // too — a separator written here would be the one piece of this string the
  // dictionary could not reach, and it is exactly where the two languages
  // diverge (a full-width bracket already carries its own spacing, an ASCII one
  // does not, so `(China)/ 0.00x` glued the entries together).
  return `${labels.multiplier} ${labels.pair(
    labels.region(`${cn}x`, 'cn'),
    labels.region(`${intl}x`, 'intl'),
  )}`
}

/** The earliest-expiring credit batch, in the card's own compact terms. */
export function formatCreditExpiry(expiry: WorkBuddyCreditExpiry, creditsLabel: string): string {
  const relative = formatReset(expiry.expiresAt)
  const credits = formatWorkBuddyCreditBalance(expiry.remainingCredits) ?? String(expiry.remainingCredits)
  return `${credits} ${creditsLabel} · ${formatDate(expiry.expiresAt)}${relative === '' ? '' : ` (${relative})`}`
}

/** Mask a UIN so the card shows identity without publishing the full number. */
export function maskUin(uin?: string | null): string {
  if (uin === undefined || uin === null || uin === '') return '—'
  if (uin.length <= 6) return uin
  return `${uin.slice(0, 4)}****${uin.slice(-2)}`
}

/** The subset of the card's words a pool-state sentence needs. */
export type PoolStateLabels = Pick<
  typeof zh,
  | 'poolState'
  | 'poolPaused'
  | 'poolPausedReason'
  | 'poolPausedUntil'
  | 'poolPausedManual'
  | 'poolRestrictedCount'
>

/**
 * The sentences the whole-pool banner states, in order of importance.
 *
 * Exported because it is the rule this card exists to get right: a paused pool
 * has to reach the screen as "nothing is routable", never as a healthy account
 * count. `now` is a parameter so one render walks one instant.
 */
export function poolStateLines(
  pool: WorkBuddyPoolStateDto | undefined,
  t: PoolStateLabels,
  now: number,
): { paused: boolean; restrictedCount: number; lines: string[] } {
  if (pool === undefined) return { paused: false, restrictedCount: 0, lines: [] }
  const restrictedCount = (pool.restrictedAccountIds ?? []).length
  const lines: string[] = []
  if (pool.paused === true) {
    lines.push(t.poolPaused)
    if (pool.pauseReason !== undefined && pool.pauseReason !== '') {
      lines.push(formatPoolLabel(t.poolPausedReason, { reason: pool.pauseReason }))
    }
    // A pause that lifts on its own says when; one that does not says so,
    // because "paused" with no horizon reads as a stuck card.
    const remaining = formatReset(pool.pausedUntil)
    lines.push(remaining === '' ? t.poolPausedManual : formatPoolLabel(t.poolPausedUntil, { time: remaining }))
  }
  if (restrictedCount > 0) lines.push(formatPoolLabel(t.poolRestrictedCount, { count: restrictedCount }))
  return { paused: pool.paused === true, restrictedCount, lines: lines.filter((line) => line !== '') }
}

/** The account-scoped refusal, as one sentence plus when it lifts. */
export function restrictionLines(
  restriction: WorkBuddyAccountRestrictionDto | undefined,
  t: Pick<typeof zh, 'restrictedAccount' | 'liftsIn' | 'restrictedAccountMessage'>,
): string[] {
  if (restriction === undefined) return []
  const lines = [`${t.restrictedAccount} (${restriction.code})`]
  const remaining = formatReset(restriction.until)
  if (remaining !== '') lines.push(formatPoolLabel(t.liftsIn, { time: remaining }))
  if (restriction.message !== undefined && restriction.message !== '') {
    lines.push(formatPoolLabel(t.restrictedAccountMessage, { message: restriction.message }))
  }
  return lines
}

export function WorkBuddySection({ onModelChange, loadModelDirectory }: WorkBuddySectionProps): React.ReactElement {
  const { state, derived, actions } = useWorkBuddySection({ onModelChange, loadModelDirectory })
  const { status, loading, busy, error, connection, loginProgress, contextDrafts, savingModel, taskSnapshot, taskError, taskLoading } = state
  const {
    poolAccounts, effortChoices, allModels, strayEffort, contextModels, overrideCount,
    quota, authenticated, unreachable, poolLabels,
  } = derived
  const {
    login, rescan, accountAction, deleteAccount, setStrategy, testConnection, refreshQuota,
    checkinNow, updateCheckin, toggleModel, setAllModels, updateEffort, refreshCatalog,
    saveContextWindow, resetContextWindow, resetAllContextWindows, updateContextDraft,
    updateOutboundIdentity, updateProtocol, updateAccountProtocol,
    loadTasks, saveModelRule, deleteModelRule,
    exportCredentials, previewCredentialImport, importCredentials,
  } = actions

  const [exportPassphrase, setExportPassphrase] = useState('')
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  const [credentialFileText, setCredentialFileText] = useState('')
  const [importPassphrase, setImportPassphrase] = useState('')
  const [importPreview, setImportPreview] = useState<WorkBuddyCredentialImportPreviewDto | null>(null)
  const [replaceExisting, setReplaceExisting] = useState(false)
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const credentialFileInputRef = useRef<HTMLInputElement>(null)

  const pool = status?.pool
  const pausedUntil = pool?.pausedUntil
  // A pause that lifts on its own is a countdown, so it has to tick: a number
  // frozen at render time would show the same "in 5 minutes" for five minutes.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (pausedUntil === undefined) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pausedUntil])

  const t = useLineDict(NS_WORKBUDDY, zh)

  // The import result is a modal: Escape dismisses it like any DSH dialog.
  useEffect(() => {
    if (importPreview === null) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setImportPreview(null)
      setReplaceExisting(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [importPreview])

  const handleCredentialExport = async () => {
    setExportMessage(null)
    if (exportPassphrase.trim().length < 8) {
      setExportMessage(t.credentialPassphraseTooShort)
      return
    }
    const exported = await exportCredentials(exportPassphrase)
    if (exported === null) return
    const url = URL.createObjectURL(new Blob([exported.content], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = exported.fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleCredentialPreview = async (text = credentialFileText) => {
    if (text === '') {
      setImportError(t.credentialImportNoFile)
      return
    }
    setImportMessage(null)
    setImportError(null)
    setImportPreview(null)
    setReplaceExisting(false)
    try {
      setImportPreview(await previewCredentialImport(text, importPassphrase))
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCredentialFileChange = async (file: File | undefined) => {
    setImportPreview(null)
    setImportMessage(null)
    setImportError(null)
    setCredentialFileText('')
    if (file === undefined) return
    try {
      const text = await file.text()
      setCredentialFileText(text)
      // 选完文件立刻解析并给出预览结果，不再另点「解密并预览」。
      await handleCredentialPreview(text)
    } catch {
      setImportError(t.credentialImportFileReadFailed)
    }
  }

  const handleCredentialImport = async () => {
    if (importPreview === null) {
      setImportError(t.credentialImportNoPreview)
      return
    }
    try {
      const result = await importCredentials(credentialFileText, importPassphrase, replaceExisting)
      setImportPassphrase('')
      setCredentialFileText('')
      if (credentialFileInputRef.current) credentialFileInputRef.current.value = ''
      setImportMessage(t.credentialImportDone
        .replace('{count}', String(result.importedCount))
        .replace('{replaced}', String(result.replacedCount))
        .replace('{skipped}', String(result.skippedCount)))
    } catch (err) {
      setImportError(t.credentialImportFailed.replace('{error}', () => err instanceof Error ? err.message : String(err)))
    } finally {
      // 按账号逐条写入，失败前可能已有部分成功，不能沿用上次预览的覆盖选择
      setImportPreview(null)
      setReplaceExisting(false)
    }
  }
  const protocolOptions: readonly { value: WorkBuddyModelProtocol; label: string }[] = [
    { value: 'chat-completions', label: t.protocolChatCompletions },
    { value: 'anthropic-messages', label: t.protocolAnthropicMessages },
    { value: 'responses', label: t.protocolResponses },
    { value: 'generate-content', label: t.protocolGenerateContent },
  ]
  const poolState = poolStateLines(pool, t, now)
  const restrictedIds = pool?.restrictedAccountIds ?? []

  if (loading) {
    return (
      <div className="dsha-page">
        <div className="dsha-empty">{t.loading}</div>
      </div>
    )
  }

  return (
    <div className="dsha-page">
      {/* Stated BEFORE the account list. A paused pool has no routable account,
          and green cards under this banner would read as availability whatever
          the sentence above them says. */}
      {poolState.lines.length > 0 ? (
        <div className={`dsh-wb-pool${poolState.paused ? ' dsh-wb-pool--paused' : ''}`} data-paused={poolState.paused}>
          <div className="dsh-wb-pool-title">{poolState.paused ? t.poolPaused : t.poolState}</div>
          {poolState.lines.filter((line) => line !== t.poolPaused).map((line) => (
            <div key={line} className="dsh-wb-pool-body">{line}</div>
          ))}
        </div>
      ) : null}

      <AccountPoolSection<WorkBuddyAccountSummaryDto>
        accounts={poolAccounts}
        activeAccountId={status?.activeAccountId}
        rotationStrategy="sticky"
        showStrategy={false}
        hideHeading
        headerStart={(
          <button
            type="button"
            className="dsha-btn dsh-wb-icon-btn"
            aria-label={busy === 'rescan' ? t.rescanning : t.rescan}
            title={busy === 'rescan' ? t.rescanning : t.rescan}
            aria-busy={busy === 'rescan'}
            disabled={busy !== null}
            onClick={() => void rescan()}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
              <path d="M21 3v5h-5"/>
            </svg>
          </button>
        )}
        labels={poolLabels}
        busy={busy}
        showQuota
        onLogin={() => void login('cn')}
        onSetPrimary={(id) => void accountAction('set-primary', id)}
        onDelete={(id) => void deleteAccount(id)}
        onClearCooldown={(id) => void accountAction('clear-cooldown', id)}
        onRelogin={(id) => void accountAction('relogin', id)}
        onSetStrategy={(strategy) => void setStrategy(strategy)}
        renderLoginActions={() => (
          <div className="dsha-account-add-actions">
            <button className="dsha-btn dsha-btn-primary" disabled={busy !== null} onClick={() => void login('cn')}>
              {busy === 'login:cn' ? t.authorizing : t.addCnAccount}
            </button>
            <button className="dsha-btn dsha-btn-primary" disabled={busy !== null} onClick={() => void login('intl')}>
              {busy === 'login:intl' ? t.authorizing : t.addIntlAccount}
            </button>
          </div>
        )}
        renderAccountActions={(candidate) => (
          // Only an account this plugin owns may be deleted; a desktop account
          // is the IDE's, so the card offers hide/restore for it instead.
          candidate.removable ? null : (
            <>
              {candidate.hidden === true && (
                <button className="dsha-btn" disabled={busy !== null} onClick={() => void accountAction('restore', candidate.id)}>
                  {t.restoreAccount}
                </button>
              )}
              {candidate.hidden !== true && (
                <button className="dsha-btn" disabled={busy !== null} onClick={() => void accountAction('hide', candidate.id)}>
                  {t.hideAccount}
                </button>
              )}
            </>
          )
        )}
        renderDetails={(candidate) => {
          const restricted = restrictedIds.includes(candidate.id) || candidate.restriction !== undefined
          const notRoutable = poolState.paused || restricted || candidate.hidden === true
          return (
            <>
              {candidate.uin ? <span>{t.uin}: {maskUin(candidate.uin)}</span> : null}
              {candidate.accountType ? <span>{t.accountType}: {candidate.accountType}</span> : null}
              <span>
                {t.region}: {candidate.region === 'intl' ? t.regionIntl : t.regionCn}
              </span>
              {candidate.domain ? (
                <span className="dsh-wb-mono" title={`${candidate.domain} · ${candidate.backend ?? ''}`}>
                  {candidate.domain}
                </span>
              ) : null}
              {candidate.hidden === true ? <span>{t.hiddenAccount}</span> : null}
              {/* The pool's own facts, per account. Without these a paused pool
                  or a barred account would still render as an ordinary card. */}
              {notRoutable ? <span className="dsh-wb-flag">{t.notRoutable}</span> : null}
              {restrictionLines(candidate.restriction, t).map((line) => (
                <span key={line} className="dsh-wb-flag">{line}</span>
              ))}
              <AccountProtocolSelect
                lineLabel={t.accountProtocol}
                accountLabel={candidate.nickname || candidate.id}
                inheritLabel={t.accountProtocolInherit}
                autoLabel={t.protocolAuto}
                value={status?.accountProtocols?.[candidate.id] ?? 'inherit'}
                options={protocolOptions}
                disabled={busy !== null}
                onChange={(value) => {
                  if (isAccountProtocolMode(value, WORKBUDDY_PROTOCOLS)) {
                    void updateAccountProtocol(candidate.id, value)
                  }
                }}
              />
            </>
          )
        }}
        renderQuota={(candidate, _index, clock) => (
          <>
            <AccountQuota quota={candidate.quota} labels={poolLabels} showEmpty now={clock} />
            {candidate.nextCreditExpiry !== undefined && candidate.nextCreditExpiry !== null ? (
              <div className="dsha-account-quota-meta dsh-wb-credit-expiry" data-testid="workbuddy-account-credit-expiry">
                {t.quotaCreditExpiry}: {formatCreditExpiry(candidate.nextCreditExpiry, t.credits)}
              </div>
            ) : null}
            <WorkBuddyCreditExpiryDetails expiries={candidate.creditExpiries ?? []} now={clock} labels={t} />
            {/* A park that already lifted is dropped rather than listed: naming
                an expired park tells the user an eligible model is unavailable. */}
            {liveWorkBuddyModelCooldowns(candidate.modelCooldowns, clock).length > 0 ? (
              <div className="dsh-wb-parks">
                <span className="dsh-wb-flag dsh-wb-flag--park">{t.modelCooldown}</span>
                {liveWorkBuddyModelCooldowns(candidate.modelCooldowns, clock).map((park) => (
                  <span key={`${park.model}:${park.cooldownUntil}`} className="dsh-wb-park">
                    {`${formatModelDisplayName(park.model)} · ${formatPoolLabel(t.liftsIn, { time: formatReset(park.cooldownUntil) })}`}
                  </span>
                ))}
              </div>
            ) : null}
          </>
        )}
      >
        {/* The shared empty state already covers "no account signed in"; only
            an unreachable route needs a panel of its own, because it must not
            read as a credential problem. */}
        {unreachable ? (
          <>
            <div className="dsha-empty">{t.routeUnreachable}</div>
            <p className="dsha-notice">{t.routeUnreachableHint}</p>
          </>
        ) : null}
        {loginProgress ? <p className="dsha-notice">{loginProgress}</p> : null}
      </AccountPoolSection>

      <section className="dsha-group dsh-wb-transfer">
        <div className="dsha-grouphead dsh-wb-grouphead-hint">
          <h3>{t.credentialTransferSection}</h3>
          <p className="dsha-muted dsha-setting-hint">{t.credentialTransferHint}</p>
          <span className="dsha-badge">{t.credentialTransferManaged}</span>
        </div>

        <div className="dsh-wb-transfer-cards">
          <section className="dsh-wb-transfer-card" aria-labelledby="dsh-wb-credential-export-title">
            <div className="dsh-wb-transfer-cardhead">
              <h4 id="dsh-wb-credential-export-title">{t.credentialExportTitle}</h4>
              <p className="dsha-muted dsha-setting-hint">{t.credentialExportHint}</p>
            </div>
            <div className="dsh-wb-transfer-control">
              <input
                className="dsha-select"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={t.credentialExportPassphrase}
                aria-label={t.credentialExportPassphrase}
                value={exportPassphrase}
                disabled={busy !== null}
                onChange={(event) => setExportPassphrase(event.currentTarget.value)}
              />
              <button
                className="dsha-btn dsha-btn-primary"
                disabled={busy !== null || exportPassphrase.trim().length < 8}
                onClick={() => void handleCredentialExport()}
              >
                {busy === 'credential-export' ? t.credentialExporting : t.credentialExport}
              </button>
            </div>
            {exportMessage !== null ? <p className="dsha-notice" role="status">{exportMessage}</p> : null}
          </section>

          <section className="dsh-wb-transfer-card" aria-labelledby="dsh-wb-credential-import-title">
            <div className="dsh-wb-transfer-cardhead">
              <h4 id="dsh-wb-credential-import-title">{t.credentialImportTitle}</h4>
              <p className="dsha-muted dsha-setting-hint">{t.credentialImportHint}</p>
            </div>
            <div className="dsh-wb-transfer-control">
              <input
                className="dsha-select"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={t.credentialImportPassphrase}
                aria-label={t.credentialImportPassphrase}
                value={importPassphrase}
                disabled={busy !== null}
                onChange={(event) => {
                  setImportPassphrase(event.currentTarget.value)
                  setImportPreview(null)
                  setImportError(null)
                  setImportMessage(null)
                }}
              />
              <button
                type="button"
                className="dsha-btn dsha-btn-primary"
                disabled={busy !== null || importPassphrase === ''}
                onClick={() => {
                  const input = credentialFileInputRef.current
                  if (input === null) return
                  input.value = ''
                  input.click()
                }}
              >
                {busy === 'credential-import-preview' ? t.credentialImportPreviewing : t.credentialImportStart}
              </button>
              <input
                ref={credentialFileInputRef}
                className="dsh-wb-transfer-fileinput"
                type="file"
                accept=".wbcred,.json,application/json"
                aria-label={t.credentialImportFile}
                disabled={busy !== null}
                onChange={(event) => void handleCredentialFileChange(event.currentTarget.files?.[0])}
              />
            </div>
            {importError !== null ? <div className="dsha-error" role="alert">{importError}</div> : null}
            {importMessage !== null ? <p className="dsha-notice" role="status">{importMessage}</p> : null}
          </section>
        </div>
      </section>

      {importPreview !== null ? createPortal(
        <div className="dsh-wb-transfer-modal-root" role="presentation">
          <div
            className="dsh-wb-transfer-modal-mask"
            aria-hidden="true"
            onClick={() => { setImportPreview(null); setReplaceExisting(false) }}
          />
          <div
            className="dsh-wb-transfer-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dsh-wb-transfer-import-dialog-title"
            tabIndex={-1}
          >
            <div className="dsh-wb-transfer-modal-head">
              <h2 id="dsh-wb-transfer-import-dialog-title">{t.credentialImportTitle}</h2>
              <button
                type="button"
                className="dsh-wb-transfer-modal-close"
                aria-label={t.credentialImportCancel}
                onClick={() => { setImportPreview(null); setReplaceExisting(false) }}
              >
                ×
              </button>
            </div>
            <div className="dsh-wb-transfer-modal-body">
              <p className="dsh-wb-transfer-reviewhead">
                {t.credentialImportSummary
                  .replace('{newCount}', String(importPreview.newCount))
                  .replace('{existingCount}', String(importPreview.existingCount))}
              </p>
              <div className="dsh-wb-transfer-reviewlist">
                {importPreview.accounts.map((candidate) => (
                  <div key={candidate.id} className="dsh-wb-transfer-reviewrow">
                    <span>{candidate.nickname ?? candidate.id}</span>
                    <span className={'dsha-badge ' + (candidate.exists ? 'cooldown' : 'active')}>
                      {candidate.exists ? t.credentialImportExisting : t.credentialImportNew}
                    </span>
                  </div>
                ))}
              </div>
              {importPreview.existingCount > 0 ? (
                <label className="dsh-wb-transfer-confirm">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    disabled={busy !== null}
                    onChange={(event) => setReplaceExisting(event.currentTarget.checked)}
                  />
                  <span>{t.credentialImportReplace}</span>
                </label>
              ) : null}
              <div className="dsh-wb-transfer-modal-actions">
                <button
                  type="button"
                  className="dsha-btn"
                  disabled={busy !== null}
                  onClick={() => { setImportPreview(null); setReplaceExisting(false) }}
                >
                  {t.credentialImportCancel}
                </button>
                <button
                  className="dsha-btn dsha-btn-primary"
                  disabled={busy !== null}
                  onClick={() => void handleCredentialImport()}
                >
                  {busy === 'credential-import' ? t.credentialImportApplying : t.credentialImportApply}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
      <LineProtocolSection
        heading={t.protocolSection}
        label={t.protocolLabel}
        hint={t.protocolHint}
        autoLabel={t.protocolAuto}
        value={status?.protocol ?? 'auto'}
        options={protocolOptions}
        disabled={busy !== null}
        onChange={(value) => {
          if (isProtocolMode(value, WORKBUDDY_PROTOCOLS)) void updateProtocol(value)
        }}
      />

      <section className="dsha-group">
        <div className="dsha-grouphead dsh-wb-grouphead-hint">
          <h3>{t.outboundSection}</h3>
          <p className="dsha-muted dsha-setting-hint">{t.outboundHint}</p>
        </div>
        <div className="dsh-wb-outbound-row">
          <select
            className="dsha-select dsh-wb-native-select"
            aria-label={t.outboundSection}
            value={status?.outboundIdentity ?? 'cli'}
            disabled={busy !== null}
            onChange={(event) => void updateOutboundIdentity(event.currentTarget.value as WorkBuddyOutboundSetting)}
          >
            <option value="cli">{t.outboundCli}</option>
            <option value="auto">{t.outboundAuto}</option>
            <option value="workbuddy">{t.outboundWorkbuddy}</option>
            <option value="vscode">{t.outboundVscode}</option>
          </select>
        </div>
      </section>

      {status?.checkin != null ? (
        <section className="dsha-group">
          <div className="dsha-grouphead">
            <h3>{t.dailyCheckin}</h3>
          </div>
          <p className="dsha-muted">{t.checkinHint}</p>
          <div className="dsha-row" style={{ marginBottom: 8 }}>
            <span className="dsha-label" style={{ fontWeight: 600 }}>{t.checkinAuto}</span>
            <input
              type="checkbox"
              checked={status.checkin.enabled}
              disabled={busy !== null}
              onChange={(event) => void updateCheckin({ enabled: event.currentTarget.checked })}
            />
          </div>
          <div className="dsha-row">
            <span className="dsha-label">{t.dailyCheckin}</span>
            <span className="dsha-value">
              {t.checkinToday.replace('{done}', String(status.checkin.doneToday)).replace('{total}', String(status.checkin.totalAccounts))}
              {status.checkin.skippedToday > 0
                ? ` · ${t.checkinSkipped.replace('{count}', String(status.checkin.skippedToday))}`
                : ''}
              {status.checkin.failedToday > 0
                ? ` · ${t.checkinFailed.replace('{count}', String(status.checkin.failedToday))}`
                : ''}
              {` · ${status.checkin.lastRunAt === null ? t.checkinNever : t.checkinLastRun.replace('{time}', new Date(status.checkin.lastRunAt).toLocaleString())}`}
            </span>
          </div>
          <div className="dsha-actions">
            <button className="dsha-btn" disabled={busy !== null} onClick={() => void checkinNow()}>
              {busy === 'checkin' ? t.checkinRunning : t.checkinNow}
            </button>
          </div>
          <WorkBuddyTaskDetails
            snapshot={taskSnapshot}
            error={taskError}
            busy={taskLoading}
            accounts={poolAccounts}
            labels={t}
            onLoad={loadTasks}
          />
        </section>
      ) : null}

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.connection}</h3>
        </div>
        <p className="dsha-notice">
          {status?.serving === false && status.conflict
            ? t.routeConflict.replace('{detail}', status.conflict)
            : t.routeOwned}
        </p>
        <div className="dsha-actions">
          <button
            className="dsha-btn"
            disabled={busy !== null || !authenticated}
            onClick={() => void testConnection()}
          >
            {busy === 'connection' ? t.testingConnection : t.testConnection}
          </button>
        </div>
      </section>

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.modelsSection}</h3>
        </div>
        <p className="dsha-muted dsha-models-hint">{t.modelsHint}</p>
        <ModelChecklist
          items={(status?.models ?? []).map((model: WorkBuddyModelOption) => {
            // The spend rate goes LAST: capacity and the image/effort facts
            // describe what the model accepts, while the multiplier describes
            // what it costs. Keeping the money fact at the end leaves the
            // capability cluster readable as one phrase, and it reads the same
            // way the official picker spells a rate beside a model.
            const multiplier = creditMultiplierHint(model.credits, status?.account?.region ?? null, {
              multiplier: t.creditMultiplier,
              region: (value: string, key: WorkBuddyRegion): string => t.creditMultiplierRegion
                .replace('{value}', value)
                .replace('{region}', key === 'cn' ? t.regionCn : t.regionIntl),
              pair: (first: string, second: string): string => t.creditMultiplierPair
                .replace('{first}', first)
                .replace('{second}', second),
            })
            return {
              id: model.id,
              name: model.name,
              hint: [
                formatCapacity(model.contextWindow),
                model.supportsImage ? t.imageSupport : t.textOnly,
                ...(model.reasoningEfforts && model.reasoningEfforts.length > 0
                  ? [model.reasoningEfforts.map(formatEffortName).join('/')]
                  : []),
                // A model with no published rate contributes NO element, so the
                // line neither grows a placeholder nor gains a doubled separator.
                ...(multiplier === null ? [] : [multiplier]),
              ].join(' · '),
              enabled: model.enabled,
            }
          })}
          busy={busy !== null}
          onToggle={(id, enabled) => void toggleModel(id, enabled)}
          onToggleAll={(enabled) => void setAllModels(enabled)}
          labels={{ selectAll: t.selectAll, clearAll: t.unselectAll, list: t.modelsSection }}
          footerAction={
            <button
              className="dsha-btn"
              disabled={busy !== null || !authenticated}
              onClick={() => void refreshCatalog()}
            >
              {busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}
            </button>
          }
        />
      </section>

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.enhanced}</h3>
        </div>
        <div className="dsha-pref-row">
          <div>
            <strong>{t.defaultReasoningEffort}</strong>
            <p className="dsha-muted">{t.defaultReasoningEffortHint}</p>
            {strayEffort !== null ? <p className="dsha-muted">{t.defaultEffortKept}</p> : null}
          </div>
          <select
            className="dsha-select"
            aria-label={t.defaultReasoningEffort}
            value={status?.defaultReasoningEffort ?? ''}
            disabled={busy !== null}
            onChange={(event) => {
              const value = event.currentTarget.value
              void updateEffort(value === '' ? null : (value as WorkBuddyReasoningEffort))
            }}
          >
            <option value="">{t.defaultEffortAuto}</option>
            {/* A saved level no model declares is kept selectable so opening
                the card does not silently rewrite the stored value. */}
            {strayEffort !== null ? (
              <option value={strayEffort}>{`${EFFORT_LABELS[strayEffort]} (${t.effortUnsupported})`}</option>
            ) : null}
            {effortChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.models.length === allModels.length
                  ? EFFORT_LABELS[choice.value]
                  : `${EFFORT_LABELS[choice.value]} (${choice.models.length}/${allModels.length})`}
              </option>
            ))}
          </select>
        </div>
        {effortChoices.length === 0 ? (
          <p className="dsha-muted">{t.noReasoningModels}</p>
        ) : null}
      </section>

      <section className="dsha-group dsha-context-group">

        <ContextWindowEditor title={t.contextWindowSection} hint={t.contextWindowHint}
          rows={contextModels.map((model: WorkBuddyModelOption) => ({
            id: model.id,
            name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow,
            draft: contextDrafts[model.id] ?? '',
            inputLabel: `${model.name} context window`,
            hasOverride: status?.contextWindowOverrides[model.id] !== undefined,
            saving: savingModel === model.id,
          }))}
          labels={{
            tokens: 'tokens',
            save: t.save,
            saving: t.saving,
            reset: t.contextWindowReset,
            resetAll: t.contextWindowResetAll,
            empty: t.contextWindowNoneEnabled,
          }}
          busy={busy !== null}
          overrideCount={overrideCount}
          onDraftChange={(id, draft) => updateContextDraft(id, draft)}
          onCommit={(id) => saveContextWindow(id)}
          onReset={(id) => void resetContextWindow(id)}
          onResetAll={() => void resetAllContextWindows()}
        />
      </section>

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.quotaSection}</h3>
          <button
            className="dsha-btn"
            disabled={busy !== null || !authenticated}
            onClick={() => void refreshQuota()}
          >
            {busy === 'quota' ? t.refreshingQuota : t.refreshQuota}
          </button>
        </div>
        <p className="dsha-muted">{t.quotaDesc}</p>
        {/* The progress bars moved into each account card: quota follows the
            account, so a bar here could only ever describe whichever account
            happened to be active when the snapshot was read. What stays is what
            has no per-account bar to live in — the package and its credits, the
            cycle counters, the meters that state no share, and the freshness of
            this reading. */}
        <p className="dsha-muted">{poolLabels.quotaFactsScope}</p>

        {!authenticated ? (
          <div className="dsha-empty">{t.signedOut}</div>
        ) : quota === null || quota === undefined ? (
          <div className="dsha-empty">{busy === 'quota' ? t.refreshingQuota : t.quotaEmpty}</div>
        ) : (
          <div className="dsha-quota-card">
            <div className="dsha-quota-title">
              <strong>{quota.packageName || t.quotaPackage}</strong>
              <span>
                {quota.remainingCredits !== null
                  ? `${formatWorkBuddyCreditBalance(quota.remainingCredits)} ${t.credits}`
                  : '—'}
              </span>
            </div>

            {quota.cycleUsedCredits !== null && (
              <div className="dsha-row">
                <span className="dsha-label">{t.quotaCycle}</span>
                <span className="dsha-value">
                  {formatWorkBuddyCreditBalance(quota.cycleUsedCredits)}
                  {quota.cycleCredits !== null ? ` / ${formatWorkBuddyCreditBalance(quota.cycleCredits)}` : ''}
                  {` ${t.credits}`}
                </span>
              </div>
            )}
            {quota.cycleEndsAt !== null && (
              <div className="dsha-row">
                <span className="dsha-label">{t.quotaReset}</span>
                <span className="dsha-value">
                  {formatDate(quota.cycleEndsAt)}
                  {formatReset(quota.cycleEndsAt) ? ` · ${formatReset(quota.cycleEndsAt)}` : ''}
                </span>
              </div>
            )}
            {quota.nextCreditExpiry !== undefined && quota.nextCreditExpiry !== null ? (
              <div className="dsha-row" data-testid="workbuddy-page-credit-expiry">
                <span className="dsha-label">{t.quotaCreditExpiry}</span>
                <span className="dsha-value">{formatCreditExpiry(quota.nextCreditExpiry, t.credits)}</span>
              </div>
            ) : null}

            {quota.meters.filter((meter) => meter.remainingFraction === null).map((meter) => (
              <div key={meter.id} className="dsha-meter-wrap">
                <div className="dsha-meter-label">
                  <span>{meter.label}</span>
                  <strong>{meter.limit ?? '—'}</strong>
                </div>
                <div className="dsha-meter-meta">
                  {meter.used !== null && <span>{meter.used} / {meter.limit ?? '—'}</span>}
                  {meter.resetsAt !== null && <span>{t.quotaReset}: {formatReset(meter.resetsAt)}</span>}
                </div>
                {meter.description !== null && (
                  <div className="dsha-meter-meta"><span>{meter.description}</span></div>
                )}
              </div>
            ))}

            {quota.meters.length === 0 && <div className="dsha-empty">{t.quotaEmpty}</div>}

            <div className="dsha-timestamp">
              {t.updatedAt.replace('{time}', new Date(quota.fetchedAt).toLocaleString())}
            </div>
          </div>
        )}
      </section>

      <LineProxySection line="workbuddy-subscription" />

      {error && (
        <div className="dsha-error">
          <div>{error}</div>
        </div>
      )}
    </div>
  )
}
