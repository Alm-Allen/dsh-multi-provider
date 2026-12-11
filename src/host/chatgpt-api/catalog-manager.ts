import type { ChatGptApiCatalogDto } from '../../shared/chatgpt-api-contracts.ts'
import { ScopedCatalogManager, type ScopedCatalogSnapshot } from '../common/scoped-catalog-manager.ts'
import { listChatGptApiModels } from './client.ts'
import { chatGptApiAccountKey, ChatGptApiAccountPool, type ChatGptApiPoolCredentials } from './account-pool.ts'
import {
  chatGptApiFallbackEntries,
  parsePersistedChatGptApiModelEntries,
  persistedChatGptApiModelRecord,
  type ChatGptApiModelEntry,
} from './model-catalog.ts'
import type { ChatGptApiSettingsStore } from './token-store.ts'
import { CHATGPT_API_CATALOG_TTL_MS, chatGptApiSafeDetail } from './types.ts'

export type ChatGptApiCatalogSnapshot = ScopedCatalogSnapshot<ChatGptApiModelEntry>

export interface ChatGptApiCatalogManagerOptions {
  fetchFn?: typeof fetch
  now?: () => number
  ttlMs?: number
  onChanged?: (entries: readonly ChatGptApiModelEntry[]) => void
}

/**
 * 端点 + Key 作用域内的实时模型目录，本地缓存优先。
 *
 * 目录按账号（Base URL + Key 的指纹）分开存在，所以换账号不会把上一个账号的
 * 列表当成自己的。暖机只读磁盘，网络刷新永远不挡这个答案。
 */
export class ChatGptApiCatalogManager extends ScopedCatalogManager<ChatGptApiModelEntry, ChatGptApiPoolCredentials> {
  constructor(
    pool: ChatGptApiAccountPool,
    _settingsStore: ChatGptApiSettingsStore,
    options: ChatGptApiCatalogManagerOptions = {},
  ) {
    super({
      providerId: 'chatgpt-api',
      defaultTtlMs: CHATGPT_API_CATALOG_TTL_MS,
      fallbackEntries: chatGptApiFallbackEntries,
      readCredentials: async () => (await pool.stableAccount())?.credentials ?? null,
      scopeOf: chatGptApiAccountKey,
      parsePersisted: parsePersistedChatGptApiModelEntries,
      serializeEntry: persistedChatGptApiModelRecord,
      fetchModels: (credentials, fetchFn) => listChatGptApiModels({ baseUrl: credentials.baseUrl, apiKey: credentials.apiKey, fetchFn }),
      safeErrorDetail: (error, credentials) => chatGptApiSafeDetail(error, credentials.apiKey),
      ...options,
    })
  }

  override dto(): ChatGptApiCatalogDto {
    return super.dto()
  }
}
