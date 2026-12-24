import { isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { dshHomeDir } from '../common/home.ts'
import { mergeContextWindowOverrides, type ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import {
  SUB2API_PROTOCOLS,
  isSub2ApiReasoningEffort,
  type Sub2ApiProtocol,
  type Sub2ApiReasoningEffort,
  type Sub2ApiResolvedProtocol,
  type Sub2ApiSettingsUpdateDto,
} from '../../shared/sub2api-contracts.ts'
import {
  isAccountProtocolMode,
  isProtocolMode,
  mergeAccountProtocolOverrides,
  parseAccountProtocolOverrides,
  resolveProtocol,
  type AccountProtocolMode,
  type ProtocolResolution,
} from '../../shared/protocol-preference.ts'
import { PROVIDER_NAME } from './types.ts'

export interface Sub2ApiCredentials {
  apiKey: string
  authenticatedAt: number
  /** Selected mode; a missing legacy value defaults to per-model auto routing. */
  protocol: Sub2ApiProtocol
}

export interface Sub2ApiPoolCredentials extends Sub2ApiCredentials {
  baseUrl: string
}

export interface Sub2ApiSettings {
  enabled: boolean
  /** Line-wide default; concrete selections are strict and never fall back to Chat. */
  protocol: Sub2ApiProtocol
  /** Explicit account modes; an explicit `inherit` also clears a legacy account value. */
  accountProtocols: Record<string, AccountProtocolMode<Sub2ApiResolvedProtocol>>
  /** null = every currently listed model; [] = explicitly none. */
  enabledModelIds: string[] | null
  contextWindowOverrides: Record<string, number>
  compactionThresholdPercent?: number | null
  /** Global preference; a model that does not offer it keeps its own default. */
  defaultReasoningEffort: Sub2ApiReasoningEffort | null
}

export interface Sub2ApiSettingsPatch {
  enabled?: boolean
  protocol?: Sub2ApiProtocol
  accountProtocols?: Record<string, AccountProtocolMode<Sub2ApiResolvedProtocol>>
  /** Route-only cleanup after deleting accounts; never accepted from an HTTP patch. */
  removeAccountProtocols?: readonly string[]
  enabledModelIds?: string[]
  contextWindowOverrides?: ContextWindowOverridePatch
  compactionThresholdPercent?: number | null
  defaultReasoningEffort?: Sub2ApiReasoningEffort | null
}

export function parseSub2ApiCredentials(value: unknown): Sub2ApiCredentials {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(PROVIDER_NAME + ' credential payload is invalid.')
  const record = value as Record<string, unknown>
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : ''
  if (apiKey === '') throw new Error(PROVIDER_NAME + ' credential contains no API key.')
  return {
    apiKey,
    authenticatedAt: typeof record.authenticatedAt === 'number' && Number.isFinite(record.authenticatedAt)
      ? record.authenticatedAt : Date.now(),
    protocol: normalizeSub2ApiProtocol(record.protocol),
  }
}

export function normalizeSub2ApiProtocol(value: unknown): Sub2ApiProtocol {
  return isProtocolMode(value, SUB2API_PROTOCOLS) ? value : 'auto'
}

/** Legacy credentials stored the choice inline; `auto` never overrides the new line/account settings. */
export function sub2ApiLegacyAccountProtocol(
  credentials: Pick<Sub2ApiCredentials, 'protocol'>,
): AccountProtocolMode<Sub2ApiResolvedProtocol> | undefined {
  return credentials.protocol === 'auto' ? undefined : credentials.protocol
}

/** Explicit table entries (including `inherit`) beat the legacy credential value. */
export function sub2ApiAccountProtocolMode(
  settings: Pick<Sub2ApiSettings, 'accountProtocols'>,
  accountId: string,
  credentials: Pick<Sub2ApiCredentials, 'protocol'>,
): AccountProtocolMode<Sub2ApiResolvedProtocol> | undefined {
  return Object.prototype.hasOwnProperty.call(settings.accountProtocols, accountId)
    ? settings.accountProtocols[accountId]
    : sub2ApiLegacyAccountProtocol(credentials)
}

/** The one place request routing resolves model, line and account preferences. */
export function sub2ApiEffectiveProtocol(
  settings: Pick<Sub2ApiSettings, 'protocol' | 'accountProtocols'>,
  credentials: Pick<Sub2ApiCredentials, 'protocol'>,
  accountId: string,
  modelProtocol: Sub2ApiResolvedProtocol,
): ProtocolResolution<Sub2ApiResolvedProtocol> {
  return resolveProtocol(modelProtocol, settings.protocol, sub2ApiAccountProtocolMode(settings, accountId, credentials))
}

/** Status presents effective overrides for known accounts, filling gaps from legacy credentials. */
export function sub2ApiMergedAccountProtocols(
  settings: Pick<Sub2ApiSettings, 'accountProtocols'>,
  accounts: readonly { id: string; credentials: Pick<Sub2ApiCredentials, 'protocol'> }[],
): Record<string, AccountProtocolMode<Sub2ApiResolvedProtocol>> {
  const merged: Record<string, AccountProtocolMode<Sub2ApiResolvedProtocol>> = {}
  for (const account of accounts) {
    const mode = sub2ApiAccountProtocolMode(settings, account.id, account.credentials)
    if (mode !== undefined) merged[account.id] = mode
  }
  return merged
}

/** Pool identity is the key AND the deployment it is used against. */
export function sub2ApiCredentialFingerprint(credentials: Sub2ApiPoolCredentials): string {
  return createHash('sha256').update(credentials.apiKey).update('\n').update(credentials.baseUrl).digest('hex')
}

export function defaultSub2ApiSettings(): Sub2ApiSettings {
  return { enabled: true, protocol: 'auto', accountProtocols: {}, enabledModelIds: null, contextWindowOverrides: {}, compactionThresholdPercent: null, defaultReasoningEffort: null }
}

export function parseSub2ApiSettings(value: unknown): Sub2ApiSettings {
  const fallback = defaultSub2ApiSettings()
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback
  const record = value as Record<string, unknown>
  const overrides: Record<string, number> = {}
  if (typeof record.contextWindowOverrides === 'object' && record.contextWindowOverrides !== null && !Array.isArray(record.contextWindowOverrides)) {
    for (const [id, raw] of Object.entries(record.contextWindowOverrides as Record<string, unknown>)) {
      if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0 && raw <= 10_000_000) overrides[id] = raw
    }
  }
  return {
    enabled: record.enabled !== false,
    protocol: normalizeSub2ApiProtocol(record.protocol),
    accountProtocols: parseAccountProtocolOverrides(record.accountProtocols, SUB2API_PROTOCOLS),
    enabledModelIds: Array.isArray(record.enabledModelIds)
      ? [...new Set(record.enabledModelIds.filter((id): id is string => typeof id === 'string' && id.trim() !== '').map(id => id.trim()))]
      : null,
    contextWindowOverrides: overrides,
    compactionThresholdPercent: isCompactionThresholdPercent(record.compactionThresholdPercent) ? record.compactionThresholdPercent : null,
    defaultReasoningEffort: isSub2ApiReasoningEffort(record.defaultReasoningEffort) ? record.defaultReasoningEffort : null,
  }
}

export function mergeSub2ApiSettings(current: Sub2ApiSettings, patch: Sub2ApiSettingsPatch): Sub2ApiSettings {
  const accountProtocols = mergeAccountProtocolOverrides(current.accountProtocols, patch.accountProtocols ?? {}, SUB2API_PROTOCOLS)
  for (const accountId of patch.removeAccountProtocols ?? []) delete accountProtocols[accountId]
  return parseSub2ApiSettings({
    ...current,
    ...patch,
    protocol: patch.protocol === undefined ? current.protocol : patch.protocol,
    accountProtocols,
    compactionThresholdPercent: patch.compactionThresholdPercent === undefined ? current.compactionThresholdPercent : patch.compactionThresholdPercent,
    contextWindowOverrides: patch.contextWindowOverrides === undefined
      ? current.contextWindowOverrides
      : mergeContextWindowOverrides(current.contextWindowOverrides, patch.contextWindowOverrides),
    enabledModelIds: patch.enabledModelIds === undefined ? current.enabledModelIds : patch.enabledModelIds,
    defaultReasoningEffort: patch.defaultReasoningEffort === undefined ? current.defaultReasoningEffort : patch.defaultReasoningEffort,
  })
}

/** True only for validated values accepted by the persisted patch DTO. */
export function isSub2ApiProtocol(value: unknown): value is Sub2ApiProtocol {
  return isProtocolMode(value, SUB2API_PROTOCOLS)
}

export function isSub2ApiAccountProtocolMode(value: unknown): value is AccountProtocolMode<Sub2ApiResolvedProtocol> {
  return isAccountProtocolMode(value, SUB2API_PROTOCOLS)
}

export function sub2ApiSettingsPath(): string {
  return path.join(dshHomeDir(), 'storages', 'sub2api-settings.json')
}

let writeSequence = 0
const operations = new Map<string, Promise<void>>()
function serialize<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const resolved = path.resolve(key)
  const result = (operations.get(resolved) ?? Promise.resolve()).then(operation)
  const settled = result.then(() => undefined, () => undefined)
  operations.set(resolved, settled)
  void settled.then(() => { if (operations.get(resolved) === settled) operations.delete(resolved) })
  return result
}

