import { useCallback, useEffect, useState } from 'react'
import type { AccountRotationStrategy } from '../../shared/account-pool-contracts.ts'
import type {
  CodeartsConnectionDto,
  CodeartsLoginFlowStatus,
  CodeartsSettingsUpdateDto,
  CodeartsStatusDto,
} from '../../shared/codearts-contracts.ts'
import { contextDraftsFor } from '../common/ContextWindowEditor.tsx'
import { formatCapacity, parsePositiveCapacity } from '../common/format.ts'
import { nextGroupSelection } from '../common/model-vendors.ts'
import { get, messageOf, post } from './api.ts'
import { zh } from './locales.ts'

const LOGIN_POLL_INTERVAL_MS = 2_000
export type CodeartsTranslate = (key: keyof typeof zh) => string
export const fallbackTranslate: CodeartsTranslate = (key) => zh[key]

export interface CodeartsSectionProps { onModelChange?: () => void }
export type CodeartsAccountAction = 'set-primary' | 'delete' | 'clear-cooldown' | 'relogin'

export function useCodeartsSection({ onModelChange }: CodeartsSectionProps = {}) {
  const t = fallbackTranslate
  const [status, setStatus] = useState<CodeartsStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connection, setConnection] = useState<CodeartsConnectionDto | null>(null)
  const [callbackUrl, setCallbackUrl] = useState('')
  const [contextDrafts, setContextDrafts] = useState<Record<string, string>>({})
  const [savingModel, setSavingModel] = useState<string | null>(null)

  const adopt = useCallback((next: CodeartsStatusDto) => {
    setStatus(next)
    setContextDrafts(contextDraftsFor(next))
  }, [])

  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setError(null)
    try { adopt(await get<CodeartsStatusDto>('/status')) }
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

  const loginStatus = status?.login.status
  useEffect(() => {
    // 只在等待回调时轮询：登录完成的那一刻要刷新账号与模型，别让用户手点刷新
    if (loginStatus !== 'pending') return
    let stopped = false
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const flow = await get<CodeartsLoginFlowStatus>('/login/status')
          if (stopped) return
          setStatus((previous) => previous === null ? previous : { ...previous, login: flow })
          if (flow.status === 'complete') {
            setCallbackUrl('')
            await loadStatus(true)
            onModelChange?.()
          }
        } catch {
          // 一次轮询失败就当仍在等待，下一拍继续
        }
      })()
    }, LOGIN_POLL_INTERVAL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [loginStatus, loadStatus, onModelChange])

  const startLogin = useCallback(async () => {
    try {
      setBusy('login:start')
      setError(null)
      setConnection(null)
      setCallbackUrl('')
      const flow = await post<CodeartsLoginFlowStatus>('/login/start', {})
      setStatus((previous) => previous === null ? previous : { ...previous, login: flow })
      await loadStatus(true)
      // 宿主不自己开浏览器：卡片开、卡片也把 URL 留在页面上，弹窗被拦仍有入口
      if (flow.authorizeUrl !== undefined && flow.authorizeUrl !== '') {
        try { window.open(flow.authorizeUrl, '_blank', 'noopener,noreferrer') } catch { /* URL 仍可点 */ }
      }
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [loadStatus])

  const cancelLogin = useCallback(async () => {
    try {
      setBusy('login:cancel')
      setError(null)
      const flow = await post<CodeartsLoginFlowStatus>('/login/cancel', {})
      setStatus((previous) => previous === null ? previous : { ...previous, login: flow })
      await loadStatus(true)
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [loadStatus])

  const submitCallback = useCallback(async (value: string) => {
    const trimmed = value.trim()
    if (trimmed === '') { setError(t('manualCallbackEmpty')); return }
    try {
      setBusy('login:callback')
      setError(null)
      const flow = await post<CodeartsLoginFlowStatus>('/login/callback', { callbackUrl: trimmed })
      setStatus((previous) => previous === null ? previous : { ...previous, login: flow })
      setCallbackUrl('')
      if (flow.status === 'complete') {
        await loadStatus(true)
        onModelChange?.()
      }
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [loadStatus, onModelChange, t])

  const updateSettings = useCallback(async (patch: CodeartsSettingsUpdateDto): Promise<CodeartsStatusDto> => {
    const next = await post<CodeartsStatusDto>('/settings', patch)
    adopt(next)
    return next
  }, [adopt])

  const accountAction = useCallback(async (action: CodeartsAccountAction, accountId: string) => {
    try {
      setBusy(`account:${action}:${accountId}`)
      setError(null)
      adopt(await post<CodeartsStatusDto>('/accounts', { action, accountId }))
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, onModelChange])

  const setStrategy = useCallback(async (strategy: AccountRotationStrategy) => {
    try {
      setBusy('strategy')
      setError(null)
      adopt(await post<CodeartsStatusDto>('/accounts', { action: 'strategy', strategy }))
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt])

  const applyEnabledModels = useCallback(async (enabledModelIds: string[]) => {
    try {
      setError(null)
      await updateSettings({ enabledModelIds })
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
  }, [onModelChange, updateSettings])

  const toggleModel = useCallback((modelId: string, enabled: boolean) => {
    if (status === null) return
    const current = status.models.filter((model) => model.enabled).map((model) => model.id)
    const next = enabled ? [...new Set([...current, modelId])] : current.filter((id) => id !== modelId)
    void applyEnabledModels(next)
  }, [applyEnabledModels, status])

  const setAllModels = useCallback((enabled: boolean) => {
    if (status === null || status.models.length === 0) return
    void applyEnabledModels(enabled ? status.models.map((model) => model.id) : [])
  }, [applyEnabledModels, status])

  const setModelGroup = useCallback((ids: string[], enabled: boolean) => {
    if (status === null || ids.length === 0) return
    const current = status.models.filter((model) => model.enabled).map((model) => model.id)
    void applyEnabledModels(nextGroupSelection(current, ids, enabled))
  }, [applyEnabledModels, status])

  const saveContextWindow = useCallback(async (modelId: string) => {
    const raw = contextDrafts[modelId] ?? ''
    const parsed = parsePositiveCapacity(raw)
    if (parsed === null) { setError(t('invalidCapacity').replace('{value}', raw)); return }
    try {
      setSavingModel(modelId)
      setError(null)
      const next = await updateSettings({ contextWindowOverrides: { [modelId]: parsed } })
      setContextDrafts((previous) => ({ ...previous, [modelId]: formatCapacity(parsed) }))
      // 宿主可能把这条覆盖丢掉（超出允许范围），那就退回目录值，别让输入框说谎
      if (next.contextWindowOverrides[modelId] === undefined) {
        setContextDrafts((previous) => ({ ...previous, [modelId]: contextDraftsFor(next)[modelId] ?? '' }))
      }
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setSavingModel(null) }
  }, [contextDrafts, onModelChange, t, updateSettings])

  const resetContextWindow = useCallback(async (modelId: string) => {
    try {
      setSavingModel(modelId)
      setError(null)
      const next = await updateSettings({ contextWindowOverrides: { [modelId]: null } })
      const model = next.models.find((entry) => entry.id === modelId)
      if (model !== undefined) {
        setContextDrafts((previous) => ({ ...previous, [modelId]: formatCapacity(model.defaultContextWindow) }))
      }
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setSavingModel(null) }
  }, [onModelChange, updateSettings])

  const resetAllContextWindows = useCallback(async () => {
    const ids = Object.keys(status?.contextWindowOverrides ?? {})
    if (ids.length === 0) return
    try {
      setError(null)
      adopt(await post<CodeartsStatusDto>('/settings', {
        contextWindowOverrides: Object.fromEntries(ids.map((id) => [id, null])),
      }))
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
  }, [adopt, onModelChange, status])

  const refreshQuota = useCallback(async () => {
    try {
      setBusy('quota')
      setError(null)
      adopt(await post<CodeartsStatusDto>('/quota/refresh', {}))
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt])

  const refreshCatalog = useCallback(async () => {
    try {
      setBusy('catalog')
      setError(null)
      adopt(await post<CodeartsStatusDto>('/catalog/refresh', {}))
      onModelChange?.()
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [adopt, onModelChange])

  const testConnection = useCallback(async () => {
    try {
      setBusy('connection')
      setError(null)
      setConnection(await post<CodeartsConnectionDto>('/connection/test', {}))
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [])

  const models = status?.models ?? []
  return {
    status, loading, busy, error, connection, callbackUrl, contextDrafts, savingModel,
    accounts: status?.accounts ?? [],
    models,
    contextModels: models.filter((model) => model.enabled),
    overrideCount: Object.keys(status?.contextWindowOverrides ?? {}).length,
    login: status?.login ?? null,
    authenticated: status?.authenticated === true,
    setCallbackUrl,
    setContextDraft: (modelId: string, draft: string) => {
      setContextDrafts((previous) => ({ ...previous, [modelId]: draft }))
    },
    loadStatus, startLogin, cancelLogin, submitCallback, accountAction, setStrategy,
    toggleModel, setAllModels, setModelGroup, saveContextWindow, resetContextWindow, resetAllContextWindows,
    refreshQuota, refreshCatalog, testConnection,
  }
}
