import { isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isRecord } from '../common/json-utils.ts'
import type { CredentialStore } from '../token-store.ts'
import {
  VerifiedCredentialStore,
  VerifiedJsonSettingsStore,
  parseNullableModelIdList,
  parsePositiveContextOverrides,
} from '../platform-token-store.ts'
import { dshHomeDir } from '../common/home.ts'
import { mergeContextWindowOverrides, type ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import {
  RELAYONE_DEFAULT_ENDPOINT,
  RELAYONE_PROTOCOLS,
  isRelayOneEndpointId,
  isRelayOneReasoningEffort,
  type RelayOneEndpointId,
  type RelayOneProtocol,
  type RelayOneReasoningEffort,
} from '../../shared/relayone-contracts.ts'
import {
  mergeAccountProtocolOverrides,
  parseAccountProtocolOverrides,
  parseProtocolMode,
  type AccountProtocolMode,
  type ProtocolMode,
} from '../../shared/protocol-preference.ts'
import { PROVIDER_ID } from './types.ts'

export interface RelayOneCredentials {
  apiKey: string
  authenticatedAt: number
}

export interface RelayOneSettings {
  enabled: boolean
  /** Optional only for legacy in-memory literals, like the two below; parsed/default settings always materialize all three. */
  endpoint?: RelayOneEndpointId
  protocol?: ProtocolMode<RelayOneProtocol>
  accountProtocols?: Record<string, AccountProtocolMode<RelayOneProtocol>>
  enabledModelIds: string[] | null
  contextWindowOverrides: Record<string, number>
  compactionThresholdPercent?: number | null
  defaultReasoningEffort: RelayOneReasoningEffort | null
  imageModel: string | null
  videoModel: string | null
}

export interface RelayOneSettingsPatch {
  enabled?: boolean
  endpoint?: RelayOneEndpointId
  protocol?: ProtocolMode<RelayOneProtocol>
  accountProtocols?: Readonly<Record<string, AccountProtocolMode<RelayOneProtocol>>>
  /** Internal cleanup when an account leaves the pool; never populated from a settings patch route. */
  accountProtocolRemovals?: readonly string[]
  enabledModelIds?: string[]
  contextWindowOverrides?: ContextWindowOverridePatch
  compactionThresholdPercent?: number | null
  defaultReasoningEffort?: RelayOneReasoningEffort | null
  imageModel?: string | null
  videoModel?: string | null
}

export function parseRelayOneCredentials(value: unknown): RelayOneCredentials {
  if (!isRecord(value)) throw new Error('MOSSBRIDGE credential payload is invalid.')
  const apiKey = typeof value.apiKey === 'string' ? value.apiKey.trim() : ''
  if (apiKey === '') throw new Error('MOSSBRIDGE credential contains no API key.')
  return {
    apiKey,
    authenticatedAt: typeof value.authenticatedAt === 'number' && Number.isFinite(value.authenticatedAt) ? value.authenticatedAt : Date.now(),
  }
}

export function relayOneCredentialPath(): string { return path.join(dshHomeDir(), 'storages', 'relayone-credentials.json') }
export function relayOneSettingsPath(): string { return path.join(dshHomeDir(), 'storages', 'relayone-settings.json') }
export function relayOneCredentialFingerprint(credentials: RelayOneCredentials): string {
  return createHash('sha256').update(credentials.apiKey).digest('hex')
}

export class RelayOneCredentialStore extends VerifiedCredentialStore<RelayOneCredentials> {
  constructor(filePath: string = relayOneCredentialPath(), backend?: CredentialStore<RelayOneCredentials>) {
    super({
      filePath,
      service: PROVIDER_ID,
      parse: parseRelayOneCredentials,
      unsupportedMessage: () => 'MOSSBRIDGE credential storage is unsupported on this platform.',
      verifyFailedMessage: () => 'MOSSBRIDGE encrypted credential write verification failed.',
      backend,
    })
  }
}

export function defaultRelayOneSettings(): RelayOneSettings {
  return { enabled: true, endpoint: RELAYONE_DEFAULT_ENDPOINT, protocol: 'auto', accountProtocols: {}, enabledModelIds: null, contextWindowOverrides: {}, compactionThresholdPercent: null, defaultReasoningEffort: null, imageModel: null, videoModel: null }
}

export function parseRelayOneSettings(value: unknown): RelayOneSettings {
  if (!isRecord(value)) return defaultRelayOneSettings()
  return {
    enabled: value.enabled !== false,
    endpoint: isRelayOneEndpointId(value.endpoint) ? value.endpoint : RELAYONE_DEFAULT_ENDPOINT,
    protocol: parseProtocolMode(value.protocol, RELAYONE_PROTOCOLS) ?? 'auto',
    accountProtocols: parseAccountProtocolOverrides(value.accountProtocols, RELAYONE_PROTOCOLS),
    enabledModelIds: parseNullableModelIdList(value.enabledModelIds),
    contextWindowOverrides: parsePositiveContextOverrides(value.contextWindowOverrides, 10_000_000),
    compactionThresholdPercent: isCompactionThresholdPercent(value.compactionThresholdPercent) ? value.compactionThresholdPercent : null,
    defaultReasoningEffort: isRelayOneReasoningEffort(value.defaultReasoningEffort) ? value.defaultReasoningEffort : null,
    imageModel: typeof value.imageModel === 'string' && value.imageModel.trim() !== '' ? value.imageModel.trim() : null,
    videoModel: typeof value.videoModel === 'string' && value.videoModel.trim() !== '' ? value.videoModel.trim() : null,
  }
}

export function mergeRelayOneSettings(current: RelayOneSettings, patch: RelayOneSettingsPatch): RelayOneSettings {
  const accountProtocols = mergeAccountProtocolOverrides(current.accountProtocols ?? {}, patch.accountProtocols ?? {}, RELAYONE_PROTOCOLS)
  for (const accountId of patch.accountProtocolRemovals ?? []) delete accountProtocols[accountId]
  return parseRelayOneSettings({
    ...current,
    ...patch,
    endpoint: patch.endpoint === undefined ? current.endpoint : patch.endpoint,
    protocol: patch.protocol === undefined ? current.protocol : patch.protocol,
    accountProtocols,
    compactionThresholdPercent: patch.compactionThresholdPercent === undefined ? current.compactionThresholdPercent : patch.compactionThresholdPercent,
    contextWindowOverrides: patch.contextWindowOverrides === undefined
      ? current.contextWindowOverrides
      : mergeContextWindowOverrides(current.contextWindowOverrides, patch.contextWindowOverrides),
    enabledModelIds: patch.enabledModelIds === undefined ? current.enabledModelIds : patch.enabledModelIds,
    defaultReasoningEffort: patch.defaultReasoningEffort === undefined ? current.defaultReasoningEffort : patch.defaultReasoningEffort,
    imageModel: patch.imageModel === undefined ? current.imageModel : patch.imageModel,
    videoModel: patch.videoModel === undefined ? current.videoModel : patch.videoModel,
  })
}

export class RelayOneSettingsStore extends VerifiedJsonSettingsStore<RelayOneSettings, RelayOneSettingsPatch> {
  constructor(filePath: string = relayOneSettingsPath()) {
    super({
      filePath,
      defaults: defaultRelayOneSettings,
      parse: parseRelayOneSettings,
      merge: mergeRelayOneSettings,
      verifyFailedMessage: () => 'MOSSBRIDGE settings write verification failed.',
    })
  }
  updateSettings(patch: RelayOneSettingsPatch): Promise<RelayOneSettings> { return this.updateSerialized(patch) }
}
