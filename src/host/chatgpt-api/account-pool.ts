import path from 'node:path'
import { createHash } from 'node:crypto'
import { dshHomeDir } from '../common/home.ts'
import type { PoolAccountShape, PoolData } from '../common/account-pool.ts'
import type { CredentialStore } from '../token-store.ts'
import type { AccountRotationStrategy } from '../../shared/account-pool-contracts.ts'
import { normalizeChatGptApiBaseUrl, type ChatGptApiAccountSummaryDto } from '../../shared/chatgpt-api-contracts.ts'
import {
  EndpointKeyAccountPool,
  defaultEndpointAccountAlias,
  parseEndpointKeyPoolData,
} from '../common/endpoint-key-pool.ts'
import { PROVIDER_ID, PROVIDER_NAME } from './types.ts'

export interface ChatGptApiPoolCredentials {
  apiKey: string
  authenticatedAt: number
  baseUrl: string
}

export interface ChatGptApiPoolAccount extends PoolAccountShape<ChatGptApiPoolCredentials> {}

export function chatGptApiPoolPath(): string {
  return path.join(dshHomeDir(), 'storages', 'chatgpt-api-pool.json')
}

export function chatGptApiAccountKey(credentials: ChatGptApiPoolCredentials): string {
  return createHash('sha256').update(credentials.apiKey).update('\n').update(credentials.baseUrl).digest('hex')
}

const aliasFor = (credentials: ChatGptApiPoolCredentials, position: number) =>
  defaultEndpointAccountAlias(credentials.baseUrl, 'ChatGPT API', position)

function parseCredentials(value: unknown): ChatGptApiPoolCredentials | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : ''
  if (apiKey === '' || apiKey.length > 4096) return null
  const baseUrl = normalizeChatGptApiBaseUrl(record.baseUrl)
  if (!baseUrl.ok) return null
  return {
    apiKey,
    authenticatedAt: typeof record.authenticatedAt === 'number' && Number.isFinite(record.authenticatedAt) ? record.authenticatedAt : Date.now(),
    baseUrl: baseUrl.value,
  }
}

export function parseChatGptApiPoolData(value: unknown): PoolData<ChatGptApiPoolAccount> {
  return parseEndpointKeyPoolData(value, 'ChatGPT API', parseCredentials)
}

export interface ChatGptApiAccountPoolOptions {
  backend?: CredentialStore<PoolData<ChatGptApiPoolAccount>>
  maxAccounts?: number
}

export interface ChatGptApiSaveAccountInput {
  accountId?: string
  alias?: string
  baseUrl: string
  apiKey?: string
}

/**
 * 端点 + API Key 两条线路共用的号池形状（ChatGPT API 与 Claude API）。
 *
 * 存储文件、别名规则、池数据的解析与保存流程都在共享基座里；这条线路只声明
 * 自己的键、去重指纹与"新建/更新一条凭据"两件事。
 */
export class ChatGptApiAccountPool extends EndpointKeyAccountPool<
  ChatGptApiPoolCredentials,
  ChatGptApiPoolAccount,
  ChatGptApiAccountSummaryDto
> {
  constructor(options: ChatGptApiAccountPoolOptions = {}) {
    super({
      providerId: PROVIDER_ID,
      displayName: PROVIDER_NAME,
      poolFile: chatGptApiPoolPath(),
      keychainService: 'dsh-chatgpt-api-pool',
      parsePoolData: parseChatGptApiPoolData,
      dedupeKey: chatGptApiAccountKey,
      defaultAlias: aliasFor,
      createAccount: ({ id, alias, credentials, addedAt, isPrimary }) => ({ id, alias, credentials, addedAt, isPrimary }),
      emptyMessage: 'ChatGPT API 尚未配置账号，请先添加 Base URL 和 API Key。',
      extendSummary: (account, base) => ({ ...base, baseUrl: account.credentials.baseUrl }),
      ...(options.backend === undefined ? {} : { backend: options.backend }),
      ...(options.maxAccounts === undefined ? {} : { maxAccounts: options.maxAccounts }),
    })
  }

  /** 共享目录与连接默认值都读这一个账号。 */
  stableAccount(): Promise<ChatGptApiPoolAccount | null> { return this.readStableAccount(false) }
  accountForTest(accountId?: string): Promise<ChatGptApiPoolAccount | null> { return this.readAccountForTest(accountId, false) }
  currentStrategy(): Promise<AccountRotationStrategy> { return this.readRotationStrategy() }

  saveAccount(input: ChatGptApiSaveAccountInput): Promise<ChatGptApiPoolAccount> {
    return this.saveEndpointAccount(input, {
      normalizeBaseUrl: normalizeChatGptApiBaseUrl,
      keyOf: chatGptApiAccountKey,
      invalidKeyMessage: 'A valid ChatGPT API key is required.',
      notFoundMessage: 'The ChatGPT API account was not found.',
      duplicateMessage: 'This Base URL and API key are already configured.',
      rejectDuplicateOnAdd: true,
      buildNew: (apiKey, baseUrl) => ({ apiKey, authenticatedAt: Date.now(), baseUrl }),
      buildUpdated: (existing, apiKey, baseUrl) => ({
        apiKey: apiKey ?? existing.apiKey,
        authenticatedAt: apiKey === undefined ? existing.authenticatedAt : Date.now(),
        baseUrl,
      }),
    })
  }
}

/** Test seam: a standalone pool backed by an in-memory store. */
export function chatGptApiPoolWithBackend(
  backend: CredentialStore<PoolData<ChatGptApiPoolAccount>>,
): ChatGptApiAccountPool {
  return new ChatGptApiAccountPool({ backend })
}
