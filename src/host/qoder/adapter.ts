/**
 * Qoder（订阅）线路的 DSH 适配器。
 *
 * 形状与 Step Code / GLM 同构（\`extends LlmAdapter\`：listModels / resolveModel /
 * prepareCall / stream / catalog / credentialFor），但它**不碰任何协议细节**：
 *
 * - 请求体、流解析、用量与错误分类全部来自 \`./mapper.ts\`；
 * - COSY 签名与 body 编码全部来自 \`./cosy.ts\`；
 * - URL 与目录缓存全部来自 \`./client.ts\`；
 * - 目录的归一化全部来自 \`./model-catalog.ts\`。
 *
 * 也就是说本文件只回答三件事：**这一行请求用哪个目录行**、**用哪把凭据**、
 * **失败之后换不换账号**。任何一份签名、编码或 JSON 解析在这里出现第二遍，
 * 就等于给线路造了第二条会漂移的真相。
 *
 * 三处刻意如此：
 *
 * 1. **请求凭据只从 \`credentialFor()\` 取，目录元数据只从 \`metadataCredential()\` 取。**
 *    前者有号池时轮转（核心自己处理刷新），后者刻意走非轮转读取：DSH 会为每个模型
 *    调用一次元数据解析，元数据读取更新轮转状态就会把一次目录构建放大成多次加密落盘。
 *    没有池时两者都读单凭据存储（无头 host 与测试的形态）。
 * 2. **请求路径不联网。** 目录只读 \`client.ts\` 的进程内缓存，随包目录兜底；
 *    实时目录是 \`/catalog/refresh\` 与登录/adopt 的产物。
 * 3. **缓存用量在本进程累计。** 累计器住在本文件（流的末端是唯一知道用量帧的地方），
 *    \`/status\` 由 \`readQoderCacheStats()\` 读它；路由不另算第二套口径。
 */

