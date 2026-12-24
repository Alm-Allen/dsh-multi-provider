import type { AccountRotationStrategy, PoolAccountSummaryDto } from './account-pool-contracts.ts'

export interface SanitizedAccountDto {
  email: string | null
  planType: string | null
  accountIdSuffix: string | null
  tokenExpiresAt: number
}

export type CredentialStorageKind =
  | 'windows-dpapi'
  | 'macos-keychain'
  | 'linux-file'
  | 'memory'

export interface CredentialStorageDto {
  kind: CredentialStorageKind
  encrypted: boolean
  available: boolean
}

/**
 * The configured account-pool storage choice (`poolStorage`).
 *
 * Two values and no automatic mode: which store holds the account pool is a
 * deployment fact, and inferring it from whatever the host happens to answer is
 * how a pool silently moves between stores. `keyring` is the default because it
 * is what every desktop install already had.
 */
export type PoolStorageMode = 'keyring' | 'credentials'

/**
 * The backend that actually holds the pool document on this host.
 *
 * `keyring` resolves to DPAPI on Windows and the Keychain on macOS, so the card
 * has to name the store a user got rather than the value they picked.
 */
export type PoolStorageBackend = 'keyring' | 'credentials' | 'dpapi' | 'keychain'

/** Which backend stores the account pool, and whether it encrypts the document at rest. */
export interface PoolStorageDto {
  /** The configured value this host was resolved with. */
  mode: PoolStorageMode
  /** The backend in use. */
  backend: PoolStorageBackend
  /** Whether the document is encrypted at rest by this backend. */
  encrypted: boolean
  /**
   * Why the configured backend cannot be used here. Absent means it works.
   *
   * A reason CODE rather than a sentence: the card translates it, and a host
   * sentence travelling through the wire would reach a Russian page in English.
   */
  unavailable?: PoolStorageUnavailableReason
}

/**
 * Why the pool cannot be read or written here.
 *
 * `keyring-unreachable` is a server without a desktop keyring (or with a locked
 * one) — the state this option exists for; `no-credentials-service` is a host
 * older than DSH's credential seam, which cannot honour an explicit
 * `credentials` choice; `store-unreadable` is a store that IS configured and
 * usable but did not answer this time (a keyring that refused, a process that
 * timed out). It exists because that failure used to render as "no accounts",
 * which reads as data loss over a document that is still intact.
 */
export type PoolStorageUnavailableReason = 'keyring-unreachable' | 'no-credentials-service' | 'store-unreadable'

export interface FetchConfigurationDto {
  fetchProvider: 'auto' | 'plugin' | 'dsh'
  fetchMaxBodyChars: number
  fetchMaxResponseBytes: number
}

export interface PluginStatusDto {
  fetchConfiguration?: FetchConfigurationDto
  switcher?: {
    state: 'idle' | 'applying' | 'applied' | 'missing' | 'failed'
    configuredSearchProvider: string | null
    configuredFetchProvider: string | null
  } | null
  authenticated: boolean
  account: SanitizedAccountDto | null
  storage: CredentialStorageDto
  login: {
    active: boolean
    loginId: string | null
    expiresAt: number | null
    /**
     * The device code of the sign-in in progress, when that is what is running.
     *
     * Carried on the status so a card reloaded mid-flow can still show the code
     * the user has to type: losing it would strand a sign-in that is still
     * waiting upstream. Absent for the browser flow and when nothing is running.
     */
    device?: DeviceLoginDto | null
  }
  quota: QuotaStatusDto
  /**
   * Whether a quota refresh is running behind this answer.
   *
   * The card renders the snapshot it already had instead of waiting on the
   * upstream request; when this is true the client asks again shortly so the
   * refreshed snapshot reaches the UI.
   */
  quotaRefreshing?: boolean
  preferences: SubscriptionPreferencesDto
  /** Signed-in accounts; empty or absent when no pool is installed. */
  accounts?: PoolAccountSummaryDto[]
  /** Account the next request would use. */
  activeAccountId?: string
  rotationStrategy?: AccountRotationStrategy
  /**
   * Where the account pool document actually lives on this host.
   *
   * `storage` above describes the single-credential mirror; this describes the
   * pool, which `poolStorage` may have put in a different store. Absent when the
   * pool is not installed, or while the backend has not been resolved yet.
   */
  poolStorage?: PoolStorageDto
  /**
   * Whether a local Codex CLI sign-in exists to import.
   *
   * Presence only, answered by a stat: the settings card has to offer the import
   * BEFORE the user agrees to it, and a startup path that read the file "just in
   * case" would make that agreement decorative. Validity is answered by the adopt
   * route itself, after opt-in.
   */
  codexCliSignInAvailable?: boolean
  /**
   * The exact file that was consulted to answer `codexCliSignInAvailable`.
   *
   * Presence alone cannot answer "why was nothing found?", so the path travels
   * with the flag. It is a location, never a credential: `codex-adopt.ts`
   * resolves it from CODEX_HOME and the flag is a stat of that one file, so
   * printing it says where the plugin looked without opening anything.
   *
   * One path rather than a list, because this reader defines exactly one
   * candidate — a list here would imply a precedence this provider does not
   * have. A host that does not consult the file simply omits the field.
   */
  codexCliSignInPath?: string
  /** Codex CLI release this line reports on the wire; follows the verified npm release. */
  clientVersion?: CodexClientVersionDto
  detectedProxy?: string | null
  activeProxy?: string | null
  /**
   * The proxy each provider line resolves to right now, keyed by provider id.
   *
   * Credentials are stripped: a custom proxy URL may carry `user:pass@`, and the
   * card only needs to name the proxy that answered. Absent when the host has no
   * proxy manager wired.
   */
  activeProxies?: Partial<Record<LineProxyProviderId, string | null>>
  error?: PublicErrorDto
}

