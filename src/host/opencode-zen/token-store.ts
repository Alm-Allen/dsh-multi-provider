import path from 'node:path'
import { isRecord } from '../common/json-utils.ts'
import type { CredentialStore } from '../token-store.ts'
import {
  VerifiedCredentialStore,
  VerifiedJsonSettingsStore,
  parseNullableModelIdList,
  parsePositiveContextOverrides,
} from '../platform-token-store.ts'
import { dshHomeDir } from '../common/home.ts'
import { t } from '../common/i18n/index.ts'
import { mergeContextWindowOverrides, type ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import { OPENCODE_ZEN_PROTOCOLS, isOpenCodeZenReasoningEffort, type OpenCodeZenProtocol, type OpenCodeZenReasoningEffort } from '../../shared/opencode-zen-contracts.ts'
import { parseProtocolMode, type ProtocolMode } from '../../shared/protocol-preference.ts'
import { PROVIDER_ID, type OpenCodeZenCredentials } from './types.ts'

export interface OpenCodeZenSettings {
  enabled: boolean
  /** null 是未设置（全部模型），[] 是显式全关；两者不能合并。 */
  enabledModelIds: string[] | null
  selectionVersion: number
  contextWindowOverrides: Record<string, number>
  defaultReasoningEffort: OpenCodeZenReasoningEffort | null
  protocol: ProtocolMode<OpenCodeZenProtocol>
}

export interface OpenCodeZenSettingsPatch {
  enabled?: boolean
  enabledModelIds?: string[]
  contextWindowOverrides?: ContextWindowOverridePatch
  defaultReasoningEffort?: OpenCodeZenReasoningEffort | null
  protocol?: ProtocolMode<OpenCodeZenProtocol>
}

export function parseOpenCodeZenCredentials(value: unknown): OpenCodeZenCredentials {
  if (!isRecord(value)) throw new Error(t('sc.credentialPayloadInvalid', { provider: 'OpenCode Zen' }))
  // 免费档不需要 Key；留着这条记录，之后写 Key 时复用它，而不是把文件清掉。
  const raw = typeof value.apiKey === 'string' ? value.apiKey.trim() : ''
  return {
    apiKey: raw === '' ? null : raw,
    authenticatedAt: typeof value.authenticatedAt === 'number' && Number.isFinite(value.authenticatedAt) ? value.authenticatedAt : Date.now(),
  }
}

export function credentialPath(): string { return path.join(dshHomeDir(), 'storages', 'opencode-zen-credentials.json') }
export function modelSettingsPath(): string { return path.join(dshHomeDir(), 'storages', 'opencode-zen-settings.json') }

export class OpenCodeZenCredentialStore extends VerifiedCredentialStore<OpenCodeZenCredentials> {
  constructor(filePath: string = credentialPath(), backend?: CredentialStore<OpenCodeZenCredentials>) {
    super({
      filePath,
      service: PROVIDER_ID,
      parse: parseOpenCodeZenCredentials,
      unsupportedMessage: () => t('sc.storeUnsupportedPlatform', { label: 'OpenCode Zen' }),
      verifyFailedMessage: () => t('sc.encryptedWriteVerifyFailed', { provider: 'OpenCode Zen' }),
      backend,
    })
  }
}

export const OPENCODE_ZEN_SELECTION_VERSION = 1

export function defaultOpenCodeZenSettings(): OpenCodeZenSettings {
  return { enabled: true, enabledModelIds: null, selectionVersion: OPENCODE_ZEN_SELECTION_VERSION, contextWindowOverrides: {}, defaultReasoningEffort: null, protocol: 'auto' }
}

export function parseOpenCodeZenSettings(value: unknown): OpenCodeZenSettings {
  if (!isRecord(value)) return defaultOpenCodeZenSettings()
  return {
    enabled: value.enabled !== false,
    enabledModelIds: parseNullableModelIdList(value.enabledModelIds),
    selectionVersion: OPENCODE_ZEN_SELECTION_VERSION,
    contextWindowOverrides: parsePositiveContextOverrides(value.contextWindowOverrides),
    defaultReasoningEffort: isOpenCodeZenReasoningEffort(value.defaultReasoningEffort) ? value.defaultReasoningEffort : null,
    protocol: parseProtocolMode(value.protocol, OPENCODE_ZEN_PROTOCOLS) ?? 'auto',
  }
}

export function mergeOpenCodeZenSettings(current: OpenCodeZenSettings, patch: OpenCodeZenSettingsPatch): OpenCodeZenSettings {
  return parseOpenCodeZenSettings({
    ...current,
    ...patch,
    contextWindowOverrides: patch.contextWindowOverrides === undefined
      ? current.contextWindowOverrides
      : mergeContextWindowOverrides(current.contextWindowOverrides, patch.contextWindowOverrides),
    enabledModelIds: patch.enabledModelIds === undefined ? current.enabledModelIds : patch.enabledModelIds,
    defaultReasoningEffort: patch.defaultReasoningEffort === undefined ? current.defaultReasoningEffort : patch.defaultReasoningEffort,
    protocol: patch.protocol === undefined ? current.protocol : patch.protocol,
  })
}

export class OpenCodeZenSettingsStore extends VerifiedJsonSettingsStore<OpenCodeZenSettings, OpenCodeZenSettingsPatch> {
  constructor(filePath: string = modelSettingsPath()) {
    super({
      filePath,
      defaults: defaultOpenCodeZenSettings,
      parse: parseOpenCodeZenSettings,
      merge: mergeOpenCodeZenSettings,
      verifyFailedMessage: () => t('sc.modelSettingsWriteFailed', { provider: 'OpenCode Zen' }),
    })
  }
  updateSettings(patch: OpenCodeZenSettingsPatch): Promise<OpenCodeZenSettings> { return this.updateSerialized(patch) }
}
