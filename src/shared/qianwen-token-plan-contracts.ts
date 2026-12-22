/** Public host/client contract for the Qwen Token Plan line. Secrets and encrypted thinking payloads stay host-side. */
import {
  FULL_REASONING_EFFORTS,
  isFullReasoningEffort,
  isSingleKeyCacheTtl,
  isSingleKeyImageDetail,
  SINGLE_KEY_CACHE_TTLS,
  SINGLE_KEY_IMAGE_DETAILS,
  type ExtendedCacheStatsDto,
  type FullReasoningEffort,
  type RichCacheSettingsUpdateBase,
  type RichCacheStatusBase,
  type RichTokenPlanModelOption,
  type SingleKeyCacheTtl,
  type SingleKeyConnectionDto,
  type SingleKeyImageDetail,
} from './single-key-contracts.ts'

export const QIANWEN_TOKEN_PLAN_PROVIDER_ID = 'qianwen-token-plan'
export const QIANWEN_TOKEN_PLAN_PROVIDER_NAME = 'Qwen Token Plan（千问）'
export const QIANWEN_TOKEN_PLAN_ROUTE_PREFIX = '/qianwen-token-plan/api'

export type QianwenReasoningEffort = FullReasoningEffort
export const QIANWEN_REASONING_EFFORTS: readonly QianwenReasoningEffort[] = FULL_REASONING_EFFORTS
export const isQianwenReasoningEffort = isFullReasoningEffort

export type QianwenCacheTtl = SingleKeyCacheTtl
export const QIANWEN_CACHE_TTLS: readonly QianwenCacheTtl[] = SINGLE_KEY_CACHE_TTLS
export const isQianwenCacheTtl = isSingleKeyCacheTtl

export type QianwenImageDetail = SingleKeyImageDetail
export const QIANWEN_IMAGE_DETAILS: readonly QianwenImageDetail[] = SINGLE_KEY_IMAGE_DETAILS
export const isQianwenImageDetail = isSingleKeyImageDetail

export interface QianwenModelOption extends RichTokenPlanModelOption<QianwenReasoningEffort> {
  availability: 'personal-and-team' | 'team-only'
  automaticRouting: boolean
}

export type QianwenSettingsUpdateDto = RichCacheSettingsUpdateBase<QianwenReasoningEffort>
export interface QianwenCacheStatsDto extends ExtendedCacheStatsDto {}

export interface QianwenStatusDto extends RichCacheStatusBase<
  typeof QIANWEN_TOKEN_PLAN_PROVIDER_ID,
  QianwenModelOption,
  QianwenReasoningEffort
> {
  /** Whether a host-encrypted official Qwen OAuth grant is stored. The token never leaves the host. */
  quotaOAuthConfigured: boolean
}

export type QianwenQuotaFailureCode =
  | 'cli-missing'
  | 'cli-unauthenticated'
  | 'cli-timeout'
  | 'cli-failed'
  | 'cli-no-quota'

export interface QianwenQuotaSuccessDto {
  ok: true
  source: 'cli'
  planName: string | null
  status: string | null
  /** Decimal text kept verbatim from upstream; never round, truncate or abbreviate. */
  totalCredits: string | null
  /** Decimal text kept verbatim from upstream; never round, truncate or abbreviate. */
  remainingCredits: string | null
  /** Share already spent, 0-100. A reported value is kept as reported. */
  usedPercent: number | null
  /** Epoch milliseconds; null when upstream supplied no parseable reset date. */
  resetsAt: number | null
  checkedAt: number
}

export interface QianwenQuotaFailureDto {
  ok: false
  source: 'cli'
  code: QianwenQuotaFailureCode
  checkedAt: number
}

export type QianwenQuotaDto = QianwenQuotaSuccessDto | QianwenQuotaFailureDto

export type QianwenLoginStatus = 'idle' | 'pending' | 'complete' | 'already' | 'error'

/** State of the built-in official Qwen Device Flow. authUrl is public and only present while pending. */
export interface QianwenLoginStateDto {
  status: QianwenLoginStatus
  authUrl?: string
  startedAt?: number
  completedAt?: number
  error?: string
}

export interface QianwenConnectionDto extends SingleKeyConnectionDto {}
