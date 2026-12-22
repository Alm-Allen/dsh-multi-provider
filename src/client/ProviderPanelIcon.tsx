/** “代理”主导航栏目的装饰图标：三条线路汇聚于一个中心节点 */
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
      strokeWidth="1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="dsh-multi-provider-panel"
    >
      <path d="M6.41 6.41 3.38 3.38M9.59 6.41l3.03-3.03M8 10.25v2" />
      <circle cx="8" cy="8" r="2.25" />
      <circle cx="2.5" cy="2.5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="13.5" cy="2.5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="8" cy="13.5" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  )
}
