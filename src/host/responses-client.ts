import type { ManualRemoteCompaction } from './common/manual-remote-compaction.ts'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { CONTEXT_OVERFLOW_CODE, isContextOverflow, isHttpContextOverflow } from './common/context-overflow.ts'
import { toToolCallId } from './common/brand-compat.ts'
import { ResponsesSummary } from './common/responses-summary.ts'
import { inBandResponsesCode } from './common/stream-error.ts'

import {
  ProviderRequestId,
  errorChain,
  type FinishReason,
  type GenerateOptions,
  type StreamChunk,
  type TokenUsage,
} from '@deepseek-ai/dsh-llm'
import { CODEX_RESPONSES_URL, CODEX_UPSTREAM_VERSION } from '../compat.ts'
import { codexModelUsesResponsesLite, resolveCodexCatalogEntry, resolveCodexFallbackModel, type CodexWireCapabilities } from '../shared/model-catalog.ts'
import { CodexRequestCompressor, fetchWithCodexRequestCompression } from './codex-request-compression.ts'
import { DEFAULT_STREAM_IDLE_TIMEOUT_MS, wrapStreamWithWatchdog, type StreamActivity } from './common/idle-watchdog.ts'
import { chatGPTConcurrency, type CodexAccountPool } from './codex-account-pool.ts'
import { OAuthService } from './oauth-service.ts'
import {
  buildResponsesPayload,
  buildResponsesPayloadDeferringImages,
  CODEX_BASE_INSTRUCTIONS_KIND,
  maxRequestImageBytes,
  withoutCodexToolChanges,
  type DeferredImageBudget,
  type LocalRawImageOptions,
  type ResponsesPayload,
} from './responses-mapper.ts'
import { CODEX_RESPONSES_WEBSOCKET_BETA, type CodexWebSocketRequest, type CodexWebSocketTransport } from './codex-websocket.ts'
import type { CodexClientVersionResolver } from './codex-client-version.ts'
import { StickyImageBudgetStore } from './common/sticky-image-budget.ts'
import { disableCodexToolUpdate } from './model-catalog.ts'
import { LlmError, normalizeGenerateOptions } from './common/llm-compat.ts'
import { withStaticPrefixOrdering } from './common/prefix-stability.ts'
import { promptCachePolicyOf, type PromptCacheOverride } from './common/prompt-cache-policy.ts'
import { fetchWithPrefixCoordination, PrefixRequestCoordinator } from './common/prefix-request-coordinator.ts'
import { CODEX_RESPONSES_LITE_HEADER, CODEX_ROUTING_HINT_HEADER, CODEX_TURN_STATE_HEADER, authOwnerKey, codexHeaders, codexRoutingHint, retryAfterMs, stableSessionId } from './wire-auth.ts'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import type { CodexOutputVerbosity, CodexReasoningSummary } from '../shared/contracts.ts'
import {
  checkpointFromOutputItems,
  codexCompactionReplayMetadata,
  codexCompactionPressure,
  codexRemoteCompactionEnabled,
  estimateCodexPayloadTokens,
  latestCodexContextAnchor,
  noteCodexRemoteCompactionFailure,
  projectFreshCodexCompaction,
  shouldCompactCodexTokens,
  withCodexCompactionTrigger,
  type CodexRemoteCompactionCheckpoint,
} from './codex-remote-compaction.ts'

type FetchLike = typeof fetch
/**
 * A handshake/connect failure happens before any request bytes reach ChatGPT,
 * so only that narrow family is safe to replay here. Two short retries ride out
 * the intermittent proxy/VPN paths that otherwise fail a whole model request.
 */
const PRE_CONNECTION_RETRIES = 2
const PRE_CONNECTION_RETRY_BASE_MS = 400
/** Cooldown a rotated account takes when the provider states no retry delay. */
const DEFAULT_POOL_COOLDOWN_MS = 15 * 60_000
const REASONING_DELTA_FLUSH_CHARS = 768
/** Cap on live turns whose routing state is remembered at once. */
const MAX_TRACKED_TURN_STATES = 200

/** Routing state for one turn, plus the auth owner allowed to replay it. */
interface TurnStateEntry {
  value: string
  owner: string
}

export interface ResponsesClientOptions {
  manualCompaction?: ManualRemoteCompaction
  fetchFn?: FetchLike
  localRawImages?: LocalRawImageOptions
  onGenerationFinished?: () => void
  outputVerbosity?: () => CodexOutputVerbosity | null
  fastMode?: () => boolean
  reasoningSummary?: () => CodexReasoningSummary | null
  /** Account pool to rotate over; without one the single stored credential is used. */
  accountPool?: CodexAccountPool
  /**
   * Idle budget for one Responses stream, counted on transport activity rather
   * than on visible chunks. Defaults to the shared five-minute budget; the
   * plugin config exposes it so a deployment can retune it without a rebuild.
   */
  codexStreamIdleTimeoutMs?: number
  /**
   * Resolves what a model speaks on the wire.
   *
   * The adapter binds this to the catalog its resolution used, so the request
   * speaks the same protocol the model was resolved against. Without it the
   * shipped table answers, which is the right floor for a model nothing else
   * states a protocol for.
   */
  capabilities?: CodexWireCapabilityResolver
  /** Optional deployment override for cache-prefix behaviour. */
  promptCache?: PromptCacheOverride
  /** 线路设置里的请求图片预算，部署环境变量仍然优先 */
  maxImageBytes?: () => number | null
  /**
   * Responses over WebSocket for main-turn requests, as the official client sends them. A
   * continuation sends only the new items, so history and images already sent stay in the
   * connection instead of travelling again. Absent keeps every request on HTTP.
   */
  webSocket?: CodexWebSocketTransport
  /** Codex CLI client-version selection, shared with the settings status. Absent keeps the shipped version. */
  version?: CodexClientVersionResolver
}

class CompactionAccountChanged extends Error {}

/** How one request may travel. */
interface RequestRoute {
  /** 压缩和摘要优先复用本会话的上一账号，加密检查点只能发给签发方。 */
  readonly compaction?: { owner?: string }
  readonly main?: boolean
  /** Bounds the images of what is actually sent; absent when the payload is already bounded. */
  readonly images?: DeferredImageBudget
  /** A main-turn request of a known conversation, which may continue that conversation's WebSocket. */
  readonly webSocket?: boolean
}

/**
 * Resolves the wire capabilities of one model.
 *
 * A resolver rather than a fixed value, because a fallback moves the request
 * to a DIFFERENT model, and that model may speak a different protocol.
 */
export type CodexWireCapabilityResolver = (model: string) => CodexWireCapabilities

const codexPrefixRequests = new PrefixRequestCoordinator()

// 每个预算独立保存丢弃集合，调高设置后之前省略的图片才能回来
const codexStickyImages = new Map<number, StickyImageBudgetStore>()
// 旧策略可能已把最新图片永久丢弃，换版本号让这些会话重新计算一次
const CODEX_IMAGE_BUDGET_POLICY_VERSION = 2
function stickyImagesForBudget(maxBytes: number): StickyImageBudgetStore {
  let store = codexStickyImages.get(maxBytes)
  if (store === undefined) {
    store = new StickyImageBudgetStore(`codex-${maxBytes}-v${CODEX_IMAGE_BUDGET_POLICY_VERSION}`)
    codexStickyImages.set(maxBytes, store)
  }
  return store
}

