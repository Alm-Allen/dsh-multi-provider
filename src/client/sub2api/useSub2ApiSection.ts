import { useCallback, useEffect, useState } from 'react'
import type { AccountRotationStrategy } from '../../shared/account-pool-contracts.ts'
import {
  SUB2API_DEFAULT_BASE_URL,
  type Sub2ApiAccountInputDto,
  type Sub2ApiConnectionDto,
  type Sub2ApiProtocol,
  type Sub2ApiReasoningEffort,
  type Sub2ApiSettingsUpdateDto,
  type Sub2ApiStatusDto,
} from '../../shared/sub2api-contracts.ts'
import { contextDraftsFor } from '../common/ContextWindowEditor.tsx'
import { parsePositiveCapacity } from '../common/format.ts'
import { nextGroupSelection } from '../common/model-vendors.ts'
import { SUB2API_CLIENT_ROUTES as ROUTES, get, messageOf, post } from './api.ts'

export interface Sub2ApiSectionProps { onModelChange?: () => void }

/** 一套还没提交到宿主的部署：地址、Key、协议与别名。 */
export interface Sub2ApiEditorState {
  accountId?: string
  baseUrl: string
  alias: string
  apiKey: string
  protocol: Sub2ApiProtocol
}

/** 最近一次连接测试，跟着被它探测的那个账号存。 */
export interface Sub2ApiConnectionState {
  accountId: string
  result: Sub2ApiConnectionDto
}

/**
 * 缓存命中率：读取除以「输入 + 读取 + 写入」。
 *
 * 分母为 0 时没有命中率可言——那是「还没测到」，不是 0%，所以返回 null 由卡片
 * 显示占位。宿主的同名判据在 `host/sub2api/cache-stats.ts`，两处必须同义。
 */
export function sub2ApiCacheHitRatio(stats: Sub2ApiStatusDto['cacheStats']): number | null {
  const denominator = stats.inputTokens + stats.cacheReadTokens + stats.cacheWriteTokens
  return denominator === 0 ? null : stats.cacheReadTokens / denominator
}

