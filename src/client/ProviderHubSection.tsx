import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'
import type { HubProviderSummaryDto } from '../shared/hub-contracts.ts'
import { formatPoolLabel } from './common/account-pool-labels.ts'
import { HubOverview, fetchOverview } from './hub/HubOverview.tsx'
import { hubCardName, hubProviderDescriptor, HUB_PROVIDERS } from './hub/providers.tsx'
import { BrandTile, type HubProviderId } from './hub/brand-icons.tsx'
import { installSettingHints } from './hub/setting-hints.ts'
import { classifyDetailGroups, type DetailCategory } from './hub/detail-categories.ts'

type Props = PropsRuntime<'plugins.bundle.config'> & PropsLocale<typeof NS> & {
  onModelChange?: () => void
}

type HubView = { view: 'overview' } | { view: 'detail'; id: HubProviderId }

const STORAGE_KEY = 'dsh-multi-provider:hub-view'

/**
 * The detail page a user was last on survives a plugin-page remount, so a
 * provider toggle deep in a detail page never throws them back to the
 * overview. Session storage, not local: a new browser session starts at the
 * overview, which is the page's whole point.
 */
function readStoredView(): HubView {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw === null) return { view: 'overview' }
    const parsed = JSON.parse(raw) as { view?: string; id?: string }
    if (parsed.view !== 'detail' || typeof parsed.id !== 'string') return { view: 'overview' }
    // A provider the registry no longer knows (renamed, removed) falls back
    // to the overview rather than stranding the page on an empty panel.
    return hubProviderDescriptor(parsed.id) === undefined ? { view: 'overview' } : { view: 'detail', id: parsed.id as HubProviderId }
  } catch {
    return { view: 'overview' }
  }
}

function storeView(view: HubView): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(view))
  } catch {
    // Storage can be unavailable (private mode); navigation still works.
  }
}

function detailSummaryLine(summary: HubProviderSummaryDto | null, t: Props['t']): string {
  if (summary === null) return ''
  const bits = [formatPoolLabel(t('hubAccountCount'), { count: summary.accountCount })]
  if (summary.enabledModelCount !== null && summary.totalModelCount !== null) {
    bits.push(formatPoolLabel(t('hubModelsEnabledOfTotal'), { count: summary.enabledModelCount, total: summary.totalModelCount }))
  }
  return bits.join(' · ')
}

const BACK_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4l-4 4 4 4"/></svg>'
const DETAIL_CATEGORY_LABEL_KEYS = {
  accounts: 'hubDetailAccounts',
  models: 'hubDetailModels',
  settings: 'hubDetailSettings',
} as const

/**
 * The body of this bundle's configuration page on the Plugins page. The
 * opening screen is the overview — one card per line with its enable switch
 * and account count — and picking a card replaces it with that line's detail
 * page under a back bar. Only the active view is mounted, mirroring the
 * shell's behavior of mounting just the selected page (each provider section
 * refetches its status on mount).
 *
 * The page around this one is drawn by the shell: the crumb back to the
 * bundle, the row title, its id, the module name and the row description. So
 * this module draws no title of its own — the back bar names the provider the
 * user is inside, and nothing else needs naming.
 */
