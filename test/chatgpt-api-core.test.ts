import { describe, expect, it } from 'vitest'
import type { CredentialStore } from '../src/host/token-store.ts'
import type { PoolData } from '../src/host/common/account-pool.ts'
import { NO_RESOLVED_IMAGES } from '../src/host/common/request-images.ts'
import {
  CHATGPT_API_DEFAULT_BASE_URL,
  normalizeChatGptApiBaseUrl,
} from '../src/shared/chatgpt-api-contracts.ts'
import {
  ChatGptApiAccountPool,
  chatGptApiAccountKey,
  type ChatGptApiPoolAccount,
} from '../src/host/chatgpt-api/account-pool.ts'
import {
  chatGptApiFallbackEntries,
  chatGptApiModelOptions,
  convergeChatGptApiSelection,
  parseLiveChatGptApiModelEntries,
  parsePersistedChatGptApiModelEntries,
  persistedChatGptApiModelRecord,
} from '../src/host/chatgpt-api/model-catalog.ts'
import { defaultChatGptApiSettings } from '../src/host/chatgpt-api/token-store.ts'
import { buildChatGptApiRequest, latestChatGptApiCompactionIndex } from '../src/host/chatgpt-api/mapper.ts'
import type { GenerateOptions, Message } from '../src/host/common/llm-compat.ts'

function memoryPool(): ChatGptApiAccountPool {
  let data: PoolData<ChatGptApiPoolAccount> = { version: 1, rotationStrategy: 'sequential', accounts: [] }
  const backend: CredentialStore<PoolData<ChatGptApiPoolAccount>> = {
    load: async () => structuredClone(data),
    save: async value => { data = structuredClone(value) },
    clear: async () => { data = { version: 1, rotationStrategy: 'sequential', accounts: [] } },
  }
  return new ChatGptApiAccountPool({ backend })
}

function options(extra: Partial<GenerateOptions> = {}): GenerateOptions {
  return {
    provider: 'chatgpt-api', model: 'gpt-6.2-sol',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    ...extra,
  }
}

describe('ChatGPT API contracts and catalog', () => {
  it('normalizes the default endpoint and strips a trailing /v1', () => {
    expect(normalizeChatGptApiBaseUrl('https://api.openai.com/v1/')).toEqual({ ok: true, value: CHATGPT_API_DEFAULT_BASE_URL })
    expect(normalizeChatGptApiBaseUrl('http://127.0.0.1:8080/proxy/v1')).toEqual({ ok: true, value: 'http://127.0.0.1:8080/proxy' })
    expect(normalizeChatGptApiBaseUrl('https://user:pass@example.com')).toEqual({ ok: false, reason: 'credentials' })
  })

  it('parses a live listing into known and unknown chat models only', () => {
    const entries = parseLiveChatGptApiModelEntries({ data: [
      { id: 'gpt-6.2-sol', object: 'model' },
      { id: 'gpt-6.3-astra', object: 'model' },
      { id: 'gpt-6.9-new', object: 'model' },
      { id: 'gpt-new-family', object: 'model' },
      { id: 'text-embedding-3-large', object: 'model' },
      { id: 'gpt-audio', object: 'model' },
      { id: 'gpt-6.2-sol', object: 'model' },
    ] })
    expect(entries).toMatchObject([
      { id: 'gpt-6.2-sol', name: '6.2 Sol', contextWindow: 500_000 },
      { id: 'gpt-6.3-astra', name: '6.3 Astra', contextWindow: 500_000 },
      { id: 'gpt-6.9-new', supportsServerCompaction: true, contextWindow: 272_000 },
      { id: 'gpt-new-family', supportsServerCompaction: true, contextWindow: 128_000 },
    ])
    const fallback = chatGptApiFallbackEntries()
    expect(fallback.find(entry => entry.id === 'gpt-6.3-astra')?.contextWindow).toBe(500_000)
    expect(fallback.find(entry => entry.id === 'gpt-6.2-sol')?.contextWindow).toBe(500_000)
    expect(fallback.find(entry => entry.id === 'gpt-5.6-sol')?.contextWindow).toBe(272_000)
    expect(fallback.find(entry => entry.id === 'gpt-5.4')?.contextWindow).toBe(272_000)
  })

  it('动态 GPT 目录区分默认窗口与用户覆盖，移除覆盖即恢复默认值', () => {
    const entries = parseLiveChatGptApiModelEntries({ data: [{ id: 'gpt-6.9-new' }] })
    if (!entries?.[0]) throw new Error('动态 GPT 模型未进入目录')
    const legacyEntry = { ...entries[0], contextWindow: 128_000 }
    const settings = { ...defaultChatGptApiSettings(), contextWindowOverrides: { [legacyEntry.id]: 872_000 } }
    expect(chatGptApiModelOptions([legacyEntry], settings, true)).toMatchObject([
      { id: legacyEntry.id, contextWindow: 872_000, defaultContextWindow: 272_000 },
    ])
    expect(chatGptApiModelOptions([legacyEntry], defaultChatGptApiSettings(), true)).toMatchObject([
      { id: legacyEntry.id, contextWindow: 272_000, defaultContextWindow: 272_000 },
    ])
  })

  it('round-trips the production snapshot codec', () => {
    const source = chatGptApiFallbackEntries().slice(0, 2)
    const parsed = parsePersistedChatGptApiModelEntries(source.map(persistedChatGptApiModelRecord))
    expect(parsed).toEqual(source)
  })

  it('does not filter the shipped fallback through a live-catalog whitelist', () => {
    const entries = chatGptApiFallbackEntries()
    const settings = { ...defaultChatGptApiSettings(), enabledModelIds: ['only-a-live-id'] }
    expect(convergeChatGptApiSelection(entries, settings, false)).toEqual(new Set(entries.map(entry => entry.id)))
    expect(convergeChatGptApiSelection(entries, settings, true)).toEqual(new Set())
    expect(chatGptApiModelOptions(entries, { ...settings, enabledModelIds: [] }, false).every(model => !model.enabled)).toBe(true)
  })
  it('keeps a whitelist that is expressed in the fallback vocabulary', () => {
    const entries = chatGptApiFallbackEntries()
    const fallbackId = entries[0]!.id
    const settings = { ...defaultChatGptApiSettings(), enabledModelIds: [fallbackId] }
    expect(convergeChatGptApiSelection(entries, settings, false)).toEqual(new Set([fallbackId]))
  })
})

