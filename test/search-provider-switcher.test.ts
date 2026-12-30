import { Context } from '@deepseek-ai/cordis'
import { Loader } from '@deepseek-ai/cordis-plugin-loader'
import { WebRuntime } from '@deepseek-ai/dsh-web'
import { describe, expect, it, vi } from 'vitest'
import { CODEX_FETCH_PROVIDER_ID, CODEX_SEARCH_PROVIDER_ID } from '../src/compat.ts'
import { SearchProviderSwitcher } from '../src/host/search-provider-switcher.ts'

/** A loader with the two registered backends per capability, as a real profile mounts them. */
async function mountSwitcher() {
  const ctx = new Context()
  await ctx.use(Loader).await()
  ctx.loader.builtins.web = WebRuntime
  await ctx.loader.root.update([{
    id: 'web', name: 'cordis:web',
    config: { searchProvider: 'deepseek-official', fetchProvider: 'http' },
  }])
  const providers = ctx.inject(['web'], ctx => {
    for (const id of ['http', CODEX_FETCH_PROVIDER_ID]) {
      ctx.web.registerFetchProvider({
        id, available: () => true,
        fetch: async ({ url }) => ({ url, statusCode: 200, body: { kind: 'text', content: id }, truncated: false }),
      })
    }
    for (const id of ['deepseek-official', CODEX_SEARCH_PROVIDER_ID]) {
      ctx.web.registerSearchProvider({
        id, available: () => true,
        search: async () => ({ sources: [{ title: id, url: 'https://example.com' }], truncated: false }),
      })
    }
  })
  await providers.await()
  /** Let any remaining lifecycle work settle before reading through the service. */
  const settled = async (): Promise<void> => {
    await ctx.loader.resolve('web').fiber?.await()
  }
  return { ctx, switcher: new SearchProviderSwitcher(ctx.loader), settled }
}

