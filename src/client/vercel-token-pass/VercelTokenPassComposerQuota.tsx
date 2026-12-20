import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { VERCEL_TOKEN_PASS_PROVIDER_ID, type VercelTokenPassStatusDto } from '../../shared/vercel-token-pass-contracts.ts'
import type { SnapshotStore } from '../store.ts'
import { useStore } from '../common/use-store.ts'
import { get } from './api.ts'
import { NS_VERCEL_TOKEN_PASS, zh, type VercelTokenPassLocaleKey } from './locales.ts'
import { vercelTokenPassCacheHitRatio } from './useVercelTokenPassSection.ts'

export interface VercelTokenPassBadgeFacts {
  text: string
  tooltip: string
  level: 'normal' | 'warning' | 'danger'
}

/** Cache-hit facts for the composer badge; there is no quota endpoint to show. */
export function selectVercelTokenPassBadgeFacts(
  status: VercelTokenPassStatusDto | null,
  lookup: (key: VercelTokenPassLocaleKey) => string = key => zh[key],
): VercelTokenPassBadgeFacts | null {
  if (status === null || !status.authenticated) return null
  const ratio = vercelTokenPassCacheHitRatio(status.cacheStats ?? null)
  if (ratio === null) return null
  const percent = Math.round(ratio * 100)
  return {
    text: percent + '%',
    tooltip: '[' + lookup('title') + '] ' + lookup('cacheLabel') + ': ' + percent + '% · ' + (status.cacheStats?.cacheReadTokens ?? 0) + ' tokens',
    level: percent <= 5 ? 'danger' : percent <= 20 ? 'warning' : 'normal',
  }
}

type Props = PropsRuntime<'conversation.input.right'> & PropsLocale<typeof NS_VERCEL_TOKEN_PASS> & {
  directory: SnapshotStore<ModelDirectoryState>
  loadModelDirectory(): void
}

export function VercelTokenPassComposerQuota({ directory, loadModelDirectory, t }: Props): React.JSX.Element | null {
  const modelState = useStore(directory)
  const [status, setStatus] = useState<VercelTokenPassStatusDto | null>(null)
  const mountedRef = useRef(false)
  const isSelected = modelState.current?.provider === VERCEL_TOKEN_PASS_PROVIDER_ID
  useEffect(() => { loadModelDirectory() }, [loadModelDirectory])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const fetchStatus = useCallback(async () => {
    try { const next = await get<VercelTokenPassStatusDto>('/status'); if (mountedRef.current) setStatus(next) }
    catch { /* the settings card reports the actionable error */ }
  }, [])
  useEffect(() => {
    if (!isSelected) return
    void fetchStatus()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void fetchStatus() }, 60_000)
    return () => { window.clearInterval(timer) }
  }, [fetchStatus, isSelected])
  const facts = useMemo(() => selectVercelTokenPassBadgeFacts(status, key => t(key as never)), [status, t])
  if (!isSelected || facts === null) return null
  return <span className="dshvercel-composer" title={facts.tooltip} aria-label={facts.tooltip} data-level={facts.level}>
    {t('composerLabel')} {facts.text}
  </span>
}