function codexColdGroupKey(
  payload: Record<string, unknown>,
  credentials: Awaited<ReturnType<OAuthService['credentials']>>,
): string | undefined {
  const input = Array.isArray(payload.input) ? payload.input : []
  const head = record(input[0])
  const liteTools = head?.type === 'additional_tools' ? head.tools : undefined
  const instructions = liteTools === undefined ? head : record(input[1])
  const kinds = record(instructions?.internal_chat_message_metadata_passthrough)?.content_item_kinds
  if (instructions?.role !== 'developer' || !Array.isArray(kinds)
    || !kinds.includes(CODEX_BASE_INSTRUCTIONS_KIND)) return undefined
  // Hash only the shared wire prefix; item ids are scoped to individual sessions.
  const digest = createHash('sha256').update(JSON.stringify([
    instructions.content, liteTools, payload.tools, payload.tool_choice,
    payload.parallel_tool_calls, payload.reasoning, payload.text, payload.service_tier,
  ])).digest('hex')
  return `${String(payload.model ?? '')}:${digest}:${authOwnerKey(credentials)}`
}

export class ResponsesClient {
  private readonly fetchFn: FetchLike
  private readonly onGenerationFinished: () => void
  private readonly outputVerbosity: () => CodexOutputVerbosity | null
  private readonly fastMode: () => boolean
  private readonly reasoningSummary: () => CodexReasoningSummary | null
  private readonly accountPool: CodexAccountPool | null
  private readonly codexStreamIdleTimeoutMs: number
  private readonly capabilities: CodexWireCapabilityResolver | undefined
  private readonly maxImageBytes: () => number | null
  private readonly webSocket: CodexWebSocketTransport | undefined
  private readonly version: CodexClientVersionResolver | undefined
  /**
   * Opaque backend routing state, keyed by a unique model-request nonce.
   * The host does not expose a reliable human-turn identity, so this is the
   * conservative no-cross-request-reuse fallback, not full turn continuity.
   *
   * The Codex backend hands `x-codex-turn-state` back on each response and
   * expects it on the next request of the SAME turn, which lets it resume the
   * turn instead of re-ingesting the whole history.
   *
   * It is a client/server contract with a one-turn scope: the official client
   * creates a fresh per-turn session and warns that replaying the token across
   * turns breaks routing. The value is also account-scoped, so each entry
   * records the auth owner that minted it and is discarded when the signer
   * changes. It is only ever an optimization, so a miss costs a full resend and
   * never correctness.
   */
  private readonly turnStates = new Map<string, TurnStateEntry>()
  private readonly sessionAccounts = new Map<string, string>()
  constructor(
    private readonly oauth: OAuthService,
    private readonly attachments: Pick<AttachmentStore, 'readImage'> & Partial<Pick<AttachmentStore, 'imageLimits' | 'readFileStream' | 'readImageRequest'>>,
    private readonly options: ResponsesClientOptions = {},
  ) {
    this.fetchFn = fetchWithCodexRequestCompression(options.fetchFn ?? fetch, new CodexRequestCompressor())
    this.localRawImages = options.localRawImages ?? {}
    this.onGenerationFinished = options.onGenerationFinished ?? (() => undefined)
    this.outputVerbosity = options.outputVerbosity ?? (() => null)
    this.fastMode = options.fastMode ?? (() => false)
    this.reasoningSummary = options.reasoningSummary ?? (() => null)
    this.accountPool = options.accountPool ?? null
    this.codexStreamIdleTimeoutMs = options.codexStreamIdleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS
    this.capabilities = options.capabilities
    this.maxImageBytes = options.maxImageBytes ?? (() => null)
    this.webSocket = options.webSocket
    this.version = options.version
  }

  private readonly localRawImages: LocalRawImageOptions

  async *stream(
    rawOptions: GenerateOptions,
    capabilities?: CodexWireCapabilityResolver,
  ): AsyncIterable<StreamChunk> {
    const options = withStaticPrefixOrdering('codex-chatgpt', normalizeGenerateOptions(rawOptions), this.options.promptCache)
    const sessionId = stableSessionId(options.sessionId)
    const imageBudget = maxRequestImageBytes(process.env, this.maxImageBytes())
    const stickyImages = stickyImagesForBudget(imageBudget)
    const resolveCapabilities = capabilities ?? this.capabilities ?? defaultWireCapabilities
    // No reliable host turn identity is available: do not infer it from history.
    // This conservative fallback never replays state across model requests.
    const turnKey = turnKeyFor(sessionId)
    // Only the conversation's own turns continue its connection: a side request (a title, a
    // summary) would put its exchange into the chain the next turn has to extend. While the
    // WebSocket is off or cooling down, the request is built exactly as the HTTP line builds it.
    const viaWebSocket = this.webSocket?.available(sessionId) === true && options.purpose === undefined
      && typeof options.sessionId === 'string' && options.sessionId !== ''
    let currentModel = options.model
    let attemptOptions = options
    // One retry without the tool-update channel; the latch keeps every later
    // request in that shape, so a refused backend costs one turn and not each.
    let strippedToolChanges = false
    let nativeCompaction: CodexRemoteCompactionCheckpoint | undefined
    let remoteCompactionAttempted = false
    let skipManual = false
    let checkpointOwner: string | undefined
    // 记录实际发出请求的估算值，回答把它与服务端计数一起持久化，供下一请求接着算
    let sentPayloadTokens: number | undefined
    const statesToolChange = (candidate: { readonly messages: readonly { readonly role: string; readonly content?: unknown }[] }): boolean =>
      candidate.messages.some((message) => message.role === 'developer'
        && Array.isArray(message.content)
        && (message.content as readonly Record<string, unknown>[]).some((block) =>
          block['type'] === 'tool-addition' || block['type'] === 'tool-removal'))
    let response: Response | undefined
    let release: (() => void) | undefined

    while (true) {
      // Resolved per attempt, not once per request: a 404 fallback moves the
      // request to another model, and that model may speak another protocol.
      const wireCapabilities = resolveCapabilities(attemptOptions.model)
      const useResponsesLite = wireCapabilities.useResponsesLite
      // The item ids are derived from the conversation identity, so the same
      // request recomputed in the same conversation carries the same ids.
      const wire = {
        useResponsesLite,
        idNamespace: sessionId,
        ...(wireCapabilities.compHash == null ? {} : { compHash: wireCapabilities.compHash }),
        imageBudget,
        priorDroppedImageKeys: stickyImages.priorDroppedKeys(sessionId),
        onImageKeysDropped: (keys: ReadonlySet<string>) => stickyImages.record(sessionId, keys),
      }
      const enabled = codexRemoteCompactionEnabled()
      const coordinator = enabled && !skipManual ? this.options.manualCompaction : undefined
      const scope = wireCapabilities.compHash ?? ''
      const restored = coordinator?.restore(attemptOptions, scope)
      const wireOptions = restored?.options ?? await this.options.manualCompaction?.fallback(attemptOptions) ?? attemptOptions
      // A WebSocket request bounds its images once the transport knows what it sends: a
      // continuation carries only the new items, and earlier images are already in the connection.
      const built: { payload: ResponsesPayload; images?: DeferredImageBudget } = viaWebSocket
        ? await buildResponsesPayloadDeferringImages(
          wireOptions, this.attachments, this.localRawImages, this.outputVerbosity(), this.fastMode(),
          this.reasoningSummary(), promptCacheKeyFor(sessionId), wire,
        )
        : {
          payload: await buildResponsesPayload(
            wireOptions,
            this.attachments,
            this.localRawImages,
            this.outputVerbosity(),
            this.fastMode(),
            this.reasoningSummary(),
            // Stable per conversation, so the backend can reuse the prompt prefix
            // across turns instead of re-reading the whole history.
            promptCacheKeyFor(sessionId),
            wire,
          ),
        }
      let payload = built.payload
      const images = built.images
      const manual = coordinator?.prepare(attemptOptions, payload, scope)
      const payloadTokens = options.purpose === undefined && enabled ? estimateCodexPayloadTokens(payload) : undefined
      const automatic = payloadTokens !== undefined && shouldCompactCodexTokens(
        codexCompactionPressure(payloadTokens, latestCodexContextAnchor(attemptOptions.messages, attemptOptions.model)),
        wireCapabilities,
      )
      const compaction = options.purpose === 'compaction' || restored || automatic || nativeCompaction
        ? { owner: checkpointOwner ?? restored?.owner } : undefined
      if (!remoteCompactionAttempted && nativeCompaction === undefined && (manual || automatic)) {
        remoteCompactionAttempted = true
        try {
          nativeCompaction = await this.remoteCompact(
            manual?.payload ?? payload,
            sessionId,
            turnKey,
            wireCapabilities,
            options.signal,
            useResponsesLite,
            images,
            compaction,
            manual?.recordUsage,
          )
          checkpointOwner = compaction?.owner
        } catch (error) {
          if (options.signal?.aborted) throw error
          if (error instanceof CompactionAccountChanged) {
            skipManual = true
            continue
          }
          if (noteCodexRemoteCompactionFailure(error) && restored) continue
          // 远程压缩失败时保留原请求，手动事务仍会得到 DSH 的文本摘要。
        }
      }
      if (manual && nativeCompaction) {
        this.turnStates.delete(turnKey)
        options.signal?.throwIfAborted()
        yield* manual.complete(nativeCompaction.item, checkpointOwner)
        return
      }
      try {
        if (nativeCompaction) payload = projectFreshCodexCompaction(payload, nativeCompaction)
        const opened = await this.send(payload, sessionId, turnKey, options.signal, useResponsesLite, {
          ...(images === undefined ? {} : { images }),
          webSocket: viaWebSocket,
          compaction,
          main: options.purpose === undefined,
        })
        response = opened.response
        release = opened.release
        // 刚投影的压缩请求保留了回合尾部，后续请求会为 checkpoint 回答去掉它，计数不能作为锚点
        sentPayloadTokens = nativeCompaction === undefined ? payloadTokens : undefined
        break
      } catch (error) {
        if (error instanceof CompactionAccountChanged) {
          skipManual = true
          nativeCompaction = undefined
          checkpointOwner = undefined
          continue
        }
        if ((nativeCompaction || restored) && noteCodexRemoteCompactionFailure(error)) {
          // 优先用当前模型重发原文，不能把检查点被拒绝误判为需要换模型。
          nativeCompaction = undefined
          checkpointOwner = undefined
          continue
        }
        if (error instanceof LlmError && (error.code === 'NOT_FOUND' || (error as unknown as { status?: number }).status === 404)) {
          const fallback = resolveCodexFallbackModel(currentModel)
          if (fallback && fallback.id !== currentModel) {
            currentModel = fallback.id
            attemptOptions = { ...attemptOptions, model: fallback.id }
            checkpointOwner = undefined
            nativeCompaction = undefined
            continue
          }
        }
        // A backend may refuse the tool-update channel — the `additional_tools`
        // item or a deferred declaration — with a 400 while the rest of the
        // request is fine. Retry once in the shape this line sent before the
        // capability existed, and latch the refusal so no later turn repeats the
        // rejection. The cost of a stale latch is a lost cache optimisation; the
        // cost of not latching is the same 400 on every turn.
        if (!strippedToolChanges
          && statesToolChange(attemptOptions)
          && (error as unknown as { status?: number }).status === 400) {
          disableCodexToolUpdate()
          attemptOptions = withoutCodexToolChanges(attemptOptions)
          strippedToolChanges = true
          continue
        }
        throw error
      }
    }

    try {
      yield* wrapStreamWithWatchdog(
        // The parser sees transport activity the watchdog cannot see on its own:
        // status frames and truncated reasoning deltas keep the connection alive
        // without producing a visible chunk, and used to look like a silent one.
        (watchdogSignal, activity) => parseResponsesStream(
          response!,
          watchdogSignal,
          undefined,
          activity,
          nativeCompaction,
          {
            provider: 'codex-chatgpt',
            model: attemptOptions.model,
            ...(sentPayloadTokens === undefined ? {} : { payloadTokens: sentPayloadTokens }),
          },
        ),
        options.signal,
        this.codexStreamIdleTimeoutMs,
        'LLM_STREAM_IDLE_TIMEOUT',
        'Codex',
      )
    } catch (error) {
      throw streamFailure(error, options.signal)
    } finally {
      // Without a host turn identity, routing state is request-local only.
      this.turnStates.delete(turnKey)
      release?.()
      this.onGenerationFinished()
    }
  }

