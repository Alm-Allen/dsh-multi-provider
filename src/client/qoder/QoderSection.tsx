/**
 * Qoder（订阅）设置卡片。
 *
 * 纯渲染：状态、副作用与请求都在 'useQoderSection.ts'，两者之间只通过一个具名结构
 * 交接（GLM / Step Code 同款分工）。
 *
 * 本文件没有新建任何 UI 组件：进入入口（hub 卡片）在 hub/providers.tsx，账号池与它的
 * 配额条在 AccountPoolSection，模型勾选在 ModelChecklist，上下文窗口在
 * ContextWindowEditor。
 *
 * 两条它自己负责的渲染规则：
 *
 *   1. **能力只画契约里的字段**：图片输入、思考档位、上下文窗口、输出预算全部来自
 *      DTO 字段（`supportsImages` / `reasoningEfforts` / `contextWindow` /
 *      `defaultMaxTokens`），客户端不按模型名推断任何一项；同一事实只呈现一次；
 *   2. **额度画剩余比例环加绝对量，缓存画 token 维度**：额度是三只桶的总量/已用/剩余（上游自述的
 *      单位），缺桶不画；缓存只有读入/写入/样本，没数据就是占位符；单价未公开，
 *      整页不出现任何金额。
 *
 * 补充说明收在对应标题或字段的提示图标里。
 */
import { DetailHint, detailText } from '../common/DetailHint.tsx'
import React from 'react'
import {
  QODER_REGIONS,
  isQoderReasoningEffort,
  isQoderRegion,
  type QoderModelOption,
  type QoderQuotaBucketDto,
  type QoderQuotaSnapshotDto,
  type QoderReasoningEffort,
} from '../../shared/qoder-contracts.ts'
import { AccountPoolSection } from '../common/AccountPoolSection.tsx'
import { ContextWindowEditor } from '../common/ContextWindowEditor.tsx'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { formatEffortName } from '../../shared/effort-display-name.ts'
import { ModelChecklist } from '../common/ModelChecklist.tsx'
import { formatCapacity, formatDate, formatTokenCount, remainingPercentFromUsed } from '../common/format.ts'
import { adoptReasonText, quotaBucketText, regionText, zh, type QoderLocaleKey, NS_QODER } from './locales.ts'
import { useQoderSection, type QoderSectionProps } from './useQoderSection.ts'
import { useLineDict } from '../common/line-locale.ts'
import { LineProxySection } from '../common/LineProxySection.tsx'
import { QoderCheckin } from './QoderCheckin.tsx'
import { QoderSwitchRow } from './QoderSwitchRow.tsx'

/** 百分比，最多一位小数；调用方已经排除了非有限值。 */
function percentText(ratio: number): string {
  const value = Math.max(0, Math.min(1, ratio))
  try {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value * 100) + '%'
  } catch {
    return Math.round(value * 100) + '%'
  }
}

/** 千分位；Intl 不可用时退回原值，不让一个格式化失败变成一次渲染失败。 */
function tokenText(value: number): string {
  try {
    return new Intl.NumberFormat().format(value)
  } catch {
    return String(value)
  }
}

/** 一只桶的已用比例；used 或 total 缺失、total 为 0 时不猜。 */
function bucketUsedRatio(bucket: QoderQuotaBucketDto): number | null {
  if (bucket.used === null || bucket.total === null || bucket.total <= 0) return null
  return Math.max(0, Math.min(1, bucket.used / bucket.total))
}

/** 环形占用读数的色阶：与上下文占用同形，普通绿、80% 起黄、95% 起红。 */
function quotaLevel(usedRatio: number | null, quotaExceeded: boolean): 'normal' | 'warning' | 'danger' | undefined {
  if (quotaExceeded) return 'danger'
  if (usedRatio === null) return undefined
  if (usedRatio >= 0.95) return 'danger'
  if (usedRatio >= 0.8) return 'warning'
  return 'normal'
}

const QODER_QUOTA_RING_CIRCUMFERENCE = 2 * Math.PI * 8

/** 一只桶的量文本：「剩余 / 总量 单位」，缺哪格哪格就明说「未报」。 */
function bucketAmountText(
  bucket: QoderQuotaBucketDto,
  t: Record<QoderLocaleKey, string>,
): string {
  const unit = bucket.unit !== null && bucket.unit !== '' ? ' ' + bucket.unit : ''
  const remaining = bucket.remaining !== null ? tokenText(bucket.remaining) : '—'
  const total = bucket.total !== null ? tokenText(bucket.total) : '—'
  return t.quotaRemaining + ' ' + remaining + ' / ' + total + unit
}

