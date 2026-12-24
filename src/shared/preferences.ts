import { DEFAULT_VISIBLE_CODEX_MODEL_IDS } from './model-catalog.ts'
import { LINE_PROXY_PROVIDER_IDS } from './contracts.ts'
import type {
  CodexOutputVerbosity,
  CodexReasoningSummary,
  LineProxyConfigDto,
  LineProxiesDto,
  LineProxyProviderId,
  ProxyMode,
  SearchProviderPreference,
  SubscriptionPreferencesDto,
} from './contracts.ts'

export { LINE_PROXY_PROVIDER_IDS } from './contracts.ts'
export type { LineProxiesDto, LineProxyConfigDto, LineProxyProviderId } from './contracts.ts'

export const PREFERENCES_NAMESPACE = 'dsh-chatgpt-subscription'

export const DEFAULT_PREFERENCES: Omit<SubscriptionPreferencesDto, 'writable'> = {
  enabled: true,
  fastMode: false,
  maxImageBytes: null,
  // The official client's transport for a ChatGPT sign-in; any failure falls back to HTTP.
  responsesWebSocket: true,
  outputVerbosity: null,
  reasoningSummary: 'auto',
  visibleModelIds: [...DEFAULT_VISIBLE_CODEX_MODEL_IDS],
  searchProvider: 'dsh',
  // Empty until the user overrides one: an absent key means "use the catalog
  // default", so a restored default stores nothing at all.
  contextWindowOverrides: {},
  compactionThresholdPercent: null,
  proxyMode: 'auto',
  customProxyUrl: null,
  // No card-managed bypass list until the user types one; the host still
  // honours the environment/file NO_PROXY list on its own.
  noProxy: null,
  // No per-line choice until one is made: an absent entry reads as `auto` so a
  // fresh install keeps following the machine's system proxy.
  lineProxies: {},
}

export const SEARCH_PROVIDER_DSH: SearchProviderPreference = 'dsh'
export const SEARCH_PROVIDER_CODEX: SearchProviderPreference = 'codex'

export function isSearchProviderPreference(value: unknown): value is SearchProviderPreference {
  return value === SEARCH_PROVIDER_DSH || value === SEARCH_PROVIDER_CODEX
}

export function isCodexOutputVerbosity(value: unknown): value is CodexOutputVerbosity {
  return value === 'low' || value === 'medium' || value === 'high'
}

export function isCodexReasoningSummary(value: unknown): value is CodexReasoningSummary {
  return value === 'auto' || value === 'concise' || value === 'detailed' || value === 'none'
}

export function isProxyMode(value: unknown): value is ProxyMode {
  return value === 'auto' || value === 'custom' || value === 'direct'
}

/** The shipped per-line proxy: system proxy, exactly like the old shared setting. */
export const DEFAULT_LINE_PROXY: LineProxyConfigDto = { mode: 'auto', customProxyUrl: null }

/**
 * One custom proxy URL in the shape the transport accepts.
 *
 * Mirrors the shared preference store's own normalization: a bare `host:port`
 * gains `http://`, and a blank URL is `null` (which makes a `custom` line fall
 * back to a direct connection, the same reading the global setting had).
 * @param value - Raw URL from a card or a stored document.
 * @returns the normalized URL, or null when there is none.
 */
export function normalizeLineProxyUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  if (/^https?:\/\//i.test(trimmed) || /^socks5?:\/\//i.test(trimmed)) return trimmed
  return `http://${trimmed}`
}

/**
 * Normalize one line's proxy entry.
 * @param value - Candidate entry from a card or a stored document.
 * @returns the normalized entry, or null when the value is not a usable one.
 */
export function normalizeLineProxyConfig(value: unknown): LineProxyConfigDto | null {
  const record = asRecord(value)
  if (record === undefined) return null
  const mode = record['mode']
  if (!isProxyMode(mode)) return null
  const customProxyUrl = normalizeLineProxyUrl(record['customProxyUrl'])
  // A `custom` line without an address is a direct connection, which is a
  // legal state (the card can be saved before the URL is known); every other
  // mode drops the address so a stale one cannot resurface when it is picked
  // again.
  return { mode, customProxyUrl: mode === 'custom' ? customProxyUrl : null }
}

/**
 * Merge a per-line proxy patch into the stored map.
 *
 * A merge, not a replace: saving one card must not rewrite the other twelve,
 * and `null` is how one line returns to the shipped `auto` default. Unknown
 * provider ids are refused rather than stored, because a typo would otherwise
 * look like a saved setting that never takes effect.
 * @param current - Map already stored in the preferences document.
 * @param patch - Incoming patch from a settings card or a route body.
 * @returns the merged map, or null when any key or value is malformed.
 */
export function mergeLineProxies(current: LineProxiesDto | undefined, patch: unknown): LineProxiesDto | null {
  const record = asRecord(patch)
  if (record === undefined) return null
  const merged: LineProxiesDto = { ...current }
  for (const [rawKey, rawValue] of Object.entries(record)) {
    const key = rawKey.trim()
    if (!isLineProxyProviderId(key)) return null
    if (rawValue === null) {
      delete merged[key]
      continue
    }
    const normalized = normalizeLineProxyConfig(rawValue)
    if (normalized === null) return null
    merged[key] = normalized
  }
  return merged
}

/**
 * Whether one id names a provider line a proxy can be stored for.
 * @param value - Candidate provider id.
 * @returns whether the id is in {@link LINE_PROXY_PROVIDER_IDS}.
 */
export function isLineProxyProviderId(value: unknown): value is LineProxyProviderId {
  return typeof value === 'string' && (LINE_PROXY_PROVIDER_IDS as readonly string[]).includes(value)
}

/**
 * Canonical form of one `NO_PROXY`-style bypass list.
 *
 * Entries may be separated by commas or whitespace, because a list pasted from
 * a README or a shell export is usually one or the other. Each entry is trimmed
 * and the list is deduplicated case-insensitively on first spelling and order:
 * the card shows the user's own arrangement back to them, while a host named
 * twice can never produce two matcher entries.
 * @param value - Raw list from the card, the environment, or a document.
 * @returns the canonical comma-separated list; an empty string when none.
 */
export function normalizeNoProxyList(value: string): string {
  const entries: string[] = []
  const seen = new Set<string>()
  for (const raw of value.split(/[,\s]+/)) {
    const entry = raw.trim()
    if (entry.length === 0) continue
    const key = entry.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    entries.push(entry)
  }
  return entries.join(', ')
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

/**
 * Read one non-empty trimmed string field.
 * @param value - Candidate field value from stored JSON.
 * @returns the trimmed string, or undefined when it is not a non-empty string.
 */
function trimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length === 0 ? undefined : trimmed
}