  private async remoteCompact(
    payload: Record<string, unknown>,
    sessionId: string,
    turnKey: string,
    capabilities: CodexWireCapabilities,
    signal: AbortSignal | undefined,
    useResponsesLite: boolean,
    images?: DeferredImageBudget,
    compaction?: RequestRoute['compaction'],
    onUsage?: (chunk: Extract<StreamChunk, { type: 'usage' }>) => void,
  ): Promise<CodexRemoteCompactionCheckpoint> {
    // The checkpoint request goes over HTTP: it is not a turn the conversation's connection continues.
    const opened = await this.send(
      withCodexCompactionTrigger(payload),
      sessionId,
      turnKey,
      signal,
      useResponsesLite,
      { images, compaction },
    )
    let checkpoint: CodexRemoteCompactionCheckpoint | null = null
    try {
      const stream = wrapStreamWithWatchdog(
        (watchdogSignal, activity) => parseResponsesStream(opened.response, watchdogSignal, undefined, activity),
        signal,
        this.codexStreamIdleTimeoutMs,
        'LLM_STREAM_IDLE_TIMEOUT',
        'Codex remote compaction',
      )
      for await (const chunk of stream) {
        if (chunk.type === 'usage') onUsage?.(chunk)
        if (chunk.type !== 'finish') continue
        if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') break
        const replay = record(chunk.replayState)
        const response = record(replay?.response)
        const items = Array.isArray(response?.outputItems) ? response.outputItems : []
        checkpoint = checkpointFromOutputItems(items, String(payload.model), capabilities.compHash)
      }
      if (checkpoint === null) {
        throw new LlmError(
          'Codex remote compaction did not return exactly one encrypted compaction item.',
          'PROTOCOL_ERROR',
        )
      }
      return checkpoint
    } finally {
      opened.release?.()
      this.onGenerationFinished()
    }
  }

  private async send(
    payload: Record<string, unknown>,
    sessionId: string,
    turnKey: string,
    signal?: AbortSignal,
    useResponsesLite: boolean = false,
    route: RequestRoute = {},
  ): Promise<{ response: Response; release?: () => void }> {
    if (this.accountPool !== null) return this.sendWithPool(payload, sessionId, turnKey, signal, useResponsesLite, route)
    let credentials = await this.oauth.credentials()
    let response = await this.request(payload, credentials, sessionId, turnKey, signal, useResponsesLite, route)
    if (response.status === 401) {
      await response.body?.cancel().catch(() => undefined)
      credentials = await this.oauth.credentials(true)
      response = await this.request(payload, credentials, sessionId, turnKey, signal, useResponsesLite, route)
    }
    if (!response.ok) throw await responseError(response)
    if (route.compaction) route.compaction.owner = authOwnerKey(credentials)
    this.rememberTurnState(response, turnKey, credentials)
    return { response }
  }

  /**
   * Record the routing state a response carried, for this turn's next request.
   *
   * A response that carries none clears any stored value: a backend that stops
   * sending the header has stopped honouring it, and replaying a stale value
   * would be guessing. An empty header is treated the same as absent.
   */
  private rememberTurnState(
    response: Response,
    turnKey: string,
    credentials: Awaited<ReturnType<OAuthService['credentials']>>,
  ): void {
    const next = response.headers.get(CODEX_TURN_STATE_HEADER)?.trim()
    if (next === undefined || next === '') this.turnStates.delete(turnKey)
    else this.storeTurnState(turnKey, next, credentials)
  }

