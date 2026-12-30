import { manualScenario } from './support/manual-compaction.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { catalogSnapshotName, catalogSnapshotPath, flushCatalogSnapshots } from '../src/host/common/catalog-snapshot.ts'
import { relayOneCredentialFingerprint } from '../src/host/relayone/token-store.ts'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import type { StreamChunk } from '../src/host/common/llm-compat.ts'
import { RelayOneAdapter } from '../src/host/relayone/adapter.ts'
import { RelayOneCatalogManager } from '../src/host/relayone/catalog-manager.ts'
import {
  defaultRelayOneSettings,
  type RelayOneCredentials,
  type RelayOneSettings,
} from '../src/host/relayone/token-store.ts'
import type { RelayOneCredentialStore, RelayOneSettingsStore } from '../src/host/relayone/token-store.ts'
import {
  RELAYONE_CHAT_URL,
  RELAYONE_MESSAGES_URL,
  RELAYONE_RESPONSES_URL,
} from '../src/host/relayone/types.ts'
import { RELAYONE_PROVIDER_ID } from '../src/shared/relayone-contracts.ts'
import { resetRelayOneRemoteCompaction, shouldCompactRelayOneTokens } from '../src/host/relayone/remote-compaction.ts'
import { createResponsesAnchorScenario } from './support/responses-context-anchor.ts'

const models = {
  object: 'list', data: [
    { id: 'gpt-6-astra', supported_endpoint_types: ['openai'] },
    { id: 'claude-opus-5-5', supported_endpoint_types: ['openai', 'anthropic'] },
    { id: 'deepseek-v4.1-flash-1017', supported_endpoint_types: ['openai'] },
    { id: 'seedream-5.0', supported_endpoint_types: ['openai', 'image-generation'] },
  ],
}
const pricing = {
  data: [
    { model_name: 'gpt-6-astra', vendor_id: -1012, enable_groups: ['openai'], supported_endpoint_types: ['openai'] },
    { model_name: 'claude-opus-5-5', vendor_id: -1002, enable_groups: ['claude'], supported_endpoint_types: ['openai', 'anthropic'] },
    { model_name: 'deepseek-v4.1-flash-1017', vendor_id: -1005, enable_groups: ['domestic'], supported_endpoint_types: ['openai'] },
    { model_name: 'seedream-5.0', vendor_id: -1012, enable_groups: ['images'], supported_endpoint_types: ['openai', 'image-generation'] },
  ],
  vendors: [{ id: -1012, name: 'OpenAI' }, { id: -1002, name: 'Anthropic' }, { id: -1005, name: 'DeepSeek' }],
}
function options(model: string, tools = false): GenerateOptions {
  return {
    provider: RELAYONE_PROVIDER_ID, model,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    ...(tools ? { tools: [{ name: 'lookup', description: 'lookup', parameters: { type: 'object' } }] } : {}),
  } as GenerateOptions
}
async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const result: StreamChunk[] = []
  for await (const chunk of stream) result.push(chunk)
  return result
}
function compactionResponse(compact: boolean, encrypted = 'opaque-checkpoint'): Response {
  const item = compact
    ? { type: 'compaction', id: 'cp', encrypted_content: encrypted }
    : { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] }
  const event = { type: 'response.completed', response: { output: [item], usage: { input_tokens: 10, output_tokens: 1 } } }
  return new Response('data: ' + JSON.stringify(event) + '\n\n')
}

async function compactionFixture(handle: (compact: boolean, signal: AbortSignal) => Promise<Response>) {
  const model = 'gpt-6-astra'
  const settings = { ...defaultRelayOneSettings(), contextWindowOverrides: { [model]: 1_000 } }
  const stores = fakeStores('sk-test', settings)
  const requests: string[] = []
  const fetchFn = catalogFetch(async (_url, init) => {
    const compact = new Headers(init?.headers).has('x-codex-beta-features')
    requests.push(compact ? 'compact' : 'main')
    return handle(compact, init!.signal!)
  })
  const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
  await catalog.refresh(true)
  const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
  const turn: GenerateOptions = {
    ...options(model), sessionId: 'relay-compact' as GenerateOptions['sessionId'],
    messages: [{ role: 'user', content: [{ type: 'text', text: 'old-'.repeat(1_000) }] }],
  }
  const run = (patch: Partial<GenerateOptions> = {}) => collect(adapter.stream({ ...turn, ...patch }))
  return { run, requests, turn, settings, stores, catalog }
}

