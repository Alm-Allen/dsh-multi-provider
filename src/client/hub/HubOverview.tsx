/**
 * The hub's opening screen: enabled lines are given the top tier, then every
 * other line is a three-column directory. Each entry is just its brand tile,
 * its name (plus a switch and the drill-in affordance) — no account, model or
 * state sentence. A comparison-only version of this page showed those facts
 * were repeated 30 times and drowned the names.
 *
 * Data comes from the host's aggregated read-only overview route, so opening
 * the settings page never touches an upstream service. Per-line proxy settings
 * live on each detail page. Search runs over the in-memory HUB_PROVIDERS list
 * after a short debounce: no host request and no index.
 */
import { useCallback, useEffect, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ApiEnvelope } from '../../shared/contracts.ts'
import { HUB_OVERVIEW_PATH } from '../../shared/hub-contracts.ts'
import type { HubOverviewDto, HubProviderSummaryDto } from '../../shared/hub-contracts.ts'
import { formatPoolLabel } from '../common/account-pool-labels.ts'
import type { NS } from '../locales.ts'
import { BrandTile } from './brand-icons.tsx'
import { hubCardName, HUB_PROVIDERS, type HubProviderDescriptor } from './providers.tsx'

export type HubTranslate = PropsLocale<typeof NS>['t']

/** Versioned because the stored value is a bare ordered id array. */
export const HUB_PROVIDER_ORDER_STORAGE_KEY = 'dsh-multi-provider:hub-provider-order:v1'

interface Props {
  t: HubTranslate
  onOpen(id: HubProviderDescriptor['id']): void
}

export async function fetchOverview(): Promise<HubOverviewDto> {
  const response = await fetch(HUB_OVERVIEW_PATH, { credentials: 'same-origin' })
  const envelope = await response.json() as ApiEnvelope<HubOverviewDto>
  if (!response.ok || !envelope.ok) {
    throw new Error(envelope.ok ? 'Request failed (' + response.status + ')' : envelope.error.message)
  }
  return envelope.value
}

/**
 * Merge a browser order with the registry. Unknown and duplicate ids disappear;
 * providers introduced after the order was saved append in registry order.
 */
function orderedProviders(): HubProviderDescriptor[] {
  const fallback = [...HUB_PROVIDERS]
  try {
    const raw = globalThis.localStorage?.getItem(HUB_PROVIDER_ORDER_STORAGE_KEY)
    if (raw === null || raw === undefined) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return fallback
    const byId: Map<string, HubProviderDescriptor> = new Map(HUB_PROVIDERS.map((provider) => [provider.id, provider]))
    const seen = new Set<string>()
    const ordered: HubProviderDescriptor[] = []
    for (const id of parsed) {
      if (typeof id !== 'string' || seen.has(id)) continue
      const provider = byId.get(id)
      if (provider === undefined) continue
      seen.add(id)
      ordered.push(provider)
    }
    ordered.push(...HUB_PROVIDERS.filter((provider) => !seen.has(provider.id)))
    return ordered
  } catch {
    // Privacy modes can deny localStorage, and older builds may have left bad
    // JSON. Neither is a reason to take every provider card down with it.
    return fallback
  }
}

/** Plain-text summary used by older callers; the mixed overview no longer renders it. */
export function cardAnnotation(summary: HubProviderSummaryDto | undefined, descriptor: HubProviderDescriptor, t: HubTranslate): string {
  if (summary === undefined) return '…'
  if (summary.error === true) return t('hubStatusFailed')
  const parts: string[] = []
  if (summary.canToggle && !summary.enabled) parts.push(t('hubStateDisabled'))
  parts.push(summary.accountCount > 0
    ? formatPoolLabel(t('hubAccountCount'), { count: summary.accountCount })
    : t('hubNoAccounts'))
  if (summary.enabledModelCount !== null) {
    parts.push(summary.totalModelCount !== null
      ? formatPoolLabel(t('hubModelsEnabledOfTotal'), { count: summary.enabledModelCount, total: summary.totalModelCount })
      : formatPoolLabel(t('hubModelsEnabled'), { count: summary.enabledModelCount }))
  }
  return parts.join(' · ')
}

const CHEVRON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>'
const SEARCH_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.5"/><path d="m10.2 10.2 3 3"/></svg>'
export const HUB_SEARCH_DEBOUNCE_MS = 200

/** Case/width/punctuation-insensitive text used for the small in-memory search. */
function normalizeSearchText(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}

function editDistance(left: string, right: string): number {
  const a = Array.from(left)
  const b = Array.from(right)
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]!
}

/**
 * Fuzzy match for a provider name/id. Besides substring matching it accepts
 * unordered words, Latin initials, and one or two edits for longer queries.
 * The whole search is just these in-memory strings — 30 providers, no index.
 */
