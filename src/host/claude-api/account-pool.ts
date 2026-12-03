/**
 * Claude API 线路的号池。
 *
 * 走共享的 `AccountPoolCore`：加密存储、可用性、轮转策略、429 冷却与按账号的认证失败
 * 都由它管，本文件只回答「Claude API 的凭据长什么样、旧版单凭据怎么投影进来」。
 *
 * 与兄弟线路不同的一点：**端点属于账号，不属于线路设置**。同一个 Key 打到官方主机和
 * 打到网关是两个不同的上游账号——模型目录、提示缓存、上下文窗口都按端点分开算，
 * 所以 baseUrl 存在每一行的凭据里，`claudeApiCredentialFingerprint(credentials, baseUrl)`
 * 的第二个参数因此总是这一行自己的端点。
 *
 * 号池出现之前的那份单凭据（凭据库 + 设置里的 baseUrl）作为「主账号」投影进来读，
 * 主账号的每次写入再镜像回去，所以旧安装升级后不会看不到自己的登录态。
 */

import path from 'node:path'
import { dshHomeDir } from '../common/home.ts'
import {
  AccountPoolCore,
  normalizeRotationStrategy,
  type AccountPoolHooks,
  type PoolAccountShape,
  type PoolData,
} from '../common/account-pool.ts'
import type { CredentialStore } from '../token-store.ts'
import type { AccountRotationStrategy } from '../../shared/account-pool-contracts.ts'
import {
  normalizeClaudeApiBaseUrl,
  type ClaudeApiAccountInputDto,
  type ClaudeApiAccountSummaryDto,
} from '../../shared/claude-api-contracts.ts'
import {
  claudeApiCredentialFingerprint,
  parseClaudeApiCredentials,
  ClaudeApiCredentialStore,
  ClaudeApiSettingsStore,
  type ClaudeApiCredentials,
} from './token-store.ts'
import { PROVIDER_ID, PROVIDER_NAME } from './types.ts'

/** 池内凭据自带端点：一把 Key 配一个网关就是一个账号。 */
export interface ClaudeApiPoolCredentials extends ClaudeApiCredentials {
  baseUrl: string
}

/** 一行池内账号。凭据整个随行存放；卡片要的其余事实由核心按凭据推出来。 */
export interface ClaudeApiPoolAccount extends PoolAccountShape<ClaudeApiPoolCredentials> {}

/** 本线路自己拥有的加密号池文件，与单凭据文件分开。 */
export function claudeApiPoolPath(): string {
  return path.join(dshHomeDir(), 'storages', 'claude-api-pool.json')
}

/** 身份：Key 与端点都相同才是同一个账号（同一把 Key 打两个网关是两个账号）。 */
export function claudeApiAccountKey(credentials: ClaudeApiPoolCredentials): string {
  return claudeApiCredentialFingerprint(credentials, credentials.baseUrl)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function aliasFor(credentials: ClaudeApiPoolCredentials, position: number): string {
  try {
    return new URL(credentials.baseUrl).host + ' · 账号 ' + position
  } catch {
    return 'Claude API 账号 ' + position
  }
}

/**
 * 校验并归一化整份号池文档。
 *
 * 端点不合法的行、以及凭据过不了 `parseClaudeApiCredentials` 的行直接丢弃：
 * 一行打不出请求的账号留在池里只会让每次选号都失败一次，而重新添加是可恢复的。
 */
export function parseClaudeApiPoolData(value: unknown): PoolData<ClaudeApiPoolAccount> {
  if (!isRecord(value)) throw new Error('Claude API pool payload is invalid.')
  const accounts: ClaudeApiPoolAccount[] = []
  for (const item of Array.isArray(value.accounts) ? value.accounts : []) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id === '' || !isRecord(item.credentials)) continue
    const normalized = normalizeClaudeApiBaseUrl(item.credentials.baseUrl)
    if (!normalized.ok) continue
    let parsed: ClaudeApiCredentials
    try { parsed = parseClaudeApiCredentials(item.credentials) } catch { continue }
    const credentials: ClaudeApiPoolCredentials = { ...parsed, baseUrl: normalized.value }
    const account: ClaudeApiPoolAccount = {
      id: item.id,
      alias: typeof item.alias === 'string' && item.alias.trim() !== '' ? item.alias.trim() : aliasFor(credentials, accounts.length + 1),
      credentials,
      addedAt: typeof item.addedAt === 'number' && Number.isFinite(item.addedAt) ? item.addedAt : Date.now(),
      isPrimary: item.isPrimary === true,
    }
    if (typeof item.lastUsedAt === 'number') account.lastUsedAt = item.lastUsedAt
    if (typeof item.cooldownUntil === 'number') account.cooldownUntil = item.cooldownUntil
    if (typeof item.cooldownReason === 'string') account.cooldownReason = item.cooldownReason
    if (item.authStatus === 'expired' || item.authStatus === 'invalid') account.authStatus = item.authStatus
    if (typeof item.authFailedReason === 'string') account.authFailedReason = item.authFailedReason
    accounts.push(account)
  }
  const result: PoolData<ClaudeApiPoolAccount> = {
    version: 1,
    rotationStrategy: normalizeRotationStrategy(value.rotationStrategy),
    accounts,
  }
  if (typeof value.activeAccountId === 'string') result.activeAccountId = value.activeAccountId
  return result
}