import {
  LlmAdapter,
  ReasoningEffortId,
  resolveRetryPolicy,
  type GenerateOptions,
  type LlmModelInfo,
  type LlmProviderInfo,
  type LlmResolvedModelInfo,
  type PreparedAdapterCall,
  type ResolvedRetryPolicy,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { localizedProviderName, t } from '../common/i18n/index.ts'
import { toRegionalModelInfo } from '../common/regional-adapter.ts'
import { toReasoningEffort } from '../common/reasoning-efforts.ts'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import {
  STREAM_IDLE_TIMEOUT_CODE,
  STREAM_IDLE_TIMEOUT_MS,
  wrapStreamWithWatchdog,
  type StreamActivity,
} from '../common/idle-watchdog.ts'
import {
  LlmError,
  normalizeGenerateOptions,
  type GenerateOptions as NormalizedGenerateOptions,
} from '../common/llm-compat.ts'
import { SessionEffortMemory } from '../common/session-effort-memory.ts'
import { outputReservation } from '../common/output-reservation.ts'
import { openAiGptContextWindow } from '../common/openai-gpt-defaults.ts'
import { requestImageTargetOrOriginal, type AttachmentImageReader } from '../common/request-images.ts'
import { retryAfterMs } from '../wire-auth.ts'
import {
  clearCachedQoderModelCatalog,
  getCachedQoderModelCatalog,
  getQoderCosyVersion,
  loadQoderQuota,
  qoderCatalogIsLive,
  qoderChatUrl,
  qoderCosyIdentityOf,
  type QoderUpstreamCredential,
} from './client.ts'
import { buildQoderCosyHeaders, encodeQoderGenerationBody } from './cosy.ts'
import { disableQoderCompression, isQoderCompressionRejection, qoderWireBody } from './request-compression.ts'
import { QoderBusinessLifecycle } from './business-lifecycle.ts'
import { isQoderSotaModel, isQoderSotaModelEntry, qoderSotaRemaining } from './sota.ts'
import {
  bundledQoderCatalog,
  catalogSize,
  convergeQoderEnabledModelIds,
  defaultContextWindowFor,
  resolveQoderModel,
  type QoderModelEntry,
} from './model-catalog.ts'
import { loadQoderOutputBudget, resolveQoderOutputBudgetDetail, type QoderOutputBudget } from './output-budget.ts'
import {
  assertQoderStreamComplete,
  buildQoderChatRequest,
  classifyQoderFailure,
  closeQoderStream,
  createQoderReplayDiagnostics,
  createQoderStreamState,
  type QoderReplayDiagnostics,
  type QoderStreamState,
  isQoderPaidConfirmFailure,
  isQoderQueueFailure,
  qoderQueueExhaustedError,
  qoderQueueHintOf,
  type QoderQueueHint,
  offloadOldestQoderRequestImages,
  processQoderStreamLine,
  qoderBusinessName,
  qoderRequestOptionsFor,
  qoderRequestSetId,
  qoderSessionId,
  resolveRequestImages,
} from './mapper.ts'
import {
  addQoderUsage,
  canContinueQoderOutput,
  createQoderUsageTotals,
  offsetQoderStreamChunk,
  qoderContinuationOptions,
  qoderFinishWithReplay,
  qoderUsageChunk,
} from './continuation.ts'
import { clearQoderQueuePosition, recordQoderQueuePosition, recordQoderQueueWait } from './queue-state.ts'
import { parseQoderQueueComment, QoderQueueLease, type QoderQueueStatus } from './queue-lifecycle.ts'
import {
  QoderCredentialStore,
  QoderModelSettingsStore,
  type QoderCredentials,
  type QoderModelSettings,
  type QoderPreferenceStore,
} from './token-store.ts'
import type { QoderAccountPool } from './account-pool.ts'
import { qoderAffinityHint, rememberQoderAffinity } from './account-affinity.ts'
import { readQoderCacheObservations, recordQoderCacheObservation } from './cache-diagnostics.ts'
import { PROVIDER_ID, PROVIDER_NAME } from './types.ts'
import type { QoderCacheStatsDto, QoderRegion } from '../../shared/qoder-contracts.ts'

/**
 * 这条路由的瞬时故障重试策略，与兄弟线路逐字一致。
 *
 * 刻意不在集合里：AUTH（被拒的 token 每次都一样，而它只能重新授权）、
 * PROVIDER_ERROR（400 或套餐拒绝）、ABORTED（调用方自己取消）。
 */
export const QODER_RETRY_POLICY_CONFIG: {
  mode: 'normal'
  maxRetries: number
  retryableCodes: string[]
  backoff: { initialDelayMs: number; maxDelayMs: number; jitterRatio: number }
} = {
  mode: 'normal',
  maxRetries: 3,
  retryableCodes: ['RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'INVALID_TOOL_ARGUMENTS'],
  backoff: { initialDelayMs: 1_500, maxDelayMs: 15_000, jitterRatio: 0.2 },
}

const RETRY_POLICY = resolveRetryPolicy(
  QODER_RETRY_POLICY_CONFIG,
  'dsh-multi-provider.qoder.retry',
)

/** 上游没有给 Retry-After 时，一次 429 按 5 分钟冷却。 */
export const QODER_POOL_COOLDOWN_MS = 5 * 60 * 1000

/**
 * 这个部署能调的模型：**进程内缓存优先、随包目录兜底，请求路径上绝不联网**。
 *
 * 实时目录由 \`/catalog/refresh\`、登录/adopt，以及 \`GET /status\` **应答背后**
 * 的那次自动刷新产生（见 routes.ts）；本函数自己一次请求都不发——
 * 让每一次模型解析都去打上游只会把设置页变成一条压测。
 */
export function cachedQoderModelCatalog(region: QoderRegion): readonly QoderModelEntry[] {
  const runtime = getCachedQoderModelCatalog(region)
  return runtime.length > 0 ? runtime : bundledQoderCatalog(region)
}

/**
 * 一行的白名单该按哪一套规则收敛；**口径只有这一处**。
 *
 * 适配器的过滤（listModels）与状态面的勾选标记（getQoderStatus）都从这里读，
 * 免得两边各写一份「兜底阶段要不要按白名单筛」而慢慢漂开。
 *
 * - 实时目录：按白名单收敛 + 过滤（上游下线一个模型后，那份残留 id 不该再占名额，
 *   也不该让「已选 N / M」的分子大于目录条目数）；
 * - 兜底表：**不按白名单筛**，全部返回（它是能力占位，且与白名单不是同一套 id
 *   词汇表——见 client.ts 的 qoderCatalogIsLive）；
 * - `[]`（用户明确全关）与 `null`（不过滤）在两种阶段下的含义都不变：全关就是全关。
 *
 * @param stored 用户存下来的选择（三态）。
 * @param live   当前拿到的是实时目录（true）还是随包兜底表（false）。
 * @param catalog 当前这一份目录（兜底阶段它只用来决定「有没有条目可给」）。
 * @returns 收敛后的白名单；`null` = 不过滤。
 */
export function convergeQoderSelection(
  stored: readonly string[] | null,
  live: boolean,
  catalog: readonly QoderModelEntry[],
): string[] | null {
  if (live) return convergeQoderEnabledModelIds(stored, catalog.map((entry) => entry.id))
  // 兜底表阶段只有 `[]` 还能表达出确定的意思（全关），其余一律当成「不过滤」：
  //
  // - `null`（没挑过）本来就是不过滤，原样返回 null；
  // - 非空白名单**不能**拿去筛兜底表，也不能原样交回给调用方去筛——两种写法结果一样，
  //   都是「按一套错词汇过滤」，于是本函数的下游（listModels）返回 0 个模型，
  //   DSH 把整个 provider 分组过滤掉。所以这里直接返回 null：占位期间全部可用。
  return stored === null || stored.length > 0 ? null : []
}

/**
 * 设置卡片渲染的模型总数（hub 概览用；取两区随包表的较大者）。
 *
 * ⚠ 它**不带区域**，所以只适合当「这条线路大概有几个模型」的量级读数。
 * 需要与勾选收敛对齐时用 {@link cachedQoderModelCatalog}（按区取，分子分母同源）。
 */
export function qoderCatalogSize(): number {
  return catalogSize(getCachedQoderModelCatalog().length > 0
    ? getCachedQoderModelCatalog()
    : bundledQoderCatalog('global'))
}

// ---------------------------------------------------------------------------
// 进程内缓存用量累计
// ---------------------------------------------------------------------------

interface QoderCacheTotals {
  /** 本轮聚合的 prompt token（未命中 + 缓存读入 + 写侧）。 */
  promptTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  requests: number
}

/**
 * 本进程累计的缓存用量。
 *
 * 写成模块级而不是适配器实例级，是因为契约里的 \`QoderStatusDto.cacheStats\` 说的是
 * 「本进程累计」（同 step-code 的同名累计器的理由）。
 */
let cacheTotals: QoderCacheTotals = {
  promptTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  requests: 0,
}

/** 记下一次请求的用量（流读到终止帧之后调用）。 */
export function rememberQoderCacheUsage(usage: {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}): void {
  cacheTotals = {
    promptTokens: cacheTotals.promptTokens + usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
    cacheReadTokens: cacheTotals.cacheReadTokens + usage.cacheReadTokens,
    cacheWriteTokens: cacheTotals.cacheWriteTokens + usage.cacheWriteTokens,
    requests: cacheTotals.requests + 1,
  }
}

/**
 * 本进程累计的「被跳过的推理回放」。
 *
 * 它不是一个错误计数：跨模型回放本来就不该发生，跳过是正确行为。要能观测是因为
 * 「提升没有把功能改没了」与「判定过严把同模型的思考也拦掉了」在日志里长得一样，
 * 只有这个数字能把两者分开。
 */
let replayTotals: QoderReplayDiagnostics = { skippedForeignReasoning: 0, skippedUnmarkedReasoning: 0, skippedEmptyReasoning: 0 }

/** 记下一次请求构建时跳过的推理回放（每次请求调用一次）。 */
export function rememberQoderReplayDiagnostics(diagnostics: QoderReplayDiagnostics): void {
  replayTotals = {
    skippedForeignReasoning: replayTotals.skippedForeignReasoning + diagnostics.skippedForeignReasoning,
    skippedUnmarkedReasoning: replayTotals.skippedUnmarkedReasoning + diagnostics.skippedUnmarkedReasoning,
    skippedEmptyReasoning: replayTotals.skippedEmptyReasoning + diagnostics.skippedEmptyReasoning,
  }
}

/**
 * 卡片要的那份切片；**尚无样本时返回 undefined**。
 *
 * 「还没有样本」与「样本全都没命中」必须能被区分：契约里 \`cacheStats\` 是可选的，
 * 客户端把缺失渲染成占位符、把 0 渲染成真实的 0%，所以这里绝不下发一个全 0 的对象。
 */
export function readQoderCacheStats(): QoderCacheStatsDto | undefined {
  if (cacheTotals.requests === 0) return undefined
  return {
    cacheReadTokens: cacheTotals.cacheReadTokens,
    missedInputTokens: Math.max(0, cacheTotals.promptTokens - cacheTotals.cacheReadTokens - cacheTotals.cacheWriteTokens),
    cacheWriteTokens: cacheTotals.cacheWriteTokens,
    requests: cacheTotals.requests,
    replay: { ...replayTotals },
    recent: readQoderCacheObservations(),
  }
}

// ---------------------------------------------------------------------------
// 适配器
// ---------------------------------------------------------------------------

/** 一行请求要用的凭据：发请求只需要 client.ts 认得的那份切片。 */
export interface QoderPickedCredential {
  /** 号池里的账号 id；无池（单凭据路径）时为 null。 */
  accountId: string | null
  credentials: QoderUpstreamCredential
}

/**
 * 排队等待的上限。
 *
 * 上游建议 30 秒，而本线路交给 harness 的三次重试（1.5s/3s/6s，合计约 10 秒）在远早于
 * 建议时间就打完了，用户因此看到一条「终态失败」——真机上同一账号用官方 CLI 立刻能跑通。
 * 所以等待必须由本线路自己做过，且必须有界。
 *
 * 与空闲看门狗的关系：看门狗（STREAM_IDLE_TIMEOUT_MS，120 秒）量的是**上游沉默**；
 * 单次等待上限 90 秒仍落在它之内，因此不需要放宽它。等待期间会 pulse 一次 activity
 * （排队等待是上游仍在应答的真实活动，不是静默），但等待本身仍受预算与取消约束。
 */
export const QODER_QUEUE_WAIT_CAP_MS = 90_000
/**
 * 一个回合内因排队累计等待的上限。
 *
 * 90 秒的由来：上游真机给的是 \`retryAfterSeconds: 30\`，而 \`QODER_QUEUE_WAITS_MAX\` 是 3 次——
 * 180 秒对应上游高峰期实测的建议值连等三次；建议值是 30 秒时仍然被
 * 次数上限压在 90 秒内。超过预算后由用户决定要不要重试，而不是让一个回合无限挂在那里。
 */
export const QODER_QUEUE_WAIT_TOTAL_CAP_MS = 180_000
/**
 * \`serviceAvailable=false\` + \`queueCount=0\` 的服务级排队总预算。
 *
 * 这组字段说明当前模型没有分到容量，换模型只会制造更多排队条目；参考实现
 * （qoder2api / Liki4）都是同账号继续等。预算与普通排队对齐，两者都能用环境变量
 * 调到 30 秒–10 分钟。
 */
export const QODER_OUTAGE_WAIT_TOTAL_CAP_MS = 180_000
/**
 * SOTA 保护在请求路径上等额度确认的上限。
 *
 * 超时按「没有可证明的积分」处理：宁可让用户看到一句明确的失败，也不要用普通 Credits
 * 悄悄替 SOTA 模型付账。
 */
const QODER_SOTA_QUOTA_TIMEOUT_MS = 5_000
/** 服务级排队在默认预算下最多等待次数（180 秒 / 30 秒）。 */
export const QODER_OUTAGE_WAITS_MAX = 6

/** 环境开关：fast = 不等待，立即把排队错误交给宿主；wait = 按预算等待。 */
function qoderQueueMode(): 'fast' | 'wait' {
  return process.env.DSH_QODER_QUEUE_MODE === 'fast' ? 'fast' : 'wait'
}

/** 排队累计等待预算（默认 180 秒；环境变量可调至 30 秒–10 分钟，同时覆盖普通与服务级排队）。 */
function qoderQueueBudgetMs(): number {
  const raw = Number(process.env.DSH_QODER_QUEUE_BUDGET_MS)
  if (!Number.isFinite(raw) || raw <= 0) return QODER_QUEUE_WAIT_TOTAL_CAP_MS
  return Math.min(600_000, Math.max(30_000, Math.floor(raw)))
}

/** 默认预算下普通排队单回合最多等待次数；每次等待同时受剩余累计预算钳制。 */
export const QODER_QUEUE_WAITS_MAX = 3

/**
 * 这一次该等多久；返回 0 表示不再等。
 *
 * 只认上游自己给的秒数：没有建议值就不发明等待（宁可沿用既有轮询/失败路径）。
 */
export function qoderQueueWaitMs(
  hint: QoderQueueHint | undefined,
  waitsSoFar: number,
  waitedSoFar: number,
): number {
  // serviceAvailable=false 且队列为空：当前模型没有分到容量，但换模型只会把账号
  // 推进更长的队列。按上游建议持续等同一模型，预算同样由环境变量决定。
  const serviceUnavailable = hint?.serviceAvailable === false && (hint.queueCount ?? 0) === 0
  const totalCap = qoderQueueBudgetMs()
  // 通过环境变量放宽总预算时同步放宽次数上限，否则 30 秒的建议值会在 90 秒处提前停等。
  const maxWaits = serviceUnavailable
    ? Math.max(1, Math.ceil(totalCap / 30_000))
    : totalCap > QODER_QUEUE_WAIT_TOTAL_CAP_MS
      ? Math.max(QODER_QUEUE_WAITS_MAX, Math.ceil(totalCap / 30_000))
      : QODER_QUEUE_WAITS_MAX
  if (waitsSoFar >= maxWaits) return 0
  const seconds = hint?.retryAfterSeconds
  if (seconds === undefined || !(seconds > 0)) return 0
  const remaining = totalCap - waitedSoFar
  if (remaining <= 0) return 0
  return Math.min(seconds * 1000, QODER_QUEUE_WAIT_CAP_MS, remaining)
}

/** 可取消的等待：signal 一响就以 ABORTED 结束，不把用户锁在不可中断的 sleep 里。 */
export function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  const aborted = (): LlmError =>
    new LlmError(t('qo.requestAborted', { provider: PROVIDER_NAME }), 'ABORTED')
  if (signal.aborted) return Promise.reject(aborted())
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(aborted())
    }
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export interface QoderAdapterOptions {
  fetchFn?: typeof fetch
  attachments?: AttachmentImageReader
  /** 多账号号池；缺省走单凭据路径（无头 host 与测试）。 */
  accountPool?: QoderAccountPool
  /** 排队等待的实现；测试注入以免真等 30 秒。缺省为可取消的真实定时器。 */
  queueSleep?: (ms: number, signal: AbortSignal) => Promise<void>
  /** 同一对话优先回到上一轮账号，保护上游前缀缓存；默认开启。 */
  cacheAffinity?: () => boolean
}

/** 与 `buildResolvedRegionalModelInfo` 对齐的生效上下文窗口，供输出上限安全钳位共用。 */
function effectiveQoderContextWindow(
  model: string,
  defaultContextWindow: number,
  contextWindowOverride: unknown,
): number {
  const override = typeof contextWindowOverride === 'number'
    && Number.isFinite(contextWindowOverride)
    && contextWindowOverride > 0
    ? contextWindowOverride
    : openAiGptContextWindow(model) ?? defaultContextWindow
  return override > 0 ? Math.floor(override) : defaultContextWindow
}

function clampQoderOutputTokens(
  entry: QoderModelEntry,
  requestedModel: string,
  settings: QoderModelSettings,
  outputBudget: QoderOutputBudget | undefined,
): number {
  const detail = resolveQoderOutputBudgetDetail({
    modelKey: entry.upstreamKey,
    catalogMaxTokens: entry.catalogMaxTokens,
    budget: outputBudget,
    maxTokensOverride: settings.maxTokensOverrides[entry.id] ?? settings.maxTokensOverrides[requestedModel],
  })
  const effectiveWindow = effectiveQoderContextWindow(
    requestedModel,
    entry.defaultContextWindow,
    settings.contextWindowOverrides[requestedModel] ?? settings.contextWindowOverrides[entry.id],
  )
  return Math.max(1, Math.min(detail.tokens, effectiveWindow))
}

/** 单凭据存储读出的凭据 → 上游面认得的切片。 */
function upstreamCredentialOf(credentials: QoderCredentials): QoderUpstreamCredential {
  return {
    accessToken: credentials.accessToken,
    region: credentials.region,
    uid: credentials.uid,
    email: credentials.email,
    accountName: credentials.accountName,
    organizationId: credentials.organizationId,
    organizationTags: credentials.organizationTags,
    dataPolicyAgreed: credentials.dataPolicyAgreed,
  }
}

/**
 * Qoder（订阅）线路的 LlmAdapter 实现。
 *
 * 请求面只有一个：COSY 签名的 SSE 对话端点（两区同一协议面，区域由凭据决定），
 * 所以本文件里**没有**协议面判定——URL 由 client.ts 从凭据的区域得出。
 */
export class QoderAdapter extends LlmAdapter {
  // 显式声明而不是构造函数参数属性：Node 的类型擦除加载器不接受参数属性。
  private readonly store: QoderCredentialStore
  private readonly modelSettings: QoderModelSettingsStore
  private readonly preferences: QoderPreferenceStore | undefined
  private readonly accountPool: QoderAccountPool | null
  private readonly options: QoderAdapterOptions
  /** 把主回合的 effort 带给压缩/时间线/评审等辅助请求（否则前缀缓存整段失效）。 */
  private readonly effortMemory = new SessionEffortMemory()
  /** 业务回合的开合记账：同一次提问的每一步共用 id 与 begin_at。 */
  private readonly business = new QoderBusinessLifecycle()

  constructor(
    store: QoderCredentialStore = new QoderCredentialStore(),
    modelSettings: QoderModelSettingsStore = new QoderModelSettingsStore(),
    preferences?: QoderPreferenceStore,
    options: QoderAdapterOptions = {},
  ) {
    super()
    this.store = store
    this.modelSettings = modelSettings
    this.preferences = preferences
    this.options = options
    this.accountPool = options.accountPool ?? null
  }

  providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: localizedProviderName(provider, PROVIDER_NAME) }
  }

  providerRetryPolicy(): ResolvedRetryPolicy {
    return RETRY_POLICY
  }

  imageRequestPricing(): undefined {
    return undefined
  }

  imageRequestTarget(_provider: string, _model: string, image: ImageAttachmentRef) {
    return requestImageTargetOrOriginal(image)
  }

  private settings(): Promise<QoderModelSettings> {
    return this.preferences === undefined
      ? this.modelSettings.read()
      : Promise.resolve(this.preferences.status())
  }

  /** 这个部署的目录行（缓存优先，请求路径不联网）。 */
  private catalog(region: QoderRegion): readonly QoderModelEntry[] {
    return cachedQoderModelCatalog(region)
  }

  /**
   * 这一行请求用哪份凭据。
   *
   * 有池时轮转（核心自己做刷新）；没有池时读单凭据存储（无头 host 与测试的形态）。
   */
  private cacheAffinityEnabled(): boolean {
    return this.options.cacheAffinity?.() !== false
  }

  /** 当前目录里这个公开模型 id 只存在于哪些区域；两区都有时返回两个。 */
  private modelRegions(model: string): QoderRegion[] {
    const regions: QoderRegion[] = []
    for (const region of ['global', 'cn'] as const) {
      if (this.catalog(region).some((entry) => entry.id === model)) regions.push(region)
    }
    return regions
  }

  private async credentialFor(
    excludeIds?: ReadonlySet<string>,
    sessionId?: string,
    model?: string,
    settings?: QoderModelSettings,
  ): Promise<QoderPickedCredential> {
    const fetchFn = this.options.fetchFn ?? fetch
    // SOTA 模型走硬过滤：普通 Credits 再充足也不能替它付账。
    if (settings?.sotaModelsRequireCredits === true && model !== undefined && isQoderSotaModel(model)) {
      return this.sotaCredentialFor(excludeIds, sessionId, model)
    }
    if (this.accountPool !== null) {
      const affinity = this.cacheAffinityEnabled() ? qoderAffinityHint(sessionId) : undefined
      // 模型只在一个区域存在时，先把该区域账号排在前面；两区都有或目录没这个 id
      // 时保持原来的亲和/轮转顺序，绝不按猜测硬过滤。
      const modelRegions = model === undefined ? [] : this.modelRegions(model)
      // 单区域模型把区域偏好与选号放进同一次池读取；两区模型或未知 id 走普通亲和。
      const effective = modelRegions.length === 1
        ? await this.accountPool.getEffectiveCredentialForRegions(modelRegions, excludeIds, fetchFn, affinity)
        : await this.accountPool.getEffectiveCredential(excludeIds, fetchFn, affinity)
      rememberQoderAffinity(sessionId, effective.account.id)
      return {
        accountId: effective.account.id,
        credentials: upstreamCredentialOf(effective.credentials),
      }
    }
    const stored = await this.store.read()
    if (stored === null) {
      throw new LlmError(
        '还没有登录 ' + PROVIDER_NAME
        + ' 账号。请在设置页点击登录（全球区）、粘贴 PAT，或在本机 qodercli 登录后使用导入。',
        'MISSING_CREDENTIAL',
      )
    }
    return { accountId: null, credentials: upstreamCredentialOf(stored) }
  }

  /** 当前部署是否至少有一个账号能证明仍有可用 SOTA 积分。 */
  private async hasSotaCredits(region?: QoderRegion): Promise<boolean> {
    const fetchFn = this.options.fetchFn ?? fetch
    if (this.accountPool !== null) {
      return (await this.accountPool.sotaAccountIds({
        fetchFn,
        timeoutMs: QODER_SOTA_QUOTA_TIMEOUT_MS,
        ...(region === undefined ? {} : { regions: [region] }),
      })).length > 0
    }
    const stored = await this.store.read()
    if (stored === null || (region !== undefined && stored.region !== region)) return false
    const read = await loadQoderQuota(upstreamCredentialOf(stored), {
      fetchFn,
      cacheKey: stored.uid ?? stored.accessToken,
      signal: AbortSignal.timeout(QODER_SOTA_QUOTA_TIMEOUT_MS),
    })
    return read.ok && qoderSotaRemaining(read.snapshot) > 0
  }

  /** SOTA 请求在没有合格账号时的失败：明确的额度问题，不是「重新登录」。 */
  private sotaUnavailableError(): LlmError {
    return new LlmError(
      t('qo.sotaUnavailable', { provider: PROVIDER_NAME }),
      'QUOTA',
    )
  }

  /**
   * SOTA 请求的硬过滤选号。
   *
   * 先用池级扫描缩小候选，再对最终选中的账号强制重读一次额度；读失败、已过期或余额不为正
   * 都把它移出本轮，绝不回落到普通 Credits 账号。
   */
  private async sotaCredentialFor(
    excludeIds: ReadonlySet<string> | undefined,
    sessionId: string | undefined,
    model: string,
  ): Promise<QoderPickedCredential> {
    const fetchFn = this.options.fetchFn ?? fetch
    if (this.accountPool === null) {
      const stored = await this.store.read()
      if (stored === null) throw this.sotaUnavailableError()
      const credentials = upstreamCredentialOf(stored)
      const read = await loadQoderQuota(credentials, {
        fetchFn,
        force: true,
        cacheKey: stored.uid ?? stored.accessToken,
        signal: AbortSignal.timeout(QODER_SOTA_QUOTA_TIMEOUT_MS),
      })
      if (!read.ok || qoderSotaRemaining(read.snapshot) <= 0) throw this.sotaUnavailableError()
      return { accountId: null, credentials }
    }

    const rejected = new Set(excludeIds ?? [])
    const modelRegions = this.modelRegions(model)
    for (;;) {
      const data = await this.accountPool.read()
      const allowed = new Set(await this.accountPool.sotaAccountIds({
        fetchFn,
        timeoutMs: QODER_SOTA_QUOTA_TIMEOUT_MS,
        ...(modelRegions.length === 0 ? {} : { regions: modelRegions }),
      }))
      const candidates = data.accounts.filter((account) => allowed.has(account.id)
        && !rejected.has(account.id)
        && (modelRegions.length !== 1 || modelRegions.includes(account.region)))
      if (candidates.length === 0) throw this.sotaUnavailableError()
      const candidateIds = new Set(candidates.map((account) => account.id))
      const blocked = new Set(data.accounts.filter((account) => !candidateIds.has(account.id)).map((account) => account.id))
      const affinity = this.cacheAffinityEnabled() ? qoderAffinityHint(sessionId) : undefined
      const preferred = [...new Set([...(affinity?.preferAccountIds ?? []), ...candidateIds])]
      const effective = await this.accountPool.getEffectiveCredential(
        new Set([...rejected, ...blocked]),
        fetchFn,
        { preferAccountIds: preferred },
      )
      const read = await loadQoderQuota(effective.credentials, {
        fetchFn,
        force: true,
        cacheKey: effective.account.id,
        signal: AbortSignal.timeout(QODER_SOTA_QUOTA_TIMEOUT_MS),
      })
      if (read.ok && qoderSotaRemaining(read.snapshot) > 0) {
        rememberQoderAffinity(sessionId, effective.account.id)
        return { accountId: effective.account.id, credentials: upstreamCredentialOf(effective.credentials) }
      }
      rejected.add(effective.account.id)
    }
  }

  /**
   * 元数据读取用的凭据：只回答区域，不参与轮转记账。
   *
   * \`listModels\` / \`resolveModel\` 会被 DSH 的目录构建对每个模型调用一次。
   * 它们若走 {@link credentialFor}，\`getEffectiveAccount\` 就会为每次调用更新
   * \`lastUsedAt\` 并落盘；Windows 上一次落盘要三次 DPAPI 子进程，目录构建因此
   * 从毫秒级变成秒级。这里改用号池的非轮转读取入口（\`getCredentialAccount\`），
   * 它仍会在凭据临近过期时刷新，但不会改写轮转状态。
   */
  private async metadataCredential(): Promise<QoderUpstreamCredential> {
    if (this.accountPool !== null) {
      const effective = await this.accountPool.getCredentialAccount(this.options.fetchFn ?? fetch)
      return upstreamCredentialOf(effective.credentials)
    }
    const stored = await this.store.read()
    if (stored === null) {
      throw new LlmError(
        '还没有登录 ' + PROVIDER_NAME
        + ' 账号。请在设置页点击登录（全球区）、粘贴 PAT，或在本机 qodercli 登录后使用导入。',
        'MISSING_CREDENTIAL',
      )
    }
    return upstreamCredentialOf(stored)
  }

  async listModels(provider?: string): Promise<readonly LlmModelInfo[]> {
    const prov = provider || PROVIDER_ID
    const settings = await this.settings()
    // 总开关关掉后本线路在选择器里一个模型都不出现（与兄弟线路逐字一致）。
    if (settings.enabled === false) return []
    const credentials = await this.metadataCredential().catch(() => null)
    if (credentials === null) return []
    const region = credentials.region
    let available = this.catalog(region)
    // SOTA 保护开启而当前没有任何账号能证明有 SOTA 积分时，这两个模型**隐藏**而不是
    // 显示出来再报错：选择器里出现一个必然失败的模型比少一个更糟。
    if (settings.sotaModelsRequireCredits === true && !(await this.hasSotaCredits(region))) {
      available = available.filter((model) => !isQoderSotaModelEntry(model))
    }
    // 三态：null / undefined = 不过滤（全选），[] = 用户全关，非空 = 白名单。
    //
    // **收敛只在实时目录上做，兜底表不做白名单过滤。** 理由是两套 id 词汇表不是同一套：
    // 白名单是用户对着**某一版实时目录**勾出来的 id（= 上游 display_name 去空白），而随包
    // 兜底表照录 pi-provider 的静态表，同一批模型在两边叫法不同（`DeepSeek-Flash` 对
    // `DeepSeek-V4-Flash`、`Qwen3.8-Flash` 对 `Qwen3.8-Max`/Plus，证据见
    // client.ts 的 qoderCatalogIsLive）。冷启动时进程里没有实时目录、只有兜底表，拿白名单
    // 去筛它必然收敛成 `[]`，于是本函数返回 0 个模型——DSH 会把整个 provider 分组过滤掉，
    // 模型选择器里连 Qoder 都不剩（这就是「重启后 Qoder 整个消失」）。
    //
    // 兜底表是**能力占位**，不是这个账号此刻真实可用的集合，用一份只对某一版目录有意义的
    // 白名单去筛它没有意义：占位期间让全部模型都能被选中是可接受的，实时目录一到就收敛成
    // 真实集合（那时白名单与目录同源，收敛才有内容）。
    //
    // 唯一的例外是 `[]`：全关是**用户明确的意图**，与词汇表无关，兜底阶段同样生效。
    const selected = convergeQoderSelection(
      settings.enabledModelIds ?? null,
      qoderCatalogIsLive(region),
      available,
    )
    const allow = selected === null ? null : new Set(selected)
    return available
      .filter((model) => allow === null || allow.has(model.id))
      .map((model) => toRegionalModelInfo(prov, model))
  }

  async resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    if (signal?.aborted) throw new LlmError(t('qo.modelResolveAborted', { provider: PROVIDER_NAME }), 'ABORTED')
    const settings = await this.settings()
    const credentials = await this.metadataCredential().catch(() => null)
    const region = credentials?.region ?? 'global'
    // 解析即拒绝：DSH 会在发请求前解析一次模型，这里明确失败比发出去再被拒更省一次往返。
    if (settings.sotaModelsRequireCredits === true
      && isQoderSotaModel(model)
      && !(await this.hasSotaCredits(region))) {
      throw this.sotaUnavailableError()
    }
    const catalog = this.catalog(region)
    const entry = resolveQoderModel(model, catalog, region)
    // 输出预算按账号缓存；配置服务不可用时 loadQoderOutputBudget 自己回默认预算。
    const outputBudget = credentials === null
      ? undefined
      : await loadQoderOutputBudget(credentials, {
        ...(this.options.fetchFn === undefined ? {} : { fetchFn: this.options.fetchFn }),
        ...(signal === undefined ? {} : { signal }),
      })
    const contextWindowOverride = settings.contextWindowOverrides[model] ?? settings.contextWindowOverrides[entry.id]
    const contextWindow = effectiveQoderContextWindow(model, entry.defaultContextWindow, contextWindowOverride)
    const efforts = entry.reasoningEfforts
    // 用户配置的那一档优先；模型不认就交回上游自己的默认（发一个上游拒收的值更糟）。
    const configured = settings.defaultReasoningEffort
    const defaultEffortId = configured !== null && configured !== undefined && efforts.includes(configured)
      ? ReasoningEffortId(configured)
      : undefined
    return {
      provider,
      id: model,
      name: entry.name,
      inputModalities: entry.supportsImages ? ['text', 'image'] : ['text'],
      context: { contextWindow: contextWindow > 0 ? contextWindow : entry.defaultContextWindow },
      toolUpdate: 'in-history',
      ...outputReservation(
        contextWindow > 0 ? contextWindow : entry.defaultContextWindow,
        clampQoderOutputTokens(entry, model, settings, outputBudget),
      ),
      // 空梯子 = 该模型不接受 reasoning_effort，这时**不**声明 reasoning 段。
      ...(efforts.length === 0
        ? {}
        : {
            reasoning: {
              efforts: efforts.map(toReasoningEffort),
              ...(defaultEffortId === undefined ? {} : { defaultEffort: defaultEffortId }),
            },
          }),
    }
  }

  async prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedAdapterCall> {
    return {
      model: await this.resolveModel(provider, model, signal),
      stream: (options: GenerateOptions) => this.stream(options),
    }
  }

  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    // 辅助请求（compaction 等）不自带 effort，先在解析任何默认值之前对齐主回合的档位。
    const followed = this.effortMemory.follow(options)
    yield* wrapStreamWithWatchdog(
      (watchdogSignal, activity) => this.requestStream(followed, watchdogSignal, activity),
      options.signal,
      STREAM_IDLE_TIMEOUT_MS,
      STREAM_IDLE_TIMEOUT_CODE,
      PROVIDER_NAME,
    )
  }

  /**
   * 当前模型在上游排队（RESOURCE_LIMIT / 10605）时，按已启用模型的环序挑下一个候选。
   *
   * 只在实时目录上存在明确多模型时做轮询切换；仅剩兜底表（无实时目录）且没有显式
   * 白名单时不盲切，避免冷启动在未知目录上空转。
   */
  private async nextQueuedFallbackModel(
    currentModel: string,
    triedModels: ReadonlySet<string>,
    region: QoderRegion,
    settings: QoderModelSettings,
  ): Promise<string | undefined> {
    const live = qoderCatalogIsLive(region)
    const available = this.catalog(region)
    // 换模型也不能绕过 SOTA 保护：没有积分时它不算候选。
    const sotaAvailable = settings.sotaModelsRequireCredits !== true || await this.hasSotaCredits(region)
    if (!live && (settings.enabledModelIds === null || settings.enabledModelIds === undefined)) {
      return undefined
    }
    const selected = convergeQoderSelection(settings.enabledModelIds ?? null, live, available)
    const allow = selected === null ? null : new Set(selected)
    const enabled = available
      .filter((model) => (allow === null || allow.has(model.id))
        && (sotaAvailable || !isQoderSotaModelEntry(model)))
      .map((model) => model.id)
    if (enabled.length <= 1) return undefined

    const currentIndex = enabled.findIndex(
      (id) => id === currentModel || id.toLowerCase() === currentModel.toLowerCase(),
    )
    const startIndex = currentIndex >= 0 ? currentIndex : 0
    for (let offset = 1; offset <= enabled.length; offset += 1) {
      const candidate = enabled[(startIndex + offset) % enabled.length]!
      if (!triedModels.has(candidate) && candidate.toLowerCase() !== currentModel.toLowerCase()) {
        return candidate
      }
    }
    return undefined
  }

  /**
   * 一次请求的完整往返：选账号 → 定目录行 → 编码+签名 → 发 → 解析信封流。
   *
   * 账号轮转与模型排队轮询都在首包送出前完成：
   *
   * - 429 / QUOTA / AUTH（不论来自 HTTP 状态码还是 HTTP 200 的首帧错误信封）会把当前账号
   *   移出本次请求，由池里下一个可用账号重试；
   * - 上游报模型排队（10605 / RESOURCE_LIMIT / REOSURCE_LIMIT）时，按本线路已启用模型列表
   *   顺序轮询切换到下一个可用模型；所有候选都排队时立即上抛，不附带超长退避等待以免卡住手动切换。
   *
   * 编码与签名的顺序是协议事实（inference-protocol.md §3-§4）：先 JSON.stringify
   * 一次拿到字节，codec 编码这同一份字节，签名覆盖编码后的字符串——任何中间的
   * 一道 re-marshal 都会让签名的字节与发送的字节漂移。
   */
  private async *requestStream(
    options: GenerateOptions,
    signal: AbortSignal,
    activity?: StreamActivity,
  ): AsyncGenerator<StreamChunk> {
    const fetchFn = this.options.fetchFn ?? fetch
    const settings = await this.settings()
    const normalized = normalizeGenerateOptions(options)
    // 图片**先解析**，再把**同一份解析结果**交给预算关卡。
    //
    // 顺序反了，预算量的是**存储字节**：一张 5 MB 的截图会被算成 ~6.7 MB 的 base64，
    // 于是「缩放后其实只有 ~350 KB、装得下」的图被当成超限而丢掉。
    // 先解析再量，量的就是**真正上线的字节**，缩放后的图不再被误丢。
    const images = await resolveRequestImages(normalized, this.options.attachments, signal)
    const requestOptions = offloadOldestQoderRequestImages(normalized, images)
    // 触顶续写会把「本段已产出的文本 + 一条内部续写指令」追加进来，所以这份选项必须可重赋值。
    let activeRequestOptions = requestOptions
    // 续写属于同一个用户 turn：request_set_id 与 business 名称、起始时刻都取首段，
    // 后续片段只追加消息，不重新开一个 business，也不重新算一个 id。
    const turnRequestSetId = qoderRequestSetId(options.sessionId, requestOptions.messages)
    const turnBusinessName = qoderBusinessName(requestOptions.messages)
    let turnBusinessBeginAt: number | undefined
    // 续写账本：段数、前几段的状态（回放标记要覆盖全部段落）、汇总用量与块索引偏移。
    let outputContinuations = 0
    const continuationStates: QoderStreamState[] = []
    const usageTotals = createQoderUsageTotals()
    let blockIndexOffset = 0

    const triedAccounts = new Set<string>()
    const triedModels = new Set<string>([options.model])
    let currentModel = options.model
    let picked = await this.credentialFor(triedAccounts, options.sessionId, currentModel, settings)
    // 排队等待的本回合记账：次数与累计毫秒，两者都有上限（见 qoderQueueWaitMs）。
    let queueWaits = 0
    let queueWaitedMs = 0
    const queueSleep = this.options.queueSleep ?? sleepAbortable
    let currentRequestSetId: string | undefined
    let currentRequestId: string | undefined
    let currentUpstreamKey = options.model
    let queueLease: QoderQueueLease | undefined
    let queueLeaseUid: string | null | undefined
    let queueLeaseModel: string | undefined
    /** 本次生成以什么形态结束：闭合业务回合时按它选 stage。 */
    let terminalKind: 'tool-calls' | 'max-tokens' | 'stop' | 'error' | 'aborted' | null = null
    let streamFailed = false
    // 付费确认按账号记账：每个账号最多自动确认一次；确认头在发包时消费，后续重试不再带。
    const paidConfirmAttempted = new Set<string>()
    const paidConfirmPending = new Set<string>()
    const accountKeyOf = (): string =>
      picked.accountId ?? picked.credentials.uid ?? picked.credentials.email ?? 'single'

    /** 排队被观察到时才建立租约；没有排队的普通请求不产生任何额外上游调用。 */
    const ensureQueueLease = (): QoderQueueLease | undefined => {
      if (currentRequestSetId === undefined || currentRequestId === undefined) return undefined
      const uid = picked.credentials.uid
      if (queueLease !== undefined && (queueLeaseUid !== uid || queueLeaseModel !== currentUpstreamKey)) {
        void queueLease.finish()
        queueLease = undefined
      }
      if (queueLease === undefined) {
        queueLease = new QoderQueueLease({
          requestSetId: currentRequestSetId,
          requestId: currentRequestId,
          sessionId: options.sessionId,
          modelKey: currentUpstreamKey,
          region: picked.credentials.region,
          credentials: picked.credentials,
          fetchFn,
        })
        queueLeaseUid = uid
        queueLeaseModel = currentUpstreamKey
      }
      return queueLease
    }

    /** 队列状态与错误报文里的排队事实走同一个胶囊（见 queue-state.ts）。 */
    const applyQueueStatus = (status: QoderQueueStatus | undefined): void => {
      if (status === undefined) return
      if (!status.isQueued) {
        clearQoderQueuePosition()
        return
      }
      const hint: QoderQueueHint = {
        isQueued: true,
        ...(status.queueCount === undefined ? {} : { queueCount: status.queueCount }),
        ...(status.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: status.retryAfterSeconds }),
        ...(status.serviceAvailable === undefined ? {} : { serviceAvailable: status.serviceAvailable }),
        ...(status.modelKey === undefined ? {} : { modelKey: status.modelKey }),
      }
      if (recordQoderQueuePosition(hint) === undefined) recordQoderQueueWait(hint)
    }

    /** 只有排队注释才值得查一次队列状态：普通帧上打上游是纯浪费。 */
    const observeQueueComment = (line: string): void => {
      const comment = parseQoderQueueComment(line)
      if (comment === undefined) return
      const lease = ensureQueueLease()
      if (lease === undefined) return
      lease.register(comment.queueType)
      void lease.poll().then(applyQueueStatus).catch(() => undefined)
    }

    /** 记下终止帧的种类；业务回合用它在 finally 里决定 complete 还是 abort。 */
    const observeTerminal = (chunk: StreamChunk): void => {
      if (chunk.type === 'finish') terminalKind = chunk.reason.kind
    }

    // 整个循环包一层 try/finally：业务回合与排队租约必须在**任何**出口闭合
    // （正常结束、抛错、取消），否则上游那边会一直挂着一个没有 finish 的回合。
    try {
    const rotationForFailure = (failure: LlmError, responseHeaders?: Headers):
      | { kind: 'cooldown', durationMs: number, reason: string }
      | { kind: 'auth', reason: string }
      | { kind: 'none' } =>
      failure.code === 'RATE_LIMIT' || failure.code === 'QUOTA'
        ? {
            kind: 'cooldown',
            durationMs: (responseHeaders === undefined ? undefined : retryAfterMs(responseHeaders)) ?? QODER_POOL_COOLDOWN_MS,
            reason: failure.code === 'QUOTA'
              ? PROVIDER_NAME + '：当前账号额度已用尽'
              : PROVIDER_NAME + ' 429：上游限流或额度用尽',
          }
        : failure.code === 'AUTH'
          ? { kind: 'auth', reason: failure.message }
          : { kind: 'none' }

    /** A stream that already emitted content cannot be replayed, but its account still has to cool. */
    const recordPostContentFailure = async (failure: LlmError, responseHeaders?: Headers): Promise<void> => {
      const rotation = rotationForFailure(failure, responseHeaders)
      if (rotation.kind === 'none' || picked.accountId === null || this.accountPool === null) return
      if (rotation.kind === 'cooldown') {
        await this.accountPool.markCooldown(picked.accountId, rotation.durationMs, rotation.reason).catch(() => undefined)
      } else {
        await this.accountPool.markAuthFailed(picked.accountId, rotation.reason).catch(() => undefined)
      }
    }
    const handlePreContentFailure = async (
      failure: LlmError,
      responseHeaders?: Headers,
    ): Promise<boolean> => {
      if (isQoderQueueFailure(failure)) {
        const hint = qoderQueueHintOf(failure)
        // 让输入框胶囊能看到「排在第 N 位」：只在真的排进队列时记（见 queue-state.ts）。
        if (recordQoderQueuePosition(hint) === undefined) recordQoderQueueWait(hint)
        // 报错报文里也可能出现排队事实：这时同样要建立并查询租约，否则这一轮永远
        // 不会调用 finish，lease 会留到服务端 TTL。
        const queuedLease = ensureQueueLease()
        if (queuedLease !== undefined) {
          queuedLease.register()
          void queuedLease.poll().then(applyQueueStatus).catch(() => undefined)
        }
        // serviceAvailable=false + queueCount=0 是**账号级托管队列**，不是单模型容量：
        // 换模型/换账号只会制造更多排队条目，必须留在同一模型上等。
        // 只有真的排进队列（queueCount > 0）时，换一个不排队的模型才有意义。
        const serviceOutage = hint !== undefined
          && hint.serviceAvailable === false
          && (hint.queueCount ?? 0) === 0
        if (qoderQueueMode() === 'fast') throw failure
        if (!serviceOutage) {
          // 已经续写过就不能换模型或账号：前一段文本与 business 都属于当前路由，
          // 跨路由拼接会破坏连续性。
          if (outputContinuations === 0) {
            const nextModel = await this.nextQueuedFallbackModel(
              currentModel,
              triedModels,
              picked.credentials.region,
              settings,
            )
            if (nextModel !== undefined) {
              triedModels.add(nextModel)
              currentModel = nextModel
              return true
            }
            if (picked.accountId !== null && this.accountPool !== null) {
              if (await this.accountPool.hasAnotherAvailableAccount(triedAccounts)) {
                picked = await this.credentialFor(triedAccounts, options.sessionId, currentModel, settings)
                return true
              }
            }
          }
        }
        // 没有可换的候选：照上游自己给的秒数等一次，而不是用 1.5s/3s/6s 的退避硬撞。
        // 等待有界且可取消（signal 与看门狗共用），期间不 pulse activity。
        const waitMs = qoderQueueWaitMs(hint, queueWaits, queueWaitedMs)
        if (waitMs > 0) {
          // 排队等待是上游仍在正常应答的真实活动，不能让 120 秒空闲看门狗
          // 把一次 5 分钟的同账号等待误判成静默。等待本身仍受预算与取消约束。
          activity?.pulse()
          await queueSleep(waitMs, signal)
          if (signal.aborted) throw new LlmError(t('qo.requestAborted', { provider: PROVIDER_NAME }), 'ABORTED')
          activity?.pulse()
          queueWaits += 1
          queueWaitedMs += waitMs
          return true
        }
        // 已经等过仍然排队：明确告诉用户「等过了」，且不再带等待提示让 harness 重复等一遍。
        if (queueWaits > 0) throw qoderQueueExhaustedError(failure, queueWaits, queueWaitedMs)
        return false
      }

      // 上游要求确认改用 Credits 付费续用：带确认头重发一次，而不是把这个账号标成冷却。
      // 每个账号只自动确认一次——用户没同意就无限重试，等于替他把钱花掉了。
      if (failure.code === 'QUOTA' && isQoderPaidConfirmFailure(failure)) {
        const key = accountKeyOf()
        if (!paidConfirmAttempted.has(key)) {
          paidConfirmAttempted.add(key)
          paidConfirmPending.add(key)
          return true
        }
      }

      // 续写已经拼了两段以上的输出，跨账号或跨模型拼接不是这一段回答的续写。
      const rotation = rotationForFailure(failure, responseHeaders)
      if (rotation.kind === 'none' || picked.accountId === null || this.accountPool === null) return false
      if (rotation.kind === 'cooldown') {
        await this.accountPool.markCooldown(picked.accountId, rotation.durationMs, rotation.reason).catch(() => undefined)
      } else {
        // 凭据被拒是**这个账号**的事：保留它（重新授权才恢复），把它移出本次请求。
        await this.accountPool.markAuthFailed(picked.accountId, rotation.reason).catch(() => undefined)
      }
      if (!(await this.accountPool.hasAnotherAvailableAccount(triedAccounts))) return false
      picked = await this.credentialFor(triedAccounts, options.sessionId, currentModel, settings)
      return true
    }

    while (true) {
      if (picked.accountId !== null) triedAccounts.add(picked.accountId)
      const region = picked.credentials.region
      const catalog = this.catalog(region)
      const entry = resolveQoderModel(currentModel, catalog, region)
      // 输出预算按账号缓存；配置服务不可用时 loadQoderOutputBudget 自己回默认预算。
      const outputBudget = await loadQoderOutputBudget(picked.credentials, {
        ...(this.options.fetchFn === undefined ? {} : { fetchFn: this.options.fetchFn }),
        signal,
      })
      const wireOptions = qoderRequestOptionsFor(entry, {
        defaultMaxTokens: clampQoderOutputTokens(entry, currentModel, settings, outputBudget),
      })
      // 请求体拼一次、串行化一次；编码与签名都吃这同一份字节。
      const replay = createQoderReplayDiagnostics()
      // request_set_id 按用户轮次稳定（工具步进与续写都不换），business.begin_at 同理：
      // 两者一起决定上游把这一轮认成几次提问。
      const businessBeginAt = turnBusinessBeginAt ??= this.business.begin({
        id: turnRequestSetId,
        sessionId: qoderSessionId(picked.credentials.uid ?? '', entry.upstreamKey, options.sessionId),
        modelKey: entry.upstreamKey,
        name: turnBusinessName,
        product: 'cli',
        version: getQoderCosyVersion(),
        // 标题、压缩这类辅助请求不是用户提问，不建业务回合。
        auxiliary: options.purpose !== undefined,
      }).beginAt
      const chatRequest = buildQoderChatRequest(
        activeRequestOptions,
        images,
        wireOptions,
        {
          modelKey: entry.upstreamKey,
          entry,
          cosyVersion: getQoderCosyVersion(),
          businessBeginAt,
          requestSetId: turnRequestSetId,
          businessName: turnBusinessName,
          sessionId: options.sessionId,
          // 当前账号：会话稳定段按「账号 + 模型」算，换账号就得换一段。
          uid: picked.credentials.uid,
          // 诊断只进本进程的计数器，不进 body：body 的字节是被签名覆盖的那一份。
          replay,
        },
      )
      const bodyText = JSON.stringify(chatRequest)
      currentRequestSetId = typeof chatRequest.request_set_id === 'string' ? chatRequest.request_set_id : undefined
      currentRequestId = typeof chatRequest.request_id === 'string' ? chatRequest.request_id : undefined
      currentUpstreamKey = entry.upstreamKey
      rememberQoderReplayDiagnostics(replay)
      const encodedBody = await encodeQoderGenerationBody(bodyText, signal)
      const url = qoderChatUrl(region)
      const identity = qoderCosyIdentityOf(picked.credentials)
      const headers = buildQoderCosyHeaders(identity, {
        encodedBody,
        url,
        accept: 'text/event-stream',
        withContentType: true,
        modelKey: entry.upstreamKey,
        modelSource: entry.source,
      })
      // 官方客户端在用户点「继续」后带这个头重发。头只发一次：发包即消费，
      // 断线或排队后的普通重试不能再自动确认一次。
      if (paidConfirmPending.delete(accountKeyOf())) headers['Cosy-Paid-Confirmed'] = 'true'
      // 压缩发生在 COSY 编码与签名之后：签名覆盖的仍是 encodedBody，
      // 传输层只把同一份 ASCII 字节换成 zstd 信封。
      const wireBody = await qoderWireBody(encodedBody, url)
      if (wireBody.compressed) headers['Content-Encoding'] = 'zstd'

      let response: Response
      try {
        response = await fetchFn(url, {
          method: 'POST',
          headers,
          body: wireBody.body,
          // 空闲看门狗拥有这个 deadline：它在出字时重置，所以一次又长又活跃的生成
          // 不会被一个墙钟上限砍断。
          signal,
        })
        // Headers are transport activity: the streaming idle budget starts at
        // the hand-off, so a slow prefill is not spent from it.
        activity?.pulse()
      } catch (error) {
        if (signal.aborted) throw new LlmError(t('qo.requestAborted', { provider: PROVIDER_NAME }), 'ABORTED', { cause: error })
        throw new LlmError(
          t('qo.requestFailed', { provider: PROVIDER_NAME, detail: error instanceof Error ? error.message : String(error) }),
          'TRANSPORT',
          { cause: error },
        )
      }

      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        // 上游没见过 zstd 时只拒绝一次：禁用该端点后回到 identity 重发，
        // 不能把一次编码协商失败说成账号或模型错误。
        if (wireBody.compressed && isQoderCompressionRejection(response.status, detail)) {
          disableQoderCompression(url)
          continue
        }
        // 错误分类**只在 mapper 里**，本文件不再写第二份：两份分类器一定会漂。
        const failure = classifyQoderFailure(response.status, detail.slice(0, 600))
        if (await handlePreContentFailure(failure, response.headers)) {
          continue
        }
        throw failure
      }

      // 真的拿到内容了：队列已经过去，胶囊上的旧位置该收起来。
      clearQoderQueuePosition()
      if (response.body === null) throw new LlmError(t('qo.emptyBody', { provider: PROVIDER_NAME }), 'PROVIDER_ERROR')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      // 上行模型 key 随状态走：终止时写进 replayState，下一轮据此判断能不能回放思考。
      const state = createQoderStreamState(entry.upstreamKey)
      let buffer = ''
      let yielded = false
      // 中间片段的 usage 与 finish 先留在本线路：续写成功时宿主只该看到一次汇总与最终终止。
      const terminalChunks: StreamChunk[] = []

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          // 传输层收到字节就是连接还活着的证据：心跳帧不产生任何可展示 chunk，
          // 计时判据因此下沉到传输层，而不是解析器是否产出。
          if (value !== undefined && value.byteLength > 0) activity?.pulse()
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            // 每个完整帧各上报一次；纯注释帧正是展示层计时会误判成静默的那种。
            activity?.pulse()
            observeQueueComment(line)
            for (const chunk of processQoderStreamLine(line, state)) {
              yielded = true
              if (chunk.type === 'usage' || chunk.type === 'finish') { terminalChunks.push(chunk); continue }
              observeTerminal(chunk)
              yield offsetQoderStreamChunk(chunk, blockIndexOffset)
            }
            if (state.finished) break
          }
          if (state.finished) break
        }
        if (!state.finished) {
          buffer += decoder.decode()
          if (buffer.trim() !== '') {
            for (const line of buffer.split('\n')) {
              observeQueueComment(line)
              for (const chunk of processQoderStreamLine(line, state)) {
                yielded = true
                if (chunk.type === 'usage' || chunk.type === 'finish') { terminalChunks.push(chunk); continue }
                observeTerminal(chunk)
                yield offsetQoderStreamChunk(chunk, blockIndexOffset)
              }
            }
          }
          if (!state.finished) {
            // 没有终止事件的流是被截断的回复，不是一份完整答案。
            assertQoderStreamComplete(state)
            for (const chunk of closeQoderStream(state)) {
              yielded = true
              if (chunk.type === 'usage' || chunk.type === 'finish') { terminalChunks.push(chunk); continue }
              observeTerminal(chunk)
              yield offsetQoderStreamChunk(chunk, blockIndexOffset)
            }
          }
        }
        const finish = terminalChunks.find((chunk) => chunk.type === 'finish')
        for (const chunk of terminalChunks) {
          if (chunk.type === 'usage') addQoderUsage(usageTotals, chunk.usage)
        }
        if (finish === undefined) throw new LlmError(PROVIDER_NAME + ' stream ended before its terminal event', 'PROVIDER_ERROR')
        // 只有纯文本/推理触顶才续写：工具调用必须完整交给宿主执行。
        if (!signal.aborted && canContinueQoderOutput(state, outputContinuations)) {
          continuationStates.push(state)
          activeRequestOptions = qoderContinuationOptions(activeRequestOptions, state)
          outputContinuations += 1
          blockIndexOffset += state.blocks.length
          continue
        }
        const usage = qoderUsageChunk(usageTotals)
        if (usage !== undefined) yield usage
        const finalFinish = qoderFinishWithReplay(finish, [...continuationStates, state], entry.upstreamKey)
        observeTerminal(finalFinish)
        yield finalFinish
        return
      } catch (error) {
        if (!yielded && error instanceof LlmError) {
          if (await handlePreContentFailure(error, response.headers)) {
            continue
          }
        } else if (yielded && error instanceof LlmError) {
          await recordPostContentFailure(error, response.headers)
        }
        throw error
      } finally {
        // 缓存用量在这里记账：流的末端是唯一同时知道「这次请求有没有用量帧」的地方，
        // 而没有用量帧的一拍不计入样本（否则 requests 会把没报用量的请求算进来）。
        if (state.sawUsage) {
          rememberQoderCacheUsage({
            inputTokens: state.inputTokens,
            outputTokens: state.outputTokens,
            cacheReadTokens: state.cacheReadTokens,
            cacheWriteTokens: state.cacheWriteTokens,
          })
          recordQoderCacheObservation({
            model: currentModel,
            accountId: picked.accountId,
            uid: picked.credentials.uid,
            sessionId: options.sessionId,
            system: typeof normalized.system === 'string' ? normalized.system : undefined,
            tools: normalized.tools,
            messages: normalized.messages.length,
            bodyChars: bodyText.length,
            inputTokens: state.inputTokens,
            cacheReadTokens: state.cacheReadTokens,
            cacheWriteTokens: state.cacheWriteTokens,
          })
        }
        void reader.cancel().catch(() => undefined)
      }
    }
    } catch (error) {
      streamFailed = true
      throw error
    } finally {
      // 业务回合的 stage 只由**这次回答的结局**决定：拿到终止帧才算 complete；
      // 中止、被截断、抛错都是 abort（上游据此区分「答完了」与「半路断了」）。
      // 辅助请求既不建回合也不闭合别人建的那个。
      const finishStage = options.purpose !== undefined
        ? null
        : terminalKind === 'aborted' || options.signal?.aborted
          ? 'abort'
          : terminalKind === 'stop' || terminalKind === 'max-tokens'
            ? 'complete'
            : terminalKind === null && !streamFailed
              ? 'abort'
              : null
      if (finishStage !== null && currentRequestSetId !== undefined) {
        void this.business.finish(currentRequestSetId, picked.credentials, fetchFn, finishStage)
      }
      const lease = queueLease
      queueLease = undefined
      void lease?.finish()
    }
  }
}

export { clearCachedQoderModelCatalog, PROVIDER_ID, PROVIDER_NAME }
