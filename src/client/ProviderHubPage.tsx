import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'
import { ProviderHubSection } from './ProviderHubSection.tsx'

type Props = PropsRuntime<'main'> & PropsLocale<typeof NS> & { onModelChange?: () => void }

/** “代理”主导航页的页面外壳，滚动与页头由主面板的直系子节点承接 */
export function ProviderHubPage({ t, onModelChange }: Props): React.JSX.Element {
  return (
    <div className="dsh-hub-panel" data-testid="provider-hub-page">
      <div className="dsh-hub-panel-scroll">
        <div className="dsh-hub-panel-content">
          <header className="dsh-hub-panel-heading">
            <h1>{t('hubTitle')}</h1>
          </header>
          <ProviderHubSection t={t} onModelChange={onModelChange} />
        </div>
      </div>
    </div>
  )
}
