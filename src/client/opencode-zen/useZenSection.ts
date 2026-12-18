import { useCallback, useEffect, useState } from 'react'
import {
  OPENCODE_ZEN_PROTOCOLS,
  type OpenCodeZenCacheStatsDto,
  type OpenCodeZenConnectionDto,
  type OpenCodeZenReasoningEffort,
  type OpenCodeZenSettingsPatchDto,
  type OpenCodeZenStatusDto,
} from '../../shared/opencode-zen-contracts.ts'
import { isProtocolMode } from '../../shared/protocol-preference.ts'
import { contextDraftsFor } from '../common/ContextWindowEditor.tsx'
import { parsePositiveCapacity } from '../common/format.ts'
import { nextGroupSelection } from '../common/model-vendors.ts'
import { get, messageOf, post, request } from './api.ts'

export interface ZenSectionProps {
  /** Bumped by the hub to force a status re-read. */
  refreshSignal?: number
  /** Repaints the conversation model picker after a model-affecting write. */
  onModelChange?: () => void
}

export interface ZenSectionView {
  status: OpenCodeZenStatusDto | null
  loading: boolean
  busy: string | null
  error: string | null
  connection: OpenCodeZenConnectionDto | null
  keyValue: string
  contextDrafts: Record<string, string>
  savingModel: string | null
  setKeyValue: (value: string) => void
  setContextDraft: (id: string, value: string) => void
  refresh: () => Promise<void>
  update: (patch: OpenCodeZenSettingsPatchDto) => Promise<void>
  saveKey: () => Promise<void>
  removeKey: () => Promise<void>
  testConnection: () => Promise<void>
  refreshModels: () => Promise<void>
  setDefaultEffort: (effort: OpenCodeZenReasoningEffort | null) => Promise<void>
  updateProtocol: (value: string) => Promise<void>
  toggleModel: (id: string, enabled: boolean) => void
  setAllModels: (enabled: boolean) => void
  setModelGroup: (ids: string[], enabled: boolean) => void
  saveContextWindow: (id: string) => Promise<void>
  resetContextWindow: (id: string) => Promise<void>
  resetAllContextWindows: () => Promise<void>
  resetCache: () => Promise<void>
}

/**
 * A hit rate whose denominator is zero is a placeholder: the shared rule counts only
 * measured requests, so an empty store answers null rather than 0.
 */
export function zenCacheHitRatio(stats: OpenCodeZenCacheStatsDto | null): number | null {
  if (stats === null || stats.requests === 0) return null
  const read = stats.cacheReadTokens
  const missed = stats.missedInputTokens
  if (read + missed === 0) return null
  return read / (read + missed)
}

