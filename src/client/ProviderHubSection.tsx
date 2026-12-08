import { useCallback, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'
import { HubGlobalSettings, type ConfigFormsLike } from './hub/HubGlobalSettings.tsx'
import { HubOverview } from './hub/HubOverview.tsx'
import { hubCardName, hubProviderDescriptor, HUB_PROVIDERS } from './hub/providers.tsx'
import type { HubProviderId } from './hub/brand-icons.tsx'

type Props = PropsRuntime<'plugins.bundle.config'> & PropsLocale<typeof NS> & {
  onModelChange?: () => void
  /** The settings service, injected by the registration; absent on a host without one. */
  configForms?: ConfigFormsLike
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

const BACK_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4l-4 4 4 4"/></svg>'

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
export function ProviderHubSection({ t, view, onModelChange, configForms }: Props): React.JSX.Element {
  const [pane, setPane] = useState<HubView>(readStoredView)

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

  // The row page asks for this only when the row carries no description; the
  // package has one, so this branch is the contract being honored, not the
  // text users normally read.
  if (view === 'summary') return <>{t('hubSummary')}</>

  if (pane.view === 'overview') {
    return <section className="dsh-codex-page" aria-label={t('hubTitle')}>
      {/* The one switch that belongs to no line: it follows the model, not the
          provider, so it sits above the cards. Everything else here is per line
          and stays on that line's detail page. */}
      <HubGlobalSettings configForms={configForms} t={t} />
      {/* The overview's whole job is the cards. A local sign-in belongs to the
          ONE provider whose account pool it would join, so it lives on that
          provider's detail page next to its own rows: an overview that answered
          for three providers at once had to tell users to visit the page they
          were already one click away from. */}
      <HubOverview t={t} onOpen={open} />
    </section>
  }

  const descriptor = hubProviderDescriptor(pane.id) ?? HUB_PROVIDERS[0]
  return <section className="dsh-codex-page" aria-labelledby="dsh-hub-detail-name">
    <nav className="dsh-hub-backbar">
      <button type="button" className="dsh-hub-back" onClick={back} aria-label={t('hubBack')}>
        <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: BACK_SVG }} />
        {t('hubBack')}
      </button>
      <span className="dsh-hub-backbar-name" id="dsh-hub-detail-name">{hubCardName(descriptor, t as (key: string) => string)}</span>
    </nav>
    <div className="dsh-hub-detail">
      {descriptor.renderDetail({ t, onModelChange })}
    </div>
  </section>
}
