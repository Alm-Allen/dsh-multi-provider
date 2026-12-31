import type { ManualRemoteCompaction } from '../common/manual-remote-compaction.ts'
import { SessionEffortMemory } from '../common/session-effort-memory.ts'
import { createHash } from 'node:crypto'
import {
  LlmAdapter,
  type GenerateOptions,
  type LlmProviderInfo,
  type LlmResolvedModelInfo,
  type PreparedAdapterCall,
  type ResolvedRetryPolicy,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { localizedProviderName } from '../common/i18n/index.ts'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { LlmError, normalizeGenerateOptions, type GenerateOptions as CommonGenerateOptions } from '../common/llm-compat.ts'
import { openAiGptReservedOutputTokens } from '../common/openai-gpt-defaults.ts'
import { outputReservation } from '../common/output-reservation.ts'
import { STREAM_IDLE_TIMEOUT_CODE, STREAM_IDLE_TIMEOUT_MS, wrapStreamWithWatchdog, type StreamActivity } from '../common/idle-watchdog.ts'
import { createPooledKeyRetryPolicy } from '../common/pooled-key-adapter.ts'
import { buildResolvedRegionalModelInfo } from '../common/regional-adapter.ts'
import {
  MAX_REQUEST_IMAGE_BYTES,
  NO_RESOLVED_IMAGES,
  offloadOldestRequestImages,
  requestImageTargetOrOriginal,
  resolveRequestImages,
  type AttachmentImageReader,
} from '../common/request-images.ts'
import { promptCachePolicyOf, type PromptCacheOverride } from '../common/prompt-cache-policy.ts'
import { mapResponsesUsage, parseResponsesStream } from '../responses-client.ts'
import { isCompactionItem } from '../codex-remote-compaction.ts'
import { isRecord } from '../common/json-utils.ts'
import { ChatGptApiRequestCompressor, fetchWithChatGptApiRequestCompression } from './request-compression.ts'
import {
  chatGptApiContextWindow,
  chatGptApiModelOptions,
  convergeChatGptApiSelection,
  resolveChatGptApiModel,
  type ChatGptApiModelEntry,
} from './model-catalog.ts'
import { chatGptApiAccountKey, ChatGptApiAccountPool, type ChatGptApiPoolAccount } from './account-pool.ts'
import { ChatGptApiCatalogManager } from './catalog-manager.ts'
import type { ChatGptApiSettings, ChatGptApiSettingsStore } from './token-store.ts'
import { buildChatGptApiHeaders, classifyChatGptApiResponse } from './client.ts'
import { buildChatGptApiRequest } from './mapper.ts'
import { ChatGptApiCacheStats } from './cache-stats.ts'
import { ChatGptApiAffinityStore } from './affinity-store.ts'
import {
  CHATGPT_API_RESPONSES_PATH,
  PROVIDER_ID,
  PROVIDER_NAME,
  chatGptApiSafeDetail,
} from './types.ts'

// 重试策略走共享的池化 Key 基座：退避、抖动与可重试的错误码只有一处定义。
const RETRY_POLICY = createPooledKeyRetryPolicy(
  ['RATE_LIMIT', 'SERVER_ERROR', 'SERVER', 'NETWORK', 'TIMEOUT', 'TRANSPORT', 'INVALID_TOOL_ARGUMENTS'],
  'dsh-multi-provider.chatgpt-api.retry',
)

const MAX_FAILOVER_ATTEMPTS = 5
const MAX_COOLDOWN_MS = 60 * 60_000

/** Endpoint+model pairs that refused automatic compaction stay refused for this process. */
const serverCompactionRejected = new Set<string>()
export function resetChatGptApiServerCompactionLatch(): void { serverCompactionRejected.clear() }

export interface ChatGptApiAdapterOptions {
  manualCompaction?: ManualRemoteCompaction
  fetchFn?: typeof fetch
  attachments?: AttachmentImageReader
  cacheStats?: ChatGptApiCacheStats
  affinityStore?: ChatGptApiAffinityStore
  /** 只影响账号亲和：关掉时同一个会话可以被派到别的账号。 */
  cacheAffinity?: () => boolean
  promptCache?: PromptCacheOverride
}

interface ClassifiedError extends LlmError {
  status?: number
  chatgptApiStatus?: number
  chatgptApiBody?: string
}

interface StreamFailure { response: Response; body: string }

function isCompactionUnsupported(body: string): boolean {
  const text = body.toLowerCase()
  return (text.includes('context_management') || text.includes('compaction'))
    && (text.includes('not supported') || text.includes('unsupported') || text.includes('unknown parameter') || text.includes('invalid'))
}

function sessionCacheKey(sessionId: unknown): string | undefined {
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  return 'chatgpt-api:' + createHash('sha256').update(sessionId).digest('hex').slice(0, 40)
}

function finishWithProvider(chunk: StreamChunk, model?: string): StreamChunk {
  if (chunk.type !== 'finish') return chunk
  const replay = typeof chunk.replayState === 'object' && chunk.replayState !== null && !Array.isArray(chunk.replayState)
    ? chunk.replayState as unknown as Record<string, unknown>
    : {}
  const response = typeof replay.response === 'object' && replay.response !== null && !Array.isArray(replay.response)
    ? replay.response as Record<string, unknown>
    : {}
  // 线路与模型都写进回放信封：换线路或换模型继续这段对话时，旧的响应项不能回放。
  return {
    ...chunk,
    replayState: {
      ...replay,
      response: {
        ...response,
        provider: PROVIDER_ID,
        ...(model !== undefined && model.trim() !== '' ? { model: model.trim() } : {}),
      },
    },
  }
}

export class ChatGptApiAdapter extends LlmAdapter {
  private readonly effortMemory = new SessionEffortMemory()
  private readonly pool: ChatGptApiAccountPool
  private readonly fetchFn: typeof fetch
  private readonly cacheStats: ChatGptApiCacheStats
  private readonly affinity: ChatGptApiAffinityStore

  constructor(
    pool: ChatGptApiAccountPool,
    private readonly settingsStore: ChatGptApiSettingsStore,
    private readonly catalog: ChatGptApiCatalogManager,
    private readonly options: ChatGptApiAdapterOptions = {},
  ) {
    super()
    this.pool = pool
    this.fetchFn = fetchWithChatGptApiRequestCompression(options.fetchFn ?? fetch, new ChatGptApiRequestCompressor())
    this.cacheStats = options.cacheStats ?? new ChatGptApiCacheStats()
    this.affinity = options.affinityStore ?? new ChatGptApiAffinityStore()
  }

  providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: localizedProviderName(provider, PROVIDER_NAME) }
  }
  providerRetryPolicy(): ResolvedRetryPolicy { return RETRY_POLICY }
  imageRequestPricing(): undefined { return undefined }
  imageRequestTarget(_provider: string, _model: string, image: ImageAttachmentRef) {
    return requestImageTargetOrOriginal(image, undefined, MAX_REQUEST_IMAGE_BYTES)
  }

  async listModels(provider?: string): Promise<readonly LlmResolvedModelInfo[]> {
    const [settings, account] = await Promise.all([this.settingsStore.read(), this.pool.stableAccount()])
    await this.catalog.warm()
    if (!settings.enabled || account === null) return []
    const snapshot = this.catalog.snapshot()
    const allowed = convergeChatGptApiSelection(snapshot.entries, settings, snapshot.live)
    return snapshot.entries.filter(entry => allowed.has(entry.id))
      .map(entry => ({
        ...this.modelInfo(provider || PROVIDER_ID, entry, settings),
        name: formatModelDisplayName(entry.name),
      }))
  }

  async resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    if (signal?.aborted) throw new LlmError('ChatGPT API model resolution was aborted.', 'ABORTED')
    const settings = await this.settingsStore.read()
    await this.catalog.warm()
    const entry = resolveChatGptApiModel(model, this.catalog.snapshot().entries)
    const contextWindow = chatGptApiContextWindow(entry, settings.contextWindowOverrides)
    const reservedOutputTokens = openAiGptReservedOutputTokens(entry.id, entry.maxOutputTokens)
    return {
      ...this.modelInfo(provider, entry, settings),
      context: { contextWindow },
      ...(reservedOutputTokens === undefined ? {} : outputReservation(contextWindow, reservedOutputTokens)),
    }
  }

  async prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedAdapterCall> {
    const resolved = await this.resolveModel(provider, model, signal)
    const entry = resolveChatGptApiModel(resolved.id, this.catalog.snapshot().entries)
    return { model: resolved, stream: options => this.streamWithEntry(options, entry, resolved.context?.contextWindow) }
  }

  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    await this.catalog.warm()
    const entry = resolveChatGptApiModel(options.model, this.catalog.snapshot().entries)
    yield* this.streamWithEntry(options, entry)
  }

  private modelInfo(provider: string, entry: ChatGptApiModelEntry, settings: ChatGptApiSettings): LlmResolvedModelInfo {
    // 模型信息的形状由共享基座统一装配：输入模态、上下文窗口与推理等级的
    // 组合方式在几条订阅线路上是同一套，各自手写一遍迟早会出现细微差异。
    return buildResolvedRegionalModelInfo({
      provider, model: entry.id, name: entry.name, supportsImages: entry.supportsImages,
      contextWindowOverride: settings.contextWindowOverrides[entry.id], defaultContextWindow: chatGptApiContextWindow(entry),
      efforts: entry.reasoningEfforts, configuredEffort: settings.defaultReasoningEffort, toolUpdate: null,
    })
  }

  private async *streamWithEntry(
    options: GenerateOptions,
    entry: ChatGptApiModelEntry,
    contextWindowSnapshot?: number,
  ): AsyncIterable<StreamChunk> {
    yield* wrapStreamWithWatchdog(
      (signal, activity) => this.requestStream(options, entry, signal, activity, contextWindowSnapshot),
      options.signal, STREAM_IDLE_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_CODE, PROVIDER_NAME,
    )
  }

  private async *requestStream(
    options: GenerateOptions,
    entry: ChatGptApiModelEntry,
    signal: AbortSignal,
    activity?: StreamActivity,
    contextWindowSnapshot?: number,
  ): AsyncIterable<StreamChunk> {
    const storedSettings = await this.settingsStore.read()
    // 准备调用固定它报告给 DSH 的窗口，其他模型和直接调用仍读当前设置
    const settings = contextWindowSnapshot === undefined
      ? storedSettings
      : {
          ...storedSettings,
          contextWindowOverrides: { ...storedSettings.contextWindowOverrides, [entry.id]: contextWindowSnapshot },
        }
    // DSH delivers each result as a role:'tool' message. Normalize at the
    // adapter boundary so the mapper answers that call with function_call_output
    // instead of forwarding an unsupported 'tool' role to the Responses API.
    const followed = options.purpose === undefined || options.purpose === 'compaction' ? this.effortMemory.follow(options) : options
    const normalized = normalizeGenerateOptions(followed)
    const images = this.options.attachments === undefined
      ? NO_RESOLVED_IMAGES
      : await resolveRequestImages(normalized, this.options.attachments, signal, undefined, MAX_REQUEST_IMAGE_BYTES)
    const commonOptions = offloadOldestRequestImages(normalized, MAX_REQUEST_IMAGE_BYTES, images)
    const sessionId = typeof (options as { sessionId?: unknown }).sessionId === 'string'
      ? (options as { sessionId: string }).sessionId : undefined
    const cacheKey = sessionCacheKey(sessionId)
    const cachePolicy = promptCachePolicyOf(PROVIDER_ID, this.options.promptCache)
    const useAffinity = cachePolicy.affinity && (this.options.cacheAffinity?.() ?? true)
    const preferred = useAffinity && sessionId !== undefined ? await this.affinity.get(sessionId) : undefined
    const tried = new Set<string>()
    let lastError: unknown
    const selection = preferred === undefined && sessionId === undefined ? undefined : {
      ...(preferred === undefined ? {} : { preferAccountIds: [preferred] }),
      ...(sessionId === undefined ? {} : { sessionId }),
    }
    for (let attempt = 0; attempt < MAX_FAILOVER_ATTEMPTS; attempt += 1) {
      const { account, credentials } = await this.pool.getEffectiveAccount(
        tried, this.fetchFn, false, undefined,
        selection,
      )
      tried.add(account.id)
      let emitted = false
      try {
        const response = await this.openWithCompactionFallback(commonOptions, images, entry, settings, credentials, cacheKey, signal)
        if (useAffinity && sessionId !== undefined) this.affinity.set(sessionId, account.id)
        const stream = Array.isArray(response) ? response : parseResponsesStream(response, signal, new Set(), activity)
        for await (const chunk of stream) {
          if (chunk.type === 'usage') this.cacheStats.record(chunk.usage)
          if (chunk.type !== 'usage') emitted = true
          yield finishWithProvider(chunk, options.model)
        }
        return
      } catch (error) {
        lastError = error
        // 已经吐过内容之后换账号，等于把前半段答案和一个新账号的后半段接在一起；
        // 请求形状类的 4xx（上下文溢出、404、422）换 Key 也不会变好。
        if (signal.aborted || emitted) throw error
        const status = this.statusOf(error)
        const isAuth = status === 401 || status === 403
        const isTransientHttp = status === 429 || status === 408 || (status !== undefined && status >= 500)
        const isTransport = status === undefined && error instanceof LlmError
          && (error.code === 'TRANSPORT' || error.code === 'NETWORK' || error.code === 'TIMEOUT')
        if (!isAuth && !isTransientHttp && !isTransport) throw error
        const hasAlternative = await this.pool.hasAnotherAvailableAccount(tried)
        if (isAuth) {
          await this.pool.markAuthFailed(account.id, 'OpenAI rejected the API key.', 'invalid').catch(() => undefined)
        } else if (isTransientHttp && hasAlternative) {
          const cooldown = status === 429 ? Math.min(this.retryAfterOf(error) ?? 60_000, MAX_COOLDOWN_MS) : 30_000
          await this.pool.markCooldown(account.id, cooldown, 'ChatGPT API requested a temporary cooldown.').catch(() => undefined)
        }
        if (!hasAlternative) throw error
      }
    }
    throw lastError instanceof Error ? lastError : new LlmError('ChatGPT API had no usable account.', 'AUTH')
  }

  private async openWithCompactionFallback(
    options: CommonGenerateOptions,
    images: Parameters<typeof buildChatGptApiRequest>[1],
    entry: ChatGptApiModelEntry,
    settings: ChatGptApiSettings,
    credentials: ChatGptApiPoolAccount['credentials'],
    cacheKey: string | undefined,
    signal: AbortSignal,
  ): Promise<Response | StreamChunk[]> {
    const url = credentials.baseUrl.replace(/\/+$/, '') + CHATGPT_API_RESPONSES_PATH
    const compactionScope = credentials.baseUrl + '\n' + entry.id
    const enabled = settings.serverCompaction && entry.supportsServerCompaction && !serverCompactionRejected.has(compactionScope)
    const scope = enabled ? chatGptApiAccountKey(credentials) : ''
    const coordinator = enabled ? this.options.manualCompaction : undefined
    const restored = coordinator?.restore(options, scope)
    const original = async () => await this.options.manualCompaction?.fallback(options) ?? options
    const wireOptions = restored?.options ?? await original()
    const build = async (request: CommonGenerateOptions, serverCompaction: boolean) => {
      const resolved = request !== options && request !== restored?.options && this.options.attachments
        ? await resolveRequestImages(request, this.options.attachments, signal, undefined, MAX_REQUEST_IMAGE_BYTES) : images
      return buildChatGptApiRequest(offloadOldestRequestImages(request, MAX_REQUEST_IMAGE_BYTES, resolved), resolved, {
        entry, settings: { ...settings, serverCompaction }, ...(cacheKey === undefined ? {} : { promptCacheKey: cacheKey }),
      })
    }
    const send = async (body: Record<string, unknown>): Promise<StreamFailure> => {
      const response = await this.fetchFn(url, {
        method: 'POST',
        headers: buildChatGptApiHeaders(credentials.apiKey, true),
        body: JSON.stringify(body),
        signal,
      }).catch((error: unknown) => {
        if (signal.aborted) throw new LlmError('ChatGPT API request was aborted.', 'ABORTED')
        throw new LlmError('ChatGPT API request failed: ' + chatGptApiSafeDetail(error, credentials.apiKey), 'TRANSPORT')
      })
      if (response.ok) return { response, body: '' }
      return { response, body: await response.text().catch(() => '') }
    }

    const body = await build(wireOptions, enabled && options.purpose !== 'compaction')
    const manual = coordinator?.prepare(options, body, scope)
    if (manual) {
      // 独立压缩端点只收历史和指令，不接受流参数，也不依赖自动压缩阈值。
      try {
        const compact = await this.fetchFn(url + '/compact', {
          method: 'POST', headers: buildChatGptApiHeaders(credentials.apiKey), signal,
          body: JSON.stringify({ model: body.model, input: manual.payload.input, instructions: body.instructions }),
        })
        if (compact.ok) {
          const data: unknown = await compact.json()
          if (!signal.aborted && isRecord(data) && Array.isArray(data.output) && data.output.every(isRecord)) {
            const checkpoints = data.output.filter(isCompactionItem)
            if (checkpoints.length === 1) {
              const usage = mapResponsesUsage(isRecord(data.usage) ? data.usage : null)
              if (usage) manual.recordUsage({ type: 'usage', usage })
              return manual.complete(checkpoints[0]!, undefined, data.output)
            }
          }
        } else {
          await compact.body?.cancel()
        }
      } catch {
        // 兼容网关可能只支持 context_management，保留其自动压缩能力。
      }
      if (signal.aborted) throw new LlmError('ChatGPT API request was aborted.', 'ABORTED')
    }
    let result = await send(body)
    if (!result.response.ok && restored && [400, 404, 405, 422].includes(result.response.status)) {
      restored.reject()
      const history = await original()
      result = await send(await build(history, false))
    } else if (result.response.status === 400 && body.context_management && isCompactionUnsupported(result.body)) {
      serverCompactionRejected.add(compactionScope)
      result = await send(await build(wireOptions, false))
    }
    if (!result.response.ok) {
      const error = classifyChatGptApiResponse(result.response, credentials.apiKey, result.body) as ClassifiedError
      // 状态码留在错误上：上面按 401/403/429/5xx 分类决定要不要换账号时读的就是它。
      error.chatgptApiStatus = result.response.status
      error.chatgptApiBody = result.body
      throw error
    }
    return result.response
  }

  private statusOf(error: unknown): number | undefined {
    const candidate = error as Partial<ClassifiedError>
    return candidate.chatgptApiStatus ?? candidate.status
  }

  private retryAfterOf(error: unknown): number | undefined {
    const candidate = error as { providerRetryAfterMs?: unknown }
    return typeof candidate.providerRetryAfterMs === 'number' ? candidate.providerRetryAfterMs : undefined
  }
}

/** Exported for the status card and tests; no credential is included. */
export function chatGptApiModelRows(entries: readonly ChatGptApiModelEntry[], settings: ChatGptApiSettings, live: boolean) {
  return chatGptApiModelOptions(entries, settings, live)
}
