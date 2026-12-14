import { createHash } from 'node:crypto'
import { CODEX_MODEL_CATALOG } from '../../shared/model-catalog.ts'
import { boundedDiagnostic } from './context-budget-fetch.ts'
import { isHttpContextOverflow } from './context-overflow.ts'
import { isRecord } from './json-utils.ts'
import { isAuxiliaryRequest } from './prefix-request-coordinator.ts'

/** 保留请求里的原始 wire id，只有 OpenAI 自己的命名空间可以去掉。 */
export function gatewayGptId(id: string): string {
  return id.trim().toLowerCase().replace(/^openai\//, '')
}

export function gatewayReasoning(
  options: { model: string; purpose?: unknown }, effort: string | undefined,
): { reasoning?: { effort: string; summary?: 'auto' } } {
  if (!effort) return {}
  const id = gatewayGptId(options.model)
  const summary = effort !== 'none' && effort !== 'off' && !isAuxiliaryRequest(options)
    && CODEX_MODEL_CATALOG.some(entry => entry.id === id && entry.supportsReasoningSummary)
  return { reasoning: summary ? { effort, summary: 'auto' } : { effort } }
}

/** 只有明确的预流拒绝才值得去掉可选摘要重试。 */
export class GatewaySummaryRequests {
  private readonly refused = new Set<string>()

  async send(
    body: Record<string, unknown>, url: string, key: string, signal: AbortSignal,
    post: (serialized: string) => Promise<Response>, compaction = false,
  ): Promise<Response> {
    const reasoning = body.reasoning
    if (!isRecord(reasoning) || reasoning.summary !== 'auto') return post(JSON.stringify(body))
    const withoutSummary = () => {
      const rest = { ...reasoning }
      delete rest.summary
      return post(JSON.stringify({ ...body, reasoning: rest }))
    }
    if (compaction) return withoutSummary()
    const scope = createHash('sha256').update(JSON.stringify([url, key, body.model])).digest('hex')
    if (this.refused.has(scope)) return withoutSummary()
    const response = await post(JSON.stringify(body))
    if (response.status !== 400 && response.status !== 422) return response
    const detail = await boundedDiagnostic(response)
    if (!/\breasoning(?:[._ ]|["']\s*,\s*["'])summary\b|\breasoning summaries\b/i.test(detail)
      || isHttpContextOverflow(response.status, detail)) return response
    signal.throwIfAborted()
    await response.body?.cancel().catch(() => undefined)
    if (this.refused.size >= 256) this.refused.delete(this.refused.values().next().value!)
    this.refused.add(scope)
    return withoutSummary()
  }
}
