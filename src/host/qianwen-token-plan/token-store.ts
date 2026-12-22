import type { CredentialStore } from '../token-store.ts'
import type { ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import { isRecord } from '../common/json-utils.ts'
import {
  SingleKeyCredentialStore,
  SingleKeySettingsStore,
  mergeSingleKeySettings,
  parseApiKeyCredentials,
  parseBaseSingleKeySettings,
  storageFilePath,
  validPixelBudget,
} from '../common/openai-chat/token-store.ts'
import {
  isQianwenCacheTtl,
  isQianwenImageDetail,
  isQianwenReasoningEffort,
  isQianwenQuotaSource,
  type QianwenCacheTtl,
  type QianwenImageDetail,
  type QianwenReasoningEffort,
  type QianwenQuotaSource,
} from '../../shared/qianwen-token-plan-contracts.ts'
import { PROVIDER_ID, QIANWEN_MAX_PIXELS, QIANWEN_MIN_PIXELS } from './types.ts'
import type { QianwenOAuthCredential } from './oauth.ts'

const PROVIDER_LABEL = 'Qwen Token Plan'

export interface QianwenCredentials {
  apiKey: string
  authenticatedAt: number
  /** Console session Cookie used only when the user selects the Cookie quota source. */
  consoleCookie?: string
}

export interface QianwenSettings {
  enabled: boolean
  enabledModelIds: string[] | null
  selectionVersion: number
  quotaSource: QianwenQuotaSource
  contextWindowOverrides: Record<string, number>
  defaultReasoningEffort: QianwenReasoningEffort | null
  cacheEnabled: boolean
  cacheTtl: QianwenCacheTtl
  thinkingSummary: boolean
  imageDetail: QianwenImageDetail
  maxPixels: number | null
}

export interface QianwenSettingsPatch {
  enabled?: boolean
  enabledModelIds?: string[]
  quotaSource?: QianwenQuotaSource
  contextWindowOverrides?: ContextWindowOverridePatch
  defaultReasoningEffort?: QianwenReasoningEffort | null
  cacheEnabled?: boolean
  cacheTtl?: QianwenCacheTtl
  thinkingSummary?: boolean
  imageDetail?: QianwenImageDetail
  maxPixels?: number | null
}

export function parseQianwenCredentials(value: unknown): QianwenCredentials {
  const credentials = parseApiKeyCredentials(value, PROVIDER_LABEL)
  if (!isRecord(value) || typeof value.consoleCookie !== 'string') return credentials
  const consoleCookie = value.consoleCookie.trim()
  if (consoleCookie === '' || consoleCookie.length > 32_768 || /[\r\n\0]/.test(consoleCookie)) return credentials
  return { ...credentials, consoleCookie }
}

export function credentialPath(): string {
  return storageFilePath('qianwen-token-plan-credentials.json')
}

export function modelSettingsPath(): string {
  return storageFilePath('qianwen-token-plan-settings.json')
}

const CREDENTIAL_CONFIG = { providerId: PROVIDER_ID, providerLabel: PROVIDER_LABEL, parse: parseQianwenCredentials }

export class QianwenCredentialStore extends SingleKeyCredentialStore<QianwenCredentials> {
  constructor(filePath: string = credentialPath(), backend?: CredentialStore<QianwenCredentials>) {
    super(CREDENTIAL_CONFIG, filePath, backend)
  }
}

export function oauthCredentialPath(): string {
  return storageFilePath('qianwen-token-plan-oauth.json')
}

export function parseQianwenOAuthCredential(value: unknown): QianwenOAuthCredential {
  if (!isRecord(value)) throw new Error('Qianwen OAuth credential is invalid')
  const accessToken = typeof value.accessToken === 'string' ? value.accessToken.trim() : ''
  const expiresAt = typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) && value.expiresAt > 0 ? value.expiresAt : null
  if (accessToken === '' || accessToken.length > 32_768 || /[\r\n\0]/.test(accessToken) || expiresAt === null) {
    throw new Error('Qianwen OAuth credential is invalid')
  }
  const account = typeof value.account === 'string' && value.account.trim() !== '' ? value.account.trim() : undefined
  return { accessToken, expiresAt, ...(account === undefined ? {} : { account }) }
}

const OAUTH_CREDENTIAL_CONFIG = { providerId: PROVIDER_ID + '-oauth', providerLabel: PROVIDER_LABEL + ' OAuth', parse: parseQianwenOAuthCredential }

/** Host-only device-login grant for the built-in quota reader; never returned to the browser. */
export class QianwenOAuthCredentialStore extends SingleKeyCredentialStore<QianwenOAuthCredential> {
  constructor(filePath: string = oauthCredentialPath(), backend?: CredentialStore<QianwenOAuthCredential>) {
    super(OAUTH_CREDENTIAL_CONFIG, filePath, backend)
  }
}

export const QIANWEN_SELECTION_VERSION = 2
const V1_DEFAULT_IDS = ['qwen4-max', 'qwen4-max-preview', 'qwen4.0-max-preview']

export function defaultQianwenSettings(): QianwenSettings {
  return {
    enabled: true,
    enabledModelIds: null,
    selectionVersion: QIANWEN_SELECTION_VERSION,
    quotaSource: 'cli',
    contextWindowOverrides: {},
    defaultReasoningEffort: null,
    cacheEnabled: true,
    cacheTtl: '5m',
    thinkingSummary: true,
    imageDetail: 'auto',
    maxPixels: null,
  }
}

export function parseQianwenSettings(value: unknown): QianwenSettings {
  if (!isRecord(value)) return defaultQianwenSettings()
  return {
    ...parseBaseSingleKeySettings(value, {
      selectionVersion: QIANWEN_SELECTION_VERSION,
      legacyDefaultIds: V1_DEFAULT_IDS,
      isReasoningEffort: isQianwenReasoningEffort,
      isImageDetail: isQianwenImageDetail,
      defaultImageDetail: 'auto',
    }),
    quotaSource: isQianwenQuotaSource(value.quotaSource) ? value.quotaSource : 'cli',
    cacheEnabled: value.cacheEnabled !== false,
    cacheTtl: isQianwenCacheTtl(value.cacheTtl) ? value.cacheTtl : '5m',
    thinkingSummary: value.thinkingSummary !== false,
    maxPixels: value.maxPixels === null ? null : validPixelBudget(value.maxPixels, QIANWEN_MIN_PIXELS, QIANWEN_MAX_PIXELS),
  }
}

export function mergeQianwenSettings(current: QianwenSettings, patch: QianwenSettingsPatch): QianwenSettings {
  return mergeSingleKeySettings(current, patch, QIANWEN_SELECTION_VERSION, parseQianwenSettings)
}

const SETTINGS_CONFIG = {
  providerLabel: PROVIDER_LABEL,
  selectionVersion: QIANWEN_SELECTION_VERSION,
  defaults: defaultQianwenSettings,
  parse: parseQianwenSettings,
  merge: mergeQianwenSettings,
}

export class QianwenSettingsStore extends SingleKeySettingsStore<QianwenSettings, QianwenSettingsPatch> {
  constructor(filePath: string = modelSettingsPath()) {
    super(SETTINGS_CONFIG, filePath)
  }
}
