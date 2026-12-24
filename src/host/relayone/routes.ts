import { isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isSameOriginMutation } from '../common/same-origin.ts'
import {
  RELAYONE_DEFAULT_ENDPOINT,
  RELAYONE_PROVIDER_ID,
  RELAYONE_PROTOCOLS,
  RELAYONE_ROUTE_PREFIX,
  isRelayOneEndpointId,
  isRelayOneReasoningEffort,
  type RelayOneAccountAction,
  type RelayOneEndpointId,
  type RelayOneQuotaStatusDto,
  type RelayOneSettingsUpdateDto,
  type RelayOneStatusDto,
} from '../../shared/relayone-contracts.ts'
import {
  isAccountProtocolMode,
  isProtocolMode,
  type AccountProtocolMode,
} from '../../shared/protocol-preference.ts'
import { isRecord } from '../common/json-utils.ts'
import { RelayOneAccountPool } from './account-pool.ts'
import { RelayOneCatalogManager } from './catalog-manager.ts'
import { relayOneModelOptions } from './model-catalog.ts'
import {
  RelayOneCredentialStore,
  RelayOneSettingsStore,
  type RelayOneSettingsPatch,
} from './token-store.ts'
import { testRelayOneConnection } from './client.ts'
import { idleRelayOneQuota, type RelayOneQuotaReader } from './quota.ts'
import { RELAYONE_MODELS_URL, relayOneHeaders, relayOneSafeDetail, relayOneUrlAt } from './types.ts'
import { parseCommonSettingsPatch, sendJson, sendMethodNotAllowed as methodNotAllowed, rejectCrossOrigin as crossOrigin, readRequestJson as readJson, readRouteOption as readOption } from '../common/route-http.ts'

/**
 * Ask the upstream whether one key works, without storing it. The model listing is the
 * cheapest authenticated call RelayOne exposes and costs no tokens, which is why both `add`
 * and `test` use it rather than a paid generation.
 */
async function verifyRelayOneKey(apiKey: string, fetchFn: typeof fetch, endpoint: RelayOneEndpointId | undefined): Promise<void> {
  const response = await fetchFn(relayOneUrlAt(RELAYONE_MODELS_URL, endpoint), { headers: relayOneHeaders(apiKey, false) })
  if (response.ok) {
    await response.body?.cancel().catch(() => undefined)
    return
  }
  const detail = relayOneSafeDetail(await response.text().catch(() => ''), apiKey, 300)
  throw new Error('MOSSBRIDGE 拒绝了这个 API Key（' + response.status + '）' + (detail ? '：' + detail : '。'))
}

export interface RelayOneRouteOptions {
  quota?: RelayOneQuotaReader
  serving?: boolean | (() => boolean)
  conflict?: string | null | (() => string | null)
  /**
   * The multi-key pool. Absent keeps the pre-pool routes working against the single key file,
   * which is what a host built before the pool answers.
   */
  accountPool?: RelayOneAccountPool | null
  /**
   * Fetch used to verify a pasted key.
   *
   * The host passes the line's own proxy-aware fetch here: verifying a key with
   * the process's bare `fetch` would fail behind a proxy the line is configured
   * to use, and report a working key as refused.
   */
  fetchFn?: typeof fetch
}

/** Whether the line has any key, through the pool when it has one. */
async function relayOneConfigured(
  store: RelayOneCredentialStore,
  pool: RelayOneAccountPool | null,
): Promise<boolean> {
  if (pool !== null) return (await pool.anyCredential().catch(() => null)) !== null
  return (await store.read().catch(() => null)) !== null
}

