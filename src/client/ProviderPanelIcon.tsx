/** “代理”主导航栏目的装饰图标：两段相扣的链路 */
import type { ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

export function ProviderPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="dsh-multi-provider-panel"
    >
      <path d="M6.62 4.65 L8.62 2.65 C11.75 -0.48 16.5 4.25 13.36 7.39 L11.36 9.39 M9.38 11.35 L7.38 13.35 C4.25 16.48 -0.5 11.75 2.64 8.61 L4.64 6.61 M5.48 10.52 L10.52 5.48" />
    </svg>
  )
}
