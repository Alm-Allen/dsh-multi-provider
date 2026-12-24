import {
  extractSystemText,
  formatToolUpdateNotice,
  type ContentBlock,
  type GenerateOptions,
  type Message,
} from '../common/llm-compat.ts'
import {
  attachmentLabel,
  imageBlockToInline,
  unavailableImageText,
  type ResolvedRequestImages,
} from '../common/request-images.ts'

export function isRelayOneRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export const relayOneString = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined
export const relayOneNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
export function relayOneArgsText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return '{}'
  try { return JSON.stringify(value) } catch { return '{}' }
}
export function relayOneSafeJson(value: string): unknown {
  try { return JSON.parse(value) as unknown } catch { return undefined }
}
export function relayOneValidArguments(value: string): boolean {
  const parsed = relayOneSafeJson(value === '' ? '{}' : value)
  return isRelayOneRecord(parsed)
}
export function relayOneTextOf(content: unknown): string {
  if (typeof content === 'string') return content.replace(/\0/g, '')
  if (!Array.isArray(content)) return ''
  return content.map(block => {
    if (!isRelayOneRecord(block)) return ''
    if ((block.type === 'text' || block.type === 'reasoning') && typeof block.text === 'string') return block.text.replace(/\0/g, '')
    if (block.type === 'tool-result') return relayOneTextOf(block.content)
    if (block.type === 'image') return '[image: ' + (attachmentLabel(block) ?? 'attached image') + ']'
    return ''
  }).filter(Boolean).join('\n')
}
export function relayOneToolResult(message: Message): ContentBlock & { type: 'tool-result' } | undefined {
  return message.content.find((block): block is ContentBlock & { type: 'tool-result' } => block.type === 'tool-result')
}
export function relayOneInstructionText(message: Message): string {
  const toolNotice = formatToolUpdateNotice(message.content)
  const filtered = message.content.filter(block => block.type !== 'tool-addition' && block.type !== 'tool-removal')
  const extracted = message.role === 'system'
    ? extractSystemText(filtered, value => value.replace(/\0/g, ''))
    : ''
  const text = extracted !== '' ? extracted : relayOneTextOf(filtered).trim()
  return [toolNotice, text].filter(Boolean).join('\n\n')
}
export function relayOneLeadingInstructionEndIndex(messages: readonly Message[]): number {
  let end = 0
  while (end < messages.length && (messages[end]?.role === 'system' || messages[end]?.role === 'developer')) {
    end += 1
  }
  return end
}
export function relayOneSystemText(options: GenerateOptions): string {
  const parts = [typeof options.system === 'string' ? options.system.trim() : '']
  const leadingEnd = relayOneLeadingInstructionEndIndex(options.messages)
  for (let index = 0; index < leadingEnd; index += 1) {
    const text = relayOneInstructionText(options.messages[index]!)
    if (text !== '') parts.push(text)
  }
  return parts.filter(Boolean).join('\n\n')
}
/**
 * 回放一条 assistant 消息原本的输出项。
 *
 * 为什么还要比对 provider / model：历史里可能混着换过线路或换过模型的回合，
 * 把别家模型的 function_call 原样回放给当前上游，轻则被拒，重则让模型
 * 把上一次的形状当成自己的输出继续照抄。拿不准（来源没记录）时按兼容放行。
 */
function originModelMatches(
  message: Message,
  response: Record<string, unknown> | undefined,
  expectedModel?: string,
): boolean {
  if (expectedModel === undefined || expectedModel.trim() === '') return true
  const origin = relayOneString(response?.model)
    ?? relayOneString((message.source as { model?: unknown } | undefined)?.model)
  return origin === undefined || origin.trim().toLowerCase() === expectedModel.trim().toLowerCase()
}

export function relayOneReplayOutputItems(
  message: Message,
  expected?: { readonly provider?: string; readonly model?: string },
): Record<string, unknown>[] | null {
  if (message.source?.kind !== 'model') return null
  const replay = message.source.replayState
  if (!isRelayOneRecord(replay)) return null
  const response = isRelayOneRecord(replay.response) ? replay.response : undefined
  if (expected?.provider !== undefined && expected.provider.trim() !== '') {
    const want = expected.provider.trim()
    const sourceProvider = relayOneString((message.source as { provider?: unknown }).provider)
    const replayProvider = relayOneString(response?.provider)
    if (sourceProvider !== undefined && sourceProvider !== want) return null
    if (replayProvider !== undefined && replayProvider !== want) return null
  }
  if (!originModelMatches(message, response, expected?.model)) return null
  const items = Array.isArray(replay.outputItems) ? replay.outputItems
    : response !== undefined && Array.isArray(response.outputItems) ? response.outputItems : null
  if (items === null) return null
  return structuredClone(items.filter(isRelayOneRecord))
}

/**
 * 回放本线路自己写下的 Messages 块。
 *
 * 同一条 assistant 消息在两条 OpenCode 线路上都会被复用，所以 provider 与模型的比对
 * 必须在这里落下：只按 `blocks` 的形状回放，会把另一条线路（或同一线路换过的模型）
 * 的 tool_use 原样当成这次对话的历史。
 */
export function relayOneReplayBlocks(
  message: Message,
  expectedProvider = 'relayone',
  expectedModel?: string,
): (Record<string, unknown> | null)[] | null {
  if (message.source?.kind !== 'model' || !isRelayOneRecord(message.source.replayState)) return null
  const sourceProvider = relayOneString((message.source as { provider?: unknown }).provider)
  if (sourceProvider !== undefined && sourceProvider !== expectedProvider) return null
  const replay = message.source.replayState
  const response = isRelayOneRecord(replay.response) ? replay.response : undefined
  if (response?.provider !== expectedProvider || !Array.isArray(replay.blocks)) return null
  if (!originModelMatches(message, response, expectedModel)) return null
  return replay.blocks.map(block => isRelayOneRecord(block) ? structuredClone(block) : null)
}
export function relayOneImageParts(
  content: readonly ContentBlock[],
  images: ResolvedRequestImages,
  accepted: boolean,
): Array<{ mediaType: string; data: string } | { unavailable: string }> {
  const result: Array<{ mediaType: string; data: string } | { unavailable: string }> = []
  for (const block of content) {
    if (block.type !== 'image') continue
    if (!accepted) {
      result.push({ unavailable: '[image omitted: the selected MOSSBRIDGE model does not declare image input]' })
      continue
    }
    const inline = imageBlockToInline(block as unknown as Record<string, unknown>, images)
    result.push(inline ?? { unavailable: unavailableImageText(block as unknown as Record<string, unknown>) })
  }
  return result
}
export function relayOneEffort(
  options: GenerateOptions,
  configured: string | null,
  supported: readonly string[],
): string | undefined {
  const requested = typeof options.reasoningEffort === 'string' && options.reasoningEffort.trim() !== ''
    ? options.reasoningEffort.trim() : configured
  return requested !== null && requested !== undefined && supported.includes(requested) ? requested : undefined
}
