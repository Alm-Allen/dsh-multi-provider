import { catalogSnapshotPath } from '../common/catalog-snapshot.ts'
import { isRecord } from '../common/json-utils.ts'
import {
  OpenCodeScopedCatalogStore,
  buildOpenCodeModelOptionBase,
  clonePersistedOpenCodeEntries,
  findOpenCodeModel,
  mapOpenCodeArray,
  parseOpenCodeChatBase,
  type OpenCodeBaseModelEntry,
} from '../common/opencode-catalog.ts'
import {
  OPENCODE_ZEN_PROTOCOLS,
  OPENCODE_ZEN_PROVIDER_ID,
  OPENCODE_ZEN_REASONING_EFFORTS,
  type OpenCodeZenModelOption,
  type OpenCodeZenProtocol,
  type OpenCodeZenReasoningEffort,
} from '../../shared/opencode-zen-contracts.ts'
import { fetchOpenCodeZenModels } from './client.ts'
import { OPENCODE_ZEN_MODELS_URL, type OpenCodeZenCredentials } from './types.ts'
import type { OpenCodeZenSettings } from './token-store.ts'

export interface OpenCodeZenModelEntry extends OpenCodeBaseModelEntry<OpenCodeZenReasoningEffort, OpenCodeZenProtocol> {
  free: boolean
}

// 保持 OPENCODE_ZEN_PROTOCOLS 的顺序：同时声明多种形状的模型优先走 chat-completions。
const SUPPORTED_PROTOCOLS: readonly OpenCodeZenProtocol[] = [...OPENCODE_ZEN_PROTOCOLS]

function isFreePrice(value: unknown): boolean {
  if (value === 0 || value === '0') return true
  if (typeof value === 'string') return Number.parseFloat(value) === 0
  return false
}

/** 跳过唯一声明的形状本线路带不动的模型。 */
function protocolOf(raw: Record<string, unknown>): OpenCodeZenProtocol | null {
  const api = isRecord(raw.api) ? raw.api : {}
  for (const candidate of SUPPORTED_PROTOCOLS) {
    if (isRecord(api[candidate])) return candidate
  }
  return null
}

export function parseOpenCodeZenModelEntries(value: unknown): OpenCodeZenModelEntry[] | undefined {
  return mapOpenCodeArray(value, (raw, id) => {
    const protocol = protocolOf(raw)
    if (protocol === null) return null
    const cost = isRecord(raw.cost) && isRecord(raw.cost.text) && isRecord(raw.cost.text.input) ? raw.cost.text.input : {}
    return {
      ...parseOpenCodeChatBase(raw, id, OPENCODE_ZEN_REASONING_EFFORTS, 'live'),
      free: isFreePrice(cost.price),
      protocol,
    }
  }, true)
}

// 2026-11-29 读自公开目录（https://opencode.ai/zen/v1/models，110 条）。只留本线路带得动的形状；
// 免费档是这条线路存在的理由，所以排在前面。实时目录会整体替换它。
export const OPENCODE_ZEN_MODEL_CATALOG: readonly OpenCodeZenModelEntry[] = [
  { id: 'big-pickle', name: 'Big Pickle', description: null, canonicalId: null, contextWindow: 200_000, maxOutputTokens: 32_000, reasoningEfforts: [], supportsTools: true, supportsImages: false, free: true, protocol: 'chat-completions' },
  { id: 'mimo-v2.6-flash-free', name: 'MiMo-V2.6-Flash Free', description: null, canonicalId: 'xiaomi/mimo-v2.6-flash', contextWindow: 200_000, maxOutputTokens: 32_000, reasoningEfforts: [], supportsTools: true, supportsImages: true, free: true, protocol: 'chat-completions' },
  { id: 'deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free', description: null, canonicalId: 'deepseek/deepseek-v4.1-flash-1017', contextWindow: 200_000, maxOutputTokens: 32_000, reasoningEfforts: ['low', 'high', 'max'], supportsTools: true, supportsImages: true, free: true, protocol: 'chat-completions' },
  // The listing renamed this legacy wire id from Hy4 flash to Hy4.1 flash; its canonical_id and release_date still name the old generation.
  { id: 'hy4-flash-free', name: 'Hy4.1 flash Free', description: "Tencent's lower-cost Hy4 tier for everyday agent and productivity tasks, with image understanding and a 1M-token context window.", canonicalId: 'tencent/hy4-flash', contextWindow: 1_048_576, maxOutputTokens: 65_536, reasoningEfforts: ['high'], supportsTools: true, supportsImages: true, free: true, protocol: 'chat-completions' },
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', description: null, canonicalId: 'deepseek/deepseek-v4.1-flash-1017', contextWindow: 1_000_000, maxOutputTokens: 384_000, reasoningEfforts: ['low', 'high', 'max'], supportsTools: true, supportsImages: true, free: false, protocol: 'chat-completions' },
  { id: 'deepseek-v4.1-flash-fast', name: 'DeepSeek V4.1 Flash Fast', description: null, canonicalId: 'deepseek/deepseek-v4.1-flash-1214', contextWindow: 1_000_000, maxOutputTokens: 384_000, reasoningEfforts: ['low', 'high', 'max'], supportsTools: true, supportsImages: true, free: false, protocol: 'chat-completions' },
  { id: 'deepseek-v4.1-flash-ultra-fast', name: 'DeepSeek V4.1 Flash Ultra Fast', description: null, canonicalId: 'deepseek/deepseek-v4.1-flash-1017', contextWindow: 1_000_000, maxOutputTokens: 384_000, reasoningEfforts: ['low', 'high', 'max'], supportsTools: true, supportsImages: true, free: false, protocol: 'chat-completions' },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', description: null, canonicalId: 'deepseek/deepseek-v4-pro', contextWindow: 1_000_000, maxOutputTokens: 384_000, reasoningEfforts: ['high'], supportsTools: true, supportsImages: false, free: false, protocol: 'chat-completions' },
  { id: 'glm-5.3', name: 'GLM-5.3', description: null, canonicalId: 'zhipuai/glm-5.3', contextWindow: 1_000_000, maxOutputTokens: 131_072, reasoningEfforts: ['low', 'high'], supportsTools: true, supportsImages: false, free: false, protocol: 'chat-completions' },
  { id: 'glm-5.3-flash', name: 'GLM-5.3-Flash', description: null, canonicalId: 'zhipuai/glm-5.3-flash', contextWindow: 1_000_000, maxOutputTokens: 131_072, reasoningEfforts: ['low', 'high'], supportsTools: true, supportsImages: true, free: false, protocol: 'chat-completions' },
  // Transcribed from the public Zen listing (2026-12-22): both Claude 5.6 rows are Messages-only.
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', description: null, canonicalId: 'anthropic/claude-opus-5-6', contextWindow: 1_000_000, maxOutputTokens: 128_000, reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'], supportsTools: true, supportsImages: true, free: false, protocol: 'messages' },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', description: null, canonicalId: 'anthropic/claude-sonnet-5-6', contextWindow: 1_000_000, maxOutputTokens: 128_000, reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'], supportsTools: true, supportsImages: true, free: false, protocol: 'messages' },
]