export type OAuthStatusDto = Omit<PluginStatusDto, 'quota' | 'preferences'>

export type SearchProviderPreference = 'dsh' | 'codex'
export type CodexOutputVerbosity = 'low' | 'medium' | 'high'
export type CodexReasoningSummary = 'auto' | 'concise' | 'detailed' | 'none'

/** Persisted context window overrides, keyed by Codex model id. A model absent here uses its catalog default. */
export type CodexContextWindowOverridesDto = Record<string, number>

/** An override patch: a number sets one, `null` clears it back to the catalog default. */
export type CodexContextWindowOverridesUpdateDto = Record<string, number | null>

/** Where the reported Codex CLI version came from: operator pin, npm, cached npm, shipped default. */
export type CodexClientVersionSource = 'env' | 'npm' | 'cached' | 'default'
export interface CodexClientVersionDto {
  value: string
  source: CodexClientVersionSource
  fetchedAt: number | null
  /** A verified npm version waiting for the line to become idle before it is adopted. */
  pending: string | null
}

export type ProxyMode = 'auto' | 'custom' | 'direct'

/** One line's proxy choice: the same three modes the plugin always had, per provider. */
export interface LineProxyConfigDto {
  mode: ProxyMode
  /** Used only when `mode` is `custom`; null otherwise. */
  customProxyUrl: string | null
}

/**
 * Every provider line a proxy choice can be stored for.
 *
 * The ids are the LLM route ids this plugin registers, not the shorthand some
 * host tables use: model request control spells the Claude line `claude` while
 * its route id is `claude-subscription`, and it never lists `opendesign` or
 * `workbuddy-subscription` under those names. Keeping one list here means the
 * card, the store and the fetch wiring cannot drift apart.
 */
export const LINE_PROXY_PROVIDER_IDS = [
  'codex-chatgpt',
  'claude-subscription',
  'kimi-code',
  'minimax-code',
  'command-code',
  'ollama',
  'glm-coding-plan',
  'step-code',
  'cline-pass',
  'qoder',
  'opendesign',
  'workbuddy-subscription',
  'qianwen-token-plan',
  'relayone',
  'claude-api',
  'opencode-go',
  'copilot',
  'volcengine-ark',
  'qianfan-token-plan',
  'longcat',
  'xiaomi-mimo',
  'tencent-tokenhub',
  'alibaba-token-plan',
  'opencode-zen',
  'chatgpt-api',
  'grok',
  'sub2api',
  'codearts',
  'vercel-token-pass',
  'composio',
] as const

export type LineProxyProviderId = typeof LINE_PROXY_PROVIDER_IDS[number]

/** One line's proxy choice as stored in the preferences document, keyed by provider id. */
export type LineProxiesDto = Partial<Record<LineProxyProviderId, LineProxyConfigDto>>


export interface SubscriptionPreferencesDto {
  enabled?: boolean
  fastMode: boolean
  /** Codex request image budget in bytes; null uses the shipped default. */
  maxImageBytes?: number | null
  /** Codex main-turn requests over WebSocket, sending only what the connection does not hold. Absent means on. */
  responsesWebSocket?: boolean
  outputVerbosity: CodexOutputVerbosity | null
  reasoningSummary: CodexReasoningSummary | null
  visibleModelIds: string[]
  searchProvider: SearchProviderPreference
  contextWindowOverrides: CodexContextWindowOverridesDto
  compactionThresholdPercent?: number | null
  proxyMode: ProxyMode
  customProxyUrl: string | null
  /**
   * Hosts that bypass the proxy, written as a standard `NO_PROXY` list.
   *
   * Kept beside `proxyMode` rather than only in `$DSH_HOME/.env` because the
   * settings card is the one place a user can discover it. The host merges this
   * list with the environment/file list, so neither source silently replaces
   * the other. `null` means the card has never set one.
   */
  noProxy?: string | null
  /**
   * The proxy each provider line uses on its own.
   *
   * A missing entry means "the shipped default", which is `auto` (system proxy):
   * a fresh install behaves exactly like the old shared setting did, and a line
   * a user never touched keeps following the machine.
   */
  lineProxies?: LineProxiesDto
  writable: boolean
}

