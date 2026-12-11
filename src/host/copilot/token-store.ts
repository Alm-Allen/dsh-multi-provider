import path from 'node:path'
import { isRecord } from '../common/json-utils.ts'
import { dshHomeDir } from '../common/home.ts'
import { mergeContextWindowOverrides, type ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import { VerifiedJsonSettingsStore, parseNullableModelIdList, parsePositiveContextOverrides } from '../platform-token-store.ts'
import {
  isCopilotReasoningEffort,
  type CopilotReasoningEffort,
  type CopilotSettingsUpdateDto,
} from '../../shared/copilot-contracts.ts'
import type { CopilotCredentials } from './types.ts'

/**
 * 这条线路的设置文档。
 *
 * `enabledModelIds` 刻意是三态：`null` 表示用户从没选过，`[]` 表示全部关掉，
 * 列表表示就要这些。这里把缺失的数组归一成 `[]`，会让"没设过"和"一个都不要"
 * 变成同一个值，第二次启动时静默关掉全部模型。
 */
export interface CopilotSettings {
  enabled: boolean
  enabledModelIds: string[] | null
  contextWindowOverrides: Record<string, number>
  defaultReasoningEffort: CopilotReasoningEffort | null
  selectedAccountId: string | null
}

type CopilotPatch = CopilotSettingsUpdateDto & { contextWindowOverrides?: ContextWindowOverridePatch }

/** Validate one pooled credential; a partial payload is a corrupt row, not a default. */
export function parseCopilotCredentials(value: unknown): CopilotCredentials {
  if (!isRecord(value)) throw new Error('Copilot credential payload is invalid')
  const githubToken = typeof value.githubToken === 'string' ? value.githubToken.trim() : ''
  const login = typeof value.login === 'string' ? value.login.trim() : ''
  if (githubToken === '') throw new Error('Copilot GitHub token is required')
  if (login === '') throw new Error('Copilot credential names no GitHub login')
  return {
    githubToken,
    login,
    plan: typeof value.plan === 'string' ? value.plan : '',
    accessTypeSku: typeof value.accessTypeSku === 'string' ? value.accessTypeSku : '',
    planLabel: typeof value.planLabel === 'string' ? value.planLabel : '',
    host: typeof value.host === 'string' && value.host !== '' ? value.host : 'github.com',
    authenticatedAt: typeof value.authenticatedAt === 'number' && Number.isFinite(value.authenticatedAt) ? value.authenticatedAt : Date.now(),
  }
}

export function defaultCopilotSettings(): CopilotSettings {
  return { enabled: true, enabledModelIds: null, contextWindowOverrides: {}, defaultReasoningEffort: null, selectedAccountId: null }
}

export function parseCopilotSettings(value: unknown): CopilotSettings {
  if (!isRecord(value)) return defaultCopilotSettings()
  return {
    enabled: value.enabled !== false,
    // 显式的空数组是一个决定，不是缺失值。
    enabledModelIds: parseNullableModelIdList(value.enabledModelIds),
    contextWindowOverrides: parsePositiveContextOverrides(value.contextWindowOverrides),
    defaultReasoningEffort: isCopilotReasoningEffort(value.defaultReasoningEffort) ? value.defaultReasoningEffort : null,
    selectedAccountId: typeof value.selectedAccountId === 'string' && value.selectedAccountId !== '' ? value.selectedAccountId : null,
  }
}

export function mergeCopilotSettings(current: CopilotSettings, patch: CopilotPatch): CopilotSettings {
  return parseCopilotSettings({
    ...current,
    ...patch,
    contextWindowOverrides: patch.contextWindowOverrides === undefined
      ? current.contextWindowOverrides
      : mergeContextWindowOverrides(current.contextWindowOverrides, patch.contextWindowOverrides),
    enabledModelIds: patch.enabledModelIds === undefined ? current.enabledModelIds : patch.enabledModelIds,
    defaultReasoningEffort: patch.defaultReasoningEffort === undefined ? current.defaultReasoningEffort : patch.defaultReasoningEffort,
    selectedAccountId: patch.selectedAccountId === undefined ? current.selectedAccountId : patch.selectedAccountId,
  })
}

export function copilotSettingsPath(): string {
  return path.join(dshHomeDir(), 'storages', 'copilot-settings.json')
}

/**
 * 设置文件的读写交给共享实现：独占权限的临时文件、改名落盘、读回校验与并发串行化
 * 都是同一套，这条线路只提供解析、默认值与合并。
 */
export class CopilotSettingsStore extends VerifiedJsonSettingsStore<CopilotSettings, CopilotPatch> {
  constructor(filePath: string = copilotSettingsPath()) {
    super({
      filePath,
      defaults: defaultCopilotSettings,
      parse: parseCopilotSettings,
      merge: mergeCopilotSettings,
      verifyFailedMessage: () => 'Copilot settings verification failed',
    })
  }
  update(patch: CopilotPatch): Promise<CopilotSettings> { return this.updateSerialized(patch) }
}