  /**
   * Bounded store: a long-lived host serves many sessions and turns, and nothing
   * here ever signals that either ended, so the map is capped and evicts the
   * oldest entry. The value is an optimization, so a miss only costs a resend.
   */
  private storeTurnState(
    turnKey: string,
    value: string,
    credentials: Awaited<ReturnType<OAuthService['credentials']>>,
  ): void {
    // Re-inserting an existing key must refresh its age, so delete before set.
    this.turnStates.delete(turnKey)
    this.turnStates.set(turnKey, { value, owner: authOwnerKey(credentials) })
    while (this.turnStates.size > MAX_TRACKED_TURN_STATES) {
      const oldest = this.turnStates.keys().next()
      if (oldest.done === true) break
      this.turnStates.delete(oldest.value)
    }
  }

  /**
   * Routing state this turn may replay, or undefined.
   *
   * A token minted by a different auth owner is dropped rather than sent: the
   * value is account-scoped, and sending it to another account is at best a
   * routing hint for the wrong machine and at worst a replay of state that
   * account never issued. Dropping it only costs a full resend.
   */
  private turnStateFor(
    turnKey: string,
    credentials: Awaited<ReturnType<OAuthService['credentials']>>,
  ): string | undefined {
    const entry = this.turnStates.get(turnKey)
    if (entry === undefined) return undefined
    if (entry.owner !== authOwnerKey(credentials)) {
      this.turnStates.delete(turnKey)
      return undefined
    }
    return entry.value
  }

  /**
   * Send one payload with account rotation.
   *
   * The pool picks the account — skipping cooling, quota-exhausted and failed
   * ones — and has already refreshed a token that was about to expire. A 429
   * cools that account down and retries the identical payload on the next
   * eligible account; a 401 forces exactly one refresh, and an account whose
   * refresh is rejected leaves the rotation instead of invalidating the others.
   * The payload is account-independent, so it is never rebuilt between attempts.
   */
  /** What one pool attempt produced, including the account that served it. */
  private async sendWithPool(
    payload: Record<string, unknown>,
    sessionId: string,
    turnKey: string,
    signal?: AbortSignal,
    useResponsesLite: boolean = false,
    route: RequestRoute = {},
  ): Promise<{ response: Response; release: () => void }> {
    const pool = this.accountPool!
    const tried = new Set<string>()
    while (true) {
      const preferred = route.compaction ? this.sessionAccounts.get(sessionId) : undefined
      const selection = preferred === undefined && sessionId === '' ? undefined : {
        ...(preferred === undefined ? {} : { preferAccountIds: [preferred] }),
        ...(sessionId === '' ? {} : { sessionId }),
      }
      const selected = await pool.getEffectiveAccount(tried, this.fetchFn, false, undefined,
        selection)
      const account = selected.account
      let credentials = selected.credentials
      tried.add(account.id)
      // One slot per in-flight request on this account. A subagent fan-out is what
      // reaches a plan's concurrency bound, so the cap is held here, before the
      // request goes out, and released when the turn ends rather than when the
      // headers arrive: a stream still running is still work the account is doing.
      const release = await chatGPTConcurrency().acquire(account.id, signal)
      let held = true
      const free = (): void => {
        if (!held) return
        held = false
        release()
      }
      try {
        let response = await this.request(payload, credentials, sessionId, turnKey, signal, useResponsesLite, route)
        if (response.status === 401) {
          await response.body?.cancel().catch(() => undefined)
          try {
            credentials = await pool.refreshAccountNow(account.id)
            response = await this.request(payload, credentials, sessionId, turnKey, signal, useResponsesLite, route)
          } catch (error) {
            if (error instanceof CompactionAccountChanged) throw error
            await pool.markAuthFailed(
              account.id,
              error instanceof Error ? error.message : 'ChatGPT sign-in expired.',
            ).catch(() => undefined)
            free()
            if (await pool.hasAnotherAvailableAccount(tried)) continue
            throw new LlmError('ChatGPT sign-in has expired. Sign in again.', 'AUTH', { status: 401, cause: error })
          }
        }
        if (response.status === 429) {
          const after = retryAfterMs(response.headers)
          await response.body?.cancel().catch(() => undefined)
          // Generic 429 cannot distinguish concurrency from RPM/TPM/quota.
          // Honour cooldown without inventing a persistent concurrency limit.
          await pool.markCooldown(account.id, after ?? DEFAULT_POOL_COOLDOWN_MS, 'Codex 429').catch(() => undefined)
          free()
          if (await pool.hasAnotherAvailableAccount(tried)) continue
          throw new LlmError('Codex rate limit reached.', 'RATE_LIMIT', {
            status: 429,
            ...(after === undefined ? {} : { providerRetryAfterMs: after }),
          })
        }
        if (!response.ok) {
          const error = await responseError(response)
          free()
          throw error
        }
        if (route.compaction) route.compaction.owner = authOwnerKey(credentials)
        if (route.main || route.compaction) {
          this.sessionAccounts.delete(sessionId)
          this.sessionAccounts.set(sessionId, account.id)
          if (this.sessionAccounts.size > 512) this.sessionAccounts.delete(this.sessionAccounts.keys().next().value!)
        }
        this.rememberTurnState(response, turnKey, credentials)
        // The body is still streaming, so the slot stays held; the turn releases
        // it once this stream ends.
        return { response, release: free }
      } catch (error) {
        free()
        throw error
      }
    }
  }