describe('SearchProviderSwitcher', () => {
  it('repairs a configured entry whose running fiber still uses the previous provider', async () => {
    const { ctx, switcher, settled } = await mountSwitcher()
    try {
      const entry = ctx.loader.resolve('web')
      entry.options.config = { searchProvider: CODEX_SEARCH_PROVIDER_ID, fetchProvider: CODEX_FETCH_PROVIDER_ID }
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe('http')
      await switcher.select('codex')
      await settled()
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
      const update = vi.spyOn(entry.fiber!, 'update')
      await switcher.select('codex')
      expect(update).not.toHaveBeenCalled()
    } finally { await ctx.fiber.dispose() }
  })

  // The update result in Cordis 4.3.1 settles after the restarted entry is active.
  // select() must await that result before claiming applied so callers can use
  // ctx.web immediately after it resolves.
  it('resolves only after the restarted entry is active again, never mid-restart', async () => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      // Exercise the configured-but-stale path: the entry's options already name
      // the Codex providers while its running fiber still serves the old ones.
      const entry = ctx.loader.resolve('web')
      entry.options.config = { searchProvider: CODEX_SEARCH_PROVIDER_ID, fetchProvider: CODEX_FETCH_PROVIDER_ID }
      // The running fiber still holds the old providers, so this takes the
      // Fiber.update() path instead of reporting the configuration as applied.
      const running = entry.fiber as unknown as { config?: Record<string, unknown> }
      running.config = { searchProvider: 'deepseek-official', fetchProvider: 'http' }

      const seen: number[] = []
      const fiber = ctx.loader.resolve('web').fiber
      if (fiber === undefined) throw new Error('web entry has no fiber to observe')
      const off = ctx.on('internal/status', (changed) => {
        if (changed.entry === entry) seen.push(changed.state)
      })
      try {
        await switcher.select('codex')
      } finally {
        off()
      }

      // The moment select() resolves, the entry must already be live.
      expect(fiber.isReady).toBe(true)
      // And the service is really usable at that instant, with no second wait.
      expect((await ctx.web.search({ query: 'example' })).sources[0].title).toBe(CODEX_SEARCH_PROVIDER_ID)
      // The entry genuinely went through a restart rather than never moving.
      expect(seen.length).toBeGreaterThan(0)
      expect(seen.some(state => state !== fiber.state)).toBe(true)
    } finally { await ctx.fiber.dispose() }
  })

  it.each(['await', 'update'] as const)('bounds a stalled fiber.%s and unblocks the next selection', async method => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      const entry = ctx.loader.resolve('web')
      entry.options.config = { searchProvider: CODEX_SEARCH_PROVIDER_ID, fetchProvider: CODEX_FETCH_PROVIDER_ID }
      vi.useFakeTimers()
      try {
        vi.spyOn(entry.fiber!, method).mockReturnValueOnce(new Promise<never>(() => {}))
        const pending = switcher.select('codex')
        const failure = expect(pending).rejects.toThrow('timed out after 10000ms')
        await vi.advanceTimersByTimeAsync(10_000)
        await failure
        expect(switcher.status().state).toBe('failed')
        await switcher.select('codex')
        expect(switcher.status().state).toBe('applied')
      } finally {
        vi.useRealTimers()
      }
    } finally { await ctx.fiber.dispose() }
  })

  it('serializes rapid selections and ignores queued work after disposal', async () => {
    const { ctx, switcher, settled } = await mountSwitcher()
    try {
      await Promise.all([switcher.select('codex'), switcher.select('dsh'), switcher.select('codex')])
      await settled()
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
      const pending = switcher.select('dsh')
      switcher.dispose()
      await pending
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
    } finally { await ctx.fiber.dispose() }
  })

  it('switches both search and fetch providers when selecting Codex', async () => {
    const { ctx, switcher, settled } = await mountSwitcher()
    try {
      for (const preference of ['codex', 'dsh', 'codex'] as const) {
        await switcher.select(preference)
        await settled()
        expect(ctx.loader.resolve('web').options).toMatchObject({ id: 'web', name: 'cordis:web' })
        expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content)
          .toBe(preference === 'codex' ? CODEX_FETCH_PROVIDER_ID : 'http')
        expect((await ctx.web.search({ query: 'example' })).sources[0].title)
          .toBe(preference === 'codex' ? CODEX_SEARCH_PROVIDER_ID : 'deepseek-official')
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('hands the fetch tool to this plugin while a proxy makes the built-in provider unusable', async () => {
    const { ctx, switcher, settled } = await mountSwitcher()
    try {
      await switcher.select('dsh', { pluginFetch: true })
      await settled()
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
      expect((await ctx.web.search({ query: 'example' })).sources[0].title).toBe('deepseek-official')

      // Losing the proxy returns the tool to the built-in provider without disturbing search.
      await switcher.select('dsh', { pluginFetch: false })
      await settled()
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe('http')
      expect((await ctx.web.search({ query: 'example' })).sources[0].title).toBe('deepseek-official')
    } finally {
      await ctx.fiber.dispose()
    }
  })

  // The selection lives in the loader entry's config, and a later composition of
  // that entry can discard it. Nothing then fires an event, so the switcher's
  // last verdict keeps reading `applied` while the entry serves DSH's own
  // providers — the state this machine was found in, where every `web_fetch` hit
  // the built-in provider's resolve-and-pin check. Re-running the selection has
  // to be all it takes to put the write back.
  it('re-applies a selection whose entry config a later composition rewrote', async () => {
    const { ctx, switcher, settled } = await mountSwitcher()
    try {
      await switcher.select('codex')
      await settled()
      const entry = ctx.loader.resolve('web')
      // What a recomposition of the profile leaves behind: the shipped defaults.
      entry.options.config = { searchProvider: 'deepseek-official', fetchProvider: 'http' }
      await switcher.select('codex')
      await settled()
      expect(entry.options.config).toMatchObject({
        searchProvider: CODEX_SEARCH_PROVIDER_ID,
        fetchProvider: CODEX_FETCH_PROVIDER_ID,
      })
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
    } finally { await ctx.fiber.dispose() }
  })

  it('reports an already matching configuration as applied', async () => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      await switcher.select('dsh', { fetchProvider: 'dsh' })
      expect(switcher.status()).toMatchObject({ state: 'applied', configuredFetchProvider: 'http' })
    } finally { await ctx.fiber.dispose() }
  })

  it('lets explicit fetch mode override both search and proxy selection', async () => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      await switcher.select('codex', { pluginFetch: true, fetchProvider: 'dsh' })
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe('http')
      expect((await ctx.web.search({ query: 'example' })).sources[0].title).toBe(CODEX_SEARCH_PROVIDER_ID)
      await switcher.select('dsh', { pluginFetch: false, fetchProvider: 'plugin' })
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe(CODEX_FETCH_PROVIDER_ID)
      await switcher.select('dsh', { pluginFetch: false, fetchProvider: 'auto' })
      expect((await ctx.web.fetch({ url: 'https://example.com' })).body.content).toBe('http')
    } finally { await ctx.fiber.dispose() }
  })

  it('reports configuration without inventing defaults or exposing raw errors', async () => {
    const ctx = new Context()
    await ctx.use(Loader).await()
    ctx.loader.builtins.web = WebRuntime
    await ctx.loader.root.update([{ id: 'web', name: 'cordis:web', config: {} }])
    const switcher = new SearchProviderSwitcher(ctx.loader)
    try {
      await switcher.select('codex')
      expect(switcher.status()).toEqual({ state: 'applied', configuredSearchProvider: CODEX_SEARCH_PROVIDER_ID, configuredFetchProvider: CODEX_FETCH_PROVIDER_ID })
      await switcher.select('dsh')
      expect(switcher.status()).toEqual({ state: 'applied', configuredSearchProvider: null, configuredFetchProvider: null })
      expect(ctx.loader.resolve('web').options.config).toEqual({})
    } finally { await ctx.fiber.dispose() }
  })

  it('redacts configuration and exceptions when an update fails', async () => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      const entry = ctx.loader.resolve('web')
      entry.options.config = { fetchProvider: 'https://user:secret@example.com/private', secret: 'hidden' }
      vi.spyOn(entry, 'update').mockRejectedValue(new Error('credential-secret'))
      await expect(switcher.select('codex')).rejects.toThrow('credential-secret')
      expect(switcher.status()).toEqual({ state: 'failed', configuredSearchProvider: null, configuredFetchProvider: null })
    } finally { await ctx.fiber.dispose() }
  })

  it('reports a missing Web entry without exposing unrelated configuration', async () => {
    const switcher = new SearchProviderSwitcher({ entries: () => [] })
    await switcher.select('codex')
    expect(switcher.status()).toEqual({ state: 'missing', configuredSearchProvider: null, configuredFetchProvider: null })
  })

  it('unwraps Volatile config references without forcing redundant restarts', async () => {
    const { ctx, switcher } = await mountSwitcher()
    try {
      const entry = ctx.loader.resolve('web')
      await switcher.select('codex')
      const running = entry.fiber as unknown as { config?: Record<string, unknown> }
      running.config = {
        searchProvider: { get: () => CODEX_SEARCH_PROVIDER_ID },
        fetchProvider: { get: () => CODEX_FETCH_PROVIDER_ID },
      }
      const fiberUpdate = vi.spyOn(entry.fiber!, 'update')
      const entryUpdate = vi.spyOn(entry, 'update')
      await switcher.select('codex')
      expect(fiberUpdate).not.toHaveBeenCalled()
      expect(entryUpdate).not.toHaveBeenCalled()
      expect(switcher.status()).toEqual({
        state: 'applied',
        configuredSearchProvider: CODEX_SEARCH_PROVIDER_ID,
        configuredFetchProvider: CODEX_FETCH_PROVIDER_ID,
      })
    } finally { await ctx.fiber.dispose() }
  })
})