export function persistedOpenCodeZenModelEntries(entries: readonly OpenCodeZenModelEntry[]): OpenCodeZenModelEntry[] {
  return clonePersistedOpenCodeEntries(entries)
}

export function parsePersistedOpenCodeZenModelEntries(value: unknown): OpenCodeZenModelEntry[] | undefined {
  return mapOpenCodeArray(value, (raw, id) => {
    if (typeof raw.protocol !== 'string' || !(SUPPORTED_PROTOCOLS as readonly string[]).includes(raw.protocol)) return null
    return {
      ...parseOpenCodeChatBase(raw, id, OPENCODE_ZEN_REASONING_EFFORTS, 'persisted', true),
      free: raw.free === true,
      protocol: raw.protocol as OpenCodeZenProtocol,
    }
  })
}

export function resolveOpenCodeZenModel(
  id: string,
  entries: readonly OpenCodeZenModelEntry[] = OPENCODE_ZEN_MODEL_CATALOG,
): OpenCodeZenModelEntry {
  return findOpenCodeModel(
    id,
    entries,
    'OpenCode Zen model "' + id + '" is not in the current catalog. Refresh the line settings.',
    OPENCODE_ZEN_MODEL_CATALOG,
  )
}

export function openCodeZenModelOptions(
  entries: readonly OpenCodeZenModelEntry[],
  settings: OpenCodeZenSettings,
): OpenCodeZenModelOption[] {
  return entries.map((entry) => ({
    ...buildOpenCodeModelOptionBase(entry, settings, { beforeEffort: entry.free ? ['free'] : undefined }),
    free: entry.free,
  }))
}

export class OpenCodeZenCatalogManager extends OpenCodeScopedCatalogStore<
  OpenCodeZenModelEntry,
  OpenCodeZenCredentials | null
> {
  constructor(ttlMs = 60_000) {
    super({
      providerId: OPENCODE_ZEN_PROVIDER_ID,
      ttlMs,
      initialEntries: () => [...OPENCODE_ZEN_MODEL_CATALOG],
      // Zen 目录是公开的：缓存作用域只区分带 Key 与不带 Key 两档，而不是每个 Key 一份。
      scopeOf: (credentials) => (credentials?.apiKey === null || credentials?.apiKey === undefined ? 'keyless' : 'keyed'),
      isCacheFresh: (_entries, fetchedAt, now, ttl) => fetchedAt > 0 && now - fetchedAt < ttl,
      parsePersisted: parsePersistedOpenCodeZenModelEntries,
      serializeEntries: persistedOpenCodeZenModelEntries,
      fetchRaw: (credentials, fetchFn) => fetchOpenCodeZenModels(credentials, fetchFn),
      parseLive: parseOpenCodeZenModelEntries,
      emptyErrorMessage: 'OpenCode Zen returned no usable chat models.',
    })
  }

  entriesNow(): readonly OpenCodeZenModelEntry[] {
    return this.entries
  }
}

export { catalogSnapshotPath, OPENCODE_ZEN_MODELS_URL }