export function ProviderHubSection({ t, view, onModelChange }: Props): React.JSX.Element {
  const [pane, setPane] = useState<HubView>(readStoredView)
  const [detailSummary, setDetailSummary] = useState<HubProviderSummaryDto | null>(null)
  const [detailCategories, setDetailCategories] = useState<DetailCategory[]>([])
  const [activeDetailCategory, setActiveDetailCategory] = useState<DetailCategory | null>(null)
  const detailBodyRef = useRef<HTMLDivElement>(null)

  const open = useCallback((id: HubProviderId): void => {
    const next: HubView = { view: 'detail', id }
    storeView(next)
    setPane(next)
  }, [])

  const back = useCallback((): void => {
    const next: HubView = { view: 'overview' }
    storeView(next)
    setPane(next)
  }, [])

  useEffect(() => {
    if (pane.view !== 'detail') { setDetailSummary(null); return }
    let live = true
    void fetchOverview().then((overview) => {
      if (live) setDetailSummary(overview.providers.find((item) => item.id === pane.id) ?? null)
    }).catch(() => { if (live) setDetailSummary(null) })
    return () => { live = false }
  }, [pane])

  useEffect(() => {
    if (pane.view !== 'detail' || detailBodyRef.current === null) return
    return installSettingHints(detailBodyRef.current)
  }, [pane])

  useEffect(() => {
    if (pane.view !== 'detail' || detailBodyRef.current === null) {
      setDetailCategories([])
      setActiveDetailCategory(null)
      return
    }
    const root = detailBodyRef.current
    const scan = (): void => {
      const next = classifyDetailGroups(root)
      setDetailCategories((previous) => previous.length === next.length && previous.every((item, index) => item === next[index]) ? previous : next)
      setActiveDetailCategory((current) => current !== null && next.includes(current) ? current : (next[0] ?? null))
    }
    scan()
    const observer = new MutationObserver(scan)
    observer.observe(root, { childList: true, subtree: true, characterData: true })
    return () => { observer.disconnect() }
  }, [pane])

  useEffect(() => {
    const root = detailBodyRef.current
    if (pane.view !== 'detail' || root === null || activeDetailCategory === null) return
    for (const group of root.querySelectorAll<HTMLElement>('.dsha-page > .dsha-group')) {
      group.hidden = group.dataset.hubDetailCategory !== activeDetailCategory
    }
  }, [pane, activeDetailCategory, detailCategories])

  // The row page asks for this only when the row carries no description; the
  // package has one, so this branch is the contract being honored, not the
  // text users normally read.
  if (view === 'summary') return <>{t('hubSummary')}</>

  if (pane.view === 'overview') {
    return <section className="dsh-codex-page" aria-label={t('hubTitle')}>
      {/* The overview's whole job is the cards. A local sign-in belongs to the
          ONE provider whose account pool it would join, so it lives on that
          provider's detail page next to its own rows: an overview that answered
          for three providers at once had to tell users to visit the page they
          were already one click away from. */}
      <HubOverview t={t} onOpen={open} />
    </section>
  }

  const descriptor = hubProviderDescriptor(pane.id) ?? HUB_PROVIDERS[0]
  const displayName = hubCardName(descriptor, t as (key: string) => string)
  const summaryLine = detailSummaryLine(detailSummary, t)
  const canToggle = detailSummary !== null && detailSummary.canToggle && descriptor.setEnabled !== null
  const toggleDetail = (): void => {
    if (detailSummary === null || descriptor.setEnabled === null) return
    const next = !detailSummary.enabled
    setDetailSummary({ ...detailSummary, enabled: next })
    void descriptor.setEnabled(next).then(() => fetchOverview()).then((overview) => {
      setDetailSummary(overview.providers.find((item) => item.id === pane.id) ?? null)
    }).catch(() => {
      setDetailSummary((current) => current === null ? current : { ...current, enabled: !next })
    })
  }
  return <section className="dsh-codex-page dsh-hub-detail-page" aria-labelledby="dsh-hub-detail-name">
    <div className="dsh-hub-detail">
      <aside className="dsh-hub-detail-side">
        <div className="dsh-hub-detail-sidehead">
          <div className="dsh-hub-detail-brand"><BrandTile id={pane.id} size={40} /></div>
          <nav className="dsh-hub-backbar">
            <button type="button" className="dsh-hub-back" onClick={back} aria-label={t('hubBackToAgents')}>
              <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: BACK_SVG }} />
              {t('hubBackToAgents')}
            </button>
          </nav>
        </div>
        <h2 className="dsh-hub-backbar-name dsh-hub-detail-title" id="dsh-hub-detail-name">{displayName}</h2>
        {summaryLine !== '' && <p className="dsh-hub-detail-summary">{summaryLine}</p>}
        <nav className="dsh-hub-detail-nav" aria-label={t('hubDetailCategories')}>
          {detailCategories.map((category) => <button
            key={category}
            type="button"
            className="dsh-hub-detail-navbtn"
            aria-current={category === activeDetailCategory ? 'page' : undefined}
            onClick={() => setActiveDetailCategory(category)}
          >{t(DETAIL_CATEGORY_LABEL_KEYS[category])}</button>)}
        </nav>
      </aside>
      <div className="dsh-hub-detail-main">
        <div className="dsh-hub-detail-crumb">{t('hubBack')}<span aria-hidden="true"> / </span>{displayName}</div>
        <div className="dsh-hub-detail-mainhead">
          <h1 className="dsh-hub-detail-main-title">{displayName}</h1>
          {canToggle && <button type="button" className="dsh-hub-switch" role="switch" aria-checked={detailSummary.enabled} aria-label={formatPoolLabel(t(detailSummary.enabled ? 'hubSwitchOff' : 'hubSwitchOn'), { name: displayName })} onClick={toggleDetail} />}
        </div>
        <div ref={detailBodyRef} className="dsh-hub-detail-body">
          {descriptor.renderDetail({ t, onModelChange })}
        </div>
      </div>
    </div>
  </section>
}
