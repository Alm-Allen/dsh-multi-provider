import type { AccountPoolStatusDto, PoolAccountSummaryDto } from './account-pool-contracts.ts'
import type { AccountProtocolMode, ProtocolMode } from './protocol-preference.ts'

/** Public host/client contract for the MOSSBRIDGE line. No API key crosses this boundary. */
export const RELAYONE_PROVIDER_ID = 'relayone'
export const RELAYONE_PROVIDER_NAME = 'MOSSBRIDGE'
export const RELAYONE_ROUTE_PREFIX = '/relayone/api'

/**
 * The gateway's published entry addresses. They front one deployment with the same keys and
 * balance, so the choice only depends on which one the user's network reaches. This is a closed
 * list rather than a free-form URL because the API key is sent to whichever entry is selected.
 */
export const RELAYONE_ENDPOINTS = [
  { id: 'z1rry', origin: 'https://z1rry.cyou', route: 'direct' },
  { id: 'mossbridge', origin: 'https://mossbridge.top', route: 'direct' },
  { id: 'z1rry-cf', origin: 'https://api.z1rry.cyou', route: 'cloudflare' },
] as const
export type RelayOneEndpointId = typeof RELAYONE_ENDPOINTS[number]['id']
export const RELAYONE_DEFAULT_ENDPOINT: RelayOneEndpointId = 'z1rry'
export function isRelayOneEndpointId(value: unknown): value is RelayOneEndpointId {
  return RELAYONE_ENDPOINTS.some(endpoint => endpoint.id === value)
}

export const RELAYONE_PROTOCOLS = ['openai-responses', 'openai-chat', 'anthropic'] as const
export type RelayOneProtocol = typeof RELAYONE_PROTOCOLS[number]
export type RelayOneModelKind = 'chat' | 'image' | 'video'
export type RelayOneReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const RELAYONE_REASONING_EFFORTS: readonly RelayOneReasoningEffort[] = [
  'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max',
]
export function isRelayOneReasoningEffort(value: unknown): value is RelayOneReasoningEffort {
  return typeof value === 'string' && (RELAYONE_REASONING_EFFORTS as readonly string[]).includes(value)
}

export interface RelayOneModelDto {
  id: string
  name: string
  kind: RelayOneModelKind
  hint: string
  enabled: boolean
  groups: readonly string[]
  endpoints: readonly string[]
  protocol: RelayOneProtocol | null
  vendor: string | null
  description: string | null
  contextWindow: number
  defaultContextWindow: number
  maxOutputTokens: number
  reasoningEfforts: readonly RelayOneReasoningEffort[]
  supportsImages: boolean
}

export interface RelayOneCatalogDto {
  state: 'idle' | 'ready' | 'stale' | 'error'
  fetchedAt: number | null
  error: string | null
  groups: readonly string[]
}

export type RelayOneQuotaState = 'idle' | 'ready' | 'unlimited' | 'stale' | 'error'
export interface RelayOneQuotaDto {
  state: RelayOneQuotaState
  totalGranted: number | null
  totalUsed: number | null
  totalAvailable: number | null
  remainingPercent: number | null
  quotaPerUnit: number | null
  expiresAt: number | null
  fetchedAt: number | null
  error: string | null
}

/** One pooled key as the settings card renders it. Never carries the key. */
export interface RelayOneAccountSummaryDto extends PoolAccountSummaryDto {}

/**
 * Account actions the card may send.
 *
 * `add` is the one that takes a key: the pool is how a user enters several
 * keys, and `test` verifies one without storing it.
 */
export type RelayOneAccountAction =
  | 'add'
  | 'test'
  /** Make this key the one every request uses. */
  | 'use'
  | 'set-primary'
  | 'set-alias'
  | 'delete'
  | 'clear-cooldown'
  | 'clear-auth'

export interface RelayOneStatusDto {
  providerId: typeof RELAYONE_PROVIDER_ID
  enabled: boolean
  authenticated: boolean
  storagePath: string
  endpoint: RelayOneEndpointId
  /** The pool slice: every key this line can switch between. */
  accounts: RelayOneAccountSummaryDto[]
  activeAccountId?: string
  rotationStrategy: AccountPoolStatusDto['rotationStrategy']
  protocol: ProtocolMode<RelayOneProtocol>
  accountProtocols: Readonly<Record<string, AccountProtocolMode<RelayOneProtocol>>>
  models: readonly RelayOneModelDto[]
  mediaModels: readonly RelayOneModelDto[]
  contextWindowOverrides: Readonly<Record<string, number>>
  compactionThresholdPercent?: number | null
  defaultReasoningEffort: RelayOneReasoningEffort | null
  imageModel: string | null
  videoModel: string | null
  catalog: RelayOneCatalogDto
  quota: RelayOneQuotaDto
  serving: boolean
  conflict: string | null
}

export type RelayOneQuotaStatusDto = Pick<RelayOneStatusDto, 'authenticated' | 'quota'>

export interface RelayOneSettingsUpdateDto {
  endpoint?: RelayOneEndpointId
  enabled?: boolean
  protocol?: ProtocolMode<RelayOneProtocol>
  accountProtocols?: Readonly<Record<string, AccountProtocolMode<RelayOneProtocol>>>
  /** An empty array is an explicit all-off selection; null is not accepted by a patch. */
  enabledModelIds?: string[]
  contextWindowOverrides?: Record<string, number | null>
  compactionThresholdPercent?: number | null
  defaultReasoningEffort?: RelayOneReasoningEffort | null
  imageModel?: string | null
  videoModel?: string | null
}

export interface RelayOneConnectionDto {
  connected: boolean
  latencyMs: number
  checkedAt: number
  modelCount: number
  groups: readonly string[]
  error?: string
}