function fakeStores(key = 'sk-test', initialSettings = defaultRelayOneSettings()) {
  let credentials: RelayOneCredentials | null = { apiKey: key, authenticatedAt: 1 }
  let settings: RelayOneSettings = initialSettings
  const store = {
    read: async () => credentials,
    write: async (next: RelayOneCredentials) => { credentials = next },
    delete: async () => { credentials = null },
    path: () => 'memory',
  } as unknown as RelayOneCredentialStore
  const settingsStore = {
    read: async () => settings,
    updateSettings: async (patch: Partial<RelayOneSettings>) => { settings = { ...settings, ...patch }; return settings },
  } as unknown as RelayOneSettingsStore
  return {
    store, settingsStore,
    setKey(value: string) { credentials = { apiKey: value, authenticatedAt: Date.now() } },
    setSettings(value: RelayOneSettings) { settings = value },
  }
}
function catalogFetch(fetchGeneration?: (url: string, init?: RequestInit) => Promise<Response>, listing: unknown = models) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url.endsWith('/v1/models')) return new Response(JSON.stringify(listing), { status: 200 })
    if (url.endsWith('/api/pricing')) return new Response(JSON.stringify(pricing), { status: 200 })
    if (fetchGeneration !== undefined) return fetchGeneration(url, init)
    throw new Error('unexpected fetch ' + url)
  }) as unknown as typeof fetch
}
function chatResponse(text = 'ok', finishReason = 'stop'): Response {
  const frames = [
    { choices: [{ delta: { content: text }, finish_reason: null }] },
    { choices: [{ delta: {}, finish_reason: finishReason }], usage: { prompt_tokens: 2, completion_tokens: 1 } },
  ]
  return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join('') + 'data: [DONE]\n\n', { status: 200 })
}
function responsesToolStream(): Response {
  const frames = [
    { type: 'response.output_item.added', item_id: 'item_a', item: { type: 'function_call', call_id: 'call_a', name: 'lookup', arguments: '' } },
    { type: 'response.function_call_arguments.delta', item_id: 'item_a', call_id: 'call_a', name: 'lookup', delta: '{"x":' },
    { type: 'response.function_call_arguments.done', item_id: 'item_a', call_id: 'call_a', name: 'lookup', arguments: '{"x":1}' },
    { type: 'response.completed', response: { output: [{ type: 'function_call', call_id: 'call_a', name: 'lookup', arguments: '{"x":1}' }], usage: { input_tokens: 2, output_tokens: 3 } } },
  ]
  return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''), { status: 200 })
}

/** 从 finish chunk 里取这次新压出来的 checkpoint item，测试只关心这一层 */
function nativeCheckpointOf(chunk: StreamChunk | undefined): Record<string, unknown> | undefined {
  if (chunk?.type !== 'finish') return undefined
  const replayState = chunk.replayState as {
    response?: { nativeCompaction?: { item?: Record<string, unknown> } }
  } | undefined
  return replayState?.response?.nativeCompaction?.item
}

let testHome = ''
beforeEach(async () => {
  testHome = await fs.mkdtemp(path.join(os.tmpdir(), 'relayone-adapter-'))
  vi.stubEnv('DSH_HOME', testHome)
})
afterEach(async () => {
  resetRelayOneRemoteCompaction()
  await flushCatalogSnapshots()
  vi.unstubAllEnvs()
  const directory = path.join(testHome, 'storages')
  const files = await fs.readdir(directory).catch(() => [] as string[])
  for (const file of files) if (file.startsWith('relayone-')) await fs.unlink(path.join(directory, file))
  await fs.rmdir(directory).catch(() => undefined)
  await fs.rmdir(testHome).catch(() => undefined)
})

