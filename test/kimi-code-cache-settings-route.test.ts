import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { registerKimiCodeRoutes } from '../src/host/kimi-code/routes.ts'
import { FileCredentialStore, FileModelSettingsStore } from '../src/host/kimi-code/token-store.ts'
import type { KimiCodeCacheSettingsDto, KimiCodeCacheSettingsUpdateDto } from '../src/shared/kimi-code-contracts.ts'

function tmp(prefix: string): string {
  return path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
}

function fakeExchange(): { response: ServerResponse; captured: { status?: number; body?: any } } {
  const captured: { status?: number; body?: any } = {}
  const response = {
    writeHead(status: number) { captured.status = status; return response },
    end(raw?: string) { captured.body = raw === undefined ? undefined : JSON.parse(raw) },
  } as unknown as ServerResponse
  return { response, captured }
}

function fakeRequest(input: { url: string; method?: string; body?: unknown }): IncomingMessage {
  const listeners = new Map<string, Array<(value?: unknown) => void>>()
  const request = {
    url: input.url,
    method: input.method ?? 'GET',
    headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
    on(event: string, listener: (value?: unknown) => void) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return request
    },
    destroy() {},
  } as unknown as IncomingMessage
  if (input.method === 'POST') {
    queueMicrotask(() => {
      if (input.body !== undefined) listeners.get('data')?.forEach((listener) => listener(Buffer.from(JSON.stringify(input.body))))
      listeners.get('end')?.forEach((listener) => listener())
    })
  }
  return request
}

describe('Kimi Code cache settings route', () => {
  it('reports the cache switches and accepts only a valid partial update', async () => {
    let state: KimiCodeCacheSettingsDto = {
      cacheAffinity: true,
      kimiSpeedAffinity: true,
      cacheWaitWarmup: true,
      idleCacheWarmup: false,
      idleCacheWarmupMaxCount: 1,
      idleCacheWarmupMaxMinutes: 60,
      idleCacheWarmupMinTokens: 16384,
    }
    const writes: KimiCodeCacheSettingsUpdateDto[] = []
    const routes: Array<{ handler: (request: IncomingMessage, response: ServerResponse) => Promise<void> }> = []
    const ctx = {
      webServer: { register(route: typeof routes[number]) { routes.push(route); return () => undefined } },
    } as unknown as Context
    const store = new FileCredentialStore(tmp('kc-cred'), {
      load: async () => null,
      save: async () => undefined,
      clear: async () => undefined,
    })
    const modelSettings = new FileModelSettingsStore(tmp('kc-models'))
    registerKimiCodeRoutes(ctx, store, modelSettings, undefined, {
      fetchFn: (async () => Response.json({ data: [] })) as unknown as typeof fetch,
      cacheSettings: () => state,
      updateCacheSettings: async patch => { writes.push(patch); state = { ...state, ...patch } },
    })
    const handler = routes[0]!.handler

    const get = fakeExchange()
    await handler(fakeRequest({ url: '/kimi-code/api/status' }), get.response)
    expect(get.captured.status).toBe(200)
    expect(get.captured.body.value.cacheSettings).toEqual(state)

    const post = fakeExchange()
    await handler(fakeRequest({ url: '/kimi-code/api/settings', method: 'POST', body: {
      idleCacheWarmup: true, idleCacheWarmupMaxCount: 3, idleCacheWarmupMinTokens: 32768,
    } }), post.response)
    expect(post.captured.status).toBe(200)
    expect(writes).toEqual([{ idleCacheWarmup: true, idleCacheWarmupMaxCount: 3, idleCacheWarmupMinTokens: 32768 }])
    expect(post.captured.body.value.cacheSettings).toMatchObject({ idleCacheWarmup: true, idleCacheWarmupMaxCount: 3, idleCacheWarmupMinTokens: 32768 })

    const bad = fakeExchange()
    await handler(fakeRequest({ url: '/kimi-code/api/settings', method: 'POST', body: { idleCacheWarmupMaxCount: 0 } }), bad.response)
    expect(bad.captured.status).toBe(400)
    expect(writes).toHaveLength(1)
  })
})
