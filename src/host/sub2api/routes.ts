import { isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isSameOriginMutation } from '../common/same-origin.ts'
import type { ContextWindowOverridePatch } from '../common/context-window-overrides.ts'
import {
  SUB2API_PROVIDER_ID,
  SUB2API_ROUTE_PREFIX,
  isSub2ApiReasoningEffort,
  normalizeSub2ApiBaseUrl,
  type Sub2ApiConnectionDto,
  type Sub2ApiProtocol,
  type Sub2ApiStatusDto,
} from '../../shared/sub2api-contracts.ts'
import type { Sub2ApiAccountPool } from './account-pool.ts'
import type { Sub2ApiCatalogManager } from './model-catalog.ts'
import { parseSub2ApiModelListing, sub2ApiModelOptions } from './model-catalog.ts'
import {
  isSub2ApiAccountProtocolMode,
  isSub2ApiProtocol,
  sub2ApiEffectiveProtocol,
  sub2ApiMergedAccountProtocols,
  type Sub2ApiSettingsPatch,
  type Sub2ApiSettingsStore,
} from './token-store.ts'
import { fetchSub2ApiModels, testSub2ApiConnection } from './client.ts'
import { readSub2ApiCacheStats, resetSub2ApiCacheStats } from './cache-stats.ts'
import { noteSub2ApiModelProtocol } from './remote-compaction.ts'

const MAX_BODY_BYTES = 64 * 1024
function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}
function methodNotAllowed(response: ServerResponse): void { sendJson(response, 405, { ok: false, error: 'Method Not Allowed' }) }
function crossOrigin(response: ServerResponse): void { sendJson(response, 403, { ok: false, error: 'Cross-origin request rejected.' }) }
async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    request.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) { reject(new Error('Request body too large')); request.destroy(); return }
      chunks.push(chunk)
    })
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      try { resolve(raw === '' ? {} : JSON.parse(raw) as Record<string, unknown>) }
      catch { reject(new Error('Malformed JSON request')) }
    })
    request.on('error', reject)
  })
}
function readOption<T>(value: T | (() => T) | undefined, fallback: T): T {
  return typeof value === 'function' ? (value as () => T)() : value ?? fallback
}

export interface Sub2ApiRouteOptions {
  fetchFn?: typeof fetch
  serving?: boolean | (() => boolean)
  conflict?: string | null | (() => string | null)
}

async function activeTarget(pool: Sub2ApiAccountPool): Promise<{ accountId: string; baseUrl: string; apiKey: string } | null> {
  const data = await pool.read().catch(() => null)
  if (data === null || data.accounts.length === 0) return null
  const activeId = data.activeAccountId ?? data.accounts.find(account => account.isPrimary)?.id ?? data.accounts[0]?.id
  const account = data.accounts.find(entry => entry.id === activeId) ?? data.accounts[0]
  if (account === undefined) return null
  return { accountId: account.id, baseUrl: account.credentials.baseUrl, apiKey: account.credentials.apiKey }
}

