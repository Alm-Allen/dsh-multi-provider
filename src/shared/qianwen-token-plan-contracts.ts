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

/** Quota reads use exactly one user-selected source; a failure never switches to the other one. */
export type QianwenQuotaSource = 'cli' | 'cookie'
export const QIANWEN_QUOTA_SOURCES: readonly QianwenQuotaSource[] = ['cli', 'cookie']
export function isQianwenQuotaSource(value: unknown): value is QianwenQuotaSource {
  return value === 'cli' || value === 'cookie'
}

export interface QianwenSettingsUpdateDto extends RichCacheSettingsUpdateBase<QianwenReasoningEffort> {
  quotaSource?: QianwenQuotaSource
}
export interface QianwenCacheStatsDto extends ExtendedCacheStatsDto {}

export interface QianwenStatusDto extends RichCacheStatusBase<
  typeof QIANWEN_TOKEN_PLAN_PROVIDER_ID,
  QianwenModelOption,
  QianwenReasoningEffort
> {
  /** The source the user chose for quota reads. */
  quotaSource: QianwenQuotaSource
  /** Whether an encrypted console Cookie is stored. The value itself never leaves the host. */
  consoleCookieConfigured: boolean
  /** Whether a host-encrypted official Qwen OAuth grant is stored. The token never leaves the host. */
  quotaOAuthConfigured: boolean
}

export type QianwenQuotaFailureCode =
  | 'cli-missing'
  | 'cli-unauthenticated'
  | 'cli-timeout'
  | 'cli-failed'
  | 'cli-no-quota'
  | 'cookie-missing'
  | 'cookie-failed'

export interface QianwenQuotaSuccessDto {
  ok: true
  source: QianwenQuotaSource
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
  /** The one source the user selected; no other source was tried. */
  source: QianwenQuotaSource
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
