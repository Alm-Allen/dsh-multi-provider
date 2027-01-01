import { Context } from '@deepseek-ai/cordis'
import { Loader } from '@deepseek-ai/cordis-plugin-loader'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings'
import { WebRuntime } from '@deepseek-ai/dsh-web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as plugin from '../src/index.ts'
import * as platformStore from '../src/host/platform-token-store.ts'
import { MemoryTokenStore } from '../src/host/token-store.ts'
import { PREFERENCES_NAMESPACE } from '../src/shared/preferences.ts'

// Provider registration is independent of the machine's DNS/proxy configuration.
vi.mock('node:dns/promises', () => ({
  lookup: async () => [{ address: '93.184.216.34', family: 4 }],
}))

const namespace = PREFERENCES_NAMESPACE as SettingsNamespace
const OTHER_PROVIDER_ID = 'web-search-free'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

interface MemoryScope {
  get(): Record<string, unknown>
  update(patch: Record<string, unknown>): Promise<void>
  watch(callback: (next: Record<string, unknown>, prev: Record<string, unknown>) => void | Promise<void>): () => void
}

type MemorySchema = (value: unknown) => Record<string, unknown>

/** One registered settings namespace, the shape `registerPreferenceStore` binds to. */
function memorySettings(initial: Record<string, unknown>) {
  const scopes = new Map<unknown, MemoryScope>()
  return {
    register(registered: unknown, schema: MemorySchema): MemoryScope {
      let value = schema(initial)
      const listeners = new Set<(next: Record<string, unknown>, prev: Record<string, unknown>) => void | Promise<void>>()
      const scope: MemoryScope = {
        get: () => value,
        update: async (patch) => {
          const prev = value
          value = schema({ ...value, ...patch })
          for (const listener of listeners) await listener(value, prev)
        },
        watch: (callback) => {
          listeners.add(callback)
          return () => { listeners.delete(callback) }
        },
      }
      scopes.set(registered, scope)
      return scope
    },
    async update(registered: unknown, patch: Record<string, unknown>): Promise<void> {
      await scopes.get(registered)!.update(patch)
    },
  }
}

async function registerOtherProviders(ctx: Context): Promise<void> {
  await ctx.inject(['web'], inner => {
    inner.web.registerSearchProvider({
      id: OTHER_PROVIDER_ID,
      available: () => true,
      search: async () => ({ content: 'other search', sources: [{ url: 'https://other.example/', title: 'Other' }], truncated: false }),
    })
    inner.web.registerFetchProvider({
      id: OTHER_PROVIDER_ID,
      available: () => true,
      fetch: async ({ url }) => ({ url, statusCode: 200, body: { kind: 'text', content: 'other fetch' }, truncated: false }),
    })
  })
}

async function mountPlugin(options: {
  initialPreferences?: Record<string, unknown>
  webConfig?: Record<string, unknown>
  pluginConfig?: Record<string, unknown>
  responseBody?: string
} = {}) {
  const settings = memorySettings(options.initialPreferences ?? {})
  vi.spyOn(platformStore, 'createPlatformTokenStore').mockReturnValue(new MemoryTokenStore())
  vi.stubGlobal('fetch', vi.fn(async () => new Response(options.responseBody ?? 'plugin page', { headers: { 'content-type': 'text/plain' } })))
  const ctx = new Context()
  ctx.provide('webServer', { host: '127.0.0.1', port: 3000, getOrigin: () => 'http://127.0.0.1:3000', register: () => () => undefined })
  ctx.provide('llm', { registerAdapter: () => () => undefined })
  ctx.provide('attachments', {})
  ctx.provide('tools', { register: () => () => undefined })
  ctx.provide('settings', settings)
  await ctx.plugin(Loader)
  ctx.loader.builtins.web = WebRuntime
  await ctx.loader.root.update([{
    id: 'web', name: 'cordis:web',
    config: options.webConfig ?? { searchProvider: OTHER_PROVIDER_ID, fetchProvider: OTHER_PROVIDER_ID },
  }])
  await registerOtherProviders(ctx)
  const pluginFiber = ctx.plugin(plugin, options.pluginConfig ?? {})
  await pluginFiber
  return {
    ctx,
    settings,
    pluginFiber,
    webConfig: () => ctx.loader.resolve('web').options.config as Record<string, unknown>,
  }
}