/** Local-first status; a stale catalog refresh begins behind the answer. */
export async function getSub2ApiWebStatus(
  pool: Sub2ApiAccountPool,
  settingsStore: Sub2ApiSettingsStore,
  catalog: Sub2ApiCatalogManager,
  options: Sub2ApiRouteOptions = {},
): Promise<Sub2ApiStatusDto> {
  const [data, settings] = await Promise.all([pool.read(), settingsStore.read()])
  const activeId = data.activeAccountId ?? data.accounts.find(account => account.isPrimary)?.id ?? data.accounts[0]?.id
  if (activeId !== undefined) await catalog.restore(activeId)
  const account = activeId === undefined ? undefined : data.accounts.find(entry => entry.id === activeId)
  const models = sub2ApiModelOptions(catalog.snapshot().entries, settings)
  if (account !== undefined) catalog.startWarm({ accountId: account.id, baseUrl: account.credentials.baseUrl, apiKey: account.credentials.apiKey })
  return {
    providerId: SUB2API_PROVIDER_ID,
    enabled: settings.enabled,
    authenticated: data.accounts.length > 0,
    storagePath: pool.path(),
    accounts: pool.summariesOf(data),
    ...(activeId === undefined ? {} : { activeAccountId: activeId }),
    rotationStrategy: data.rotationStrategy,
    protocol: settings.protocol,
    accountProtocols: sub2ApiMergedAccountProtocols(settings, data.accounts),
    models,
    contextWindowOverrides: settings.contextWindowOverrides,
    compactionThresholdPercent: settings.compactionThresholdPercent ?? null,
    defaultReasoningEffort: settings.defaultReasoningEffort,
    catalog: catalog.dto(),
    cacheStats: readSub2ApiCacheStats(),
    serving: readOption(options.serving, true),
    conflict: readOption(options.conflict, null),
  }
}

function parseSettingsPatch(body: Record<string, unknown>, catalog: Sub2ApiCatalogManager, knownAccountIds: ReadonlySet<string>): Sub2ApiSettingsPatch {
  const ids = new Set(catalog.snapshot().entries.map(entry => entry.id))
  const patch: Sub2ApiSettingsPatch = {}
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') throw new Error('enabled must be boolean')
    patch.enabled = body.enabled
  }
  if (body.enabledModelIds !== undefined) {
    if (!Array.isArray(body.enabledModelIds) || body.enabledModelIds.some(id => typeof id !== 'string')) throw new Error('enabledModelIds must be a string array')
    const selected = [...new Set(body.enabledModelIds as string[])]
    if (ids.size > 0 && selected.some(id => !ids.has(id))) throw new Error('enabledModelIds contains a model outside the current catalog')
    patch.enabledModelIds = selected
  }
  if (body.contextWindowOverrides !== undefined) {
    if (typeof body.contextWindowOverrides !== 'object' || body.contextWindowOverrides === null || Array.isArray(body.contextWindowOverrides)) throw new Error('contextWindowOverrides must be an object')
    const overrides: ContextWindowOverridePatch = {}
    for (const [id, value] of Object.entries(body.contextWindowOverrides)) {
      if (ids.size > 0 && !ids.has(id)) throw new Error('contextWindowOverrides contains an unknown model')
      if (value === null) overrides[id] = null
      else if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 10_000_000) overrides[id] = value
      else throw new Error('context window override must be null or a positive safe integer')
    }
    patch.contextWindowOverrides = overrides
  }
  if (body.defaultReasoningEffort !== undefined) {
    if (body.defaultReasoningEffort !== null && !isSub2ApiReasoningEffort(body.defaultReasoningEffort)) {
      throw new Error('defaultReasoningEffort is not a supported reasoning level')
    }
    patch.defaultReasoningEffort = body.defaultReasoningEffort
  }
  if (body.protocol !== undefined) {
    if (!isSub2ApiProtocol(body.protocol)) throw new Error('protocol is invalid')
    patch.protocol = body.protocol
  }
  if (body.accountProtocols !== undefined) {
    if (typeof body.accountProtocols !== 'object' || body.accountProtocols === null || Array.isArray(body.accountProtocols)) {
      throw new Error('accountProtocols must be an object')
    }
    const overrides: NonNullable<Sub2ApiSettingsPatch['accountProtocols']> = {}
    for (const [accountId, mode] of Object.entries(body.accountProtocols as Record<string, unknown>)) {
      if (!knownAccountIds.has(accountId)) throw new Error('accountProtocols contains an unknown account id')
      if (!isSub2ApiAccountProtocolMode(mode)) throw new Error('accountProtocols mode is invalid')
      overrides[accountId] = mode
    }
    patch.accountProtocols = overrides
  }
  if (body.compactionThresholdPercent !== undefined) {
    if (body.compactionThresholdPercent !== null && !isCompactionThresholdPercent(body.compactionThresholdPercent)) {
      throw new Error('compactionThresholdPercent must be an integer from 1 to 100, or null to restore the default.')
    }
    patch.compactionThresholdPercent = body.compactionThresholdPercent
  }
  return patch
}

