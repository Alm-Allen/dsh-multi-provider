import { compactionThresholdTokens, isCompactionThresholdPercent } from '../shared/compaction-threshold.ts'
import { isRecord } from './common/json-utils.ts'
import type { Message } from './common/llm-compat.ts'

/** Model/catalog facts that govern Codex Responses remote compaction v2. */
export interface CodexRemoteCompactionCapabilities {
  contextWindow?: number | null
  autoCompactTokenLimit?: number | null
  compactionThresholdPercent?: number | null
  compHash?: string | null
}

/** An opaque server checkpoint plus the model configuration that minted it. */
export interface CodexRemoteCompactionCheckpoint {
  item: Record<string, unknown>
  model: string
  compHash?: string
}

/**
 * 上一请求的服务端输入计数与本地估算，随回答写入回放状态
 * 本地估算会高估加密推理与 CJK 文本，整段重估会让长会话远早于窗口触发压缩
 */
export interface CodexContextAnchor {
  /** 服务端报告的整段 input_tokens，含缓存 token */
  inputTokens: number
  /** 对实际发出请求调用 estimateCodexPayloadTokens 的结果 */
  payloadTokens: number
}

let rejected = false

/** Whether the Codex line currently owns compaction instead of DSH. */
export function codexRemoteCompactionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (rejected) return false
  const raw = (env.DSH_CODEX_REMOTE_COMPACTION ?? '').trim().toLowerCase()
  return !['0', 'false', 'no', 'off', 'none'].includes(raw)
}

/** A definite protocol refusal disables remote compaction until restart. */
export function noteCodexRemoteCompactionFailure(error: unknown): boolean {
  const value = typeof error === 'object' && error !== null ? error as Record<string, unknown> : {}
  const failure = isRecord(value.failure) ? value.failure : undefined
  const status = typeof value.status === 'number'
    ? value.status
    : typeof failure?.status === 'number' ? failure.status : undefined
  if (status !== 400 && status !== 404 && status !== 405 && status !== 422 && value.code !== 'NOT_FOUND') return false
  rejected = true
  return true
}

/** Test seam; production resets only by restarting the host. */
export function resetCodexRemoteCompaction(): void {
  rejected = false
}

// 指定百分比时使用本次请求的有效窗口，恢复默认后再按目录与 80% 中的较小值触发
export function codexRemoteCompactionThreshold(
  capabilities: CodexRemoteCompactionCapabilities,
): number | null {
  const window = positive(capabilities.contextWindow)
  const automatic = positive(capabilities.autoCompactTokenLimit)
  if (window === null) return automatic
  if (isCompactionThresholdPercent(capabilities.compactionThresholdPercent)) {
    return compactionThresholdTokens(window, capabilities.compactionThresholdPercent)
  }
  const threshold = compactionThresholdTokens(window)
  return automatic === null ? threshold : Math.min(automatic, threshold)
}

/** Conservative, transport-independent estimate used only to schedule compaction. */
export function estimateCodexPayloadTokens(payload: Record<string, unknown>): number {
  let imageTokens = 0
  const text = JSON.stringify([payload.instructions, payload.input, payload.tools], function (key, value: unknown) {
    if (key === 'image_url' && this.type === 'input_image' && typeof value === 'string'
      && /^data:image\/[^,]*;base64,/i.test(value.slice(0, 128))) {
      // Transfer size depends on compression. Budget visual input without decoding or copying the image.
      imageTokens += this.detail === 'low' ? 256 : 2048
      return ''
    }
    return value
  }) ?? ''
  let ascii = 0
  let nonAscii = 0
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) <= 0x7f) ascii += 1
    else nonAscii += 1
  }
  return Math.ceil(ascii / 4) + nonAscii + imageTokens
}

export function shouldCompactCodexPayload(
  payload: Record<string, unknown>,
  capabilities: CodexRemoteCompactionCapabilities,
  env: NodeJS.ProcessEnv = process.env,
  anchor: CodexContextAnchor | null = null,
): boolean {
  if (!codexRemoteCompactionEnabled(env)) return false
  return shouldCompactCodexTokens(codexCompactionPressure(estimateCodexPayloadTokens(payload), anchor), capabilities, env)
}

/** 以指定 token 数判断是否达到原生压缩阈值 */
export function shouldCompactCodexTokens(
  tokens: number,
  capabilities: CodexRemoteCompactionCapabilities,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!codexRemoteCompactionEnabled(env)) return false
  const threshold = codexRemoteCompactionThreshold(capabilities)
  return threshold !== null && tokens >= threshold
}

/**
 * 下一请求预计占用的 token：上一请求服务端计数加上之后的估算增量
 * 无锚点（首请求、刚生成 checkpoint、换模型）时保留完整保守估算
 */
export function codexCompactionPressure(payloadTokens: number, anchor: CodexContextAnchor | null): number {
  if (anchor === null) return payloadTokens
  const growth = payloadTokens - anchor.payloadTokens
  if (growth >= 0) return anchor.inputTokens + growth
  // 请求缩小时只按服务端计数与本地估算的比例折减，不能多扣
  const ratio = anchor.payloadTokens > 0 ? Math.min(1, anchor.inputTokens / anchor.payloadTokens) : 1
  return Math.max(0, Math.round(anchor.inputTokens + growth * ratio))
}