export interface SubscriptionPreferencesUpdateDto {
  enabled?: boolean
  fastMode?: boolean
  /** Set the Codex request image budget; null restores the shipped default. */
  maxImageBytes?: number | null
  responsesWebSocket?: boolean
  outputVerbosity?: CodexOutputVerbosity | null
  reasoningSummary?: CodexReasoningSummary | null
  visibleModelIds?: string[]
  searchProvider?: SearchProviderPreference
  contextWindowOverrides?: CodexContextWindowOverridesUpdateDto
  compactionThresholdPercent?: number | null
  proxyMode?: ProxyMode
  customProxyUrl?: string | null
  /** Replace the bypass list; `null` (or an empty string) clears it. */
  noProxy?: string | null
  /**
   * Merge one line's proxy choice; `null` clears that line back to `auto`.
   *
   * A merge rather than a replace, so saving one card never rewrites the other
   * twelve, and `null` is how a line returns to the shipped default.
   */
  lineProxies?: Partial<Record<LineProxyProviderId, Partial<LineProxyConfigDto> | null>>
}


export interface QuotaWindowDto {
  usedPercent: number
  windowDurationMins: number | null
  resetsAt: number | null
}

export interface QuotaBucketDto {
  id: string
  name: string
  planType: string | null
  primary: QuotaWindowDto | null
  secondary: QuotaWindowDto | null
  windows: QuotaWindowDto[]
}

export interface QuotaCreditDto {
  hasCredits: boolean
  unlimited: boolean
  balance: string | null
}

export interface QuotaIndividualLimitDto {
  limit: string | null
  used: string | null
  remainingPercent: number | null
  resetsAt: number | null
}

export interface QuotaResetCreditsDto {
  availableCount: number
  /** Earliest expiration among currently available reset credits, as Unix seconds. */
  expiresAt: number | null
}

export interface QuotaUsageDto {
  buckets: QuotaBucketDto[]
  credits: QuotaCreditDto | null
  individualLimit: QuotaIndividualLimitDto | null
  spendControlReached: boolean | null
  resetCredits: QuotaResetCreditsDto | null
}

export interface QuotaStatusDto {
  state: 'signed-out' | 'empty' | 'ready' | 'stale' | 'error'
  buckets: QuotaBucketDto[]
  credits: QuotaCreditDto | null
  individualLimit: QuotaIndividualLimitDto | null
  spendControlReached: boolean | null
  resetCredits: QuotaResetCreditsDto | null
  fetchedAt: number | null
  stale: boolean
  error?: PublicErrorDto
}

export interface ConnectionTestDto {
  connected: true
  latencyMs: number
  checkedAt: number
}

export interface LoginStartDto {
  loginId: string
  authUrl: string
  expiresAt: number
}

/**
 * A device-code sign-in the user is completing on another machine.
 *
 * The card needs the code, the page to type it on and a countdown, nothing else:
 * the grant's own identifiers (`device_auth_id`) and the PKCE verifier stay on
 * the host, because they are the parts that can redeem the sign-in.
 */
export interface DeviceLoginDto {
  userCode: string
  verificationUrl: string
  /** Grant deadline, Unix **seconds** (the unit the status DTO uses). */
  expiresAt: number
  /**
   * The host's clock when this answer was built, Unix **seconds**.
   *
   * The countdown is `expiresAt - now`, measured with the browser's own elapsed
   * time. Comparing `expiresAt` against the browser's wall clock instead would
   * render a wrong countdown whenever the two clocks disagree — the normal case
   * for this feature, whose whole reason to exist is a remote host.
   */
  now: number
}

/** What starting a device-code sign-in answers: the flow id plus the panel's data. */
export interface DeviceLoginStartDto extends DeviceLoginDto {
  loginId: string
}

export type LoginEventDto =
  | { type: 'pending'; loginId: string }
  | { type: 'completed'; loginId: string }
  | { type: 'cancelled'; loginId: string }
  | { type: 'failed'; loginId: string; error: PublicErrorDto }

export interface PublicErrorDto {
  code:
    | 'bad-request'
    | 'csrf-rejected'
    | 'login-active'
    | 'login-cancelled'
    | 'login-expired'
    | 'oauth-callback-invalid'
    | 'oauth-token-exchange-failed'
    | 'not-authenticated'
    | 'refresh-failed'
    | 'storage-failed'
    | 'connection-failed'
    | 'quota-failed'
    | 'preference-failed'
    | 'rate-limited'
    | 'route-audit-failed'
    | 'internal'
  message: string
}

export type ApiEnvelope<T> =
  | { ok: true; value: T }
  | { ok: false; error: PublicErrorDto }
