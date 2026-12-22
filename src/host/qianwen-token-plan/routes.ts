import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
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
  isQianwenQuotaSource,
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
    quotaSource: settings.quotaSource,
    consoleCookieConfigured: typeof credentials?.consoleCookie === 'string' && credentials.consoleCookie !== '',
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

/** GET /quota — read only the source the user selected in settings. */
export async function readQianwenTokenPlanQuota(
  store: QianwenCredentialStore,
  settingsStore: QianwenSettingsStore,
  options: QianwenRouteOptions = {},
): Promise<QianwenQuotaDto> {
  const quotaOptions: QianwenQuotaOptions = {
    ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
    ...options.quota,
    ...(options.oauthStore === undefined ? {} : { oauthStore: options.oauthStore }),
  }
  const settings = await settingsStore.read()
  return readQianwenQuota(store, settings.quotaSource, quotaOptions)
}

async function handleConsoleCookieRoute(
  store: QianwenCredentialStore,
  settingsStore: QianwenSettingsStore,
  options: QianwenRouteOptions,
  method: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (method !== 'PUT' && method !== 'POST' && method !== 'DELETE') {
    sendMethodNotAllowed(response)
    return
  }
  if (!requireSameOrigin(request, response)) return
  if (method === 'DELETE') {
    const current = await store.read()
    if (current === null) throw new Error(t('qwen.notConfigured'))
    const next = { ...current }
    delete next.consoleCookie
    await store.write(next)
  } else {
    const body = await readRequestJson(request)
    const current = await store.read()
    if (current === null) throw new Error(t('qwen.notConfigured'))
    const raw = body.cookie ?? body.consoleCookie
    const cookie = typeof raw === 'string' ? raw.trim() : ''
    if (cookie === '' || cookie.length > 32_768 || /[\r\n\0]/.test(cookie)) throw new Error(t('qwen.invalidConsoleCookie'))
    await store.write({ ...current, consoleCookie: cookie })
  }
  sendJson(response, 200, { ok: true, value: await getQianwenTokenPlanWebStatus(store, settingsStore, options) })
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
  if (body.quotaSource !== undefined) {
    if (!isQianwenQuotaSource(body.quotaSource)) throw new Error('invalid quota source')
    patch.quotaSource = body.quotaSource
  }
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
    buildCredentials: async apiKey => {
      const previous = await store.read()
      return {
        apiKey,
        authenticatedAt: Date.now(),
        ...(typeof previous?.consoleCookie === 'string' ? { consoleCookie: previous.consoleCookie } : {}),
      }
    },
    parseSettingsPatch,
    testConnection: () => testQianwenConnection(store, options.fetchFn ?? fetch),
    readQuota: () => readQianwenTokenPlanQuota(store, settingsStore, routeOptions),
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
      if (subpath !== 'console-cookie') return false
      await handleConsoleCookieRoute(store, settingsStore, options, method, request, response)
      return true
    },
  })
}