describe('web provider registration', () => {
  it('registers Codex search and fetch without rewriting an explicitly selected other provider', async () => {
    const { ctx } = await mountPlugin()
    try {
      const searchIds = ctx.web.listProviders().search.map(provider => provider.id)
      const fetchIds = ctx.web.listProviders().fetch.map(provider => provider.id)
      expect(searchIds).toEqual([OTHER_PROVIDER_ID, 'codex-subscription'])
      expect(fetchIds).toEqual([OTHER_PROVIDER_ID, 'codex-subscription'])
      expect(ctx.loader.resolve('web').options.config).toEqual({
        searchProvider: OTHER_PROVIDER_ID,
        fetchProvider: OTHER_PROVIDER_ID,
      })
      expect((await ctx.web.search({ query: 'example' })).content).toBe('other search')
      expect((await ctx.web.fetch({ url: 'https://example.com/' })).body).toEqual({ kind: 'text', content: 'other fetch' })
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('keeps the selection through preference changes and proxy detection', async () => {
    vi.stubEnv('HTTPS_PROXY', 'http://127.0.0.1:9')
    const { ctx, settings } = await mountPlugin({
      initialPreferences: { searchProvider: 'codex', proxyMode: 'auto' },
    })
    try {
      expect(ctx.loader.resolve('web').options.config).toEqual({
        searchProvider: OTHER_PROVIDER_ID,
        fetchProvider: OTHER_PROVIDER_ID,
      })
      await settings.update(namespace, { enabled: false })
      await settings.update(namespace, { enabled: true })
      await settings.update(namespace, { proxyMode: 'direct' })
      await settings.update(namespace, { proxyMode: 'auto' })
      await settings.update(namespace, { fastMode: true })
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(ctx.loader.resolve('web').options.config).toEqual({
        searchProvider: OTHER_PROVIDER_ID,
        fetchProvider: OTHER_PROVIDER_ID,
      })
      expect((await ctx.web.search({ query: 'example' })).content).toBe('other search')
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('does not duplicate the providers or alter the selection when remounted', async () => {
    const { ctx, pluginFiber } = await mountPlugin()
    try {
      await pluginFiber.dispose()
      expect(ctx.web.listProviders().search.map(provider => provider.id)).toEqual([OTHER_PROVIDER_ID])
      expect(ctx.web.listProviders().fetch.map(provider => provider.id)).toEqual([OTHER_PROVIDER_ID])
      const remounted = ctx.plugin(plugin, {})
      await remounted
      expect(ctx.web.listProviders().search.map(provider => provider.id)).toEqual([OTHER_PROVIDER_ID, 'codex-subscription'])
      expect(ctx.web.listProviders().fetch.map(provider => provider.id)).toEqual([OTHER_PROVIDER_ID, 'codex-subscription'])
      expect(ctx.loader.resolve('web').options.config).toEqual({
        searchProvider: OTHER_PROVIDER_ID,
        fetchProvider: OTHER_PROVIDER_ID,
      })
      expect((await ctx.web.search({ query: 'example' })).content).toBe('other search')
      await remounted.dispose()
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('applies the plugin fetch limits when DSH selects the Codex fetch provider', async () => {
    const { ctx } = await mountPlugin({
      initialPreferences: { proxyMode: 'direct' },
      webConfig: { searchProvider: OTHER_PROVIDER_ID, fetchProvider: 'codex-subscription' },
      pluginConfig: { fetchMaxBodyChars: 5, fetchMaxResponseBytes: 100 },
      responseBody: 'plugin page',
    })
    try {
      expect((await ctx.web.fetch({ url: 'https://example.com/' })).body).toEqual({ kind: 'text', content: 'plugi' })
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
