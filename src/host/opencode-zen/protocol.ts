/**
 * Zen 在自己的目录里为每个模型点名一种线形状。形状决定 URL 与解析器，
 * 绝不从模型名猜形状。
 */
import type { GenerateOptions } from '../common/llm-compat.ts'
import type { ResolvedRequestImages } from '../common/request-images.ts'
import type { OpenCodeZenProtocol } from '../../shared/opencode-zen-contracts.ts'
import { buildOpenCodeZenChatRequest } from './mapper.ts'
import { buildOpenCodeZenMessagesRequest, createOpenCodeZenMessagesDriver } from './mapper-messages.ts'
import { buildOpenCodeZenResponsesRequest } from './mapper-responses.ts'
import { createOpenCodeZenChatDriver, type OpenCodeZenLineDriver } from './mapper-shared.ts'
import type { OpenCodeZenModelEntry } from './model-catalog.ts'
import type { OpenCodeZenSettings } from './token-store.ts'
import { OPENCODE_ZEN_CHAT_URL, OPENCODE_ZEN_MESSAGES_URL, OPENCODE_ZEN_RESPONSES_URL } from './types.ts'

export function openCodeZenProtocolTarget(protocol: OpenCodeZenProtocol, options: GenerateOptions, images: ResolvedRequestImages, entry: OpenCodeZenModelEntry, settings: OpenCodeZenSettings): { url: string; body: Record<string, unknown> } {
  if (protocol === 'responses') return { url: OPENCODE_ZEN_RESPONSES_URL, body: buildOpenCodeZenResponsesRequest(options, images, entry, settings) }
  if (protocol === 'messages') return { url: OPENCODE_ZEN_MESSAGES_URL, body: buildOpenCodeZenMessagesRequest(options, images, entry, settings) }
  return { url: OPENCODE_ZEN_CHAT_URL, body: buildOpenCodeZenChatRequest(options, images, entry, settings) }
}

export function createOpenCodeZenLineDriver(protocol: OpenCodeZenProtocol): OpenCodeZenLineDriver {
  return protocol === 'messages' ? createOpenCodeZenMessagesDriver() : createOpenCodeZenChatDriver()
}

/**
 * 目录里点名了形状、但账号用不了的模型，回答方式同未知路由。
 * 只有这种回答才降级到 chat 形状；上下文长度类的 400 必须原样交给调用方。
 */
export function isOpenCodeZenProtocolUnsupported(status: number, detail: string): boolean {
  if (status === 404) return !/(?:model|deployment).*(?:not found|does not exist|unknown)|unknown model/i.test(detail)
  if (status === 405 || status === 415) return true
  if (status !== 400 && status !== 422) return false
  if (/context length|maximum context|too many tokens|max_tokens|max_output_tokens/i.test(detail)) return false
  return /unsupported (?:api|protocol|endpoint)|not supported|unknown (?:api|protocol|endpoint)|no route|method not allowed/i.test(detail)
}
