import { useCallback, useEffect, useState } from 'react'
import type {
  QianwenCacheStatsDto,
  QianwenConnectionDto,
  QianwenImageDetail,
  QianwenQuotaDto,
  QianwenQuotaSource,
  QianwenLoginStateDto,
  QianwenReasoningEffort,
  QianwenSettingsUpdateDto,
  QianwenStatusDto,
} from '../../shared/qianwen-token-plan-contracts.ts'
import { contextDraftsFor } from '../common/ContextWindowEditor.tsx'
import { parsePositiveCapacity } from '../common/format.ts'
import { get, messageOf, post, request } from './api.ts'

export interface QianwenSectionProps { onModelChange?: () => void }
export function qianwenCacheHitRatio(stats: QianwenCacheStatsDto | null): number | null {
  if (stats === null) return null
  const denominator = stats.cacheReadTokens + stats.missedInputTokens + stats.cacheWriteTokens
  return Number.isFinite(denominator) && denominator > 0 ? stats.cacheReadTokens / denominator : null
}

export function useQianwenSection({ onModelChange }: QianwenSectionProps = {}) {
  const [status, setStatus] = useState<QianwenStatusDto | null>(null)
  const [quota, setQuota] = useState<QianwenQuotaDto | null>(null)
  const [quotaLoading, setQuotaLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connection, setConnection] = useState<QianwenConnectionDto | null>(null)
  const [keyValue, setKeyValue] = useState('')
  const [consoleCookieValue, setConsoleCookieValue] = useState('')
  const [loginState, setLoginState] = useState<QianwenLoginStateDto | null>(null)
  const [contextDrafts, setContextDrafts] = useState<Record<string, string>>({})
  const [savingModel, setSavingModel] = useState<string | null>(null)
  const [pixelsDraft, setPixelsDraft] = useState('')
  const adopt = useCallback((next: QianwenStatusDto) => {
    setStatus(next)
    setContextDrafts(contextDraftsFor(next))
    setPixelsDraft(next.maxPixels === null ? '' : String(next.maxPixels))
  }, [])
  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setError(null)
    try { adopt(await get<QianwenStatusDto>('/status')) }
    catch (cause) { if (!quiet) setError(messageOf(cause)) }
    finally { setLoading(false) }
  }, [adopt])
  useEffect(() => {
    void loadStatus()
    const visible = () => { if (document.visibilityState === 'visible') void loadStatus(true) }
    const timer = window.setInterval(visible, 60_000)
    document.addEventListener('visibilitychange', visible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [loadStatus])
  const refreshQuota = useCallback(async () => {
    setQuotaLoading(true); setError(null)
    try { setQuota(await get<QianwenQuotaDto>('/quota')) }
    catch (cause) { setError(messageOf(cause)) }
    finally { setQuotaLoading(false) }
  }, [])
  useEffect(() => { void refreshQuota() }, [refreshQuota])
  useEffect(() => {
    if (loginState?.status !== 'pending') return
    const timer = window.setInterval(() => {
      void get<QianwenLoginStateDto>('/login/status').then(next => {
        setLoginState(next)
        if (next.status === 'complete') { void loadStatus(true); void refreshQuota() }
      }).catch(() => undefined)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [loginState?.status, loadStatus, refreshQuota])
  const update = useCallback(async (patch: QianwenSettingsUpdateDto, label = 'settings') => {
    setBusy(label); setError(null)
    try {
      const next = await post<QianwenStatusDto>('/settings', patch)
      adopt(next)
      if (patch.enabled !== undefined || patch.enabledModelIds !== undefined || patch.defaultReasoningEffort !== undefined) onModelChange?.()
      return next
    } catch (cause) { setError(messageOf(cause)); throw cause }
    finally { setBusy(null) }
  }, [adopt, onModelChange])
  const saveKey = useCallback(async () => {
    const apiKey = keyValue.trim()
    if (apiKey === '') return
    setBusy('key'); setError(null)
    try {
      adopt(await request<QianwenStatusDto>('/credentials', { method: 'PUT', body: JSON.stringify({ apiKey }) }))
      setKeyValue(''); setConnection(null); onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, keyValue, onModelChange])
  const removeKey = useCallback(async () => {
    setBusy('remove-key'); setError(null)
    try {
      adopt(await request<QianwenStatusDto>('/credentials', { method: 'DELETE' }))
      setConnection(null); onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, onModelChange])
  const testConnection = useCallback(async () => {
    setBusy('connection'); setError(null)
    try { setConnection(await post<QianwenConnectionDto>('/connection', {})) }
    catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [])
  /** The Cookie is sent once to the host and kept out of status DTOs and page text. */
  const saveConsoleCookie = useCallback(async () => {
    const cookie = consoleCookieValue.trim()
    if (cookie === '') return
    setBusy('console-cookie'); setError(null)
    try {
      adopt(await request<QianwenStatusDto>('/console-cookie', { method: 'PUT', body: JSON.stringify({ cookie }) }))
      setConsoleCookieValue('')
      await refreshQuota()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, consoleCookieValue, refreshQuota])
  const removeConsoleCookie = useCallback(async () => {
    setBusy('clear-console-cookie'); setError(null)
    try {
      adopt(await request<QianwenStatusDto>('/console-cookie', { method: 'DELETE' }))
      await refreshQuota()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, refreshQuota])
  const setQuotaSource = useCallback(async (quotaSource: QianwenQuotaSource) => {
    setQuota(null); setError(null)
    try { await update({ quotaSource }, 'quota-source'); await refreshQuota() }
    catch { /* update already exposed the error */ }
  }, [update, refreshQuota])
  const startCliLogin = useCallback(async (relogin = false) => {
    setError(null); setBusy('cli-login')
    try {
      const next = await post<QianwenLoginStateDto>('/login', relogin ? { relogin: true } : {})
      setLoginState(next)
      if (next.authUrl !== undefined && typeof window !== 'undefined' && typeof window.open === 'function') window.open(next.authUrl, '_blank', 'noopener,noreferrer')
      if (next.status === 'error' && next.error !== undefined) setError(next.error)
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [])
  const toggleModel = useCallback((id: string, enabled: boolean) => {
    if (status === null) return
    const ids = status.models.filter(model => model.id === id ? enabled : model.enabled).map(model => model.id)
    void update({ enabledModelIds: ids }, 'models').catch(() => undefined)
  }, [status, update])
  const setAllModels = useCallback((enabled: boolean) => {
    if (status === null) return
    void update({ enabledModelIds: enabled ? status.models.map(model => model.id) : [] }, 'models').catch(() => undefined)
  }, [status, update])
  const saveContextWindow = useCallback(async (id: string) => {
    const raw = contextDrafts[id] ?? ''
    const parsed = parsePositiveCapacity(raw)
    if (parsed === null) { setError('Invalid capacity: ' + raw); return }
    setSavingModel(id)
    try { await update({ contextWindowOverrides: { [id]: parsed } }, 'context:' + id) }
    catch { /* update already exposed the error */ }
    finally { setSavingModel(null) }
  }, [contextDrafts, update])
  const resetContextWindow = useCallback(async (id: string) => {
    setSavingModel(id)
    try { await update({ contextWindowOverrides: { [id]: null } }, 'context:' + id) }
    catch { /* exposed */ }
    finally { setSavingModel(null) }
  }, [update])
  const resetAllContextWindows = useCallback(async () => {
    const overrides = Object.fromEntries(Object.keys(status?.contextWindowOverrides ?? {}).map(id => [id, null]))
    if (Object.keys(overrides).length > 0) await update({ contextWindowOverrides: overrides }, 'context')
  }, [status, update])
  const savePixels = useCallback(async () => {
    const raw = pixelsDraft.trim()
    const value = raw === '' ? null : Number(raw)
    if (value !== null && (!Number.isSafeInteger(value) || value < 65_536 || value > 16_777_216)) {
      setError('max_pixels must be an integer from 65536 through 16777216.'); return
    }
    try { await update({ maxPixels: value }, 'pixels') } catch { /* exposed */ }
  }, [pixelsDraft, update])
  return {
    status, quota, quotaLoading, loading, busy, error, connection, keyValue, consoleCookieValue, loginState, contextDrafts, savingModel, pixelsDraft,
    setKeyValue, setConsoleCookieValue, setPixelsDraft, refreshQuota, setQuotaSource,
    setContextDraft: (id: string, draft: string) => setContextDrafts(current => ({ ...current, [id]: draft })),
    saveKey, removeKey, testConnection, saveConsoleCookie, removeConsoleCookie, update, toggleModel, setAllModels, startCliLogin,
    saveContextWindow, resetContextWindow, resetAllContextWindows, savePixels,
    setDefaultEffort: (defaultReasoningEffort: QianwenReasoningEffort | null) => update({ defaultReasoningEffort }, 'effort'),
    setImageDetail: (imageDetail: QianwenImageDetail) => update({ imageDetail }, 'vision'),
  }
}