export function useSub2ApiSection({ onModelChange }: Sub2ApiSectionProps = {}) {
  const [status, setStatus] = useState<Sub2ApiStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editor, setEditor] = useState<Sub2ApiEditorState | null>(null)
  const [connection, setConnection] = useState<Sub2ApiConnectionState | null>(null)
  const [contextDrafts, setContextDrafts] = useState<Record<string, string>>({})
  const [savingModel, setSavingModel] = useState<string | null>(null)
  const [invalidCapacity, setInvalidCapacity] = useState(false)

  const adopt = useCallback((next: Sub2ApiStatusDto) => {
    setStatus(next)
    setContextDrafts(contextDraftsFor(next))
  }, [])

  // 只读一次，不轮询：宿主的 /status 会顺手触发目录预热，定时读等于定时打上游。
  const loadStatus = useCallback(async () => {
    setError(null)
    try { adopt(await get<Sub2ApiStatusDto>(ROUTES.status)) }
    catch (cause) { setError(messageOf(cause)) }
    finally { setLoading(false) }
  }, [adopt])
  useEffect(() => { void loadStatus() }, [loadStatus])

  const commit = useCallback(async <T,>(key: string, operation: () => Promise<T>): Promise<T | undefined> => {
    setBusy(key)
    setError(null)
    try { return await operation() }
    catch (cause) { setError(messageOf(cause)); return undefined }
    finally { setBusy(null) }
  }, [])

  const saveSettings = useCallback(async (patch: Sub2ApiSettingsUpdateDto, label = 'settings'): Promise<Sub2ApiStatusDto | undefined> => {
    const next = await commit(label, () => post<Sub2ApiStatusDto>(ROUTES.settings, patch))
    if (next === undefined) return undefined
    adopt(next)
    if (patch.enabled !== undefined || patch.enabledModelIds !== undefined) onModelChange?.()
    return next
  }, [adopt, commit, onModelChange])

  const accountAction = useCallback(async (key: string, body: Record<string, unknown>, reloadModels: boolean): Promise<void> => {
    const next = await commit(key, () => post<Sub2ApiStatusDto>(ROUTES.accounts, body))
    if (next === undefined) return
    adopt(next)
    setConnection(null)
    if (reloadModels) onModelChange?.()
  }, [adopt, commit, onModelChange])

  const openAdd = useCallback(() => {
    const accounts = status?.accounts ?? []
    const preferred = accounts.find(account => account.id === status?.activeAccountId) ?? accounts[0]
    setEditor({ baseUrl: preferred?.baseUrl ?? SUB2API_DEFAULT_BASE_URL, alias: '', apiKey: '', protocol: 'auto' })
    setConnection(null)
  }, [status])

  const openEdit = useCallback((accountId: string) => {
    const account = status?.accounts.find(entry => entry.id === accountId)
    if (account === undefined) return
    setEditor({ accountId, baseUrl: account.baseUrl, alias: account.alias, apiKey: '', protocol: account.protocol })
    setConnection(null)
  }, [status])

  const cancelEditor = useCallback(() => { setEditor(null); setConnection(null) }, [])

  const saveAccount = useCallback(async () => {
    if (editor === null) return
    // 编辑时留空 Key 表示保留原值；宿主对空 apiKey 的处理正是这个语义。
    const input: Sub2ApiAccountInputDto = {
      ...(editor.accountId === undefined ? {} : { accountId: editor.accountId }),
      baseUrl: editor.baseUrl.trim(),
      protocol: editor.protocol,
      ...(editor.alias.trim() === '' ? {} : { alias: editor.alias.trim() }),
      ...(editor.apiKey.trim() === '' ? {} : { apiKey: editor.apiKey.trim() }),
    }
    const next = await commit('account', () => post<Sub2ApiStatusDto>(ROUTES.accounts, { action: 'save', ...input }))
    if (next === undefined) return
    adopt(next)
    setEditor(null)
    setConnection(null)
    onModelChange?.()
  }, [adopt, commit, editor, onModelChange])

  const setPrimary = useCallback((accountId: string) => {
    void accountAction('set-primary', { action: 'set-primary', accountId }, true)
  }, [accountAction])
  const removeAccount = useCallback((accountId: string) => {
    void accountAction('delete', { action: 'delete', accountId }, true)
  }, [accountAction])
  const clearCooldown = useCallback((accountId: string) => {
    void accountAction('clear-cooldown', { action: 'clear-cooldown', accountId }, false)
  }, [accountAction])
  const clearAuth = useCallback((accountId: string) => {
    void accountAction('clear-auth', { action: 'clear-auth', accountId }, false)
  }, [accountAction])
  const setStrategy = useCallback((strategy: AccountRotationStrategy) => {
    void accountAction('strategy', { action: 'strategy', strategy }, false)
  }, [accountAction])

  const testConnection = useCallback(async (accountId: string) => {
    setBusy('test:' + accountId)
    setError(null)
    try { setConnection({ accountId, result: await post<Sub2ApiConnectionDto>(ROUTES.test, { accountId }) }) }
    catch (cause) { setConnection(null); setError(messageOf(cause)) }
    finally { setBusy(null) }
  }, [])

  const refreshCatalog = useCallback(async () => {
    const next = await commit('catalog', () => post<Sub2ApiStatusDto>(ROUTES.catalogRefresh, {}))
    if (next === undefined) return
    adopt(next)
    onModelChange?.()
  }, [adopt, commit, onModelChange])

  const resetCache = useCallback(async () => {
    const next = await commit('cache', () => post<Sub2ApiStatusDto>(ROUTES.cacheReset, {}))
    if (next !== undefined) adopt(next)
  }, [adopt, commit])

  const setDefaultReasoningEffort = useCallback((effort: Sub2ApiReasoningEffort | null) => {
    void saveSettings({ defaultReasoningEffort: effort }, 'effort')
  }, [saveSettings])

  const enabledIds = (): string[] => (status?.models ?? []).filter(model => model.enabled).map(model => model.id)

  const toggleModel = useCallback((id: string, enabled: boolean) => {
    if (status === null) return
    const selected = nextGroupSelection(enabledIds(), [id], enabled)
    void saveSettings({ enabledModelIds: selected }, 'models')
  }, [saveSettings, status])

  const setAllModels = useCallback((enabled: boolean) => {
    if (status === null) return
    void saveSettings({ enabledModelIds: enabled ? status.models.map(model => model.id) : [] }, 'models')
  }, [saveSettings, status])

  const toggleGroup = useCallback((ids: string[], enabled: boolean) => {
    if (status === null) return
    void saveSettings({ enabledModelIds: nextGroupSelection(enabledIds(), ids, enabled) }, 'models')
  }, [saveSettings, status])

  const setContextDraft = useCallback((id: string, draft: string) => {
    setContextDrafts(current => ({ ...current, [id]: draft }))
  }, [])

  const saveContext = useCallback(async (id: string) => {
    const value = parsePositiveCapacity(contextDrafts[id] ?? '')
    if (value === null) { setInvalidCapacity(true); return }
    setInvalidCapacity(false)
    setSavingModel(id)
    try { await saveSettings({ contextWindowOverrides: { [id]: value } }, 'context:' + id) }
    finally { setSavingModel(null) }
  }, [contextDrafts, saveSettings])

  const resetContext = useCallback(async (id: string) => {
    setSavingModel(id)
    try { await saveSettings({ contextWindowOverrides: { [id]: null } }, 'context:' + id) }
    finally { setSavingModel(null) }
  }, [saveSettings])

  const resetAllContexts = useCallback(async () => {
    const overrides: Record<string, null> = {}
    for (const id of Object.keys(status?.contextWindowOverrides ?? {})) overrides[id] = null
    if (Object.keys(overrides).length > 0) await saveSettings({ contextWindowOverrides: overrides }, 'context')
  }, [saveSettings, status])

  return {
    status, loading, busy, error, editor, connection, contextDrafts, savingModel, invalidCapacity,
    setEditor,
    openAdd, openEdit, cancelEditor, saveAccount,
    setPrimary, removeAccount, clearCooldown, clearAuth, setStrategy, testConnection,
    refreshCatalog, resetCache, toggleModel, setAllModels, toggleGroup,
    setDefaultReasoningEffort,
    setContextDraft, saveContext, resetContext, resetAllContexts,
  }
}
