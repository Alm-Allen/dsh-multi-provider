import type { Context } from '@deepseek-ai/cordis'
import { t } from '../common/i18n/index.ts'
import { readRequestJson, readRouteOption, requireSameOrigin, sendJson, sendMethodNotAllowed } from '../common/route-http.ts'
import {
  parseBaseSettingsPatch,
  parseExtendedCacheSettingsPatch,
  registerSingleKeyRoutes,
  type SingleKeyRouteOptions,
} from '../common/openai-chat/routes.ts'
import {
  QIANWEN_TOKEN_PLAN_PROVIDER_ID,
  QIANWEN_TOKEN_PLAN_ROUTE_PREFIX,
  isQianwenCacheTtl,
  isQianwenImageDetail,
  isQianwenReasoningEffort,
  type QianwenQuotaDto,
  type QianwenStatusDto,
} from '../../shared/qianwen-token-plan-contracts.ts'
import { catalogModelOptions, QIANWEN_MODEL_CATALOG } from './model-catalog.ts'
import { QianwenCredentialStore, QianwenOAuthCredentialStore, QianwenSettingsStore, type QianwenSettingsPatch } from './token-store.ts'
import { QIANWEN_MAX_PIXELS, QIANWEN_MIN_PIXELS } from './types.ts'
import { readQianwenCacheStats, resetQianwenCacheStats } from './cache-stats.ts'
import { readQianwenCacheHint } from './adapter.ts'
import { testQianwenConnection } from './client.ts'
import { readQianwenQuota, type QianwenQuotaOptions } from './quota.ts'
import { beginQianwenLogin, getQianwenLoginState } from './login.ts'

const KNOWN_MODEL_IDS = new Set(QIANWEN_MODEL_CATALOG.map(model => model.id))

export interface QianwenRouteOptions extends SingleKeyRouteOptions {
  quota?: QianwenQuotaOptions
  oauthStore?: QianwenOAuthCredentialStore
}

export async function getQianwenTokenPlanWebStatus(
  store: QianwenCredentialStore,
  settingsStore: QianwenSettingsStore,
  options: QianwenRouteOptions = {},
): Promise<QianwenStatusDto> {
  const oauthStore = options.oauthStore ?? new QianwenOAuthCredentialStore()
  const [credentials, settings, quotaOAuth] = await Promise.all([
    store.read(), settingsStore.read(), oauthStore.read().catch(() => null),
  ])
  const cacheStats = readQianwenCacheStats()
  const cacheHint = readQianwenCacheHint(undefined, settings)
  return {
    providerId: QIANWEN_TOKEN_PLAN_PROVIDER_ID,
    enabled: settings.enabled,
    authenticated: credentials !== null,
    hasCredentials: credentials !== null,
    quotaOAuthConfigured: quotaOAuth !== null,
    storagePath: store.path(),
    models: catalogModelOptions(settings),
    contextWindowOverrides: settings.contextWindowOverrides,
    defaultReasoningEffort: settings.defaultReasoningEffort,
    cacheEnabled: settings.cacheEnabled,
    cacheTtl: settings.cacheTtl,
    thinkingSummary: settings.thinkingSummary,
    imageDetail: settings.imageDetail,
    maxPixels: settings.maxPixels,
    ...(cacheStats === undefined ? {} : { cacheStats }),
    ...(cacheHint === null ? {} : { cacheHint }),
    serving: readRouteOption(options.serving, true),
    conflict: readRouteOption(options.conflict, null),
  }
}

export async function readQianwenTokenPlanQuota(options: QianwenRouteOptions = {}): Promise<QianwenQuotaDto> {
  const quotaOptions: QianwenQuotaOptions = {
    ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
    ...options.quota,
    ...(options.oauthStore === undefined ? {} : { oauthStore: options.oauthStore }),
  }
  return readQianwenQuota(quotaOptions)
}

function parseSettingsPatch(body: Record<string, unknown>): QianwenSettingsPatch {
  const patch: QianwenSettingsPatch = {
    ...parseBaseSettingsPatch(body, {
      knownModelIds: () => KNOWN_MODEL_IDS,
      isReasoningEffort: isQianwenReasoningEffort,
      invalidReasoningError: 'invalid reasoning effort',
      isImageDetail: isQianwenImageDetail,
    }),
    ...parseExtendedCacheSettingsPatch(body, {
      isCacheTtl: isQianwenCacheTtl,
      minPixels: QIANWEN_MIN_PIXELS,
      maxPixels: QIANWEN_MAX_PIXELS,
    }),
  }
  if (body.quotaSource !== undefined && body.quotaSource !== 'cli') throw new Error('invalid quota source')
  return patch
}

/** Route table mirrored by src/client/providers/qianwen-token-plan/api.ts. */
export function registerQianwenTokenPlanRoutes(
  ctx: Context,
  store: QianwenCredentialStore,
  settingsStore: QianwenSettingsStore,
  options: QianwenRouteOptions = {},
): () => void {
  const oauthStore = options.oauthStore ?? new QianwenOAuthCredentialStore()
  const routeOptions: QianwenRouteOptions = options.oauthStore === undefined ? { ...options, oauthStore } : options
  return registerSingleKeyRoutes(ctx, {
    prefix: QIANWEN_TOKEN_PLAN_ROUTE_PREFIX,
    store,
    settingsStore,
    getStatus: () => getQianwenTokenPlanWebStatus(store, settingsStore, routeOptions),
    resetCacheStats: resetQianwenCacheStats,
    invalidApiKeyError: () => t('qwen.invalidApiKey'),
    buildCredentials: apiKey => ({ apiKey, authenticatedAt: Date.now() }),
    parseSettingsPatch,
    testConnection: () => testQianwenConnection(store, options.fetchFn ?? fetch),
    readQuota: () => readQianwenTokenPlanQuota(routeOptions),
    extraRoute: async (subpath, method, request, response) => {
      if (subpath === 'login') {
        if (method !== 'POST') { sendMethodNotAllowed(response); return true }
        if (!requireSameOrigin(request, response)) return true
        const body = await readRequestJson(request)
        sendJson(response, 200, {
          ok: true,
          value: await beginQianwenLogin(oauthStore, {
            relogin: body.relogin === true,
            ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
            ...(options.quota?.now === undefined ? {} : { now: options.quota.now }),
          }),
        })
        return true
      }
      if (subpath === 'login/status') {
        if (method !== 'GET') { sendMethodNotAllowed(response); return true }
        sendJson(response, 200, { ok: true, value: getQianwenLoginState() })
        return true
      }
      return false
    },
  })
}