  private async request(
    payload: Record<string, unknown>,
    credentials: Awaited<ReturnType<OAuthService['credentials']>>,
    sessionId: string,
    turnKey: string,
    signal?: AbortSignal,
    useResponsesLite: boolean = false,
    route: RequestRoute = {},
  ): Promise<Response> {
    if (route.compaction?.owner && route.compaction.owner !== authOwnerKey(credentials)) {
      throw new CompactionAccountChanged()
    }
    await this.version?.warm()
    const clientVersion = this.version?.current().value ?? CODEX_UPSTREAM_VERSION
    this.version?.noteActivity()
    const cachePolicy = promptCachePolicyOf('codex-chatgpt', this.options.promptCache)
    const routingHint = codexRoutingHint(
      String(payload.model ?? ''),
      typeof payload.service_tier === 'string' ? payload.service_tier : undefined,
    )
    const webSocket = route.webSocket === true && this.webSocket?.available(sessionId) === true ? this.webSocket : undefined
    const socketRequest: CodexWebSocketRequest | undefined = webSocket === undefined ? undefined : {
      // One connection per conversation, signer and routing target: the backend state it holds
      // belongs to all three.
      key: [sessionId, authOwnerKey(credentials), routingHint, useResponsesLite ? 'lite' : 'standard'].join('\0'),
      payload,
      useResponsesLite,
      ...(route.images === undefined ? {} : { boundImages: (input, from) => route.images!.bound(input, from) }),
    }
    // A continuation rides an already warm connection; only a request sent in full starts cold.
    const groupKey = cachePolicy.coldStart === 'off' || (socketRequest !== undefined && webSocket!.continues(socketRequest))
      ? undefined
      : codexColdGroupKey(payload, credentials)
    for (let attempt = 0; ; attempt += 1) {
      try {
        const transport = async (url: Parameters<FetchLike>[0], init?: Parameters<FetchLike>[1]): Promise<Response> => {
          if (socketRequest !== undefined && attempt === 0) {
            const opened = await webSocket!.open(socketRequest, {
              headers: webSocketHeaders(credentials, sessionId, routingHint, clientVersion),
              ...(signal === undefined ? {} : { signal }),
            })
            if (opened !== null) return opened
          }
          // HTTP carries the whole conversation, so its images are bounded as a whole.
          route.images?.bound(inputItems(payload), 0)
          return await this.fetchFn(url, { ...init, body: JSON.stringify(payload) })
        }
        return await fetchWithPrefixCoordination(
          transport as FetchLike,
          codexPrefixRequests,
          groupKey,
          cachePolicy.coldStart === 'warm' ? cachePolicy.ttlMs : undefined,
          CODEX_RESPONSES_URL,
          {
          method: 'POST',
          headers: {
            ...codexHeaders(credentials, sessionId, { turnState: this.turnStateFor(turnKey, credentials), clientVersion }),
            'content-type': 'application/json',
            accept: 'text/event-stream',
            // The routing hint tells the backend which model (and tier) this
            // request is for. It is a responses-only header: the other endpoints
            // of this line carry their own routing and must not present it.
            [CODEX_ROUTING_HINT_HEADER]: routingHint,
            // The Lite header travels WITH the Lite body: the two are two
            // readings of the same request shape, and the backend picks the
            // reading from this header.
            ...(useResponsesLite ? { [CODEX_RESPONSES_LITE_HEADER]: 'true' } : {}),
          },
          signal,
        })
      } catch (cause) {
        if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
        if (attempt < PRE_CONNECTION_RETRIES && isPreConnectionFailure(cause)) {
          try {
            await sleep(PRE_CONNECTION_RETRY_BASE_MS * (attempt + 1), undefined, { signal })
          } catch (waitError) {
            if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
            throw waitError
          }
          continue
        }
        // The cause chain goes into the message, not just onto `.cause`. DSH
        // persists only `{message, code}` for a failed attempt, so an
        // `ERR_HTTP2_STREAM_ERROR: NGHTTP2_ENHANCE_YOUR_CALM`, an `ECONNRESET`
        // and an `UND_ERR_SOCKET` were all reported to the user and to the log as
        // one information-free sentence. That is issue #50's first finding: the
        // request body had grown past what the transport accepts, and the report
        // could not say so. Same treatment `streamFailure` already gives a
        // mid-body death.
        const chain = errorChain(cause).trim()
        const detail = chain === '' ? 'the connection failed before any response arrived' : chain.slice(0, 500)
        const hint = isPreConnectionFailure(cause)
          ? ' The request never reached ChatGPT. Check the network, proxy/VPN/TUN, or the plugin proxy settings.'
          : ''
        throw new LlmError(`Codex request failed: ${detail}${hint}`, 'NETWORK', { cause })
      }
    }
  }
}

/**
 * Capabilities for a model nothing else has resolved.
 *
 * The shipped table is the floor, and a model it has never heard of is not Lite:
 * the Lite body is a different request, not a different spelling of this one.
 */
function defaultWireCapabilities(model: string): CodexWireCapabilities {
  return {
    useResponsesLite: codexModelUsesResponsesLite(model),
    contextWindow: resolveCodexCatalogEntry(model).contextWindow,
    autoCompactTokenLimit: null,
    compHash: null,
  }
}
/** Upgrade headers: the HTTP identity, with the WebSocket beta in place of the HTTP one. */
function webSocketHeaders(
  credentials: Awaited<ReturnType<OAuthService['credentials']>>,
  sessionId: string,
  routingHint: string,
  clientVersion: string,
): Record<string, string> {
  return {
    ...codexHeaders(credentials, sessionId, { clientVersion }),
    'openai-beta': CODEX_RESPONSES_WEBSOCKET_BETA,
    'x-client-request-id': sessionId,
    [CODEX_ROUTING_HINT_HEADER]: routingHint,
  }
}

function inputItems(payload: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(payload.input) ? payload.input as Array<Record<string, unknown>> : []
}

/**
 * Whether the transport failed before the request could reach ChatGPT.
 *
 * Deliberately exclude `ECONNRESET` and generic socket deaths: either can happen
 * after the server accepted the body, where replaying a POST would be ambiguous.
 */
function isPreConnectionFailure(error: unknown): boolean {
  return /Client network socket disconnected before secure TLS connection|Connect Timeout Error|UND_ERR_CONNECT_TIMEOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(errorChain(error))
}

/**
 * The failure a stream that died mid-body is reported as.
 *
 * Everything above the response body is already typed — the request path raises
 * NETWORK, `responseError` raises a status verdict, and the parse raises a
 * protocol or provider one. The body itself was the one gap: a connection that
 * ends before the response does arrives as undici's `TypeError: terminated`,
 * which `wrapStreamWithWatchdog` rethrows untouched. That value carries no code
 * of its own, so the harness normalizes it to UNKNOWN, and UNKNOWN is not in this
 * route's `retryableCodes` — one severed connection ended the turn with no
 * second attempt at all. The real reason (ECONNRESET, a socket closed by the far
 * side, a body timeout) sat on `.cause`, which the harness drops before the
 * failure is persisted, so the report could not even say what had happened.
 *
 * So the transport is named here and its cause chain is kept in the message,
 * and only the failures something already typed are left alone: an `LlmError` is
 * this route's own verdict, and a caller abort is a cancellation, not a fault.
 *
 * The code is TRANSPORT even once chunks have been yielded. DSH settles a failed
 * attempt's partial output as a discarded `assistant/attempt` and starts a fresh
 * attempt on retry, and a tool call is only executed after its stream finishes,
 * so retrying can neither repeat committed output nor re-run a tool.
 */
function streamFailure(error: unknown, signal?: AbortSignal): LlmError {
  if (error instanceof LlmError) return error
  if (signal?.aborted) return new LlmError('Codex request aborted', 'ABORTED', { cause: error })
  const chain = errorChain(error).trim()
  const detail = chain === '' ? 'the response stream ended unexpectedly' : chain.slice(0, 500)
  return new LlmError(`Codex stream failed: ${detail}`, 'TRANSPORT', { cause: error })
}

/**
 * Prompt cache key for one conversation.
 *
 * The backend keys its prefix cache on this string, so it must be stable for a
 * conversation and distinct between conversations — otherwise one session would
 * be served another session's cached prefix. The session id is already a hashed
 * opaque string, so it is reused directly rather than hashed again.
 */
function promptCacheKeyFor(sessionId: string): string {
  return sessionId
}

/** Request-local fallback; never infer a human turn identity from message history. */
function turnKeyFor(sessionId: string): string {
  // The harness passes no turn id, and no property of the request identifies a
  // turn reliably: the same user text recurs across turns, a tool result also
  // carries a user role, and the number of tool calls is 0 at the start of every
  // turn. Guessing here is what puts a routing token from one turn into the next,
  // which is the contract violation the header forbids.
  //
  // So the key is per request, not per turn. The cost is a full resend for the
  // rare follow-up inside one turn; the benefit is that no request can ever carry
  // another turn's state. Until the harness supplies a turn id this is the only
  // identity that cannot be wrong.
  const digest = createHash('sha256')
    .update(sessionId)
    .update('\0')
    .update(String(perRequestNonce()))
    .digest('hex')
    .slice(0, 24)
  return `${sessionId}#${digest}`
}

/** A value no two requests in this process share. */
let requestCounter = 0
function perRequestNonce(): number {
  requestCounter += 1
  return requestCounter
}

interface ToolState {
  index: number
  id: string
  /** First upstream call id; later conflicting frames cannot replace it. */
  callId?: string
  itemId?: string
  outputIndex?: number
  name: string
  arguments: string
  started: boolean
}

