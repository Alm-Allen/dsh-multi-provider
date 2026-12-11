import { LONGCAT_PROVIDER_ID, LONGCAT_PROVIDER_NAME } from '../../shared/longcat-contracts.ts'

export const PROVIDER_ID = LONGCAT_PROVIDER_ID
export const PROVIDER_NAME = LONGCAT_PROVIDER_NAME

/**
 * Chat Completions 与 Responses 共用 `/openai/v1`，Anthropic Messages 在 `/anthropic`。
 * 路径按原样使用，不会再拼一次 `/v1`。
 */
export const LONGCAT_OPENAI_BASE = 'https://api.longcat.chat/openai/v1'
export const LONGCAT_ANTHROPIC_BASE = 'https://api.longcat.chat/anthropic'
export function longcatChatCompletionsUrl(): string {
  return LONGCAT_OPENAI_BASE + '/chat/completions'
}
/** 这条线路保留快照的那份实时清单。 */
export function longcatModelsUrl(): string {
  return LONGCAT_OPENAI_BASE + '/models'
}
export const LONGCAT_KEYS_URL = 'https://longcat.chat/platform/api_keys'
export const LONGCAT_DOCS_URL = 'https://longcat.chat/platform/docs/zh/api-docs'

export const LONGCAT_USER_AGENT = 'dsh-multi-provider (+https://github.com/alm-allen/dsh-multi-provider)'

export function longcatHeaders(apiKey: string): Record<string, string> {
  return {
    authorization: 'Bearer ' + apiKey,
    'content-type': 'application/json',
    'user-agent': LONGCAT_USER_AGENT,
  }
}
