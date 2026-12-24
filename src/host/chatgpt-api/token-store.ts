import { isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import path from 'node:path'
import { isRecord } from '../common/json-utils.ts'
import { dshHomeDir } from '../common/home.ts'
import { mergeContextWindowOverrides, type ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import {
  VerifiedJsonSettingsStore,
  parseNullableModelIdList,
  parsePositiveContextOverrides,
} from '../platform-token-store.ts'
import {
  CHATGPT_API_DEFAULT_BASE_URL,
  isChatGptApiCacheTtl,
  isChatGptApiReasoningEffort,
  isChatGptApiReasoningSummary,
  isChatGptApiVerbosity,
  normalizeChatGptApiBaseUrl,
  type ChatGptApiCacheTtl,
  type ChatGptApiReasoningEffort,
  type ChatGptApiReasoningSummary,
  type ChatGptApiVerbosity,
} from '../../shared/chatgpt-api-contracts.ts'

export interface ChatGptApiSettings {
  enabled: boolean
  /** 规范化后的端点：始终是带可选路径前缀的合法 http(s) 源。 */
  baseUrl: string
  /** null 表示全部实时模型；[] 表示用户显式关掉了全部。 */
  enabledModelIds: string[] | null
  contextWindowOverrides: Record<string, number>
  compactionThresholdPercent?: number | null
  defaultReasoningEffort: ChatGptApiReasoningEffort | null
  /** null 关闭推理摘要；auto 让模型自己选详细程度。 */
  reasoningSummary: ChatGptApiReasoningSummary | null
  /** null 时 text.verbosity 走模型默认值。 */
  verbosity: ChatGptApiVerbosity | null
  /** 账号有优先通道时发送 service_tier=priority。 */
  fastMode: boolean
  serverCompaction: boolean
  /** auto 走模型默认；30m/12h 在 5.6+ 上用 prompt_cache_options，24h 在旧模型上用 retention。 */
  cacheTtl: ChatGptApiCacheTtl
}

export interface ChatGptApiSettingsPatch {
  enabled?: boolean
  baseUrl?: string | null
  enabledModelIds?: string[]
  contextWindowOverrides?: ContextWindowOverridePatch
  compactionThresholdPercent?: number | null
  defaultReasoningEffort?: ChatGptApiReasoningEffort | null
  reasoningSummary?: ChatGptApiReasoningSummary | null
  verbosity?: ChatGptApiVerbosity | null
  fastMode?: boolean
  serverCompaction?: boolean
  cacheTtl?: ChatGptApiCacheTtl
}

export function chatGptApiSettingsPath(): string {
  return path.join(dshHomeDir(), 'storages', 'chatgpt-api-settings.json')
}

export function defaultChatGptApiSettings(): ChatGptApiSettings {
  return {
    enabled: true,
    baseUrl: CHATGPT_API_DEFAULT_BASE_URL,
    enabledModelIds: null,
    contextWindowOverrides: {},
    compactionThresholdPercent: null,
    defaultReasoningEffort: null,
    reasoningSummary: 'auto',
    verbosity: null,
    fastMode: false,
    serverCompaction: true,
    cacheTtl: 'auto',
  }
}

export function parseChatGptApiSettings(value: unknown): ChatGptApiSettings {
  const fallback = defaultChatGptApiSettings()
  if (!isRecord(value)) return fallback
  const baseUrl = normalizeChatGptApiBaseUrl(value.baseUrl)
  return {
    enabled: value.enabled !== false,
    baseUrl: baseUrl.ok ? baseUrl.value : fallback.baseUrl,
    enabledModelIds: parseNullableModelIdList(value.enabledModelIds),
    contextWindowOverrides: parsePositiveContextOverrides(value.contextWindowOverrides, 10_000_000),
    compactionThresholdPercent: isCompactionThresholdPercent(value.compactionThresholdPercent) ? value.compactionThresholdPercent : null,
    defaultReasoningEffort: isChatGptApiReasoningEffort(value.defaultReasoningEffort) ? value.defaultReasoningEffort : null,
    reasoningSummary: value.reasoningSummary === null
      ? null
      : isChatGptApiReasoningSummary(value.reasoningSummary) ? value.reasoningSummary : fallback.reasoningSummary,
    verbosity: isChatGptApiVerbosity(value.verbosity) ? value.verbosity : null,
    fastMode: value.fastMode === true,
    serverCompaction: value.serverCompaction !== false,
    cacheTtl: isChatGptApiCacheTtl(value.cacheTtl) ? value.cacheTtl : fallback.cacheTtl,
  }
}

export function mergeChatGptApiSettings(current: ChatGptApiSettings, patch: ChatGptApiSettingsPatch): ChatGptApiSettings {
  return parseChatGptApiSettings({
    ...current,
    ...patch,
    baseUrl: patch.baseUrl === undefined ? current.baseUrl : patch.baseUrl === null ? CHATGPT_API_DEFAULT_BASE_URL : patch.baseUrl,
    compactionThresholdPercent: patch.compactionThresholdPercent === undefined ? current.compactionThresholdPercent : patch.compactionThresholdPercent,
    contextWindowOverrides: patch.contextWindowOverrides === undefined
      ? current.contextWindowOverrides
      : mergeContextWindowOverrides(current.contextWindowOverrides, patch.contextWindowOverrides),
    enabledModelIds: patch.enabledModelIds === undefined ? current.enabledModelIds : patch.enabledModelIds,
    defaultReasoningEffort: patch.defaultReasoningEffort === undefined ? current.defaultReasoningEffort : patch.defaultReasoningEffort,
    reasoningSummary: patch.reasoningSummary === undefined ? current.reasoningSummary : patch.reasoningSummary,
    verbosity: patch.verbosity === undefined ? current.verbosity : patch.verbosity,
    cacheTtl: patch.cacheTtl === undefined ? current.cacheTtl : patch.cacheTtl,
  })
}

/**
 * 设置文件的读写交给共享实现：写入走独占权限的临时文件再改名，读回校验不一致
 * 就报错，同一文件的并发写入串行化。这条线路只提供解析、默认值与合并三件事。
 */
export class ChatGptApiSettingsStore extends VerifiedJsonSettingsStore<ChatGptApiSettings, ChatGptApiSettingsPatch> {
  constructor(filePath: string = chatGptApiSettingsPath()) {
    super({
      filePath,
      defaults: defaultChatGptApiSettings,
      parse: parseChatGptApiSettings,
      merge: mergeChatGptApiSettings,
      verifyFailedMessage: () => 'ChatGPT API settings write verification failed.',
    })
  }
  update(patch: ChatGptApiSettingsPatch): Promise<ChatGptApiSettings> { return this.updateSerialized(patch) }
}
