/**
 * Which historical reasoning a chat-wire line sends back as `reasoning_content`.
 *
 * DeepSeek keeps every historical reasoning turn when tools are present, so a
 * line that drops it makes the model re-derive its plan each step. Only the same
 * line and model's own reasoning is replayed — another model's trace would be
 * adopted as the model's own style.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function bareModel(model: string): string {
  const trimmed = model.trim().toLowerCase()
  return trimmed.slice(trimmed.lastIndexOf('/') + 1)
}

/**
 * Reasoning to attach to one assistant message on a chat wire, or null.
 *
 * CodeArts forwards the whole assistant message, so it can replay any model's own
 * reasoning. Every other chat wire stays limited to the families measured to keep
 * their historical reasoning: DeepSeek and MiniMax.
 */
export function chatReasoningReplayText(message: unknown, provider: string, model: string): string | null {
  if (!isRecord(message) || message.role !== 'assistant') return null
  const bare = bareModel(model)
  if (provider !== 'codearts' && !(bare.startsWith('deepseek') || bare.startsWith('minimax-m'))) return null
  const source = isRecord(message.source) ? message.source : undefined
  if (source?.kind !== 'model' || source.provider !== provider || source.model !== model) return null
  const parts: string[] = []
  for (const block of Array.isArray(message.content) ? message.content : []) {
    if (isRecord(block) && block.type === 'reasoning' && typeof block.text === 'string' && block.text !== '') parts.push(block.text)
  }
  return parts.length === 0 ? null : parts.join('')
}