/** Local-first status; the network refresh begins behind the answer. */
export async function getRelayOneWebStatus(
  store: RelayOneCredentialStore,
  settingsStore: RelayOneSettingsStore,
  catalog: RelayOneCatalogManager,
  options: RelayOneRouteOptions = {},
): Promise<RelayOneStatusDto> {
  const pool = options.accountPool ?? null
  const [configured, settings, accounts] = await Promise.all([
    relayOneConfigured(store, pool),
    settingsStore.read(),
    pool === null ? Promise.resolve([]) : pool.listAccounts().catch(() => []),
    catalog.warm(),
  ])
  const optionsModels = relayOneModelOptions(catalog.snapshot().entries, settings)
  if (configured) {
    catalog.startRefresh(false)
    options.quota?.startRefresh(false)
  }
  const activeAccountId = pool === null ? undefined : await pool.activeAccountId().catch(() => undefined)
  return {
    providerId: RELAYONE_PROVIDER_ID,
    enabled: settings.enabled,
    authenticated: configured,
    storagePath: pool === null ? store.path() : pool.path(),
    endpoint: settings.endpoint ?? RELAYONE_DEFAULT_ENDPOINT,
    accounts,
    ...(activeAccountId === undefined ? {} : { activeAccountId }),
    rotationStrategy: pool === null ? 'sequential' : await pool.strategy().catch(() => 'sequential' as const),
    protocol: settings.protocol ?? 'auto',
    accountProtocols: settings.accountProtocols ?? {},
    models: optionsModels.filter(model => model.kind === 'chat'),
    mediaModels: optionsModels.filter(model => model.kind !== 'chat'),
    contextWindowOverrides: settings.contextWindowOverrides,
    compactionThresholdPercent: settings.compactionThresholdPercent ?? null,
    defaultReasoningEffort: settings.defaultReasoningEffort,
    imageModel: settings.imageModel,
    videoModel: settings.videoModel,
    catalog: configured ? catalog.dto() : { state: 'idle', fetchedAt: null, error: null, groups: [] },
    quota: configured ? options.quota?.snapshot() ?? idleRelayOneQuota() : idleRelayOneQuota(),
    serving: readOption(options.serving, true),
    conflict: readOption(options.conflict, null),
  }
}

function parseSettingsPatch(
  body: Record<string, unknown>,
  catalog: RelayOneCatalogManager,
  knownAccountIds: ReadonlySet<string>,
): RelayOneSettingsPatch {
  const entries = catalog.snapshot().entries
  const chatIds = new Set(entries.filter(entry => entry.kind === 'chat').map(entry => entry.id))
  const imageIds = new Set(entries.filter(entry => entry.kind === 'image').map(entry => entry.id))
  const videoIds = new Set(entries.filter(entry => entry.kind === 'video').map(entry => entry.id))
  const patch = parseCommonSettingsPatch(body, {
    knownModelIds: () => chatIds,
    unknownModelError: 'enabledModelIds contains a model outside the current key catalog',
    unknownOverrideError: 'contextWindowOverrides contains an unknown chat model',
    isReasoningEffort: isRelayOneReasoningEffort,
  }) as RelayOneSettingsPatch
  if (body.endpoint !== undefined) {
    if (!isRelayOneEndpointId(body.endpoint)) throw new Error('invalid endpoint')
    patch.endpoint = body.endpoint
  }
  if (body.protocol !== undefined) {
    if (!isProtocolMode(body.protocol, RELAYONE_PROTOCOLS)) throw new Error('invalid protocol')
    patch.protocol = body.protocol
  }
  if (body.accountProtocols !== undefined) {
    if (!isRecord(body.accountProtocols)) throw new Error('accountProtocols must be an object')
    const accountProtocols: Record<string, AccountProtocolMode<(typeof RELAYONE_PROTOCOLS)[number]>> = {}
    for (const [accountId, mode] of Object.entries(body.accountProtocols)) {
      if (!knownAccountIds.has(accountId)) throw new Error('accountProtocols contains an unknown account')
      if (!isAccountProtocolMode(mode, RELAYONE_PROTOCOLS)) throw new Error('invalid account protocol')
      accountProtocols[accountId] = mode
    }
    patch.accountProtocols = accountProtocols
  }
  if (body.imageModel !== undefined) {
    if (body.imageModel !== null && (typeof body.imageModel !== 'string' || !imageIds.has(body.imageModel))) throw new Error('invalid image model')
    patch.imageModel = body.imageModel
  }
  if (body.videoModel !== undefined) {
    if (body.videoModel !== null && (typeof body.videoModel !== 'string' || !videoIds.has(body.videoModel))) throw new Error('invalid video model')
    patch.videoModel = body.videoModel
  }
  if (body.compactionThresholdPercent !== undefined) {
    if (body.compactionThresholdPercent !== null && !isCompactionThresholdPercent(body.compactionThresholdPercent)) {
      throw new Error('compactionThresholdPercent must be an integer from 1 to 100, or null to restore the default.')
    }
    patch.compactionThresholdPercent = body.compactionThresholdPercent
  }
  return patch
}

