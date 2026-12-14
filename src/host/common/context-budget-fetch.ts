/**
 * Recover a rejected input+output budget without dropping model-visible history.
 * Only explicit wire output controls and provider-confirmed counts qualify.
 * HTTP success/SSE, auth, quota, and byte-limit failures retain their old paths.
 */
export interface ContextBudgetRecoveryOptions {
  /**
   * 自定义 JSON 序列化器。带请求签名的线路（如 CodeArts 的 SDK-HMAC）在重试前
   * 必须用新的 body 重算签名，否则重试请求会被上游按签名不符拒绝。
   */
  readonly serializeBody?: (body: Record<string, unknown>) => string
}

export function fetchWithContextBudgetRecovery(
  fetchFn: typeof fetch,
  options?: ContextBudgetRecoveryOptions,
): typeof fetch {
  return async (input, init) => {
    const response = await fetchFn(input, init)
    if (response.status !== 400 && response.status !== 422) return response
    if (typeof init?.body !== 'string') return response
    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(init.body)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return response
      body = parsed as Record<string, unknown>
    } catch { return response }
    const keys = ['max_tokens', 'max_completion_tokens', 'max_output_tokens'].filter(key => key in body)
    if (keys.length !== 1) return response
    const key = keys[0]!
    const requested = body[key]
    if (typeof requested !== 'number' || !Number.isSafeInteger(requested) || requested <= 0) return response
    const detail = await boundedDiagnostic(response)
    const reduced = reducedOutputBudget(detail, requested)
    if (reduced === undefined) return response
    // Explicit Anthropic thinking budgets must remain strictly below max_tokens.
    // Do not invent a new thinking mode or modify the user's reasoning preference.
    const thinking = body.thinking
    if (typeof thinking === 'object' && thinking !== null) {
      const budget = (thinking as Record<string, unknown>).budget_tokens
      if (typeof budget === 'number' && reduced <= budget) return response
    }
    init.signal?.throwIfAborted()
    await response.body?.cancel().catch(() => undefined)
    const nextBody = { ...body, [key]: reduced }
    const serialized = options?.serializeBody !== undefined ? options.serializeBody(nextBody) : JSON.stringify(nextBody)
    return fetchFn(input, { ...init, body: serialized })
  }
}

/** Read a bounded clone so a non-recoverable refusal remains readable by its owner. */
export async function boundedDiagnostic(response: Response): Promise<string> {
  const reader = response.clone().body?.getReader()
  if (reader === undefined) return ''
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      size += value.byteLength
      if (size > 16_384) return ''
      text += decoder.decode(value, { stream: true })
    }
  } catch { return '' } finally { void reader.cancel().catch(() => undefined) }
}

function diagnosticMessage(value: unknown, depth = 0): string | undefined {
  if (depth > 4) return undefined
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const fields = value as Record<string, unknown>
  return diagnosticMessage(fields.error, depth + 1) ?? diagnosticMessage(fields.message, depth + 1)
}

/** Never infer capacity from a model name or from an echoed request. */
function reducedOutputBudget(detail: string, requested: number): number | undefined {
  let message: string | undefined
  try { message = diagnosticMessage(JSON.parse(detail)) } catch { message = detail }
  if (message === undefined) return undefined
  // 两种上游形状都读：OpenAI 给出 窗口/合计/输入/输出 四段，
  // Anthropic 只给 "输入 + max_tokens > 窗口" 三段。少认一种就少恢复一条线路。
  const openAiMatch = /maximum context length is ([\d,]+) tokens[\s\S]*?requested ([\d,]+) tokens[\s\S]*?\(([\d,]+) in the messages, ([\d,]+) in the completion\)/i.exec(message)
  let window: number | undefined
  let prompt: number | undefined
  let completion: number | undefined
  if (openAiMatch !== null) {
    const [w, total, p, c] = openAiMatch.slice(1).map(value => Number(value.replaceAll(',', '')))
    if (![w, total, p, c].every(value => Number.isSafeInteger(value) && value! > 0)) return undefined
    if (p! + c! !== total) return undefined
    window = w
    prompt = p
    completion = c
  } else {
    const anthropicMatch = /input length and `?max_tokens`? exceed context limit:\s*([\d,]+)\s*\+\s*([\d,]+)\s*>\s*([\d,]+)/i.exec(message)
    if (anthropicMatch === null) return undefined
    const [p, c, w] = anthropicMatch.slice(1).map(value => Number(value.replaceAll(',', '')))
    if (![w, p, c].every(value => Number.isSafeInteger(value) && value! > 0)) return undefined
    window = w
    prompt = p
    completion = c
  }
  if (completion !== requested || prompt! + completion! <= window!) return undefined
  const available = window! - prompt! - 1024
  // Keep a useful output budget; a nearly full prompt belongs to host compaction.
  return available >= 1024 && available < requested ? available : undefined
}
