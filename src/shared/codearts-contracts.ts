/**
 * 华为云 CodeArts（码道）线路的宿主与客户端公共契约。
 *
 * 穿过这条边界的只有非机密的账号事实、登录进度与模型元数据。STS 临时 AK/SK、安全令牌、
 * refresh token 与 DPoP 私钥全部留在宿主。协议来源记在 docs 的线路设计里。
 */

import type {
  AccountPoolStatusDto,
  PoolAccountQuotaDto,
  PoolAccountSummaryDto,
} from './account-pool-contracts.ts'

export const CODEARTS_PROVIDER_ID = 'codearts'
export const CODEARTS_PROVIDER_NAME = '华为云 CodeArts（码道）'
export const CODEARTS_ROUTE_PREFIX = '/codearts/api'

/** 上游 /v1/model/thinking-variants 为该线路返回的思考档位取值。 */
export type CodeartsReasoningEffort = 'low' | 'medium' | 'high' | 'max'
export const CODEARTS_REASONING_EFFORTS: readonly CodeartsReasoningEffort[] = ['low', 'medium', 'high', 'max']
export function isCodeartsReasoningEffort(value: unknown): value is CodeartsReasoningEffort {
  return typeof value === 'string' && (CODEARTS_REASONING_EFFORTS as readonly string[]).includes(value)
}

export interface CodeartsModelOption {
  id: string
  name: string
  /** 一行能力说明。宿主生成，客户端不从模型名推断。 */
  hint: string
  enabled: boolean
  defaultContextWindow: number
  contextWindow: number
  maxOutputTokens: number
  supportsImages: boolean
  reasoningEfforts: readonly CodeartsReasoningEffort[]
  /** 上游 credit[].ratio_display，例如 x0.18；上游没给就是 null。 */
  ratio: string | null
  /** 来自限时福利网关发现的模型。 */
  benefit: boolean
}

export interface CodeartsAccountSummaryDto extends PoolAccountSummaryDto {
  userId?: string
  userName?: string
  domainId?: string
  planName?: string
}

export type CodeartsLoginStatus = 'idle' | 'pending' | 'complete' | 'error'

export interface CodeartsLoginFlowStatus {
  status: CodeartsLoginStatus
  flowId?: string
  /** 永远交给卡片：弹窗被拦截时仍有一个可点的入口。 */
  authorizeUrl?: string
  error?: string
  retryable?: boolean
  accountId?: string
  startedAt?: number
  expiresAt?: number
  completedAt?: number
  userName?: string
}

export interface CodeartsSettingsUpdateDto {
  enabled?: boolean
  /** null 表示整份目录；[] 是显式的全部关闭。 */
  enabledModelIds?: string[] | null
  /** null 表示删掉一条覆盖，回到目录值。 */
  contextWindowOverrides?: Record<string, number | null>
  defaultReasoningEffort?: CodeartsReasoningEffort | null
}

export interface CodeartsConnectionDto {
  connected: boolean
  latencyMs: number
  model: string | null
  checkedAt: number
  error?: string
}

export interface CodeartsStatusDto extends Partial<AccountPoolStatusDto> {
  /** 从共享账号摘要收窄，带上 CodeArts 自己的展示事实。 */
  accounts: CodeartsAccountSummaryDto[]
  providerId: typeof CODEARTS_PROVIDER_ID
  enabled: boolean
  authenticated: boolean
  poolInstalled: boolean
  storagePath: string
  models: CodeartsModelOption[]
  enabledModelIds: string[] | null
  contextWindowOverrides: Record<string, number>
  defaultReasoningEffort: CodeartsReasoningEffort | null
  login: CodeartsLoginFlowStatus
  /** 当前账号最近一次读到的积分快照，读过才有。 */
  quota?: PoolAccountQuotaDto
  quotaError?: string
  catalogError?: string
  catalogRefreshing: boolean
  serving: boolean
  conflict: string | null
}