/** The account actions the card may send, guarded so a typo is refused. */
const ACCOUNT_ACTIONS = new Set<RelayOneAccountAction>([
  'add', 'test', 'use', 'set-primary', 'set-alias', 'delete', 'clear-cooldown', 'clear-auth',
])

/** Route table mirrored by src/client/relayone/api.ts. */
export function registerRelayOneRoutes(
  ctx: Context,
  store: RelayOneCredentialStore,
  settingsStore: RelayOneSettingsStore,
  catalog: RelayOneCatalogManager,
  options: RelayOneRouteOptions = {},
): () => void {
  const pool = options.accountPool ?? null
  // 校验新 Key 走这条线路自己的代理感知 fetch：直接探活会在线路配了代理的部署上
  // 把一个可用的 Key 判成被拒。
  const verifyFetch = options.fetchFn ?? fetch
  const status = () => getRelayOneWebStatus(store, settingsStore, catalog, options)

  /** Everything that must happen after the set of keys changes. */
  async function keysChanged(): Promise<void> {
    catalog.reset()
    options.quota?.reset()
    ctx.emit?.('llm/adapters-updated')
    await Promise.all([catalog.refresh(true), options.quota?.refresh(true)])
  }

  /**
   * One account action. `add` is the multi-key entry point: it stores nothing until the upstream
   * accepts the key, so a typo cannot silently join the rotation. Keeping the verification here
   * rather than in the card is what makes "add" and "test" agree about what a usable key is.
   */
  async function accountAction(body: Record<string, unknown>): Promise<void> {
    if (pool === null) throw new Error('MOSSBRIDGE 号池未启用。')
    const action = typeof body.action === 'string' ? body.action as RelayOneAccountAction : undefined
    if (action === undefined || !ACCOUNT_ACTIONS.has(action)) throw new Error('Unsupported account action.')
    const accountId = typeof body.accountId === 'string' && body.accountId.trim() !== '' ? body.accountId.trim() : undefined
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
    if (apiKey !== '' && apiKey.length > 4096) throw new Error('A valid MOSSBRIDGE API key is required.')
    if (action === 'add') {
      if (apiKey === '') throw new Error('A valid MOSSBRIDGE API key is required.')
      await verifyRelayOneKey(apiKey, verifyFetch, (await settingsStore.read()).endpoint)
      const alias = typeof body.alias === 'string' && body.alias.trim() !== '' ? body.alias.trim() : undefined
      await pool.addAccount({ apiKey, authenticatedAt: Date.now() }, alias)
      await keysChanged()
      return
    }
    if (action === 'test') {
      if (apiKey === '') throw new Error('A valid MOSSBRIDGE API key is required.')
          await verifyRelayOneKey(apiKey, verifyFetch, (await settingsStore.read()).endpoint)
      return
    }
    if (action === 'use' && accountId !== undefined) {
      // The whole manual-switch feature: persist the choice, then let the next
      // request read it. The catalog and quota follow the selected key, so both
      // are re-scoped here rather than on the next timer tick.
      await pool.switchTo(accountId)
      await keysChanged()
      return
    }
    if (action === 'set-primary' && accountId !== undefined) {
      await pool.setPrimary(accountId)
      return
    }
    if (action === 'set-alias' && accountId !== undefined) {
      const alias = typeof body.alias === 'string' ? body.alias.trim() : ''
      if (alias === '') throw new Error('An alias is required.')
      await pool.setAlias(accountId, alias)
      return
    }
    if (action === 'delete' && accountId !== undefined) {
      await pool.deleteAccount(accountId)
      const activeId = await pool.activeAccountId().catch(() => undefined)
      const remaining = await pool.listAccounts().catch(() => [])
      if (remaining.length > 0 && !remaining.some(account => account.id === activeId)) {
        await pool.switchTo(remaining[0]!.id).catch(() => undefined)
      }
      await settingsStore.updateSettings({ accountProtocolRemovals: [accountId] })
    } else if (action === 'clear-cooldown' && accountId !== undefined) await pool.clearCooldown(accountId)
    else if (accountId !== undefined) throw new Error('Unsupported account action.')
    await Promise.all([catalog.refresh(false), options.quota?.refresh(false)])
  }
  return ctx.webServer.register({
    kind: 'prefix', path: RELAYONE_ROUTE_PREFIX,
    handler: async (request: IncomingMessage, response: ServerResponse) => {
      const pathname = new URL(request.url || '/', 'http://dsh.local').pathname
      const path = pathname === RELAYONE_ROUTE_PREFIX ? '' : pathname.slice(RELAYONE_ROUTE_PREFIX.length).replace(/^\//, '')
      const method = request.method ?? 'GET'
      try {
        if (path === '' || path === 'status') {
          if (method !== 'GET') return methodNotAllowed(response)
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'accounts') {
          if (method !== 'POST') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          await accountAction(await readJson(request))
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'credentials') {
          if (method === 'DELETE') {
            if (!isSameOriginMutation(request)) return crossOrigin(response)
            // Deleting every key is the pool's job when it has one: clearing the
            // mirror alone would leave the rotation running on keys the user
            // just asked to remove.
            if (pool !== null) {
              for (const account of await pool.listAccounts().catch(() => [])) {
                await pool.deleteAccount(account.id).catch(() => undefined)
              }
            }
            await store.delete()
            const protocolAccounts = Object.keys((await settingsStore.read()).accountProtocols ?? {})
            if (protocolAccounts.length > 0) await settingsStore.updateSettings({ accountProtocolRemovals: protocolAccounts })
            catalog.reset()
            options.quota?.reset()
            ctx.emit?.('llm/adapters-updated')
            return sendJson(response, 200, { ok: true, value: await status() })
          }
          if (method !== 'PUT' && method !== 'POST') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const body = await readJson(request)
          const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
          if (apiKey === '' || apiKey.length > 4096) throw new Error('A valid MOSSBRIDGE API key is required.')
          if (pool !== null) {
            await verifyRelayOneKey(apiKey, verifyFetch, (await settingsStore.read()).endpoint)
            await pool.addAccount({ apiKey, authenticatedAt: Date.now() })
          } else {
            await store.write({ apiKey, authenticatedAt: Date.now() })
          }
          catalog.reset()
          options.quota?.reset()
          ctx.emit?.('llm/adapters-updated')
          await Promise.all([catalog.refresh(true), options.quota?.refresh(true)])
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'settings') {
          if (method === 'GET') return sendJson(response, 200, { ok: true, value: await status() })
          if (method !== 'POST' && method !== 'PATCH') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          const knownAccountIds = new Set(pool === null ? [] : (await pool.listAccounts().catch(() => [])).map(account => account.id))
          const patch = parseSettingsPatch(await readJson(request), catalog, knownAccountIds)
          const previous = await settingsStore.read()
          const next = await settingsStore.updateSettings(patch)
          if (next.endpoint !== previous.endpoint) await keysChanged()
          if (patch.enabled !== undefined || patch.enabledModelIds !== undefined || patch.defaultReasoningEffort !== undefined || patch.protocol !== undefined || patch.accountProtocols !== undefined) ctx.emit?.('llm/adapters-updated')
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'quota/refresh') {
          if (method !== 'POST') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          // 输入框每 5 秒轮询，不触发模型目录刷新或号池列表读取
          await options.quota?.refresh(true)
          const quota = options.quota?.snapshot() ?? idleRelayOneQuota()
          const value: RelayOneQuotaStatusDto = { authenticated: quota.state !== 'idle', quota }
          return sendJson(response, 200, { ok: true, value })
        }
        if (path === 'catalog/refresh') {
          if (method !== 'POST') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          await Promise.all([catalog.refresh(true), options.quota?.refresh(true)])
          return sendJson(response, 200, { ok: true, value: await status() })
        }
        if (path === 'connection' || path === 'connection/test') {
          if (method !== 'POST') return methodNotAllowed(response)
          if (!isSameOriginMutation(request)) return crossOrigin(response)
          return sendJson(response, 200, { ok: true, value: await testRelayOneConnection(catalog) })
        }
        return sendJson(response, 404, { ok: false, error: 'Not Found' })
      } catch (error) {
        return sendJson(response, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  })
}

export async function warmRelayOneCatalogOnStartup(catalog: RelayOneCatalogManager): Promise<void> {
  await catalog.warm()
  catalog.startRefresh(false)
}