export async function* parseResponsesStream(
  response: Response,
  signal?: AbortSignal,
  /** Kept for the public parser's positional compatibility; native arguments are never stripped. */
  _legacyHiddenSandboxControls: ReadonlySet<string> = new Set(),
  /** Reports transport activity so a caller-side idle watchdog keeps rearming. */
  activity?: StreamActivity,
  /** A remote-v2 checkpoint minted immediately before this ordinary answer. */
  nativeCompaction?: CodexRemoteCompactionCheckpoint,
  options?: {
    /** 这条流属于哪条线路、哪个模型，写在 replayState.response 上。 */
    readonly provider?: string
    readonly model?: string
    /** 让网关从终态帧读取计费扩展，不用复制整条 SSE 流。 */
    readonly onUsage?: (usage: unknown) => void
    /** 本地对本次请求的估算，随服务端计数一起写入锚点 */
    readonly payloadTokens?: number
  },
): AsyncIterable<StreamChunk> {
  if (response.body === null) throw new LlmError('Codex returned no response stream.', 'PROVIDER_ERROR')
  const reader = response.body.getReader()
  const abortReader = (): void => { void reader.cancel(signal?.reason).catch(() => undefined) }
  signal?.addEventListener('abort', abortReader, { once: true })
  const decoder = new TextDecoder()
  let buffer = ''
  let nextIndex = 0
  let textIndex: number | null = null
  let reasoningIndex: number | null = null
  let text = ''
  let reasoning = ''
  let pendingReasoningDelta = ''
  const summary = new ResponsesSummary()
  let sentVisibleSummary = false
  let terminal: FinishReason | null = null
  /** Whether the terminal event was an incomplete response, whatever it maps to. */
  let terminalIncomplete = false
  let usage: TokenUsage | null = null
  /** 服务端报告的整段输入计数，含缓存 token */
  let serverInputTokens: number | undefined
  let replayOutput: Array<Record<string, unknown>> = nativeCompaction === undefined
    ? []
    : [structuredClone(nativeCompaction.item)]
  const tools: ToolState[] = []
  const toolsByItemId = new Map<string, ToolState>()
  const toolsByCallId = new Map<string, ToolState>()
  const toolsByOutputIndex = new Map<number, ToolState>()
  const replayOwners = new WeakMap<Record<string, unknown>, ToolState>()

  const toolFor = (event: Record<string, unknown>, item?: Record<string, unknown>): ToolState => {
    const itemId = [string(item?.id), string(event.item_id)]
      .find((value): value is string => value !== undefined && value !== '')
    const callId = [string(item?.call_id), string(event.call_id)]
      .find((value): value is string => value !== undefined && value !== '')
    const outputIndex = number(event.output_index)
    const itemOwner = itemId === undefined ? undefined : toolsByItemId.get(itemId)
    const callOwner = callId === undefined ? undefined : toolsByCallId.get(callId)
    // A bound output slot owns its position even when another frame reuses an identifier
    // already held by a different call. Identifiers are consulted only when the position
    // is unknown or still unbound, and an alias held elsewhere is never reassigned.
    let tool: ToolState | undefined
    if (outputIndex !== undefined) {
      tool = toolsByOutputIndex.get(outputIndex)
      if (tool === undefined && itemOwner !== undefined
        && (itemOwner.outputIndex === undefined || itemOwner.outputIndex === outputIndex)) tool = itemOwner
      if (tool === undefined && callOwner !== undefined
        && (callOwner.outputIndex === undefined || callOwner.outputIndex === outputIndex)) tool = callOwner
    } else {
      tool = itemOwner ?? callOwner
    }
    if (tool === undefined) {
      const adoptedItemId = itemOwner === undefined ? itemId : undefined
      const adoptedCallId = callOwner === undefined ? callId : undefined
      const key = adoptedItemId ?? (outputIndex === undefined ? `tool-${tools.length}` : `index-${outputIndex}`)
      tool = {
        index: nextIndex++,
        id: acceptIdentity(`call_${key}`, adoptedCallId),
        callId: adoptedCallId,
        itemId: adoptedItemId,
        outputIndex,
        name: acceptIdentity('', item?.name ?? event.name),
        arguments: '',
        started: false,
      }
      tools.push(tool)
      if (adoptedItemId !== undefined) toolsByItemId.set(adoptedItemId, tool)
      if (adoptedCallId !== undefined) toolsByCallId.set(adoptedCallId, tool)
      if (outputIndex !== undefined) toolsByOutputIndex.set(outputIndex, tool)
      return tool
    }
    if (itemId !== undefined && itemOwner === undefined) {
      toolsByItemId.set(itemId, tool)
      if (tool.itemId === undefined) tool.itemId = itemId
    }
    if (callId !== undefined && callOwner === undefined) {
      toolsByCallId.set(callId, tool)
      if (tool.callId === undefined) {
        tool.callId = callId
        tool.id = callId
      }
    }
    if (outputIndex !== undefined && tool.outputIndex === undefined) {
      tool.outputIndex = outputIndex
      toolsByOutputIndex.set(outputIndex, tool)
    }
    return tool
  }

  const replayOwnerFor = (item: Record<string, unknown>): ToolState | undefined => {
    const signature = `${string(item.name) ?? ''}\u0000${string(item.arguments) ?? ''}`
    const matchingPayloads = tools.filter(candidate => `${candidate.name}\u0000${candidate.arguments}` === signature)
    const itemId = string(item.id)
    const callId = string(item.call_id)
    const itemOwner = itemId === undefined || itemId === '' ? undefined : toolsByItemId.get(itemId)
    const callOwner = callId === undefined || callId === ''
      ? undefined
      : toolsByCallId.get(callId) ?? tools.find(candidate => candidate.id === callId)
    if (itemOwner === undefined && callOwner === undefined) return matchingPayloads[0]
    if (itemOwner === undefined || callOwner === undefined || itemOwner === callOwner) return itemOwner ?? callOwner
    // A reused identifier can point at a different parallel slot. When the two owners
    // disagree, the streamed payload identifies the terminal item; equal payloads have
    // the same validity, so either owner yields the same replay decision.
    const matchingOwners = [itemOwner, callOwner].filter(candidate => matchingPayloads.includes(candidate))
    return matchingOwners[0] ?? matchingPayloads[0]
  }

  /**
   * Adopt the complete answer text when the backend carries it only in terminal
   * events instead of `response.output_text.delta`. Deltas own the text when they
   * arrive: this is a no-op once a text block started, so a normally streamed
   * response never doubles its answer.
   * @param full - the complete text the terminal event carries.
   * @returns the chunks that make it a visible text block, or none.
   */
  const adoptText = (full: string): StreamChunk[] => {
    if (textIndex !== null || full === '') return []
    textIndex = nextIndex++
    text = full
    return [
      { type: 'block-start', index: textIndex, blockType: 'text' },
      { type: 'text-delta', index: textIndex, text: full },
    ]
  }

  const consume = async function* (event: Record<string, unknown>): AsyncIterable<StreamChunk> {
    const type = string(event.type)
    if (type === 'response.failed' || type === 'error'
      || (type === 'response.completed' && record(event.response)?.status === 'failed')) {
      // Responses 错误可以直接带 code/message，网关也会包在 response.error 里
      const failed = record(event.response)
      const error = record(event.error) ?? record(failed?.error)
      const detail = string(error?.message)?.trim() || string(event.message)?.trim()
        || string(event.error)?.trim() || string(failed?.error)?.trim()
      const rawCode = (string(error?.code)?.trim() || string(event.code)?.trim() || string(error?.type)?.trim())?.toLowerCase()
      const message = detail || 'Codex generation failed.'
      // 裸失败帧是一次中断的尝试，不是永久的输入拒绝
      if (!detail && !rawCode) throw new LlmError(message, 'SERVER_ERROR')
      if (isContextOverflow({ code: rawCode, message })) throw new LlmError(message, CONTEXT_OVERFLOW_CODE)
      const code = inBandResponsesCode({ code: rawCode }, message)
      if (code !== null) throw new LlmError(message, code === 'SERVER' ? 'SERVER_ERROR' : code)
      throw new LlmError(message, rawCode?.toUpperCase() || 'PROVIDER_ERROR')
    }
    const piece = summary.consume(event)
    if (piece !== '') {
      if (reasoningIndex === null) {
        reasoningIndex = nextIndex++
        yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' }
      }
      reasoning += piece
      pendingReasoningDelta += piece
    }
    // 不要压住开头的可见字符，也不要让正文抢在摘要前面
    if (reasoningIndex !== null && pendingReasoningDelta !== '' && (
      (!sentVisibleSummary && piece.trim() !== '') || pendingReasoningDelta.length >= REASONING_DELTA_FLUSH_CHARS
      || type !== 'response.reasoning_summary_text.delta'
    )) {
      sentVisibleSummary ||= pendingReasoningDelta.trim() !== ''
      yield { type: 'reasoning-delta', index: reasoningIndex, text: pendingReasoningDelta }
      pendingReasoningDelta = ''
    }
    if (type === 'response.output_text.delta' || type === 'response.refusal.delta') {
      const delta = string(event.delta) ?? ''
      if (textIndex === null) {
        textIndex = nextIndex++
        yield { type: 'block-start', index: textIndex, blockType: 'text' }
      }
      text += delta
      if (delta) yield { type: 'text-delta', index: textIndex, text: delta }
      return
    }
    if (type === 'response.output_text.done') {
      yield* adoptText(string(event.text) ?? '')
      return
    }
    if (type === 'response.content_part.done') {
      const part = record(event.part)
      const partType = string(part?.type)
      if (partType === 'output_text' || partType === 'refusal') {
        yield* adoptText(string(part?.text) ?? '')
      }
      return
    }
    if (type === 'response.output_item.added' || type === 'response.output_item.done') {
      const item = record(event.item)
      let replayedItem: Record<string, unknown> | undefined
      if (item !== null && type === 'response.output_item.done') {
        replayedItem = structuredClone(item)
        replayOutput.push(replayedItem)
      }
      if (string(item?.type) !== 'function_call') {
        if (type === 'response.output_item.done') yield* adoptText(messageItemText(item))
        return
      }
      const tool = toolFor(event, item ?? undefined)
      if (replayedItem !== undefined) replayOwners.set(replayedItem, tool)
      if (tool.name === '') tool.name = acceptIdentity(tool.name, item?.name)
      const initial = string(item?.arguments) ?? ''
      if (!tool.started) {
        tool.started = true
        yield { type: 'block-start', index: tool.index, blockType: 'tool-call' }
        yield {
          type: 'tool-call-delta',
          index: tool.index,
          id: toToolCallId(tool.id),
          name: tool.name || undefined,
          argumentsDelta: initial,
        }
        tool.arguments = initial
      } else if (type === 'response.output_item.done' && initial !== '') {
        tool.arguments = initial
      }
      return
    }
    if (type === 'response.function_call_arguments.delta') {
      const tool = toolFor(event)
      if (tool.name === '') tool.name = acceptIdentity(tool.name, event.name)
      const delta = string(event.delta) ?? ''
      if (!tool.started) {
        tool.started = true
        yield { type: 'block-start', index: tool.index, blockType: 'tool-call' }
      }
      tool.arguments += delta
      yield {
        type: 'tool-call-delta',
        index: tool.index,
        id: toToolCallId(tool.id),
        name: tool.name || undefined,
        argumentsDelta: delta,
      }
      return
    }
    if (type === 'response.function_call_arguments.done') {
      const tool = toolFor(event)
      if (tool.name === '') tool.name = acceptIdentity(tool.name, event.name)
      const finalArguments = string(event.arguments)
      if (finalArguments !== undefined) tool.arguments = finalArguments
      return
    }
    if (type === 'response.completed' || type === 'response.incomplete') {
      const completed = record(event.response)
      options?.onUsage?.(completed?.usage)
      usage = mapResponsesUsage(record(completed?.usage))
      serverInputTokens = number(record(completed?.usage)?.input_tokens)
      const output = completed?.output
      if (Array.isArray(output)) {
        const terminalOutput = output.filter((item): item is Record<string, unknown> => record(item) !== null)
          .map((item) => structuredClone(item))
        for (const item of terminalOutput) {
          if (item.type !== 'function_call') continue
          const owner = replayOwnerFor(item)
          if (owner !== undefined) replayOwners.set(item, owner)
        }
        // sub2api can deliver the sole compaction item in output_item.done while
        // the terminal response.output is empty. Preserve that raw item without
        // duplicating a terminal copy; dropping it makes remote-v2 report zero
        // compaction items even though the upstream request succeeded.
        const carriedCompaction = replayOutput.filter(item => item.type === 'compaction'
          && (nativeCompaction === undefined || JSON.stringify(item) !== JSON.stringify(nativeCompaction.item))
          && !terminalOutput.some(candidate => (
            typeof candidate.id === 'string' && candidate.id === item.id
          ) || JSON.stringify(candidate) === JSON.stringify(item)))
        replayOutput = nativeCompaction === undefined
          ? [...terminalOutput, ...carriedCompaction]
          : [structuredClone(nativeCompaction.item), ...terminalOutput, ...carriedCompaction]
        for (const item of output) yield* adoptText(messageItemText(record(item)))
      }
      if (type === 'response.incomplete') {
        terminalIncomplete = true
        terminal = incompleteFinishReason(completed)
      } else {
        terminal = { kind: 'stop' }
      }
      return
    }
  }

  try {
    while (terminal === null) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
      const { done, value } = await reader.read().catch((error: unknown) => { throw streamFailure(error, signal) })
      if (done) break
      // Bytes arriving at all prove the connection is alive, whatever the parser
      // makes of them; a byte-less read is not evidence of anything.
      if (value !== undefined && value.byteLength > 0) activity?.pulse()
      buffer += decoder.decode(value, { stream: true })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop() ?? ''
      for (const frame of frames) {
        // Counted per complete frame, before the `data:` filter below: a bare
        // comment heartbeat such as `: ping` yields no payload and is filtered
        // out, yet it is the clearest possible proof the upstream is still there.
        activity?.pulse()
        const data = frame.split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n')
        if (data === '' || data === '[DONE]') continue
        let event: unknown
        try {
          event = JSON.parse(data)
        } catch {
          throw new LlmError('Codex returned malformed streaming JSON.', 'PROTOCOL_ERROR')
        }
        const valueRecord = record(event)
        if (valueRecord !== null) yield* consume(valueRecord)
        if (terminal !== null) break
      }
    }
  } finally {
    signal?.removeEventListener('abort', abortReader)
    // 有些中继在终态帧之后不关 socket，不能再等第二个终态
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }

  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
  if (terminal === null) throw new LlmError('Codex stream ended before a terminal event.', 'PROTOCOL_ERROR')
  // consume() owns terminal assignments; TypeScript does not follow that closure.
  const finalReason = terminal as FinishReason
  if (reasoningIndex !== null) {
    if (pendingReasoningDelta !== '') {
      yield { type: 'reasoning-delta', index: reasoningIndex, text: pendingReasoningDelta }
      pendingReasoningDelta = ''
    }
    yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: reasoning } }
  }
  if (textIndex !== null) {
    yield { type: 'block-end', index: textIndex, block: { type: 'text', text } }
  }
  if (terminalIncomplete) {
    // An incomplete response must neither execute a finished-looking tool call
    // nor replay an unanswered call on the next request. Leave streamed tool
    // blocks unfinished so the harness drops them at the finish. This holds for
    // every incomplete reason, including a steered turn that finishes as a
    // plain stop: the turn was cut short, so its tool calls are unanswered.
    tools.length = 0
    replayOutput = replayOutput.filter((item) => item.type !== 'function_call')
  }
  const validTools: ToolState[] = []
  const invalidTools: ToolState[] = []
  for (const tool of tools) {
    if (!tool.started) continue
    if (tool.name !== '' && isSafeJsonArguments(tool.arguments)) validTools.push(tool)
    else invalidTools.push(tool)
  }
  if (validTools.length === 0 && invalidTools.length > 0) throw invalidToolArgumentsError(invalidTools[0])
  if (invalidTools.length > 0) {
    // Unfinished streamed blocks are discarded by the host. Drop only replayed items that
    // belong to an invalid slot; matching aliases or argument text alone can also belong to
    // a healthy parallel call and must not erase it from the next request.
    const invalid = new Set(invalidTools)
    replayOutput = replayOutput.filter((item) => {
      const owner = replayOwners.get(item)
      return owner === undefined || !invalid.has(owner)
    })
  }
  const replayedToolCallIds = new Set(replayOutput.flatMap((item) => (
    item.type === 'function_call' && typeof item.call_id === 'string' ? [item.call_id] : []
  )))
  for (const tool of validTools) {
    if (!replayedToolCallIds.has(tool.id)) {
      replayOutput.push({
        type: 'function_call',
        call_id: tool.id,
        name: tool.name,
        arguments: tool.arguments,
      })
      replayedToolCallIds.add(tool.id)
    }
    yield {
      type: 'block-end',
      index: tool.index,
      block: { type: 'tool-call', id: toToolCallId(tool.id), name: tool.name, arguments: tool.arguments },
    }
  }
  if (usage !== null) yield { type: 'usage', usage }
  const payloadTokens = options?.payloadTokens
  const contextAnchor = payloadTokens !== undefined && Number.isSafeInteger(payloadTokens) && payloadTokens > 0
    && serverInputTokens !== undefined && Number.isSafeInteger(serverInputTokens) && serverInputTokens > 0
    ? { inputTokens: serverInputTokens, payloadTokens }
    : undefined
  yield {
    type: 'finish',
    reason: validTools.length > 0 ? { kind: 'tool-calls' } : finalReason,
    replayState: {
      response: {
        ...(options?.provider === undefined ? {} : { provider: options.provider }),
        ...(options?.model === undefined ? {} : { model: options.model }),
        outputItems: replayOutput,
        ...(nativeCompaction === undefined
          ? {}
          : { nativeCompaction: codexCompactionReplayMetadata(nativeCompaction) }),
        ...(contextAnchor === undefined ? {} : { contextAnchor }),
      },
    },
  }
}

