import { createHash } from 'node:crypto'
import { ConcurrencyGate } from './concurrency-gate.ts'

export const CONTROLLED_PROVIDERS = ['codex-chatgpt', 'claude', 'kimi-code', 'minimax-code', 'command-code', 'ollama', 'glm-coding-plan', 'step-code', 'cline-pass', 'qoder', 'opendesign', 'workbuddy-subscription', 'qianwen-token-plan', 'relayone', 'claude-api', 'opencode-go', 'copilot', 'volcengine-ark', 'qianfan-token-plan', 'longcat', 'xiaomi-mimo', 'tencent-tokenhub', 'alibaba-token-plan', 'opencode-zen', 'chatgpt-api', 'grok', 'sub2api', 'codearts', 'vercel-token-pass', 'composio'] as const
export type ControlledProvider = typeof CONTROLLED_PROVIDERS[number]
/**
 * 线路在 DSH 里注册的 route id。`claude` 这条线路注册成 `claude-subscription`，
 * 两套词汇在本仓库是既成事实（卡片 id 与线路 id 本来就不同名），
 * 这里把「控制用线路 id」和「注册用 route id」都收进同一个集合，避免每条线路自己再判一次。
 */
export const CONTROLLED_ROUTE_PROVIDERS: readonly string[] = Object.freeze(
  CONTROLLED_PROVIDERS.map(provider => (provider === 'claude' ? 'claude-subscription' : provider)),
)
const CONTROLLED_PROVIDER_SET: ReadonlySet<string> = new Set<string>([
  ...CONTROLLED_PROVIDERS,
  ...CONTROLLED_ROUTE_PROVIDERS,
])

/** 把 `claude-subscription` 折回控制用的 `claude`；其余原样。 */
export function normalizeControlledProvider(provider: string): string {
  return provider === 'claude-subscription' ? 'claude' : provider
}

/** 是否为本插件的线路（两种写法都认）。 */
export function isControlledProvider(provider: string): boolean {
  return CONTROLLED_PROVIDER_SET.has(provider)
}

/** 比对一个配置列表时把 `claude` 与 `claude-subscription` 视为同一个。 */
export function matchesControlledProviderList(provider: string, list: readonly string[]): boolean {
  if (list.includes(provider)) return true
  if (provider === 'claude-subscription') return list.includes('claude')
  if (provider === 'claude') return list.includes('claude-subscription')
  return false
}
export interface ModelRequestLimits {
  /** Per credential limits, not guessed subscription entitlements. Zero disables. */
  default?: number
  providers?: Partial<Record<ControlledProvider, number>>
  queueTimeoutMs?: number
}

/** Explicit deployment configuration. Invalid values fail closed at startup. */
export function readModelRequestLimits(env: NodeJS.ProcessEnv = process.env): ModelRequestLimits {
  const raw = env.DSH_PROVIDER_CONCURRENCY
  if (!raw) return {}
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new Error('DSH_PROVIDER_CONCURRENCY must be a JSON object') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('DSH_PROVIDER_CONCURRENCY must be a JSON object')
  const input = value as Record<string, unknown>
  const allowed = new Set<string>(['default', 'queueTimeoutMs', ...CONTROLLED_PROVIDERS, 'claude-subscription'])
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw new Error('Unknown DSH_PROVIDER_CONCURRENCY field')
  const number = (key: string, max: number): number | undefined => {
    const n = input[key]
    if (n === undefined) return undefined
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > max) throw new Error('Invalid DSH_PROVIDER_CONCURRENCY numeric value')
    return n
  }
  const providers: Partial<Record<ControlledProvider, number>> = {}
  for (const provider of CONTROLLED_PROVIDERS) {
    const limit = number(provider, 10000)
    if (limit !== undefined) providers[provider] = limit
  }
  // 用户按注册的 route id 写 `claude-subscription` 时，落到控制用的 `claude` 上。
  const claudeSubLimit = number('claude-subscription', 10000)
  if (claudeSubLimit !== undefined) providers.claude = claudeSubLimit
  return { default: number('default', 10000), queueTimeoutMs: number('queueTimeoutMs', 3600000), providers }
}

/**
 * Qoder's own generation endpoint.
 *
 * The line speaks a COSY-signed protocol of its own -- a POST to
 * `{inference}/algo/api/v2/service/pro/sse/agent_chat_generation` -- so no
 * OpenAI/Anthropic-shaped suffix names it. Without this the provider's
 * concurrency limit was configurable but never applied to a single Qoder
 * request.
 *
 * Only the GENERATION path is named here. The catalog
 * (`/algo/api/v2/model/list`), the quota (`/api/v2/quota/usage`) and the
 * credential calls (`/api/v1/jobToken/exchange`, `/api/v1/userinfo`) are
 * reads a refresh or a quota card must never queue behind.
 */
const QODER_GENERATION_PATH = '/algo/api/v2/service/pro/sse/agent_chat_generation'