describe('ChatGPT API account pool', () => {
  it('stores the endpoint with the key and rejects an exact duplicate', async () => {
    const pool = memoryPool()
    const first = await pool.saveAccount({ baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', alias: 'Primary' })
    expect(first.credentials.baseUrl).toBe('https://api.openai.com')
    expect(first.alias).toBe('Primary')
    expect(chatGptApiAccountKey(first.credentials)).toHaveLength(64)
    await expect(pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-test' })).rejects.toThrow(/already configured/)
    const data = await pool.read()
    expect(pool.summariesOf(data)[0]?.baseUrl).toBe('https://api.openai.com')
  })
})

describe('ChatGPT API request mapper', () => {
  const entry = chatGptApiFallbackEntries().find(candidate => candidate.id === 'gpt-6.2-sol')!
  const settings = {
    ...defaultChatGptApiSettings(),
    defaultReasoningEffort: 'medium' as const,
    verbosity: 'low' as const,
    fastMode: true,
  }

  it('maximizes native Responses fields without leaking a key', () => {
    const body = buildChatGptApiRequest(options({
      system: 'You are DSH.',
      maxTokens: 1234,
      tools: [{ name: 'read_file', description: 'read', parameters: { type: 'object', properties: {} } }],
      reasoningEffort: 'max' as GenerateOptions['reasoningEffort'],
    }), NO_RESOLVED_IMAGES, { entry, settings, promptCacheKey: 'cache-key' })
    expect(entry.reasoningEfforts).toContain('max')
    expect(entry.reasoningEfforts).not.toContain('none')
    expect(body).toMatchObject({
      model: 'gpt-6.2-sol', stream: true, store: false,
      max_output_tokens: 1234,
      service_tier: 'priority',
      include: ['reasoning.encrypted_content'],
      reasoning: { effort: 'max', summary: 'auto' },
      text: { verbosity: 'low' },
      parallel_tool_calls: true,
    })
    expect(body.instructions).toBeUndefined()
    expect(body.prompt_cache_key).toBeUndefined()
    const input = body.input as Array<Record<string, unknown>>
    expect(input[0]).toMatchObject({ type: 'message', role: 'developer' })
    expect(JSON.stringify(input[0])).toContain('You are DSH.')
    expect(body.context_management).toEqual([{ type: 'compaction', compact_threshold: Math.floor(entry.contextWindow * 0.8) }])
    expect(JSON.stringify(body)).not.toContain('Bearer ')
    expect((body.tools as Array<Record<string, unknown>>)[0]).toMatchObject({ type: 'function', name: 'read_file', strict: false })
  })

  it('maps cache lifetime to the control the model generation supports', () => {
    const newer = chatGptApiFallbackEntries().find(candidate => candidate.id === 'gpt-5.6-sol')!
    const older = chatGptApiFallbackEntries().find(candidate => candidate.id === 'gpt-5.4')!
    const newerBody = buildChatGptApiRequest(options({ model: 'gpt-5.6-sol' }), NO_RESOLVED_IMAGES, {
      entry: newer, settings: { ...defaultChatGptApiSettings(), cacheTtl: '12h' }, promptCacheKey: 'old-key',
    })
    expect(newerBody.prompt_cache_options).toEqual({ ttl: '12h' })
    expect(newerBody.prompt_cache_key).toBeUndefined()
    const olderBody = buildChatGptApiRequest(options({ model: 'gpt-5.4' }), NO_RESOLVED_IMAGES, {
      entry: older, settings: { ...defaultChatGptApiSettings(), cacheTtl: '24h' }, promptCacheKey: 'old-key',
    })
    expect(olderBody.prompt_cache_retention).toBe('24h')
    expect(olderBody.prompt_cache_options).toBeUndefined()
    expect(olderBody.prompt_cache_key).toBe('old-key')
  })

  it('replays an encrypted compaction item and drops earlier wire input', () => {
    const compaction = { type: 'compaction', id: 'cmp_1', encrypted_content: 'opaque' }
    const assistant: Message = {
      role: 'assistant',
      content: [{ type: 'text', text: 'earlier answer' }],
      source: {
        kind: 'model',
        replayState: {
          response: {
            provider: 'chatgpt-api',
            outputItems: [compaction, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'earlier answer' }] }],
          },
        },
      },
    }
    const messages: Message[] = [
      { role: 'user', content: [{ type: 'text', text: 'old question' }] },
      assistant,
      { role: 'user', content: [{ type: 'text', text: 'new question' }] },
    ]
    expect(latestChatGptApiCompactionIndex(messages)).toBe(1)
    const body = buildChatGptApiRequest(options({ messages }), NO_RESOLVED_IMAGES, { entry, settings })
    const input = body.input as Array<Record<string, unknown>>
    expect(input[0]).toEqual(compaction)
    expect(JSON.stringify(input)).not.toContain('old question')
    expect(JSON.stringify(input)).toContain('new question')
  })

  it('drops a replay minted by another line or another model', () => {
    // 回放项里放一个只有回放才会出现在 wire 上的标记：命中回放时上游收到它，
    // 未命中而退回普通投影时不会。
    const replaySource = (provider: string, model?: string): Message => ({
      role: 'assistant',
      content: [{ type: 'text', text: 'earlier answer' }],
      source: {
        kind: 'model',
        replayState: {
          response: {
            provider,
            ...(model === undefined ? {} : { model }),
            outputItems: [
              { type: 'reasoning', id: 'rs_1', encrypted_content: 'OPAQUE-CIPHER' },
              { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'earlier answer' }] },
            ],
          },
        },
      },
    })
    const build = (assistant: Message): string => JSON.stringify(
      buildChatGptApiRequest(options({ messages: [assistant] }), NO_RESOLVED_IMAGES, { entry, settings }).input,
    )
    // 同一段对话换线路继续时，别的线路留下的响应项不能原样发出去。
    expect(build(replaySource('codex-chatgpt'))).not.toContain('OPAQUE-CIPHER')
    // 同一条线路，但模型变了：服务端的加密推理绑在铸造它的模型上。
    expect(build(replaySource('chatgpt-api', 'gpt-5.4'))).not.toContain('OPAQUE-CIPHER')
    // 线路与模型都对上才回放；文本本身仍然送达，只是换成了普通投影。
    expect(build(replaySource('chatgpt-api', 'gpt-6.2-sol'))).toContain('OPAQUE-CIPHER')
  })

  it('does not put hidden assistant reasoning into visible output_text', () => {
    const assistant: Message = {
      role: 'assistant',
      content: [
        { type: 'reasoning', text: 'hidden chain of thought' },
        { type: 'text', text: 'the answer' },
      ],
    }
    const body = buildChatGptApiRequest(options({ messages: [assistant] }), NO_RESOLVED_IMAGES, { entry, settings })
    const wire = JSON.stringify(body.input)
    expect(wire).toContain('the answer')
    expect(wire).not.toContain('hidden chain of thought')
  })
})