/**
 * The finish reason an incomplete response maps to.
 *
 * The provider states why it stopped in `incomplete_details.reason`, and the
 * reasons are not interchangeable:
 *
 * - A budget exhaustion (`max_output_tokens`, `max_messages`) is the
 *   truncated answer, so it is a max-tokens finish. A response that names no
 *   reason at all is treated the same way: the turn was cut short by an
 *   output limit far more often than by anything else, and reporting it as a
 *   normal stop would silently claim the answer was complete.
 * - A `steered` turn is one the user interrupted. Nothing failed, so it
 *   finishes as an ordinary stop.
 * - A `content_filter` is the provider's own refusal and keeps its own code.
 * - Any other reason is an unknown provider condition. It is reported as an
 *   incomplete provider failure with the raw reason and message preserved, so
 *   the report says what actually happened instead of naming a guess.
 */
function incompleteFinishReason(response: Record<string, unknown> | null): FinishReason {
  const details = record(response?.incomplete_details)
  const reason = details === null ? undefined : details.reason
  if (reason === undefined || reason === null
    || reason === 'max_output_tokens' || reason === 'max_messages') return { kind: 'max-tokens' }
  if (reason === 'steered') return { kind: 'stop' }
  const detail = JSON.stringify(reason)
  const message = string(record(response?.error)?.message)
  throw new LlmError(
    `Codex returned an incomplete response (${detail})${message ? `: ${message}` : '.'}`,
    reason === 'content_filter' ? 'CONTENT_FILTER' : 'PROVIDER_INCOMPLETE',
  )
}