/**
 * 最新回答写入的锚点，只认本线路本模型生成的回答
 * 旧回答无法描述当前历史，换模型或跨线路回答都必须使锚点失效
 */
export function latestCodexContextAnchor(
  messages: readonly Message[],
  model: string,
  provider: string = 'codex-chatgpt',
): CodexContextAnchor | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!
    if (message.role !== 'assistant') continue
    if (message.source?.kind !== 'model') return null
    const sourceProvider = (message.source as { provider?: unknown }).provider
    if (sourceProvider !== undefined && sourceProvider !== provider) return null
    const response = record(record(message.source.replayState)?.response)
    if (response === null || response.model !== model) return null
    if (response.provider !== undefined && response.provider !== provider) return null
    return codexContextAnchorFromMetadata(response.contextAnchor)
  }
  return null
}

export function codexContextAnchorFromMetadata(value: unknown): CodexContextAnchor | null {
  const metadata = record(value)
  const inputTokens = positive(metadata?.inputTokens)
  const payloadTokens = positive(metadata?.payloadTokens)
  return inputTokens === null || payloadTokens === null ? null : { inputTokens, payloadTokens }
}

/** Official Codex remote-v2 uses an input item, not public /responses/compact. */
export function withCodexCompactionTrigger(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const input = Array.isArray(payload.input) ? payload.input : []
  return { ...payload, input: [...input, { type: 'compaction_trigger' }] }
}

/** Keep the static head and the latest user turn around a fresh checkpoint. */
export function projectFreshCodexCompaction<T extends Record<string, unknown>>(
  payload: T,
  checkpoint: CodexRemoteCompactionCheckpoint,
): T {
  const input = Array.isArray(payload.input)
    ? payload.input.filter((item): item is Record<string, unknown> => isRecord(item))
    : []
  let firstUser = -1
  let latestUser = -1
  for (let index = 0; index < input.length; index += 1) {
    if (!isUserItem(input[index]!)) continue
    if (firstUser < 0) firstUser = index
    latestUser = index
  }
  // 压缩点之前的旧回合、工具调用与工具结果都已被 checkpoint 取代，只剩 developer 与 system
  // 消息（系统提示本体）必须继续随请求发出
  const head = firstUser < 0 ? [] : input.slice(0, firstUser).filter(item =>
    // Lite 把工具声明放在 input 的 `additional_tools` 项里，而不是顶层 tools 字段。
    // 丢掉它会让压缩后的第一条回答没有任何可调用工具。
    item.type === 'additional_tools'
    || (item.type === 'message' && (item.role === 'developer' || item.role === 'system')))
  const tail = latestUser < 0 ? [] : input.slice(latestUser)
  return { ...payload, input: [...head, structuredClone(checkpoint.item), ...tail] } as T
}

/** Latest valid checkpoint in the persisted DSH transcript, if one exists. */
export function latestCodexCompaction(
  messages: readonly Message[],
  model: string,
  compHash: string | null | undefined,
): { index: number; checkpoint: CodexRemoteCompactionCheckpoint } | null {
  if (!codexRemoteCompactionEnabled()) return null
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!
    if (message.role !== 'assistant' || message.source?.kind !== 'model') continue
    const replay = record(message.source.replayState)
    const response = record(replay?.response)
    const metadata = record(response?.nativeCompaction)
    const checkpoint = checkpointFromMetadata(metadata, model, compHash)
    if (checkpoint !== null) return { index, checkpoint }
  }
  return null
}

/** Read a checkpoint only when its model configuration remains compatible. */
export function checkpointFromMetadata(
  metadata: Record<string, unknown> | null,
  model: string,
  compHash: string | null | undefined,
): CodexRemoteCompactionCheckpoint | null {
  if (metadata === null || metadata.model !== model || !isCompactionItem(metadata.item)) return null
  const mintedHash = typeof metadata.compHash === 'string' ? metadata.compHash : undefined
  if (mintedHash !== undefined && compHash != null && mintedHash !== compHash) return null
  return {
    item: structuredClone(metadata.item),
    model,
    ...(mintedHash === undefined ? {} : { compHash: mintedHash }),
  }
}

/** Extract exactly one opaque compaction item from a completed remote-v2 stream. */
export function checkpointFromOutputItems(
  items: readonly unknown[],
  model: string,
  compHash: string | null | undefined,
): CodexRemoteCompactionCheckpoint | null {
  const found = items.filter(isCompactionItem)
  if (found.length !== 1) return null
  return {
    item: structuredClone(found[0]!),
    model,
    ...(compHash == null ? {} : { compHash }),
  }
}

/** Finish-chunk metadata persisted on the ordinary assistant answer. */
export function codexCompactionReplayMetadata(
  checkpoint: CodexRemoteCompactionCheckpoint,
): Record<string, unknown> {
  return {
    model: checkpoint.model,
    ...(checkpoint.compHash === undefined ? {} : { compHash: checkpoint.compHash }),
    item: structuredClone(checkpoint.item),
  }
}

export function isCompactionItem(value: unknown): value is Record<string, unknown> {
  return isRecord(value)
    && value.type === 'compaction'
    && typeof value.encrypted_content === 'string'
    && value.encrypted_content.trim().length > 0
}

function isUserItem(item: Record<string, unknown>): boolean {
  return item.role === 'user' && (item.type === undefined || item.type === 'message')
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}

function record(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}