export function fuzzyMatchProvider(query: string, name: string, id: string): boolean {
  const trimmed = query.trim()
  const needle = normalizeSearchText(trimmed)
  if (needle === '') return true
  const haystacks = [normalizeSearchText(name), normalizeSearchText(id)]
  if (haystacks.some((text) => text.includes(needle))) return true
  const words = trimmed.toLocaleLowerCase().split(/\s+/).map(normalizeSearchText).filter(Boolean)
  if (words.length > 1 && words.every((word) => haystacks.some((text) => text.includes(word)))) return true
  const initials = name.toLocaleLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((word) => word[0]).join('')
  if (needle.length >= 2 && initials.includes(needle)) return true
  if (needle.length >= 3) {
    for (const candidate of [name, ...name.split(/[^a-z0-9]+/i).filter(Boolean), id]) {
      const other = normalizeSearchText(candidate)
      if (Math.abs(other.length - needle.length) <= 2 && editDistance(needle, other) <= (needle.length >= 6 ? 2 : 1)) return true
    }
  }
  return false
}

function providerName(descriptor: HubProviderDescriptor, t: HubTranslate): string {
  return hubCardName(descriptor, t as (key: string) => string)
}

function statusText(descriptor: HubProviderDescriptor, summary: HubProviderSummaryDto | undefined, cardError: string | null, t: HubTranslate): string {
  if (cardError !== null) return cardError
  if (summary?.error === true) return t('hubStatusFailed')
  return summary?.enabled === true ? t('hubStateEnabled') : t('hubStateDisabled')
}

function HubProviderSwitch(props: {
  descriptor: HubProviderDescriptor
  summary: HubProviderSummaryDto | undefined
  busy: boolean
  t: HubTranslate
  onToggle(descriptor: HubProviderDescriptor, summary: HubProviderSummaryDto, enabled: boolean): Promise<void>
}): React.JSX.Element | null {
  const { descriptor, summary, busy, t } = props
  if (descriptor.setEnabled === null || summary?.canToggle === false) return null
  const enabled = summary?.enabled === true
  const cardName = providerName(descriptor, t)
  return <button
    type="button"
    role="switch"
    aria-checked={enabled}
    aria-label={formatPoolLabel(t(enabled ? 'hubSwitchOff' : 'hubSwitchOn'), { name: cardName })}
    className="dsh-hub-switch"
    disabled={busy || summary === undefined}
    onClick={(event) => {
      event.stopPropagation()
      if (summary === undefined) return
      void props.onToggle(descriptor, summary, !enabled)
    }}
  />
}

function HubActiveCard(props: {
  descriptor: HubProviderDescriptor
  summary: HubProviderSummaryDto | undefined
  cardError: string | null
  busy: boolean
  t: HubTranslate
  onOpen(id: HubProviderDescriptor['id']): void
  onToggle(descriptor: HubProviderDescriptor, summary: HubProviderSummaryDto, enabled: boolean): Promise<void>
}): React.JSX.Element {
  const { descriptor, summary, cardError, busy, t } = props
  const cardName = providerName(descriptor, t)
  const status = statusText(descriptor, summary, cardError, t)
  return <div
    role="button"
    tabIndex={0}
    className="dsh-hub-card dsh-hub-card-active"
    data-enabled={summary?.enabled === true}
    data-error={cardError !== null || summary?.error === true}
    aria-label={formatPoolLabel(t('hubCardLabel'), { name: cardName, annotation: status })}
    title={cardError ?? (summary?.error === true ? t('hubStatusFailed') : undefined)}
    onClick={() => props.onOpen(descriptor.id)}
    onKeyDown={(event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      if (event.target !== event.currentTarget) return
      event.preventDefault()
      props.onOpen(descriptor.id)
    }}
  >
    <BrandTile id={descriptor.id} size={44} />
    <span className="dsh-hub-card-copy"><span className="dsh-hub-card-name">{cardName}</span></span>
    <span className="dsh-hub-card-side">
      <HubProviderSwitch descriptor={descriptor} summary={summary} busy={busy} t={t} onToggle={props.onToggle} />
      <span className="dsh-hub-chevron" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CHEVRON_SVG }} />
    </span>
  </div>
}

function HubDirectoryItem(props: {
  descriptor: HubProviderDescriptor
  summary: HubProviderSummaryDto | undefined
  cardError: string | null
  busy: boolean
  t: HubTranslate
  onOpen(id: HubProviderDescriptor['id']): void
  onToggle(descriptor: HubProviderDescriptor, summary: HubProviderSummaryDto, enabled: boolean): Promise<void>
}): React.JSX.Element {
  const { descriptor, summary, cardError, busy, t } = props
  const cardName = providerName(descriptor, t)
  const status = statusText(descriptor, summary, cardError, t)
  return <div
    role="button"
    tabIndex={0}
    className="dsh-hub-card dsh-hub-directory-item"
    data-enabled={summary?.enabled === true}
    data-error={cardError !== null || summary?.error === true}
    aria-label={formatPoolLabel(t('hubCardLabel'), { name: cardName, annotation: status })}
    title={cardError ?? (summary?.error === true ? t('hubStatusFailed') : undefined)}
    onClick={() => props.onOpen(descriptor.id)}
    onKeyDown={(event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      if (event.target !== event.currentTarget) return
      event.preventDefault()
      props.onOpen(descriptor.id)
    }}
  >
    <BrandTile id={descriptor.id} size={26} />
    <span className="dsh-hub-directory-name">{cardName}</span>
    <span className="dsh-hub-directory-side">
      <HubProviderSwitch descriptor={descriptor} summary={summary} busy={busy} t={t} onToggle={props.onToggle} />
    </span>
  </div>
}