describe('RelayOne adapter protocol integration', () => {
  it('lists only enabled key-visible chat models and hides generation-only media', async () => {
    const stores = fakeStores()
    const fetchFn = catalogFetch()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const listed = await adapter.listModels()
    expect(listed.map(model => model.id)).toEqual(['gpt-6-astra', 'claude-opus-5-5', 'deepseek-v4.1-flash-1017'])
    expect(listed.map(model => model.name)).toEqual(['GPT-6-Astra', 'Claude-Opus-5-5', 'DeepSeek-V4.1-Flash-1017'])
    stores.setSettings({ ...defaultRelayOneSettings(), enabledModelIds: [] })
    expect(await adapter.listModels()).toEqual([])
    const resolved = await adapter.resolveModel(RELAYONE_PROVIDER_ID, 'gpt-6-astra')
    expect(resolved.id).toBe('gpt-6-astra')
    expect(resolved.reasoning?.efforts.map(item => item.id)).toEqual(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(resolved.reasoning?.efforts.map(item => item.name)).toEqual(['None', 'Minimal', 'Low', 'Medium', 'High', 'Xhigh', 'Max'])
    expect(resolved.context).toEqual({ contextWindow: 272000 })
  })
  it.each([false, true])('streams and replays one progress sentence alongside a tool call (native message: %s)', async nativeMessage => {
    const update = 'The two checks passed; the contract is consistent.'
    const content = [{ type: 'output_text', text: update }]
    const progress = { type: 'message', role: 'assistant', phase: 'commentary', content }
    const call = { type: 'function_call', id: 'item_a', call_id: 'call_a', name: 'lookup', arguments: '{}' }
    const frames = [
      { type: 'response.output_text.delta', delta: update },
      { type: 'response.output_item.added', item: call },
      { type: 'response.completed', response: { output: nativeMessage ? [progress, call] : [call] } },
    ]
    const bodies: Array<Record<string, unknown>> = []
    const fetchFn = catalogFetch(async (url, init) => {
      expect(url).toBe(RELAYONE_RESPONSES_URL)
      bodies.push(JSON.parse(String(init?.body)))
      const events = bodies.length === 1 ? frames : [{ type: 'response.completed', response: { output: [] } }]
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = options('gpt-6-astra', true)
    const chunks = await collect(adapter.stream(turn))
    expect(chunks.filter(chunk => chunk.type === 'text-delta')).toEqual([{ type: 'text-delta', index: 0, text: update }])
    const finish = chunks.find(chunk => chunk.type === 'finish')
    expect(finish?.reason.kind).toBe('tool-calls')
    const assistant = { role: 'assistant', source: { kind: 'model', replayState: finish?.replayState },
      content: chunks.flatMap(chunk => chunk.type === 'block-end' ? [chunk.block] : []),
    }
    const result = { role: 'user', content: [{ type: 'tool-result', toolCallId: 'call_a', content: [{ type: 'text', text: 'ok' }] }] }
    await collect(adapter.stream({ ...turn, messages: [...turn.messages, assistant, result] } as GenerateOptions))
    expect(bodies[1]?.input).toEqual([
      { role: 'user', content: [{ type: 'input_text', text: 'hello' }] },
      nativeMessage ? progress : { role: 'assistant', content },
      call,
      { type: 'function_call_output', call_id: 'call_a', output: 'ok' },
    ])
  })
  it('uses standard Responses and parses a complete function call', async () => {
    const generation = vi.fn(async (url: string, _init?: RequestInit) => {
      expect(url).toBe(RELAYONE_RESPONSES_URL)
      return responsesToolStream()
    })
    const fetchFn = catalogFetch(generation)
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const chunks = await collect(adapter.stream(options('gpt-6-astra', true)))
    const calls = chunks.flatMap(chunk => chunk.type === 'block-end' && chunk.block.type === 'tool-call' ? [chunk.block] : [])
    expect(calls).toEqual([{ type: 'tool-call', id: 'call_a', name: 'lookup', arguments: '{"x":1}' }])
    expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'tool-calls' } })
    const init = generation.mock.calls[0]?.[1]
    const request = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>
    expect(request).not.toHaveProperty('originator')
  })
  it('routes related GPT requests by an opaque durable session key, and reports only metered cache reads', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetchFn = catalogFetch(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      const usage = { input_tokens: 1200, input_tokens_details: { cached_tokens: 1024 }, output_tokens: 3 }
      return new Response('data: ' + JSON.stringify({ type: 'response.completed', response: { output: [], usage } }) + '\n\n')
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = () => new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const normal = { ...options('gpt-6-astra', true), sessionId: 'private-test-session' } as GenerateOptions
    const chunks = await collect(adapter().stream(normal))
    expect(chunks).toContainEqual({ type: 'usage', usage: { cacheReadTokens: 1024, inputTokens: 176, outputTokens: 3 } })
    // Changed history, a fresh adapter, and a retry must not change the conversation identity.
    const turn2 = { ...normal, system: 'a different prefix after compaction' }
    await collect(adapter().stream(turn2))
    await collect(adapter().stream(turn2))
    await collect(adapter().stream({ ...normal, sessionId: 'another-session' } as GenerateOptions))
    await collect(adapter().stream(options('gpt-6-astra')))
    await collect(adapter().stream({ ...normal, purpose: 'title' } as unknown as GenerateOptions))
    stores.setKey('another-opaque-fixture')
    await catalog.refresh(true)
    await collect(adapter().stream(normal))
    const keys = bodies.map(body => body.prompt_cache_key)
    expect(keys[0]).toEqual(expect.stringMatching(/^dsh-[a-f0-9]{32}$/))
    expect(keys.slice(1, 3)).toEqual([keys[0], keys[0]])
    expect(keys[3]).toEqual(expect.any(String))
    expect(keys[3]).not.toEqual(keys[0])
    expect(keys.slice(4, 6)).toEqual([undefined, undefined])
    expect(keys[6]).toEqual(expect.any(String))
    expect(keys[6]).not.toEqual(keys[0])
    const disabled = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn, promptCache: { mode: 'none' } })
    await collect(disabled.stream(normal))
    expect(bodies.at(-1)).not.toHaveProperty('prompt_cache_key')
  })
  it('sends Opus 5.5 effort through Messages without a legacy budget or fallback', async () => {
    const generation = vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      if (url !== RELAYONE_MESSAGES_URL || body.thinking?.type !== 'adaptive'
        || 'budget_tokens' in body.thinking || body.output_config?.effort !== 'max' || 'temperature' in body) {
        return new Response(JSON.stringify({ error: {
          message: 'claude-opus-5-5 requires adaptive thinking; omit thinking or use thinking.type=adaptive and output_config.effort',
        } }), { status: 400 })
      }
      return new Response('data: {"type":"message_stop"}\n\n')
    })
    const stores = fakeStores()
    const fetchFn = catalogFetch(generation)
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const model = 'claude-opus-5-5'
    const resolved = await adapter.resolveModel(RELAYONE_PROVIDER_ID, model)
    expect(resolved.reasoning?.efforts.map(item => item.id)).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    const chunks = await collect(adapter.stream({ ...options(model), temperature: 0.3, reasoningEffort: 'max' } as GenerateOptions))
    expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
    expect(generation).toHaveBeenCalledTimes(1)
  })
  it('uses native Anthropic headers and Chat for DeepSeek', async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = []
    const fetchFn = catalogFetch(async (url, init) => {
      seen.push({ url, init })
      if (url === RELAYONE_MESSAGES_URL) {
        expect(new Headers(init?.headers).get('anthropic-version')).toBe('2023-06-01')
        const frames = [
          { type: 'message_start', message: { usage: { input_tokens: 2 } } },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'claude' } },
          { type: 'content_block_stop', index: 0 },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
          { type: 'message_stop' },
        ]
        return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''), { status: 200 })
      }
      expect(url).toBe(RELAYONE_CHAT_URL)
      return chatResponse('deepseek')
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    await expect(adapter.resolveModel(RELAYONE_PROVIDER_ID, 'deepseek-v4.1-flash-1017'))
      .resolves.toMatchObject({ defaultMaxTokens: 393_216 })
    const forSession = (model: string) => ({ ...options(model), sessionId: 'test-conversation' } as GenerateOptions)
    const claude = await collect(adapter.stream(forSession('claude-opus-5-5')))
    const deepseek = await collect(adapter.stream(forSession('deepseek-v4.1-flash-1017')))
    const claudeBody = JSON.parse(String(seen[0]?.init?.body))
    const chatBody = JSON.parse(String(seen[1]?.init?.body))
    expect(claudeBody.metadata?.user_id).toEqual(expect.any(String))
    expect(claudeBody).not.toHaveProperty('prompt_cache_key')
    expect(chatBody).not.toHaveProperty('prompt_cache_key')
    expect(chatBody).not.toHaveProperty('metadata')
    expect(chatBody.max_completion_tokens).toBe(393_216)
    expect(chatBody).not.toHaveProperty('max_tokens')
    expect(JSON.stringify(claude)).toContain('claude')
    expect(JSON.stringify(deepseek)).toContain('deepseek')
    expect(seen.map(item => item.url)).toEqual([RELAYONE_MESSAGES_URL, RELAYONE_CHAT_URL])
  })
  it('keeps every streaming model protocol uncompressed', async () => {
    const seen: Array<{ url: string; headers: Headers }> = []
    const fetchFn = catalogFetch(async (url, init) => {
      seen.push({ url, headers: new Headers(init?.headers) })
      if (url === RELAYONE_RESPONSES_URL) {
        return new Response('data: ' + JSON.stringify({ type: 'response.completed', response: { output: [] } }) + '\n\n')
      }
      if (url === RELAYONE_MESSAGES_URL) return new Response('data: {"type":"message_stop"}\n\n')
      if (url === RELAYONE_CHAT_URL) return chatResponse()
      throw new Error('unexpected fetch ' + url)
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })

    for (const model of ['gpt-6-astra', 'claude-opus-5-5', 'deepseek-v4.1-flash-1017']) {
      await collect(adapter.stream(options(model)))
    }

    expect(seen.map(item => item.url)).toEqual([RELAYONE_RESPONSES_URL, RELAYONE_MESSAGES_URL, RELAYONE_CHAT_URL])
    expect(seen.map(item => item.headers.get('accept-encoding'))).toEqual(['identity', 'identity', 'identity'])
    expect(seen.every(item => item.headers.get('accept') === 'text/event-stream')).toBe(true)
  })

  it('preserves an explicit small output cap and reports length without auto-continuing', async () => {
    const bodies: Record<string, unknown>[] = []
    let generationCalls = 0
    const fetchFn = catalogFetch(async (_url, init) => {
      generationCalls += 1
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return chatResponse('partial', 'length')
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const chunks = await collect(adapter.stream({ ...options('deepseek-v4.1-flash-1017'), maxTokens: 4096 }))
    expect(bodies[0]?.max_completion_tokens).toBe(4096)
    expect(generationCalls).toBe(1)
    expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'max-tokens' } })
  })

  it('resolves decorated catalog ids and sends adaptive Messages with the original wire id', async () => {
    const decoratedModels = {
      object: 'list',
      data: [
        { id: 'claude-opus-5-5[1m] (0.1x)', supported_endpoint_types: ['openai', 'anthropic'] },
        { id: 'claude-opus-5-5 (1.2x)', supported_endpoint_types: ['openai', 'anthropic'] },
        { id: 'deepseek-v4.1-flash (0.35x)', supported_endpoint_types: ['openai'] },
      ],
    }
    const seen: Array<{ url: string; body: Record<string, unknown> }> = []
    const generation = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> })
      return url === RELAYONE_CHAT_URL ? chatResponse() : new Response('data: {"type":"message_stop"}\n\n')
    })
    const stores = fakeStores()
    const fetchFn = catalogFetch(generation, decoratedModels)
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const claudeIds = ['claude-opus-5-5[1m] (0.1x)', 'claude-opus-5-5 (1.2x)']
    for (const model of claudeIds) {
      await expect(adapter.resolveModel(RELAYONE_PROVIDER_ID, model))
        .resolves.toMatchObject({ id: model, context: { contextWindow: 1_000_000 } })
      await collect(adapter.stream({ ...options(model), reasoningEffort: 'high' } as GenerateOptions))
    }
    await expect(adapter.resolveModel(RELAYONE_PROVIDER_ID, 'deepseek-v4.1-flash (0.35x)'))
      .resolves.toMatchObject({
        id: 'deepseek-v4.1-flash (0.35x)',
        context: { contextWindow: 1_000_000 },
        defaultMaxTokens: 393_216,
      })
    await collect(adapter.stream({ ...options('deepseek-v4.1-flash (0.35x)'), reasoningEffort: 'high' } as GenerateOptions))

    // 请求体里必须是原始 wire id，网关按带装饰的 id 路由与计费
    expect(seen).toHaveLength(3)
    for (const [index, model] of claudeIds.entries()) {
      expect(seen[index]!.url).toBe(RELAYONE_MESSAGES_URL)
      expect(seen[index]!.body).toMatchObject({
        model,
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'high' },
      })
      expect(seen[index]!.body.thinking).not.toHaveProperty('budget_tokens')
    }
    expect(seen[2]!.url).toBe(RELAYONE_CHAT_URL)
    expect(seen[2]!.body).toMatchObject({ model: 'deepseek-v4.1-flash (0.35x)', reasoning_effort: 'high' })
  })

  it('retries an unknown Claude id once on an explicit adaptive-thinking 400 and remembers success by key and model', async () => {
    const model = 'claude-opus-6-preview'
    const bodies: Array<Record<string, unknown>> = []
    const generation = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(body)
      const thinking = body.thinking as Record<string, unknown> | undefined
      const outputConfig = body.output_config as Record<string, unknown> | undefined
      if (thinking?.type !== 'adaptive' || 'budget_tokens' in thinking || outputConfig?.effort !== 'high') {
        return Response.json({ error: { message: model + ' requires adaptive thinking' } }, { status: 400 })
      }
      return new Response('data: {"type":"message_stop"}\n\n')
    })
    const stores = fakeStores()
    const fetchFn = catalogFetch(generation, { object: 'list', data: [{ id: model, supported_endpoint_types: ['anthropic'] }] })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = { ...options(model), reasoningEffort: 'high' } as GenerateOptions

    await collect(adapter.stream(turn))
    expect(generation).toHaveBeenCalledTimes(2)
    expect(bodies[0]!).toMatchObject({ model, thinking: { type: 'enabled', budget_tokens: 16_384 } })
    expect(bodies[1]!).toMatchObject({
      model,
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: 'high' },
    })
    expect(bodies[1]!.thinking).not.toHaveProperty('budget_tokens')

    await collect(adapter.stream(turn))
    expect(generation).toHaveBeenCalledTimes(3)
    expect(bodies[2]!.thinking).toEqual({ type: 'adaptive', display: 'summarized' })

    // 换 key 就是换上游契约，学到的形状不能跟着走
    stores.setKey('sk-other')
    await catalog.refresh(true)
    await collect(adapter.stream(turn))
    expect(generation).toHaveBeenCalledTimes(5)
    expect(bodies[3]!.thinking).toEqual({ type: 'enabled', budget_tokens: 16_384 })
    expect(bodies[4]!.thinking).toEqual({ type: 'adaptive', display: 'summarized' })
  })

  it('does not remember a failed adaptive retry or retry any other Anthropic 400', async () => {
    const model = 'claude-opus-6-preview'
    const bodies: Array<Record<string, unknown>> = []
    const generation = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(body)
      const thinking = body.thinking as Record<string, unknown> | undefined
      if (thinking?.type === 'adaptive') {
        return Response.json({ error: { message: 'invalid adaptive request' } }, { status: 400 })
      }
      return Response.json({ error: { message: model + ' requires adaptive thinking' } }, { status: 400 })
    })
    const stores = fakeStores()
    const fetchFn = catalogFetch(generation, { object: 'list', data: [{ id: model, supported_endpoint_types: ['anthropic'] }] })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = { ...options(model), reasoningEffort: 'high' } as GenerateOptions

    await expect(collect(adapter.stream(turn))).rejects.toThrow(/invalid adaptive request/)
    expect(generation).toHaveBeenCalledTimes(2)
    await expect(collect(adapter.stream(turn))).rejects.toThrow(/invalid adaptive request/)
    expect(generation).toHaveBeenCalledTimes(4)
    expect(bodies[2]!.thinking).toEqual({ type: 'enabled', budget_tokens: 16_384 })
  })

  it('does not apply adaptive retry to the same 400 text outside Anthropic Messages', async () => {
    const model = 'o3 (0.1x)'
    const generation = vi.fn(async () => Response.json(
      { error: { message: model + ' requires adaptive thinking' } },
      { status: 400 },
    ))
    const stores = fakeStores()
    const fetchFn = catalogFetch(generation, { object: 'list', data: [{ id: model, supported_endpoint_types: ['openai'] }] })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })

    await expect(collect(adapter.stream(options(model)))).rejects.toThrow(/requires adaptive thinking/)
    expect(generation).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['gpt-6.2-sol', 272_000],
    ['gpt-6.3-astra', 272_000],
    ['gpt-6.3-astra[1m] (0.1x)', 1_000_000],
  ] as const)('按 %s 向宿主公布的目录默认窗口', async (model, window) => {
    const stores = fakeStores()
    const fetchFn = catalogFetch(undefined, { data: [{ id: model }] })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    expect(catalog.snapshot().entries[0]?.contextWindow).toBe(window)
    expect((await adapter.resolveModel(RELAYONE_PROVIDER_ID, model)).context?.contextWindow).toBe(window)
  })

  it.each([1_000, 128_000, 272_000, 500_000, 1_000_000])('有效上下文窗口为 %i 时都以 80%% 为压缩阈值', contextWindow => {
    const threshold = Math.floor(contextWindow * 0.8)
    expect(shouldCompactRelayOneTokens(threshold - 1, contextWindow, 'threshold', 'gpt-6.3-astra')).toBe(false)
    expect(shouldCompactRelayOneTokens(threshold, contextWindow, 'threshold', 'gpt-6.3-astra')).toBe(true)
    expect(shouldCompactRelayOneTokens(threshold, contextWindow, 'threshold', 'openai/gpt-6.3-astra[1m]')).toBe(true)
    expect(shouldCompactRelayOneTokens(threshold, contextWindow, 'threshold', 'other/claude-opus-5')).toBe(false)
  })

  it('并发的相同输入只压缩一次，主请求各自生成', async () => {
    const { run, requests } = await compactionFixture(async compact => {
      await new Promise<void>(resolve => setImmediate(resolve))
      return compactionResponse(compact)
    })
    const replies = await Promise.all([run(), run()])
    expect(requests).toEqual(['compact', 'main', 'main'])
    for (const reply of replies) {
      expect(nativeCheckpointOf(reply.find(chunk => chunk.type === 'finish'))?.id).toBe('cp')
    }
  })

  it('主请求暂时失败时复用压缩结果，不能跨输入、会话、网关或凭据复用', async () => {
    let fail = true
    const { run, requests, turn, settings, stores, catalog } = await compactionFixture(async compact => {
      if (!compact && fail) {
        fail = false
        return new Response('unavailable', { status: 503 })
      }
      return compactionResponse(compact)
    })
    await expect(run()).rejects.toMatchObject({ code: 'SERVER_ERROR' })
    const retried = await run()
    expect(nativeCheckpointOf(retried.find(chunk => chunk.type === 'finish'))?.id).toBe('cp')
    expect(requests).toEqual(['compact', 'main', 'main'])
    requests.length = 0
    await run({ messages: [...turn.messages, ...options(turn.model).messages] })
    await run({ sessionId: 'other' as GenerateOptions['sessionId'] })
    stores.setSettings({ ...settings, endpoint: 'mossbridge' })
    await run()
    stores.setKey('sk-other')
    await catalog.refresh(true)
    await run()
    expect(requests).toEqual(Array(4).fill(['compact', 'main']).flat())
  })

  it('压缩临时失败后短暂冷却，放行主请求和其他会话，过期后可恢复', async () => {
    const { run, requests, turn } = await compactionFixture(async compact => compact
      ? new Response('unavailable', { status: 503 }) : compactionResponse(false))
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await run()
      await run({ messages: [...turn.messages, ...options(turn.model).messages] })
      expect(requests).toEqual(['compact', 'main', 'main'])
      await run({ sessionId: 'other' as GenerateOptions['sessionId'] })
      vi.advanceTimersByTime(60_001)
      await run()
      expect(requests.slice(3)).toEqual(['compact', 'main', 'compact', 'main'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('压缩旁路收到普通 400 时每次隔 10 秒重试，最多 2 次，仍失败后不再走云端压缩', async () => {
    const { run, requests, turn } = await compactionFixture(async compact => {
      if (!compact) return compactionResponse(false)
      // 模拟压缩请求本身耗时 120 秒；这 120 秒不能算进返回失败后的 10 秒冷却
      vi.setSystemTime(Date.now() + 120_000)
      return new Response('invalid request', { status: 400 })
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await run()
      const again = () => run({ messages: [...turn.messages, ...options(turn.model).messages] })
      await again()
      expect(requests).toEqual(['compact', 'main', 'main'])
      vi.advanceTimersByTime(10_001)
      await again()
      expect(requests.slice(3)).toEqual(['compact', 'main'])
      vi.advanceTimersByTime(10_001)
      await again()
      expect(requests.slice(5)).toEqual(['compact', 'main'])
      vi.advanceTimersByTime(60_001)
      await again()
      expect(requests.slice(7)).toEqual(['main'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('压缩旁路收到明确不支持 remote compaction 的 400 时，本次运行不再重试该端点模型', async () => {
    const { run, requests, turn } = await compactionFixture(async compact => compact
      ? Response.json({ error: { message: 'Unsupported compaction' } }, { status: 400 })
      : compactionResponse(false))
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await run()
      await run({ messages: [...turn.messages, ...options(turn.model).messages] })
      vi.advanceTimersByTime(60_001)
      await run()
      expect(requests).toEqual(['compact', 'main', 'main', 'main'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('一方取消不影响仍在等待相同压缩的请求', async () => {
    const caller = new AbortController()
    const { run, requests } = await compactionFixture(async (compact, signal) => {
      if (compact) {
        await new Promise<void>(resolve => setImmediate(resolve))
        caller.abort()
        await new Promise<void>(resolve => setImmediate(resolve))
        signal.throwIfAborted()
      }
      return compactionResponse(compact)
    })
    const [, remaining] = await Promise.all([
      expect(run({ signal: caller.signal })).rejects.toMatchObject({ code: 'ABORTED' }),
      run(),
    ])
    expect(requests).toEqual(['compact', 'main'])
    expect(nativeCheckpointOf(remaining.find(chunk => chunk.type === 'finish'))?.id).toBe('cp')
  })

  it('runs native compaction with the v2 header and replays the scoped checkpoint', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const headers: Headers[] = []
    const compaction = { type: 'compaction', id: 'cp-relay-1', encrypted_content: 'opaque-checkpoint' }
    const fetchFn = catalogFetch(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      headers.push(new Headers(init?.headers))
      const events = bodies.length === 1
        ? [
            { type: 'response.output_item.done', item: compaction },
            { type: 'response.completed', response: { output: [] } },
          ]
        : [
            { type: 'response.output_text.delta', delta: 'ok' },
            { type: 'response.completed', response: { output: [] } },
          ]
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
    })
    const stores = fakeStores('sk-test', {
      ...defaultRelayOneSettings(),
      contextWindowOverrides: { 'gpt-6-astra': 128 },
    })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = {
      ...options('gpt-6-astra'),
      sessionId: 'relay-native-session',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'old-'.repeat(400) }] }],
    } as unknown as GenerateOptions
    const chunks = await collect(adapter.stream(turn))
    expect(chunks.filter(chunk => chunk.type === 'text-delta')).toEqual([{ type: 'text-delta', index: 0, text: 'ok' }])
    expect(bodies).toHaveLength(2)
    expect((bodies[0]!.input as unknown[]).at(-1)).toEqual({ type: 'compaction_trigger' })
    expect(headers[0]!.get('x-codex-beta-features')).toBe('remote_compaction_v2')
    expect(headers[1]!.get('x-codex-beta-features')).toBeNull()
    expect(bodies[1]!.input).toContainEqual(compaction)
    expect(bodies[1]!.input).not.toContainEqual({ type: 'compaction_trigger' })
    const finish = chunks.find(chunk => chunk.type === 'finish')
    expect(finish?.replayState).toMatchObject({
      response: {
        nativeCompaction: {
          model: 'gpt-6-astra',
          scope: relayOneCredentialFingerprint({ apiKey: 'sk-test', authenticatedAt: 1 }),
          item: compaction,
        },
      },
    })
    const assistant = {
      role: 'assistant',
      content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'model', replayState: finish?.replayState },
    }
    stores.setSettings({ ...defaultRelayOneSettings(), contextWindowOverrides: { 'gpt-6-astra': 1_000_000 } })
    const second = await collect(adapter.stream({
      ...turn,
      messages: [...turn.messages, assistant, { role: 'user', content: [{ type: 'text', text: 'next' }] }],
    } as GenerateOptions))
    expect(bodies).toHaveLength(3)
    expect(bodies[2]!.input).toEqual([
      compaction,
      { role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] },
      { role: 'user', content: [{ type: 'input_text', text: 'next' }] },
    ])
    const secondFinish = second.find(chunk => chunk.type === 'finish')
    // 复用的 checkpoint 不该再被当成这一次新压出来的结果写回回复
    expect(secondFinish?.replayState).not.toHaveProperty('response.nativeCompaction')
    const secondAssistant = {
      role: 'assistant',
      content: [{ type: 'text', text: 'ok' }],
      // 旧适配器会在之后每个回复里重复同一份原始元数据
      source: { kind: 'model', replayState: finish?.replayState },
    }
    await collect(adapter.stream({
      ...turn,
      messages: [...turn.messages, assistant, { role: 'user', content: [{ type: 'text', text: 'next' }] }, secondAssistant, { role: 'user', content: [{ type: 'text', text: 'after' }] }],
    } as GenerateOptions))
    expect(bodies).toHaveLength(4)
    expect(bodies[3]!.input).toEqual([
      compaction,
      { role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] },
      { role: 'user', content: [{ type: 'input_text', text: 'next' }] },
      { role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] },
      { role: 'user', content: [{ type: 'input_text', text: 'after' }] },
    ])
  })

  it.each(['compact', 'checkpoint'] as const)('MOSSBRIDGE 拒绝 %s 时沿用同一会话和原始前缀回退', async refusal => {
    const scenario = manualScenario(RELAYONE_PROVIDER_ID, 'gpt-6-astra', refusal)
    const fetchFn = catalogFetch(scenario.fetchFn)
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn, manualCompaction: scenario.manualCompaction })
    await scenario.verifyFallback(turn => adapter.stream(turn))
  })

  it('MOSSBRIDGE 在手动事务中低于阈值仍远程压缩，宿主提交后才回放', async () => {
    const scenario = manualScenario(RELAYONE_PROVIDER_ID, 'gpt-6-astra')
    const fetchFn = catalogFetch(scenario.fetchFn)
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn, manualCompaction: scenario.manualCompaction })
    await scenario.verify(turn => adapter.stream(turn))
    stores.setKey('sk-new')
    await catalog.refresh(true)
    await collect(adapter.stream(scenario.next))
    expect(JSON.stringify(scenario.bodies.at(-1))).toContain('history before compression')
  })

  it('MOSSBRIDGE Responses 按服务端计数调度压缩，刚压缩的回答不写锚点', async () => {
    const model = 'gpt-6-astra'
    const scenario = createResponsesAnchorScenario(RELAYONE_PROVIDER_ID, model)
    const fetchFn = catalogFetch(scenario.fetchFn)
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    await scenario.verify((turn, contextWindow, compactionThresholdPercent) => {
      stores.setSettings({ ...defaultRelayOneSettings(), compactionThresholdPercent, contextWindowOverrides: { [model]: contextWindow } })
      return adapter.stream(turn)
    })
  })

  it('recompacts accumulated history and advances from checkpoint A to B', async () => {
    const bodies: Array<Record<string, unknown>> = []
    let compactionCount = 0
    const nextCompaction = () => ({ type: 'compaction', id: 'cp-' + (++compactionCount), encrypted_content: 'opaque-' + compactionCount })
    const fetchFn = catalogFetch(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(body)
      const input = Array.isArray(body.input) ? body.input as Array<Record<string, unknown>> : []
      const events = input.at(-1)?.type === 'compaction_trigger'
        ? [
            { type: 'response.output_item.done', item: nextCompaction() },
            { type: 'response.completed', response: { output: [] } },
          ]
        : [
            { type: 'response.output_text.delta', delta: 'ok' },
            { type: 'response.completed', response: { output: [] } },
          ]
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
    })
    const stores = fakeStores('sk-test', {
      ...defaultRelayOneSettings(),
      contextWindowOverrides: { 'gpt-6-astra': 128 },
    })
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = {
      ...options('gpt-6-astra'),
      sessionId: 'relay-recompaction-session',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'old-'.repeat(400) }] }],
    } as unknown as GenerateOptions
    const first = await collect(adapter.stream(turn))
    const firstFinish = first.find(chunk => chunk.type === 'finish')
    const firstCheckpoint = nativeCheckpointOf(firstFinish)
    expect(firstCheckpoint).toMatchObject({ id: 'cp-1' })
    const firstAssistant = {
      role: 'assistant', content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'model', replayState: firstFinish?.replayState },
    }
    const grownMessages = [...turn.messages, firstAssistant, { role: 'user', content: [{ type: 'text', text: 'new-'.repeat(400) }] }]
    const second = await collect(adapter.stream({ ...turn, messages: grownMessages } as GenerateOptions))
    expect(bodies).toHaveLength(4)
    expect((bodies[2]!.input as unknown[]).at(-1)).toEqual({ type: 'compaction_trigger' })
    expect(bodies[2]!.input).toContainEqual(firstCheckpoint)
    expect((bodies[3]!.input as unknown[]).at(-1)).not.toEqual({ type: 'compaction_trigger' })
    const secondFinish = second.find(chunk => chunk.type === 'finish')
    const secondCheckpoint = nativeCheckpointOf(secondFinish)
    expect(secondCheckpoint).toMatchObject({ id: 'cp-2' })
    expect(bodies[3]!.input).toContainEqual(secondCheckpoint)
    expect(bodies[3]!.input).not.toContainEqual(firstCheckpoint)

    const secondAssistant = {
      role: 'assistant', content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'model', replayState: secondFinish?.replayState },
    }
    await collect(adapter.stream({ ...turn, messages: [...grownMessages, secondAssistant] } as GenerateOptions))
    expect(bodies).toHaveLength(5)
    expect((bodies[4]!.input as unknown[]).at(-1)).not.toEqual({ type: 'compaction_trigger' })
    expect(bodies[4]!.input).toContainEqual(secondCheckpoint)

    stores.setSettings({ ...defaultRelayOneSettings(), contextWindowOverrides: { 'gpt-6-astra': 1_000_000 } })
    await collect(adapter.stream({
      ...turn,
      messages: [...grownMessages, secondAssistant, { role: 'user', content: [{ type: 'text', text: 'after' }] }],
    } as GenerateOptions))
    expect(bodies).toHaveLength(6)
    expect(bodies[5]!.input).toContainEqual(secondCheckpoint)
    expect(bodies[5]!.input).toContainEqual({ role: 'user', content: [{ type: 'input_text', text: 'after' }] })
    expect(bodies[5]!.input).not.toContainEqual(firstCheckpoint)
  })

  it('falls back once on an explicit Responses refusal and caches by key/model', async () => {
    const generationUrls: string[] = []
    const keys: unknown[] = []
    const fetchFn = catalogFetch(async (url, init) => {
      generationUrls.push(url)
      keys.push(JSON.parse(String(init?.body)).prompt_cache_key)
      if (url === RELAYONE_RESPONSES_URL) return new Response(JSON.stringify({ error: { message: 'unsupported endpoint: responses' } }), { status: 400 })
      return chatResponse('fallback')
    })
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    const turn = { ...options('gpt-6-astra'), sessionId: 'fallback-test' } as GenerateOptions
    expect(JSON.stringify(await collect(adapter.stream(turn)))).toContain('fallback')
    expect(JSON.stringify(await collect(adapter.stream(turn)))).toContain('fallback')
    expect(keys).toEqual([expect.any(String), keys[0], keys[0]])
    expect(generationUrls).toEqual([RELAYONE_RESPONSES_URL, RELAYONE_CHAT_URL, RELAYONE_CHAT_URL])
  })
  it('does not disguise an ordinary request error as a protocol fallback', async () => {
    const generation = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'invalid tool arguments for sk-test' } }), { status: 400 }))
    const fetchFn = catalogFetch(generation)
    const stores = fakeStores()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const adapter = new RelayOneAdapter(stores.store, stores.settingsStore, catalog, { fetchFn })
    await expect(collect(adapter.stream(options('gpt-6-astra', true)))).rejects.toThrow(/invalid tool arguments for \[REDACTED\]/)
    expect(generation).toHaveBeenCalledTimes(1)
  })
})