export class Sub2ApiSettingsStore {
  constructor(private readonly filePath: string = sub2ApiSettingsPath()) {}
  path(): string { return this.filePath }
  async read(): Promise<Sub2ApiSettings> {
    try { return parseSub2ApiSettings(JSON.parse(await fs.readFile(this.filePath, 'utf8')) as unknown) }
    catch { return defaultSub2ApiSettings() }
  }
  async write(settings: Sub2ApiSettings): Promise<void> {
    const normalized = parseSub2ApiSettings(settings)
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    writeSequence += 1
    const temporary = this.filePath + '.tmp.' + process.pid + '.' + writeSequence
    try {
      await fs.writeFile(temporary, JSON.stringify(normalized, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
      await fs.rename(temporary, this.filePath)
      const restored = parseSub2ApiSettings(JSON.parse(await fs.readFile(this.filePath, 'utf8')) as unknown)
      if (!isDeepStrictEqual(restored, normalized)) throw new Error(PROVIDER_NAME + ' settings write verification failed.')
    } finally {
      await fs.unlink(temporary).catch(() => undefined)
    }
  }
  async update(patch: Sub2ApiSettingsPatch | Sub2ApiSettingsUpdateDto): Promise<Sub2ApiSettings> {
    return serialize(this.filePath, async () => {
      const next = mergeSub2ApiSettings(await this.read(), patch)
      await this.write(next)
      return next
    })
  }
}