export function HubOverview({ t, onOpen }: Props): React.JSX.Element {
  const [providers, setProviders] = useState<HubProviderDescriptor[]>(orderedProviders)
  const [summaries, setSummaries] = useState<ReadonlyMap<string, HubProviderSummaryDto> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cardErrors, setCardErrors] = useState<ReadonlyMap<string, string>>(new Map())
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput), HUB_SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [queryInput])

  const load = useCallback(async (): Promise<void> => {
    try {
      const overview = await fetchOverview()
      setSummaries(new Map(overview.providers.map((provider) => [provider.id, provider])))
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error))
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const clearCardError = useCallback((id: string): void => {
    setCardErrors((current) => {
      if (!current.has(id)) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }, [])

  const toggle = useCallback(async (descriptor: HubProviderDescriptor, summary: HubProviderSummaryDto, enabled: boolean): Promise<void> => {
    if (descriptor.setEnabled === null) return
    setBusyId(descriptor.id)
    clearCardError(descriptor.id)
    // Optimistic: the switch flips now, the commit answers later.
    setSummaries((current) => new Map(current).set(descriptor.id, { ...summary, enabled }))
    try {
      await descriptor.setEnabled(enabled)
      void load()
    } catch (error) {
      setSummaries((current) => new Map(current).set(descriptor.id, { ...summary, enabled: summary.enabled }))
      setCardErrors((current) => new Map(current).set(descriptor.id, error instanceof Error ? error.message : String(error)))
    } finally {
      setBusyId(null)
    }
  }, [clearCardError, load])

  const visible = providers.filter((descriptor) => fuzzyMatchProvider(query, providerName(descriptor, t), descriptor.id))
  const enabledProviders = summaries === null ? [] : visible.filter((descriptor) => summaries.get(descriptor.id)?.enabled === true)
  const otherProviders = summaries === null ? [] : visible.filter((descriptor) => summaries.get(descriptor.id)?.enabled !== true)
  const nothing = summaries !== null && visible.length === 0

  return <div className="dsh-hub-overview">
    <div className="dsh-hub-searchbar">
      <label className="dsh-hub-search">
        <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: SEARCH_SVG }} />
        <input
          type="search"
          value={queryInput}
          onChange={(event) => setQueryInput(event.currentTarget.value)}
          placeholder={t('hubSearchPlaceholder')}
          aria-label={t('hubSearchPlaceholder')}
        />
      </label>
    </div>
    {loadError !== null && summaries === null ? (
      <div className="dsh-codex-errorbar" role="alert">
        <span>{loadError}</span>
        <button type="button" className="dsh-codex-button" onClick={() => void load()}>{t('retry')}</button>
      </div>
    ) : summaries === null ? (
      <div className="dsh-hub-directory" aria-hidden="true">
        {providers.map((descriptor) => <div key={descriptor.id} className="dsh-hub-skeleton dsh-hub-skeleton-directory" />)}
      </div>
    ) : nothing ? (
      <div className="dsh-hub-empty" role="status">
        <span>{t('hubNoMatches')}</span>
        <button type="button" className="dsh-codex-button" onClick={() => { setQueryInput(''); setQuery('') }}>{t('hubClearSearch')}</button>
      </div>
    ) : <div className="dsh-hub-sections">
      <section className="dsh-hub-section" aria-label={t('hubSectionEnabled')}>
        <div className="dsh-hub-sectionhead"><h3>{t('hubSectionEnabled')}</h3><span>{enabledProviders.length}</span></div>
        {enabledProviders.length > 0 ? <div className="dsh-hub-active-grid">
          {enabledProviders.map((descriptor) => <HubActiveCard
            key={descriptor.id}
            descriptor={descriptor}
            summary={summaries.get(descriptor.id)}
            cardError={cardErrors.get(descriptor.id) ?? null}
            busy={busyId === descriptor.id}
            t={t}
            onOpen={onOpen}
            onToggle={toggle}
          />)}
        </div> : <p className="dsh-hub-section-empty">{t('hubNoneEnabled')}</p>}
      </section>
      <section className="dsh-hub-section" aria-label={t('hubSectionOther')}>
        <div className="dsh-hub-sectionhead"><h3>{t('hubSectionOther')}</h3><span>{otherProviders.length}</span></div>
        <div className="dsh-hub-directory">
          {otherProviders.map((descriptor) => <HubDirectoryItem
            key={descriptor.id}
            descriptor={descriptor}
            summary={summaries.get(descriptor.id)}
            cardError={cardErrors.get(descriptor.id) ?? null}
            busy={busyId === descriptor.id}
            t={t}
            onOpen={onOpen}
            onToggle={toggle}
          />)}
        </div>
      </section>
    </div>}
  </div>
}
