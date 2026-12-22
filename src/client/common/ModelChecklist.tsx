/**
 * The shared "which models appear in the picker" list every provider section
 * renders. The surface follows DSH's composer model menu: one search field,
 * small vendor headings, 34px menu rows and a trailing 14px check. The list
 * stays multi-select through its checkbox role so settings can toggle several
 * rows without leaving the page.
 */
import { useMemo, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { BrandMark, type ProviderMarkKey } from '../hub/brand-icons.tsx'
import { useLineDict } from './line-locale.ts'
import { modelChecklistZh, NS_MODEL_CHECKLIST } from './model-checklist-labels.ts'
import { DetailHint } from './DetailHint.tsx'
import { modelRowMark, modelVendorGroup, type ModelVendorOptions } from './model-vendors.ts'

export interface ModelChecklistGroup {
  key: string
  label: string
  mark?: ProviderMarkKey | null
}

export interface ModelChecklistItem {
  id: string
  name: string
  /** One quiet line under the name (e.g. the context window); omit when none. */
  hint?: string
  /** Optional long-form facts; opening them must not toggle the model. */
  details?: string
  /** Short right-aligned value (e.g. a consumption multiplier); omit when none. */
  meta?: string
  enabled: boolean
  /** Optional vendor/category group. Every catalog is grouped by vendor by default. */
  group?: ModelChecklistGroup
}

export interface ModelChecklistLabels {
  selectAll: string
  clearAll: string
  /**
   * `{count}` and `{total}` are replaced with the enabled/total numbers.
   * Optional: a provider dictionary without the key gets the bare "3/8" form.
   */
  countTemplate?: string
  /** aria-label of the list itself; omit when the section header already names it. */
  list?: string
  /** Label for the "All" tab in split-pane vendor mode. */
  allGroups?: string
  /** Label for the "Enabled" tab in split-pane vendor mode. */
  enabledGroup?: string
  /** Search input placeholder in split-pane vendor mode. */
  searchPlaceholder?: string
  /** Empty-state text when a search matches nothing. */
  noMatches?: string
  /** aria-label for the left vendor tablist in split-pane mode. */
  groupsNav?: string
}

interface Props {
  items: ModelChecklistItem[]
  /** Disables every row and the header buttons while a commit is in flight. */
  busy: boolean
  onToggle(id: string, enabled: boolean): void
  onToggleAll(enabled: boolean): void
  /** Optional batch toggle for one vendor group. */
  onToggleGroup?(ids: string[], enabled: boolean): void
  /**
   * Resolve each item's vendor from its id (items that already carry a `group`
   * keep it). Grouping is on for every catalog; pass `false` only for a caller
   * that genuinely wants its supplied order without headings.
   */
  groupByVendor?: boolean | ModelChecklistGrouping
  labels: ModelChecklistLabels
  /** Optional actions rendered at the card's bottom-right corner. */
  footerAction?: ReactNode
}

export interface ModelChecklistGrouping extends ModelVendorOptions {
  /** Smallest catalog that gets grouping; default {@link DEFAULT_GROUP_MIN_ITEMS}. */
  minItems?: number
}

export const DEFAULT_GROUP_MIN_ITEMS = 0

interface VendorBucket {
  key: string
  label: string
  mark: ProviderMarkKey | null
  items: ModelChecklistItem[]
  enabledCount: number
}

const CHECK_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.25"><path vector-effect="non-scaling-stroke" d="M2.75 8.5L5.9 11.65C6.28 12.03 6.9 12.02 7.27 11.63L13.25 5.25"/></svg>'
const SEARCH_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L14 14" stroke-linecap="round"/></svg>'
const CLEAR_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 4l8 8M12 4l-8 8" stroke-linecap="round"/></svg>'

function vendorInitial(label: string): string {
  const first = label.trim().charAt(0)
  return first ? first.toUpperCase() : '?'
}

function renderOptionRow(
  item: ModelChecklistItem,
  busy: boolean,
  onToggle: (id: string, enabled: boolean) => void,
): React.JSX.Element {
  const mark = modelRowMark(item.id, item.name, item.group)
  const option = <button
    key={item.id}
    type="button"
    role="checkbox"
    aria-checked={item.enabled}
    className="dsh-mcl-option"
    data-enabled={item.enabled}
    disabled={busy}
    title={item.id}
    onClick={() => onToggle(item.id, !item.enabled)}
  >
    {mark !== null ? <BrandMark mark={mark} size={18} /> : null}
    <span className="dsh-mcl-copy">
      <span className="dsh-mcl-name">{formatModelDisplayName(item.name)}</span>
      {item.hint !== undefined ? <span className="dsh-mcl-hint">{item.hint}</span> : null}
    </span>
    {item.meta !== undefined ? <span className="dsh-mcl-meta">{item.meta}</span> : null}
    <span className="dsh-mcl-check" aria-hidden="true" dangerouslySetInnerHTML={{ __html: item.enabled ? CHECK_SVG : '' }} />
  </button>
  if (!item.details) return option
  return <div key={item.id} className="dsh-mcl-with-details">
    {option}
    <DetailHint label={formatModelDisplayName(item.name)}>{item.details}</DetailHint>
  </div>
}

export function ModelChecklist({ items: rawItems, busy, onToggle, onToggleAll, onToggleGroup, groupByVendor, labels, footerAction }: Props): React.JSX.Element {
  const copy = useLineDict(NS_MODEL_CHECKLIST, modelChecklistZh)
  const otherLabel = copy.otherGroup
  const minItems = typeof groupByVendor === 'object' ? (groupByVendor.minItems ?? DEFAULT_GROUP_MIN_ITEMS) : DEFAULT_GROUP_MIN_ITEMS
  const grouping = groupByVendor !== false && rawItems.length >= minItems
  // A string key keeps an inline `{ ignorePrefixes: [...] }` literal from
  // re-deriving every group on each parent render.
  const ignoreKey = typeof groupByVendor === 'object' ? (groupByVendor.ignorePrefixes ?? []).join('\n') : ''
  const items = useMemo<ModelChecklistItem[]>(() => {
    if (!grouping) return rawItems
    const options: ModelVendorOptions = ignoreKey === '' ? {} : { ignorePrefixes: ignoreKey.split('\n') }
    return rawItems.map((item) => item.group !== undefined ? item : { ...item, group: modelVendorGroup(item.id, otherLabel, options) })
  }, [rawItems, grouping, ignoreKey, otherLabel])
  const enabledCount = items.filter((item) => item.enabled).length
  const count = (labels.countTemplate ?? '{count}/{total}')
    .replace('{count}', String(enabledCount))
    .replace('{total}', String(items.length))

  const vendors = useMemo<VendorBucket[]>(() => {
    if (!grouping) return [{ key: 'all', label: '', mark: null, items, enabledCount }]
    const map = new Map<string, VendorBucket>()
    for (const item of items) {
      if (item.group === undefined) continue
      let bucket = map.get(item.group.key)
      if (bucket === undefined) {
        bucket = { key: item.group.key, label: item.group.label, mark: item.group.mark ?? null, items: [], enabledCount: 0 }
        map.set(item.group.key, bucket)
      }
      bucket.items.push(item)
      if (item.enabled) bucket.enabledCount += 1
    }
    // The catch-all bucket goes last so named vendors lead the list.
    const buckets = [...map.values()]
    return [...buckets.filter((b) => b.key !== 'other'), ...buckets.filter((b) => b.key === 'other')]
  }, [items, grouping, enabledCount])

  const [query, setQuery] = useState('')
  const trimmedQuery = query.trim().toLowerCase()
  const visibleVendors = useMemo(() => {
    if (trimmedQuery === '') return vendors
    const words = trimmedQuery.split(/\s+/).filter(Boolean)
    return vendors.map((bucket) => {
      const matchedItems = bucket.items.filter((item) => {
        const hay = `${item.name} ${item.id} ${item.group?.label ?? ''} ${item.hint ?? ''}`.toLowerCase()
        return words.every((word) => hay.includes(word))
      })
      return { ...bucket, items: matchedItems, enabledCount: matchedItems.filter((item) => item.enabled).length }
    }).filter((bucket) => bucket.items.length > 0)
  }, [vendors, trimmedQuery])

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    }
  }

  return <div className="dsh-mcl" data-hub-detail-category="models">
    <div className="dsh-mcl-surface">
      <div className="dsh-mcl-head">
        <span className="dsh-mcl-count">{count}</span>
        <div className="dsh-mcl-searchbox">
          <span className="dsh-mcl-search-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SEARCH_SVG }} />
          <input
            type="search"
            className="dsh-mcl-search"
            value={query}
            placeholder={labels.searchPlaceholder ?? copy.searchPlaceholder}
            aria-label={labels.searchPlaceholder ?? copy.searchPlaceholder}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={handleSearchKeyDown}
          />
          {query !== '' ? <button type="button" className="dsh-mcl-search-clear" aria-label={copy.clearSearch} onClick={() => setQuery('')} dangerouslySetInnerHTML={{ __html: CLEAR_SVG }} /> : null}
        </div>
        <span className="dsh-mcl-head-actions">
          <button type="button" className="dsh-mcl-action" disabled={busy || enabledCount === items.length} onClick={() => onToggleAll(true)}>{labels.selectAll}</button>
          <button type="button" className="dsh-mcl-action" disabled={busy} onClick={() => onToggleAll(false)}>{labels.clearAll}</button>
        </span>
      </div>

      <div className="dsh-mcl-groups">
        <div className="dsh-mcl-list" role="group" aria-label={labels.list}>
          {visibleVendors.map((bucket) => (
            <section className="dsh-mcl-group" data-vendor={grouping ? bucket.key : undefined} aria-label={bucket.label === '' ? undefined : bucket.label} key={bucket.key}>
              {bucket.label !== '' ? <div className="dsh-mcl-group-head">
                <span className="dsh-mcl-group-label">
                  {bucket.mark !== null
                    ? <BrandMark mark={bucket.mark} size={14} />
                    : bucket.key !== 'other'
                      ? <span className="dsh-mcl-vendor-mono" aria-hidden="true">{vendorInitial(bucket.label)}</span>
                      : null}
                  {bucket.label}
                </span>
                <span className="dsh-mcl-group-count" data-has-enabled={bucket.enabledCount > 0}>{bucket.enabledCount}/{bucket.items.length}</span>
                {onToggleGroup !== undefined ? <span className="dsh-mcl-group-actions">
                  <button
                    type="button"
                    className="dsh-mcl-action"
                    disabled={busy || bucket.enabledCount === bucket.items.length}
                    onClick={() => onToggleGroup(bucket.items.map((item) => item.id), true)}
                  >{labels.selectAll}</button>
                  <button
                    type="button"
                    className="dsh-mcl-action"
                    disabled={busy || bucket.enabledCount === 0}
                    onClick={() => onToggleGroup(bucket.items.map((item) => item.id), false)}
                  >{labels.clearAll}</button>
                </span> : null}
              </div> : null}
              {bucket.items.map((item) => renderOptionRow(item, busy, onToggle))}
            </section>
          ))}
        </div>
        {visibleVendors.length === 0 ? <p className="dsh-mcl-empty" role="status">{labels.noMatches ?? copy.noMatches}</p> : null}
      </div>
      {footerAction !== undefined ? <div className="dsh-mcl-footer">{footerAction}</div> : null}
    </div>
  </div>
}