export function useZenSection({ refreshSignal, onModelChange }: ZenSectionProps = {}): ZenSectionView {
  const [status, setStatus] = useState<OpenCodeZenStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connection, setConnection] = useState<OpenCodeZenConnectionDto | null>(null)
  const [keyValue, setKeyValue] = useState('')
  const [contextDrafts, setContextDrafts] = useState<Record<string, string>>({})
  const [savingModel, setSavingModel] = useState<string | null>(null)

  // Seed one capacity draft per model on every read: a model that was just
  // enabled has no draft yet, and its row would otherwise render an empty input.
  const adopt = useCallback((next: OpenCodeZenStatusDto) => {
    setStatus(next)
    setContextDrafts(contextDraftsFor(next))
  }, [])

  const refresh = useCallback(async () => {
    adopt(await get<OpenCodeZenStatusDto>('/status'))
  }, [adopt])

  useEffect(() => {
    let cancelled = false
    void refresh()
      .catch(cause => { if (!cancelled) setError(messageOf(cause)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [refresh, refreshSignal])

  const run = useCallback(async <T,>(label: string, operation: () => Promise<T>): Promise<T | undefined> => {
    setBusy(label)
    setError(null)
    try { return await operation() }
    catch (cause) { setError(messageOf(cause)); return undefined }
    finally { setBusy(null) }
  }, [])

  const update = useCallback(async (patch: OpenCodeZenSettingsPatchDto) => {
    await run('settings', async () => {
      adopt(await post<OpenCodeZenStatusDto>('/settings', patch))
      if (patch.enabled !== undefined || patch.enabledModelIds !== undefined || patch.defaultReasoningEffort !== undefined) onModelChange?.()
    })
  }, [adopt, onModelChange, run])

  const saveKey = useCallback(async () => {
    const apiKey = keyValue.trim()
    if (apiKey === '') return
    await run('key', async () => {
      adopt(await request<OpenCodeZenStatusDto>('/credentials', { method: 'PUT', body: JSON.stringify({ apiKey }) }))
      setKeyValue('')
      setConnection(null)
      onModelChange?.()
    })
  }, [adopt, keyValue, onModelChange, run])

  const removeKey = useCallback(async () => {
    await run('remove-key', async () => {
      adopt(await request<OpenCodeZenStatusDto>('/credentials', { method: 'DELETE' }))
      setConnection(null)
      onModelChange?.()
    })
  }, [adopt, onModelChange, run])

  const testConnection = useCallback(async () => {
    await run('connection', async () => { setConnection(await post<OpenCodeZenConnectionDto>('/connection/test', {})) })
  }, [run])

  const refreshModels = useCallback(async () => {
    await run('models', async () => {
      adopt(await post<OpenCodeZenStatusDto>('/models/refresh', {}))
      onModelChange?.()
    })
  }, [adopt, onModelChange, run])

  const setDefaultEffort = useCallback(async (effort: OpenCodeZenReasoningEffort | null) => {
    await update({ defaultReasoningEffort: effort })
  }, [update])

  const updateProtocol = useCallback(async (value: string) => {
    if (!isProtocolMode(value, OPENCODE_ZEN_PROTOCOLS)) return
    await update({ protocol: value })
  }, [update])

  const toggleModel = useCallback((id: string, enabled: boolean) => {
    if (status === null) return
    const ids = status.models.filter(model => model.id === id ? enabled : model.enabled).map(model => model.id)
    void update({ enabledModelIds: ids })
  }, [status, update])

  const setAllModels = useCallback((enabled: boolean) => {
    if (status === null) return
    void update({ enabledModelIds: enabled ? status.models.map(model => model.id) : [] })
  }, [status, update])

  const setModelGroup = useCallback((ids: string[], enabled: boolean) => {
    if (status === null || ids.length === 0) return
    const current = status.models.filter(model => model.enabled).map(model => model.id)
    void update({ enabledModelIds: nextGroupSelection(current, ids, enabled) })
  }, [status, update])

  const saveContextWindow = useCallback(async (id: string) => {
    const draft = contextDrafts[id] ?? ''
    const parsed = parsePositiveCapacity(draft)
    if (parsed === null) { setError('Invalid capacity: ' + draft); return }
    setSavingModel(id)
    try {
      await run('context', async () => {
        adopt(await post<OpenCodeZenStatusDto>('/settings', { contextWindowOverrides: { [id]: parsed } }))
      })
    } finally { setSavingModel(null) }
  }, [adopt, contextDrafts, run])

  const resetContextWindow = useCallback(async (id: string) => {
    setSavingModel(id)
    try {
      await run('context', async () => {
        adopt(await post<OpenCodeZenStatusDto>('/settings', { contextWindowOverrides: { [id]: null } }))
      })
    } finally { setSavingModel(null) }
  }, [adopt, run])

  const resetAllContextWindows = useCallback(async () => {
    const overrides = Object.fromEntries(Object.keys(status?.contextWindowOverrides ?? {}).map(id => [id, null]))
    if (Object.keys(overrides).length > 0) await update({ contextWindowOverrides: overrides })
  }, [status, update])

  const resetCache = useCallback(async () => {
    await run('cache', async () => { adopt(await post<OpenCodeZenStatusDto>('/cache/reset', {})) })
  }, [adopt, run])

  const setContextDraft = useCallback((id: string, value: string) => {
    setContextDrafts(current => ({ ...current, [id]: value }))
  }, [])

  return {
    status, loading, busy, error, connection, keyValue, contextDrafts, savingModel,
    setKeyValue, setContextDraft, refresh, update, saveKey, removeKey, testConnection,
    refreshModels, setDefaultEffort, updateProtocol, toggleModel, setAllModels, setModelGroup, saveContextWindow,
    resetContextWindow, resetAllContextWindows, resetCache,
  }
}