export function registerSub2ApiRoutes(
  ctx: Context,
  pool: Sub2ApiAccountPool,
  settingsStore: Sub2ApiSettingsStore,
  catalog: Sub2ApiCatalogManager,
  options: Sub2ApiRouteOptions = {},
): () => void {
  const fetchFn = options.fetchFn ?? fetch
  const status = () => getSub2ApiWebStatus(pool, settingsStore, catalog, options)
  // A mutation is a user-initiated wait: refresh the active deployment before
  // answering so the card does not render an empty catalog until a manual reload.
  const reloadCatalog = async (): Promise<void> => {
    const target = await activeTarget(pool)
    if (target === null) catalog.reset()
    else await catalog.refresh(target, fetchFn).catch(() => undefined)
    ctx.emit?.('llm/adapters-updated')
  }
  return ctx.webServer.register({
    kind: 'prefix', path: SUB2API_ROUTE_PREFIX,
    handler: async (request: IncomingMessage, response: ServerResponse) => {
      const pathname = new URL(request.url || '/', 'http://dsh.local').pathname
      const path = pathname === SUB2API_ROUTE_PREFIX ? '' : pathname.slice(SUB2API_ROUTE_PREFIX.length).replace(/^\//, '')
      const method = request.method ?? 'GET'
      try {
        if (path === '' || path === 'status') {
          if (method !== 'GET') return methodNotAllowed(response)
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'settings' && method === 'GET') return sendJson(response, 200, { ok: true, value: await status() })
        if (path === 'settings' && (method === 'POST' || method === 'PATCH')) {
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const knownAccountIds = new Set((await pool.read()).accounts.map(account => account.id))
          const patch = parseSettingsPatch(await readJson(request), catalog, knownAccountIds)
          await settingsStore.update(patch)
          for (const accountId of Object.keys(patch.accountProtocols ?? {})) await pool.clearLegacyProtocol(accountId)
          if (patch.enabled !== undefined || patch.enabledModelIds !== undefined || patch.contextWindowOverrides !== undefined || patch.defaultReasoningEffort !== undefined
            || patch.protocol !== undefined || patch.accountProtocols !== undefined) ctx.emit?.('llm/adapters-updated')
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'accounts' && method === 'POST') {
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const body = await readJson(request)
          const action = typeof body.action === 'string' ? body.action : 'save'
          const accountId = typeof body.accountId === 'string' && body.accountId !== '' ? body.accountId : undefined
          const before = await pool.stableAccount()
          if (action === 'save') {
            let requestedProtocol: Sub2ApiProtocol | undefined
            if (body.protocol !== undefined) {
              if (!isSub2ApiProtocol(body.protocol)) throw new Error('protocol is invalid')
              requestedProtocol = body.protocol
            }
            const baseUrl = normalizeSub2ApiBaseUrl(body.baseUrl)
            if (!baseUrl.ok) throw new Error('Invalid baseUrl (' + baseUrl.reason + ').')
            const existing = accountId === undefined ? null : (await pool.read()).accounts.find(account => account.id === accountId) ?? null
            const legacyProtocol = existing?.credentials.protocol === 'auto' ? undefined : existing?.credentials.protocol
            const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
            const keyToVerify = apiKey !== '' ? apiKey : existing?.credentials.apiKey
            if (keyToVerify === undefined || keyToVerify === '') throw new Error('A valid Sub2API API key is required.')
            const incoming = await fetchSub2ApiModels(baseUrl.value, keyToVerify, fetchFn)
            const entries = parseSub2ApiModelListing(incoming)
            // A pool may hold keys from different model groups. The adapter
            // resolves the requested model per account and skips an account that
            // cannot serve it, so a narrower key must remain addable.
            const saved = await pool.saveAccount({
              ...(accountId === undefined ? {} : { accountId }),
              ...(typeof body.alias === 'string' ? { alias: body.alias } : {}),
              baseUrl: baseUrl.value,
              ...(apiKey === '' ? {} : { apiKey }),
            })
            let nextSettings = await settingsStore.read()
            let override: Sub2ApiProtocol | undefined = requestedProtocol
            if (override === undefined && legacyProtocol !== undefined
              && !Object.prototype.hasOwnProperty.call(nextSettings.accountProtocols, saved.id)) {
              // 旧客户端编辑旧账号时，把内嵌选择保留成显式覆盖。
              override = legacyProtocol
            }
            try {
              if (override !== undefined) nextSettings = await settingsStore.update({ accountProtocols: { [saved.id]: override } })
            } catch (error) {
              // 新加的账号没有保存前状态可回滚；移除它，重试时不会重复同一个 Key。
              if (existing === null) await pool.deleteAccount(saved.id).catch(() => undefined)
              throw error
            }
            if (Object.prototype.hasOwnProperty.call(nextSettings.accountProtocols, saved.id)) await pool.clearLegacyProtocol(saved.id)
            for (const entry of entries) {
              noteSub2ApiModelProtocol(entry.id, sub2ApiEffectiveProtocol(nextSettings, saved.credentials, saved.id, entry.protocol).protocol)
            }
          } else if (action === 'strategy') {
            const strategy = body.strategy
            if (strategy !== 'sequential' && strategy !== 'round-robin' && strategy !== 'sticky') throw new Error('Unsupported rotation strategy.')
            await pool.setStrategy(strategy)
          } else {
            if (accountId === undefined) throw new Error('An account id is required.')
            if (action === 'set-primary') await pool.setPrimary(accountId)
            else if (action === 'delete') {
              await pool.deleteAccount(accountId)
              await settingsStore.update({ removeAccountProtocols: [accountId] })
            }
            else if (action === 'clear-cooldown') await pool.clearCooldown(accountId)
            else if (action === 'clear-auth') await pool.clearAuthFailed(accountId)
            else throw new Error('Unsupported account action.')
          }
          const after = await pool.stableAccount()
          const changed = before?.id !== after?.id || before?.credentials.baseUrl !== after?.credentials.baseUrl
          if (changed || action !== 'strategy') await reloadCatalog()
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if ((path === 'connection/test' || path === 'test') && method === 'POST') {
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const body = await readJson(request)
          const accountId = typeof body.accountId === 'string' && body.accountId !== '' ? body.accountId : undefined
          const account = await pool.accountForTest(accountId)
          let result: Sub2ApiConnectionDto
          if (account === null) {
            result = { connected: false, latencyMs: 0, checkedAt: Date.now(), modelCount: 0, error: 'Sub2API has no configured account.' }
          } else {
            result = await testSub2ApiConnection(account.credentials.baseUrl, account.credentials.apiKey, fetchFn)
          }
          return sendJson(response, 200, { ok: true, value: result })
        }
        if (path === 'catalog/refresh' && method === 'POST') {
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const target = await activeTarget(pool)
          if (target === null) throw new Error('Sub2API is not configured.')
          await catalog.refresh(target, fetchFn)
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'cache/reset' && method === 'POST') {
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          resetSub2ApiCacheStats()
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        return sendJson(response, 404, { ok: false, error: 'Not Found' })
      } catch (error) {
        return sendJson(response, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  })
}

/** Startup warm-up is deliberately fire-and-forget in the plugin entry. */
export async function warmSub2ApiCatalogOnStartup(pool: Sub2ApiAccountPool, catalog: Sub2ApiCatalogManager, fetchFn: typeof fetch = fetch): Promise<void> {
  const target = await activeTarget(pool)
  if (target !== null) await catalog.warm(target, fetchFn)
}