function QoderAccountQuota({ snapshot, t }: { snapshot: QoderQuotaSnapshotDto | undefined; t: typeof zh }): React.JSX.Element {
  if (snapshot === undefined) {
    return <div className="dsha-account-quota"><span className="dsha-account-quota-empty">{t.quotaNone}</span></div>
  }
  return (
    <div className="dsha-account-quota dshq-account-quota">
      {snapshot.quotaExceeded && (
        <div className="dshq-quota-exhausted">
          <div className="dshq-quota-exhausted-title">{t.quotaExceeded} <DetailHint>{t.quotaExceededHint}</DetailHint></div>
          {snapshot.upgradeUrl !== null && (
            <a className="dsha-btn" href={snapshot.upgradeUrl} target="_blank" rel="noreferrer noopener">{t.quotaUpgradeLink}</a>
          )}
        </div>
      )}
      {snapshot.buckets.length === 0 ? (
        <div className="dsha-empty">{t.quotaEmpty}</div>
      ) : (
        <div className="dshq-quota-list">
          {snapshot.buckets.map((bucket, index) => {
            const label = quotaBucketText(bucket.kind, t)
            const usedRatio = bucketUsedRatio(bucket)
            const remainingRatio = usedRatio === null ? null : remainingPercentFromUsed(usedRatio * 100) / 100
            return (
              <div className="dshq-quota-row" data-level={quotaLevel(usedRatio, snapshot.quotaExceeded)} key={bucket.kind + ':' + index}>
                {remainingRatio !== null && (
                  <span
                    className="dshq-quota-meter"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(remainingRatio * 100)}
                    aria-label={label + ': ' + t.quotaRemaining + ' ' + percentText(remainingRatio)}
                  >
                    <svg className="dshq-quota-ring" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                      <circle className="dshq-quota-ring-track" cx="10" cy="10" r="8" />
                      {remainingRatio > 0 && (
                        <circle
                          className="dshq-quota-ring-fill"
                          cx="10" cy="10" r="8"
                          transform="rotate(-90 10 10)"
                          strokeDasharray={`${QODER_QUOTA_RING_CIRCUMFERENCE * remainingRatio} ${QODER_QUOTA_RING_CIRCUMFERENCE}`}
                        />
                      )}
                    </svg>
                    <span className="dshq-quota-percent">{percentText(remainingRatio)}</span>
                  </span>
                )}
                <span className="dshq-quota-name">{label}</span>
                <span className="dshq-quota-value">{bucketAmountText(bucket, t)}</span>
                {bucket.expiresAt !== undefined && bucket.expiresAt !== null && (
                  <span className="dshq-quota-meta">
                    {t.quotaBucketExpiresAt.replace('{time}', formatDate(bucket.expiresAt))}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 档位 → 字典键。六个取值一一对应，没有兜底串。 */
const EFFORT_LABEL_KEYS: Record<QoderReasoningEffort, QoderLocaleKey> = {
  minimal: 'effortMinimal',
  low: 'effortLow',
  medium: 'effortMedium',
  high: 'effortHigh',
  xhigh: 'effortXHigh',
  max: 'effortMax',
}

/**
 * 一行模型的能力摘要：`1M · text+image · 档位 low/high/max · 输出 131k`。
 *
 * 全部取自契约字段（窗口、`supportsImages`、`reasoningEfforts`、
 * `defaultMaxTokens`），客户端不按模型名推断任何一项。与 OpenDesign 卡同一写法：
 * 数据一行，说明进提示。
 */
export function qoderModelRowHint(model: QoderModelOption, t: typeof zh = zh): string {
  const capacity = formatTokenCount(model.contextWindow)
  const input = 'text+image'
  const efforts = model.reasoningEfforts.length === 0
    ? t.modelRowNoEfforts
    : t.modelRowEfforts.replace('{list}', model.reasoningEfforts.map(formatEffortName).join('/'))
  const outputKey = model.maxTokensSource === 'default' ? t.modelRowOutputDefault : t.modelRowOutput
  const output = outputKey.replace('{cap}', formatTokenCount(model.defaultMaxTokens))
  return `${capacity} · ${input} · ${efforts} · ${output}`
}

/**
 * 行尾倍率：目录 `price_factor` 是消耗倍率，`0` 表示免费。
 *
 * 上游没声明时返回 undefined，让组件整格不渲染——不能补一个 1×：那会把「不知道」
 * 说成「跟别的模型一样贵」。
 */
export function qoderModelMultiplier(model: QoderModelOption, t: typeof zh = zh): string | undefined {
  const factor = model.priceFactor
  if (factor === undefined) return undefined
  if (factor === 0) return t.modelRowFree
  // 上游给的是有限小数（0.1 / 0.16 / 0.5）；抹掉二进制浮点可能带出的尾差。
  return String(Math.round(factor * 10_000) / 10_000) + '×'
}

const QODER_OFFPEAK_START_MS = 22 * 60 * 60 * 1000
const QODER_OFFPEAK_END_MS = 8 * 60 * 60 * 1000
const QODER_UTC8_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** 倒计时格式固定为 `HH:MM:SS`，与官方客户端的 "07:18:17" 一致。 */
function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}

export interface QoderPromotionState {
  /** 当前是否已经进入错峰时段。 */
  live: boolean
  /** 未进入时段时到 22:00 的倒计时；已进入时为 `00:00:00`。 */
  countdown: string
}

/**
 * Qoder 的错峰折扣是全局时段：**22:00–08:00（UTC+8）**。
 *
 * 与模型目录里的 `price_factor` 分开计算：目录给当前倍率，时段回答「什么时候便宜」。
 * 时段是上游公开的活动规则，所以按 UTC+8 的钟点判断，不跟随本机时区。
 */
export function qoderPromotionState(now: number): QoderPromotionState {
  const utc8Ms = now + QODER_UTC8_OFFSET_MS
  const msOfDay = ((utc8Ms % DAY_MS) + DAY_MS) % DAY_MS
  const live = msOfDay >= QODER_OFFPEAK_START_MS || msOfDay < QODER_OFFPEAK_END_MS
  return {
    live,
    countdown: live ? '00:00:00' : formatCountdown(QODER_OFFPEAK_START_MS - msOfDay),
  }
}

/** 错峰横幅：每秒自更新，文案与时段说明都走当前 locale。 */
export function QoderPromotionBanner({ t, now }: { t: typeof zh; now?: number }): React.JSX.Element {
  const [clock, setClock] = React.useState(() => now ?? Date.now())
  React.useEffect(() => {
    if (now !== undefined) return undefined
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [now])
  const state = qoderPromotionState(now ?? clock)
  const text = state.live
    ? t.promotionLive
    : t.promotionUpcoming.replace('{countdown}', state.countdown)
  return (
    <div className="dshq-promotion" data-live={state.live} title={t.promotionWindow}>
      <span>{text}</span>
      <span className="dshq-promotion-window">{t.promotionWindowShort}</span>
    </div>
  )
}

export function QoderSection({ onModelChange }: QoderSectionProps = {}): React.JSX.Element {
  const { state, derived, actions } = useQoderSection({ onModelChange })
  const {
    status, loading, busy, error, connection, adoptResult, region,
    contextDrafts, savingModel, maxTokensDrafts, savingMaxTokens, maxTokensError,
  } = state
  const {
    accounts, models, contextModels, overrideCount, login, authenticated, poolLabels,
    cache, cacheHitRatio: hitRatio, maxTokensOverrideCount,
  } = derived
  const {
    setRegion, login: startLogin,
    clearAdoptResult, accountAction, setStrategy, toggleModel, setAllModels, saveContextWindow,
    resetContextWindow, resetAllContextWindows, updateContextDraft, setDefaultReasoningEffort,
    refreshCatalog, testConnection, setCheckinEnabled, setCheckinAutoClaim,
    setSotaModelsRequireCredits, updateMaxTokensDraft, saveMaxTokens, resetMaxTokens, resetAllMaxTokens,
  } = actions

  const t = useLineDict(NS_QODER, zh)
  // 只有实时目录带来价格时才谈错峰：随包兜底表没有价格，不能凭时段暗示折扣。
  const hasPricing = models.some((model) => model.priceFactor !== undefined)

  if (loading) {
    return (
      <div className="dsha-page">
        <div className="dsha-empty">{t.loading}</div>
      </div>
    )
  }

  return (
    <div className="dsha-page">

      <section className="dsha-group" data-hub-detail-category="accounts">
        <div className="dsha-grouphead">
          <h3>{t.title}</h3><DetailHint>{t.pageDesc}</DetailHint>
        </div>
        {/* 线路总开关不在本页：它挂在 hub 卡片上。这里只保留下一次登录落在哪一区——
            它是本页所有登录入口共同的那一个参数。 */}
        <div className="dsha-pref-row">
          <div>
            <strong>{t.region}</strong>
            <DetailHint>{detailText(t.regionHint, t.regionHintExtra)}</DetailHint>
          </div>
          <select
            className="dsha-select"
            aria-label={t.region}
            value={region}
            disabled={busy !== null}
            onChange={(event) => {
              if (isQoderRegion(event.currentTarget.value)) setRegion(event.currentTarget.value)
            }}
          >
            {QODER_REGIONS.map((value) => (
              <option key={value} value={value}>{regionText(value, t)}</option>
            ))}
          </select>
        </div>
      </section>

      {error !== null && (
        <div className="dsha-error" role="alert">
          <div>{error}</div>
        </div>
      )}

      <AccountPoolSection
        accounts={accounts}
        activeAccountId={status?.activeAccountId}
        rotationStrategy={status?.rotationStrategy ?? 'sequential'}
        labels={poolLabels}
        busy={busy}
        showQuota
        renderQuota={(account) => <QoderAccountQuota snapshot={account.quotaSnapshot} t={t} />}
        onLogin={() => void startLogin(region)}
        onSetPrimary={(accountId) => void accountAction('set-primary', accountId)}
        onDelete={(accountId) => void accountAction('delete', accountId)}
        onClearCooldown={(accountId) => void accountAction('clear-cooldown', accountId)}
        onRelogin={(accountId) => void accountAction('relogin', accountId)}
        onSetStrategy={(strategy) => void setStrategy(strategy)}
        renderLoginActions={() => (
          // 标题行只保留「添加账号」这一个按钮：浏览器登录是唯一的登录入口。
          // PAT 粘贴不收进标题行——它是兜底，不是与浏览器登录并列的第二选择。
          <div className="dsha-account-add-actions">
            <button
              className="dsha-btn dsha-btn-primary"
              disabled={busy !== null}
              aria-label={t.addAccount + '（' + regionText(region, t) + '）'}
              onClick={() => void startLogin(region)}
            >
              {busy === 'login:' + region ? t.authorizing : t.addAccount}
            </button>
          </div>
        )}
        renderIdentity={(account) => (
          <span className="dsha-badge">{account.region === 'global' ? t.regionBadgeGlobal : t.regionBadgeCn}</span>
        )}
        omitDetails={['email']}
      >
        {/* 登录流程状态是**临时内容**：idle 时这一段整个不渲染，页面只剩
            「标题行 + 账号列表」。pending / complete / error 才出现一次。 */}
        {login !== null && (login.status === 'pending' || login.status === 'error') && (
          <div className="dshq-flow">
            {login.status === 'pending' && (
              <p className="dsha-muted">{t.loginPending}</p>
            )}

            {login.status === 'error' && (
              <div className="dsha-error">
                <div>{login.error !== undefined && login.error !== '' ? t.loginError + ' ' + login.error : t.loginError}</div>
                <div>{login.retryable === true ? t.loginRetryable : t.loginNotRetryable}</div>
              </div>
            )}

          </div>
        )}

        {/* 导入结果落在账号区里、按钮的正下方。 */}
        {adoptResult !== null && (
          <div className="dsha-row">
            <span className="dsha-value">
              {adoptResult.adopted
                ? t.adoptAdopted.replace('{region}', regionText(adoptResult.region ?? region, t))
                : (adoptResult.reason === undefined
                  ? t.adoptNoAttempt
                  : adoptReasonText(adoptResult.reason, t) + ' ' + t.adoptFallback)}
            </span>
            <button className="dsha-btn" disabled={busy !== null} onClick={clearAdoptResult}>{t.dismiss}</button>
          </div>
        )}

      </AccountPoolSection>

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.connection}</h3>{!(status?.serving === false && status.conflict) && <DetailHint>{t.routeOwned}</DetailHint>}
          <button className="dsha-btn" disabled={busy !== null || !authenticated} onClick={() => void testConnection()}>
            {busy === 'connection' ? t.testingConnection : t.testConnection}
          </button>
        </div>
        {status?.serving === false && status.conflict && <p className="dsha-notice" role="alert">{t.routeConflict.replace('{detail}', status.conflict)}</p>}
        {connection !== null && (
          <p className={connection.connected ? 'dsha-muted' : 'dsha-notice'}>
            {connection.connected
              ? [
                t.testSuccess,
                t.testLatency.replace('{ms}', String(connection.latencyMs)),
                connection.account?.alias ?? connection.account?.accountName ?? null,
                connection.model ? formatModelDisplayName(connection.model) : null,
              ].filter((part): part is string => part !== null && part !== '').join(' · ')
              : t.testFailedDetail.replace('{detail}', connection.error ?? '—')}
          </p>
        )}
      </section>

      {/* 缓存：只画 token 维度，缺数据一律画占位；整页没有金额（订阅单价未公开）。 */}
      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.cacheSection}</h3><DetailHint>{detailText(t.cacheStatScope, t.cacheDesc)}</DetailHint>
        </div>
        {cache === null ? (
          <div className="dsha-empty">{t.cacheEmpty}</div>
        ) : (
          <div className="dsha-quota-card">
            <div className="dsha-meter-wrap">
              <div className="dsha-meter-label">
                <span>{t.cacheHitRatio}</span>
                {/* 分母为 0 时是占位符而不是 0%：0% 说的是「一个都没命中」，而事实是
                    「还没有样本」。 */}
                <strong>{hitRatio === null ? t.cacheHitRatioUnavailable : percentText(hitRatio)}</strong>
              </div>
              {hitRatio !== null && (
                <div className={'dsha-meter ' + (hitRatio >= 0.9 ? 'dsha-meter-green' : 'dsha-meter-cyan')}>
                  <span style={{ width: Math.round(hitRatio * 100) + '%' }} />
                </div>
              )}
              <div className="dsha-meter-meta">
                <span>{t.cacheReadTokens}: {tokenText(cache.cacheReadTokens)}</span>
                <span>{t.cacheMissedTokens}: {tokenText(cache.missedInputTokens)}</span>
                {cache.cacheWriteTokens > 0 && <span>{t.cacheWriteTokens}: {tokenText(cache.cacheWriteTokens)}</span>}
                {cache.requests !== null && <span>{t.cacheRequests}: {tokenText(cache.requests)}</span>}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="dsha-group" data-hub-detail-category="models">
        <div className="dsha-grouphead">
          <h3>{t.modelsSection}</h3><DetailHint className="dsha-models-hint">{detailText(t.modelsHint, t.enabledModelIdsSemantics, t.modelsHintExtra)}</DetailHint>
          <button className="dsha-btn" disabled={busy !== null} onClick={() => void refreshCatalog()}>
            {busy === 'catalog' ? t.refreshingCatalog : t.refreshCatalog}
          </button>
        </div>
        <QoderSwitchRow
          title={t.sotaModelsRequireCredits}
          hint={t.sotaModelsRequireCreditsHint}
          checked={status?.sotaModelsRequireCredits === true}
          disabled={busy !== null}
          onChange={(checked) => { void setSotaModelsRequireCredits(checked) }}
        />
        {hasPricing ? <QoderPromotionBanner t={t} /> : null}
        {models.length === 0 ? (
          <div className="dsha-empty">{t.modelsUnavailable}</div>
        ) : (
          <>
            <ModelChecklist
              items={models.map((model: QoderModelOption) => {
                const multiplier = qoderModelMultiplier(model, t)
                return {
                  id: model.id,
                  name: model.name,
                  // 逐模型的一行能力：窗口 · 输入模态 · 档位 · 输出预算。曾经不画
                  // （「模型行下面不需要介绍文字」指的是 host 那段散文式 hint），
                  // 但一行数据与一段介绍不是同一件事——用户要在勾选时就知道这个
                  // 模型能收多大的上下文、收不收图、有几档思考。
                  hint: qoderModelRowHint(model, t),
                  // 倍率是选择成本，和能收多大上下文一样属于「勾选前就该知道」的事实。
                  ...(multiplier === undefined ? {} : { meta: multiplier }),
                  enabled: model.enabled,
                }
              })}
              busy={busy !== null}
              onToggle={toggleModel}
              onToggleAll={setAllModels}
              labels={{
                selectAll: t.selectAll,
                clearAll: t.unselectAll,
                countTemplate: t.modelChecklistCount,
                list: t.modelsSection,
              }}
            />
          </>
        )}
      </section>

      <section className="dsha-group">
        <div className="dsha-grouphead">
          <h3>{t.defaultEffort}</h3>
        </div>
        <div className="dsha-pref-row">
          <div>
            <strong>{t.defaultEffort}</strong>
            <DetailHint>{detailText(t.defaultEffortHint, t.defaultEffortHintExtra)}</DetailHint>
          </div>
          <select
            className="dsha-select"
            aria-label={t.defaultEffort}
            value={status?.defaultReasoningEffort ?? ''}
            disabled={busy !== null}
            onChange={(event) => {
              const value = event.currentTarget.value
              void setDefaultReasoningEffort(isQoderReasoningEffort(value) ? value : null)
            }}
          >
            <option value="">{t.defaultEffortModel}</option>
            {Object.entries(EFFORT_LABEL_KEYS).map(([effort, key]) => (
              <option key={effort} value={effort}>{formatEffortName(t[key as QoderLocaleKey])}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="dsha-group dsha-context-group" data-hub-detail-category="models">

        <ContextWindowEditor title={t.contextWindowSection} hint={detailText(t.contextWindowHint, t.contextWindowHintExtra)}
          rows={contextModels.map((model: QoderModelOption) => ({
            id: model.id,
            name: model.name, defaultContextWindow: model.defaultContextWindow, contextWindow: status?.contextWindowOverrides[model.id] ?? model.defaultContextWindow,
            draft: contextDrafts[model.id] ?? '',
            meta: model.defaultContextWindow < model.contextWindow ? formatCapacity(model.contextWindow) : undefined,
            inputLabel: model.name + ' ' + t.contextWindowSection,
            hasOverride: status?.contextWindowOverrides[model.id] !== undefined,
            saving: savingModel === model.id,
          }))}
          labels={{
            tokens: t.tokens,
            save: t.save,
            saving: t.saving,
            reset: t.contextWindowReset,
            resetAll: t.contextWindowResetAll,
            empty: t.contextWindowNoneEnabled,
          }}
          busy={busy !== null}
          overrideCount={overrideCount}
          metaClassName="dshq-model-meta"
          onDraftChange={updateContextDraft}
          onCommit={(id) => saveContextWindow(id)}
          onReset={(id) => void resetContextWindow(id)}
          onResetAll={() => void resetAllContextWindows()}
        />
      </section>

      <section className="dsha-group dsha-context-group" data-hub-detail-category="models">
        {maxTokensError !== null && <div className="dsha-error" role="alert">{maxTokensError}</div>}
        <ContextWindowEditor
          title={t.maxTokensSection}
          hint={t.maxTokensHint}
          rows={contextModels.map((model: QoderModelOption) => ({
            id: model.id,
            name: model.name,
            draft: maxTokensDrafts[model.id] ?? formatCapacity(model.defaultMaxTokens),
            contextWindow: model.defaultMaxTokens,
            defaultContextWindow: model.baseMaxTokens ?? model.defaultMaxTokens,
            inputLabel: model.name + ' ' + t.maxTokensSection,
            hasOverride: status?.maxTokensOverrides?.[model.id] !== undefined,
            saving: savingMaxTokens,
          }))}
          labels={{
            fieldLabel: t.maxTokensSection,
            helpLabel: t.maxTokensHelp,
            tokens: t.tokens,
            save: t.save,
            saving: t.saving,
            reset: t.contextWindowReset,
            resetAll: t.contextWindowResetAll,
            empty: t.contextWindowNoneEnabled,
          }}
          busy={busy !== null}
          overrideCount={maxTokensOverrideCount}
          metaClassName="dshq-model-meta"
          onDraftChange={updateMaxTokensDraft}
          onCommit={(id) => saveMaxTokens([id])}
          onCommitAll={saveMaxTokens}
          onReset={(id) => void resetMaxTokens(id)}
          onResetAll={() => void resetAllMaxTokens()}
        />
      </section>

      <QoderCheckin
        enabled={status?.checkinEnabled === true}
        onToggle={(next) => { void setCheckinEnabled(next) }}
        autoClaim={status?.checkinAutoClaim === true}
        onAutoClaimToggle={(next) => { void setCheckinAutoClaim(next) }}
        t={t}
      />
      <LineProxySection line="qoder" />

    </div>
  )
}