/**
 * Map one response's usage onto DSH's disjoint accounting.
 *
 * `input_tokens` is the whole input, so cached input has to be subtracted out of
 * it and reported on its own field. Cache WRITES are counted separately from
 * reads and billed separately: leaving a write inside `inputTokens` would make a
 * cold prefix look cheaper than it was and hide the cost of a write. A field the
 * service omits is unknown, not zero, so it is simply not reported.
 */
export function mapResponsesUsage(value: Record<string, unknown> | null): TokenUsage | null {
  if (value === null) return null
  const totalInput = number(value.input_tokens) ?? 0
  const outputTokens = number(value.output_tokens) ?? 0
  const details = record(value.input_tokens_details)
  const cached = number(details?.cached_tokens)
  const written = number(details?.cache_write_tokens)
  const reasoning = number(record(value.output_tokens_details)?.reasoning_tokens)
  return {
    inputTokens: Math.max(0, totalInput - (cached ?? 0) - (written ?? 0)),
    outputTokens,
    ...(cached === undefined ? {} : { cacheReadTokens: cached }),
    ...(written === undefined ? {} : { cacheWriteTokens: written }),
    ...(reasoning === undefined ? {} : { reasoningTokens: reasoning }),
  }
}

function isSafeJsonArguments(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as unknown
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

function invalidToolArgumentsError(tool: ToolState): LlmError {
  const slot = tool.itemId === undefined ? 'unknown' : JSON.stringify(tool.itemId.slice(0, 80))
  const outputIndex = tool.outputIndex ?? 'unknown'
  return new LlmError(
    `Codex returned invalid JSON arguments for tool ${tool.name || '(unnamed)'} (slot ${slot}, output_index ${outputIndex}, arguments length ${tool.arguments.length} chars).`,
    'INVALID_TOOL_ARGUMENTS',
  )
}

async function responseError(response: Response): Promise<LlmError> {
  const requestId = response.headers.get('x-request-id')
  const detail = (await response.text().catch(() => '')).slice(0, 500)
  const options = {
    status: response.status,
    ...(requestId ? { requestId: ProviderRequestId(requestId) } : {}),
    ...(response.status === 429 ? { providerRetryAfterMs: retryAfterMs(response.headers) } : {}),
  }
  if (isHttpContextOverflow(response.status, detail)) return new LlmError(`Codex context window exceeded: ${detail}`, CONTEXT_OVERFLOW_CODE, options)
  if (response.status === 401) return new LlmError('ChatGPT sign-in has expired. Sign in again.', 'AUTH', options)
  if (response.status === 404) return new LlmError(`Codex model or resource not found (${response.status})${detail ? `: ${detail}` : '.'}`, 'NOT_FOUND', options)
  if (response.status === 429) return new LlmError('Codex rate limit reached.', 'RATE_LIMIT', options)
  if (response.status >= 500) return new LlmError(`Codex service error (${response.status}).`, 'SERVER_ERROR', options)
  return new LlmError(`Codex request failed (${response.status})${detail ? `: ${detail}` : '.'}`, 'PROVIDER_ERROR', options)
}

/**
 * Concatenated assistant text a non-delta `message` output item carries, which
 * the terminal events repeat. Empty for every other item type.
 * @param item - one \`output\` item from a Response.
 * @returns the item's output text, or an empty string.
 */
function messageItemText(item: Record<string, unknown> | null): string {
  if (item === null || string(item.type) !== 'message' || !Array.isArray(item.content)) return ''
  let text = ''
  for (const part of item.content) {
    const value = record(part)
    const kind = string(value?.type)
    if (kind !== 'output_text' && kind !== 'refusal') continue
    text += string(value?.text) ?? ''
  }
  return text
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function number(value: unknown): number | undefined {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function acceptIdentity(current: string, incoming: unknown): string {
  return typeof incoming === 'string' && incoming.length > 0 ? incoming : current
}
