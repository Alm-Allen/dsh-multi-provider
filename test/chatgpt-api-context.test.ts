import { describe, expect, it, vi } from 'vitest'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { ChatGptApiAccountPool, type ChatGptApiPoolAccount } from '../src/host/chatgpt-api/account-pool.ts'
import { ChatGptApiAdapter } from '../src/host/chatgpt-api/adapter.ts'
import { ChatGptApiCatalogManager } from '../src/host/chatgpt-api/catalog-manager.ts'
import { ChatGptApiSettingsStore, defaultChatGptApiSettings } from '../src/host/chatgpt-api/token-store.ts'
import type { PoolData } from '../src/host/common/account-pool.ts'

describe('ChatGPT API 上下文覆盖', () => {
  it.each([
    { model: 'gpt-6.9-new', currentWindow: 872_000, currentThreshold: 697_600 },
    { model: 'gpt-6.3-astra', currentWindow: 300_000, currentThreshold: 240_000 },
  ])('$model 已准备的请求保留报告给 DSH 的窗口，直接调用读取最新设置', async ({ model, currentWindow, currentThreshold }) => {
    let poolData: PoolData<ChatGptApiPoolAccount> | null = null
    const pool = new ChatGptApiAccountPool({ backend: {
      load: async () => structuredClone(poolData),
      save: async next => { poolData = structuredClone(next) },
      clear: async () => { poolData = null },
    } })
    await pool.saveAccount({ baseUrl: 'https://api.example.com', apiKey: 'sk-test' })
    const options: GenerateOptions = {
      provider: 'chatgpt-api', model,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    }
    const settingsStore = new ChatGptApiSettingsStore()
    await settingsStore.write({ ...defaultChatGptApiSettings(), contextWindowOverrides: { [model]: 872_000 } })
    const catalog = new ChatGptApiCatalogManager(pool, settingsStore, {
      fetchFn: async () => Response.json({ data: [{ id: model, object: 'model' }] }),
    })
    await catalog.refresh(true)
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('data: {"type":"response.completed","response":{"output":[]}}\n\n'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn })
    const prepared = await adapter.prepareCall(options.provider, model)
    expect(prepared.model.context?.contextWindow).toBe(872_000)
    await settingsStore.write({ ...defaultChatGptApiSettings(), contextWindowOverrides: { [model]: currentWindow } })
    for await (const _chunk of prepared.stream(options)) { /* 读完整条流 */ }
    expect((await adapter.resolveModel(options.provider, model)).context?.contextWindow).toBe(currentWindow)
    for await (const _chunk of adapter.stream(options)) { /* 读完整条流 */ }
    await settingsStore.update({ compactionThresholdPercent: 75 })
    for await (const _chunk of adapter.stream(options)) { /* 读完整条流 */ }
    expect(fetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).context_management)).toEqual([
      [{ type: 'compaction', compact_threshold: 697_600 }],
      [{ type: 'compaction', compact_threshold: currentThreshold }],
      [{ type: 'compaction', compact_threshold: currentWindow * 0.75 }],
    ])
  })
})