export interface ClaudeApiAccountPoolOptions {
  /** 号池出现之前那份单凭据的存储；传 null 表示这次不投影、不镜像。 */
  store?: ClaudeApiCredentialStore | null
  settingsStore?: ClaudeApiSettingsStore
  /** 测试接缝：生产环境按号池路径解析平台后端。 */
  backend?: CredentialStore<PoolData<ClaudeApiPoolAccount>>
  maxAccounts?: number
}

export class ClaudeApiAccountPool extends AccountPoolCore<
  ClaudeApiPoolCredentials,
  ClaudeApiPoolAccount,
  ClaudeApiAccountSummaryDto
> {
  private readonly legacyStore: ClaudeApiCredentialStore | null

  constructor(options: ClaudeApiAccountPoolOptions = {}) {
    const legacyStore = options.store === undefined ? new ClaudeApiCredentialStore() : options.store
    const settings = options.settingsStore ?? new ClaudeApiSettingsStore()
    const hooks: AccountPoolHooks<ClaudeApiPoolCredentials, ClaudeApiPoolAccount, ClaudeApiAccountSummaryDto> = {
      providerId: PROVIDER_ID,
      displayName: PROVIDER_NAME,
      poolFile: claudeApiPoolPath(),
      keychainService: 'dsh-claude-api-pool',
      parsePoolData: parseClaudeApiPoolData,
      dedupeKey: claudeApiAccountKey,
      defaultAlias: aliasFor,
      createAccount: ({ id, alias, credentials, addedAt, isPrimary }) => ({
        id, alias, credentials, addedAt, isPrimary,
      }),
      emptyMessage: 'Claude API 尚未配置账号，请先添加 Base URL 和 API Key。',
      extendSummary: (account, base) => ({ ...base, baseUrl: account.credentials.baseUrl }),
      ...(legacyStore === null ? {} : {
        // 号池为空时把旧版单凭据投影成主账号：端点取设置里的那份，升级后卡片不会空。
        legacyAccount: async () => {
          const [legacy, current] = await Promise.all([legacyStore.read().catch(() => null), settings.read()])
          if (legacy === null) return null
          const credentials: ClaudeApiPoolCredentials = { ...legacy, baseUrl: current.baseUrl }
          return {
            id: 'acc_primary',
            alias: aliasFor(credentials, 1),
            credentials,
            addedAt: legacy.authenticatedAt,
            isPrimary: true,
          }
        },
        // 主账号同时写回单凭据库与设置里的端点，兼容只认那两处的旧路径。
        mirrorPrimary: async (credentials) => {
          if (credentials === null) {
            await legacyStore.delete()
            return
          }
          await legacyStore.write({ apiKey: credentials.apiKey, authenticatedAt: credentials.authenticatedAt })
          await settings.update({ baseUrl: credentials.baseUrl })
        },
      }),
      ...(options.backend === undefined ? {} : { backend: options.backend }),
      ...(options.maxAccounts === undefined ? {} : { maxAccounts: options.maxAccounts }),
    }
    super(hooks)
    this.legacyStore = legacyStore
  }

  /** 模型目录与连接默认值用的稳定账号：主账号优先，其次第一行。 */
  async stableAccount(): Promise<ClaudeApiPoolAccount | null> {
    const data = await this.read().catch(() => null)
    if (data === null) return null
    return data.accounts.find(account => account.isPrimary) ?? data.accounts[0] ?? null
  }

  /** 连通性检查用的账号：点名就给那一行，没点名就用稳定账号。 */
  async accountForTest(accountId?: string): Promise<ClaudeApiPoolAccount | null> {
    if (accountId === undefined) return this.stableAccount()
    const data = await this.read().catch(() => null)
    return data?.accounts.find(account => account.id === accountId) ?? null
  }

  /** 下一发请求会落在哪个账号：核心记下的轮转位，其次主账号，其次第一行。 */
  async activeAccountId(): Promise<string | undefined> {
    const data = await this.read().catch(() => null)
    return data?.activeAccountId ?? data?.accounts.find(account => account.isPrimary)?.id ?? data?.accounts[0]?.id
  }

  /** 当前轮转策略；读不到就按顺序轮转。 */
  async strategy(): Promise<AccountRotationStrategy> {
    return (await this.read().catch(() => null))?.rotationStrategy ?? 'sequential'
  }

  /**
   * 新增或改写一条账号。
   *
   * 改写时省略 apiKey 表示沿用当前 Key（改别名、换网关不必重新贴 Key）；
   * 同端点同 Key 的另一行算重复，拒绝而不是悄悄合并。
   */
  async saveAccount(input: ClaudeApiAccountInputDto): Promise<ClaudeApiPoolAccount> {
    const normalized = normalizeClaudeApiBaseUrl(input.baseUrl)
    if (!normalized.ok) throw new Error('Invalid baseUrl (' + normalized.reason + ').')
    const apiKey = input.apiKey?.trim()
    if (apiKey !== undefined && (apiKey === '' || apiKey.length > 4096)) throw new Error('A valid Claude API key is required.')
    if (input.accountId === undefined) {
      if (apiKey === undefined) throw new Error('A valid Claude API key is required.')
      return this.addAccount({ apiKey, authenticatedAt: Date.now(), baseUrl: normalized.value }, input.alias)
    }
    const accountId = input.accountId
    return this.updatePool(data => {
      const target = data.accounts.find(account => account.id === accountId)
      if (target === undefined) throw new Error('The Claude API account was not found.')
      const credentials: ClaudeApiPoolCredentials = {
        apiKey: apiKey ?? target.credentials.apiKey,
        authenticatedAt: apiKey === undefined ? target.credentials.authenticatedAt : Date.now(),
        baseUrl: normalized.value,
      }
      const duplicate = data.accounts.some(account => account.id !== accountId && claudeApiAccountKey(account.credentials) === claudeApiAccountKey(credentials))
      if (duplicate) throw new Error('This Base URL and API key are already configured.')
      target.credentials = credentials
      if (input.alias?.trim()) target.alias = input.alias.trim()
      // 重贴一次 Key 就是一次重新授权：上一轮的冷却与认证失败标记都不再描述这份凭据。
      target.authStatus = undefined
      target.authFailedReason = undefined
      target.cooldownUntil = undefined
      target.cooldownReason = undefined
      return target
    })
  }

  /** 主账号镜像回去的那份单凭据存储；构造时传了 store: null 就是 null。 */
  mirrorStore(): ClaudeApiCredentialStore | null {
    return this.legacyStore
  }
}

/**
 * 把一份单凭据存储包成内存号池，供旧调用点与测试使用。
 *
 * 内存后端是刻意的：这样的调用点没有权利读写宿主的加密号池文件，
 * 一旦它写了，一次只读的卡片请求就会把号池改成它自己的视图。
 */
export function claudeApiPoolFor(
  store: ClaudeApiCredentialStore | ClaudeApiAccountPool,
  settingsStore: ClaudeApiSettingsStore,
): ClaudeApiAccountPool {
  if (store instanceof ClaudeApiAccountPool) return store
  let memory: PoolData<ClaudeApiPoolAccount> | null = null
  return new ClaudeApiAccountPool({
    store,
    settingsStore,
    backend: {
      load: async () => memory === null ? null : structuredClone(memory),
      save: async value => { memory = structuredClone(value) },
      clear: async () => { memory = null },
    },
  })
}