/** Only generation POSTs are limited; token refresh/catalog/quota must never wait behind them. */
export function isModelRequest(input: Parameters<typeof fetch>[0], init?: RequestInit): boolean {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (method.toUpperCase() !== 'POST') return false
  let path: string
  try { path = new URL(input instanceof Request ? input.url : String(input)).pathname } catch { return false }
  return ['/responses', '/messages', '/chat/completions', '/api/chat', QODER_GENERATION_PATH]
    .some(suffix => path.endsWith(suffix))
    || /:(?:streamGenerateContent|generateContent)$/.test(path)
}

export interface ModelRequestControlOptions {
  provider: ControlledProvider
  limits: ModelRequestLimits
  gate?: ConcurrencyGate
}

/**
 * 每凭据的稳定标识。
 *
 * 为什么不能一律取 Authorization：Qoder 的 COSY 与 CodeArts 的 SDK-HMAC 都是逐请求签名，
 * 同一个账号两次请求的 Authorization 并不相同。拿它做并发桶的 key 等于每个请求开一个新桶，
 * 线路的并发上限就永远不生效——表现出来的"限流没管用"其实是没有撞到任何桶。
 */
function credentialBucketIdentity(provider: ControlledProvider, headers: Headers): string {
  if (provider === 'qoder') {
    const cosyUser = headers.get('cosy-user')?.trim()
    if (cosyUser) return 'cosy-user:' + cosyUser
  }
  if (provider === 'codearts') {
    const auth = headers.get('authorization') ?? ''
    const accessMatch = /\bAccess=([^,\s]+)/.exec(auth)
    if (accessMatch?.[1]) return 'sdk-access:' + accessMatch[1]
    const token = headers.get('x-security-token')?.trim() || headers.get('x-auth-token')?.trim()
    if (token) return 'sdk-token:' + token
  }
  return headers.get('authorization') ?? headers.get('x-api-key') ?? ''
}

/** Hold a slot until EOF, cancel, abort or failure, never merely until response headers. */
export function createControlledModelFetch(baseFetch: typeof fetch, options: ModelRequestControlOptions): typeof fetch {
  const gate = options.gate ?? new ConcurrencyGate()
  const limit = options.limits.providers?.[options.provider] ?? options.limits.default ?? 0
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('Invalid provider concurrency limit')
  if (limit === 0) return baseFetch
  return async (input, init) => {
    if (!isModelRequest(input, init)) return baseFetch(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    // Token rotation intentionally starts a fresh credential scope. No secret is exposed or logged.
    const credential = credentialBucketIdentity(options.provider, headers)
    const key = options.provider + ':' + createHash('sha256').update(credential).digest('hex')
    gate.setLimit(key, limit)
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const queued = new AbortController()
    const abortQueue = () => queued.abort(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', abortQueue, { once: true })
    if (signal?.aborted) abortQueue()
    const timeout = options.limits.queueTimeoutMs ?? 120000
    const timer = timeout > 0 ? setTimeout(() => queued.abort(new DOMException('Provider concurrency queue timed out', 'TimeoutError')), timeout) : undefined
    let release: () => void
    try { release = await gate.acquire(key, queued.signal) }
    finally {
      if (timer) clearTimeout(timer)
      signal?.removeEventListener('abort', abortQueue)
      if (gate.inFlight(key) === 0) gate.setLimit(key, 0)
    }
    let done = false
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined
    const finish = () => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', abort)
      release()
      if (gate.inFlight(key) === 0) gate.setLimit(key, 0)
    }
    const abort = () => {
      const reason = signal?.reason ?? new DOMException('Aborted', 'AbortError')
      finish()
      if (reader) void reader.cancel(reason).catch(() => undefined).finally(() => { try { reader?.releaseLock() } catch {} })
      try { controller?.error(reason) } catch { /* already closed */ }
    }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      if (signal?.aborted) { abort(); throw signal.reason ?? new DOMException('Aborted', 'AbortError') }
      const response = await baseFetch(input, init)
      if (done) { void response.body?.cancel().catch(() => undefined); throw signal?.reason ?? new DOMException('Aborted', 'AbortError') }
      if (!response.body) { finish(); return response }
      reader = response.body.getReader()
      const body = new ReadableStream<Uint8Array>({
        start(c) { controller = c },
        async pull(c) {
          try {
            const chunk = await reader!.read()
            if (done) return
            if (chunk.done) { finish(); reader!.releaseLock(); c.close() }
            else c.enqueue(chunk.value)
          } catch (error) { finish(); try { reader!.releaseLock() } catch {} ; c.error(error) }
        },
        async cancel(reason) { finish(); try { await reader!.cancel(reason) } finally { reader!.releaseLock() } },
      }, { highWaterMark: 0 })
      const wrapped = new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
      // Preserve metadata read by redirect/fallback code without altering response body semantics.
      for (const name of ['url', 'redirected', 'type'] as const) Object.defineProperty(wrapped, name, { value: response[name] })
      return wrapped
    } catch (error) { finish(); throw error }
  }
}