describe('RelayOne catalog manager credential scope', () => {
  it('warm performs no network and refresh notifies only for actual content changes', async () => {
    const stores = fakeStores()
    const changed = vi.fn()
    const fetchFn = catalogFetch()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn, onChanged: changed })
    await catalog.warm()
    expect(fetchFn).not.toHaveBeenCalled()
    await catalog.refresh(true)
    await catalog.refresh(true)
    expect(changed).toHaveBeenCalledTimes(1)
  })
  it('keeps the last good catalog on a malformed 200 and clears the snapshot on a valid empty listing', async () => {
    const stores = fakeStores()
    const fetchFn = catalogFetch()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    const snapshotName = catalogSnapshotName('relayone', relayOneCredentialFingerprint({ apiKey: 'sk-test', authenticatedAt: 1 }))
    await expect(fs.access(catalogSnapshotPath(snapshotName))).resolves.toBeUndefined()
    const mock = fetchFn as unknown as ReturnType<typeof vi.fn>
    mock.mockImplementation(async (input: RequestInfo | URL) => String(input).endsWith('/v1/models') ? Response.json({ unexpected: true }) : Response.json(pricing))
    await catalog.refresh(true)
    expect(catalog.snapshot().state).toBe('stale')
    expect(catalog.snapshot().entries.length).toBeGreaterThan(0)
    mock.mockImplementation(async (input: RequestInfo | URL) => String(input).endsWith('/v1/models') ? Response.json({ data: [] }) : Response.json(pricing))
    await catalog.refresh(true)
    expect(catalog.snapshot().entries).toEqual([])
    await expect(fs.access(catalogSnapshotPath(snapshotName))).rejects.toThrow()
  })
  it('clears the previous key catalog before serving a replacement key', async () => {
    const stores = fakeStores('sk-a')
    const fetchFn = catalogFetch()
    const catalog = new RelayOneCatalogManager(stores.store, { fetchFn })
    await catalog.refresh(true)
    expect(catalog.snapshot().entries.some(entry => entry.id === 'gpt-6-astra')).toBe(true)
    stores.setKey('sk-b')
    await catalog.warm()
    expect(catalog.snapshot().entries).toEqual([])
  })
})
