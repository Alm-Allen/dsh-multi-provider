import { manualScenario } from './support/manual-compaction.ts'
import { beforeEach, describe, expect, it } from 'vitest'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { Sub2ApiAdapter } from '../src/host/sub2api/adapter.ts'
import { Sub2ApiAccountPool, type Sub2ApiPoolAccount } from '../src/host/sub2api/account-pool.ts'
import type { Sub2ApiCatalogManager, Sub2ApiModelEntry } from '../src/host/sub2api/model-catalog.ts'
import type { Sub2ApiPoolCredentials, Sub2ApiSettings, Sub2ApiSettingsStore } from '../src/host/sub2api/token-store.ts'
import { sub2ApiCredentialFingerprint, sub2ApiEffectiveProtocol } from '../src/host/sub2api/token-store.ts'
import { readSub2ApiCacheStats, resetSub2ApiCacheStats } from '../src/host/sub2api/cache-stats.ts'
import { noteSub2ApiModelProtocol, noteSub2ApiSessionProtocol, resetSub2ApiRemoteCompaction, sub2ApiRemoteCompactionOwns } from '../src/host/sub2api/remote-compaction.ts'
import type { CredentialStore } from '../src/host/token-store.ts'
import type { PoolData } from '../src/host/common/account-pool.ts'
import { createResponsesAnchorScenario } from './support/responses-context-anchor.ts'
import { requestBodyText } from './sub2api-helpers.ts'

const BASE_URL = 'https://sub2api.example.com'

function credentials(apiKey = 'sk_test', baseUrl = BASE_URL): Sub2ApiPoolCredentials {
  return { apiKey, authenticatedAt: 1_700_000_000_000, baseUrl, protocol: 'chat' }
}

function modelEntry(overrides: Partial<Sub2ApiModelEntry> = {}): Sub2ApiModelEntry {
  return { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', vendor: 'anthropic', protocol: 'messages', contextWindow: 200_000, maxOutputTokens: 32_000, supportsImages: true, reasoningEfforts: [], defaultReasoningEffort: null, ...overrides }
}

function settings(overrides: Partial<Sub2ApiSettings> = {}): Sub2ApiSettings {
  return { enabled: true, protocol: 'auto', accountProtocols: {}, enabledModelIds: null, contextWindowOverrides: {}, defaultReasoningEffort: null, ...overrides }
}

function memoryBackend(): CredentialStore<PoolData<Sub2ApiPoolAccount>> {
  let data: PoolData<Sub2ApiPoolAccount> | null = null
  return {
    load: async () => data,
    save: async value => { data = structuredClone(value) },
    clear: async () => { data = null },
  }
}

function sse(lines: readonly string[]): Response {
  return new Response(lines.map(line => 'data: ' + line + '\n\n').join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

function catalog(entries: Sub2ApiModelEntry[]): Sub2ApiCatalogManager {
  return {
    restore: async () => entries,
    refresh: async () => entries,
    warm: async () => entries,
    snapshot: () => ({ entries, fetchedAt: 1, scope: 'acc_1' }),
    startRefresh: () => undefined,
    startWarm: () => undefined,
    dto: () => ({ state: 'ready', fetchedAt: 1, error: null, count: entries.length }),
  } as unknown as Sub2ApiCatalogManager
}

function store(value = settings()): Sub2ApiSettingsStore {
  return { read: async () => value } as unknown as Sub2ApiSettingsStore
}

async function collect(stream: AsyncIterable<unknown>): Promise<unknown[]> {
  const chunks: unknown[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

function nativeCredentials(protocol: 'auto' | 'responses' | 'messages' | 'gemini'): Sub2ApiPoolCredentials {
  return { ...credentials(), protocol }
}

describe('Sub2ApiAdapter native protocols', () => {
  beforeEach(() => {
    resetSub2ApiCacheStats()
    resetSub2ApiRemoteCompaction()
  })

  it('uses Responses with remote-v2 compaction and replays the scoped checkpoint', async () => {
    const entry = modelEntry({ id: 'gpt-6-astra', name: 'GPT 6 Astra', vendor: 'openai' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('responses'), '原生 GPT')
    const bodies: Array<Record<string, unknown>> = []
    const urls: string[] = []
    const headers: Headers[] = []
    const compaction = { type: 'compaction', id: 'cp-sub2api-1', encrypted_content: 'opaque-checkpoint' }
    const fetchFn: typeof fetch = async (input, init) => {
      urls.push(String(input))
      headers.push(new Headers(init?.headers))
      const body = JSON.parse(requestBodyText(init?.body)) as Record<string, unknown>
      bodies.push(body)
      const trigger = Array.isArray(body.input) && (body.input.at(-1) as { type?: string } | undefined)?.type === 'compaction_trigger'
      const events = trigger
        ? [
            { type: 'response.output_item.done', item: compaction },
            { type: 'response.completed', response: { output: [] } },
          ]
        : [
            { type: 'response.output_text.delta', delta: 'ok' },
            { type: 'response.completed', response: { output: [], usage: { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 4 } } } },
          ]
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
    }
    let currentSettings = settings({ contextWindowOverrides: { 'gpt-6-astra': 128 } })
    const adapter = new Sub2ApiAdapter(pool, { read: async () => currentSettings } as Sub2ApiSettingsStore, catalog([entry]), { accountPool: pool, fetchFn })
    const turn = {
      provider: 'sub2api', model: 'gpt-6-astra', sessionId: 'resp-session',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'old-'.repeat(400) }] }],
    } as unknown as GenerateOptions
    const first = await collect(adapter.stream(turn))
    expect(first.filter(chunk => (chunk as { type?: string }).type === 'text-delta')).toHaveLength(1)
    expect(urls).toEqual([BASE_URL + '/v1/responses', BASE_URL + '/v1/responses'])
    expect(headers[0]?.get('x-codex-beta-features')).toBe('remote_compaction_v2')
    expect(headers[1]?.get('x-codex-beta-features')).toBeNull()
    expect(headers[0]?.get('x-session-affinity')).toBe(bodies[0]?.prompt_cache_key)
    expect((bodies[0]?.input as unknown[]).at(-1)).toEqual({ type: 'compaction_trigger' })
    expect(bodies[1]?.input).toContainEqual(compaction)
    expect(bodies[1]?.prompt_cache_key).toBeTypeOf('string')
    const finish = first.find(chunk => (chunk as { type?: string }).type === 'finish') as { replayState?: unknown }
    expect(finish.replayState).toMatchObject({ response: { nativeCompaction: { model: 'gpt-6-astra', scope: sub2ApiCredentialFingerprint(nativeCredentials('responses')), item: compaction } } })
    expect(sub2ApiRemoteCompactionOwns('resp-session', 'gpt-6-astra')).toBe(true)
    currentSettings = settings({ contextWindowOverrides: { 'gpt-6-astra': 1_000_000 } })
    const assistant = { role: 'assistant', content: [{ type: 'text', text: 'ok' }], source: { kind: 'model', replayState: finish.replayState } }
    const second = await collect(adapter.stream({ ...turn, messages: [...turn.messages, assistant, { role: 'user', content: [{ type: 'text', text: 'next' }] }] } as never))
    expect(urls).toHaveLength(3)
    expect(bodies[2]?.input).toContainEqual(compaction)
    expect(bodies[2]?.input).not.toContainEqual({ type: 'compaction_trigger' })
    const secondFinish = second.find(chunk => (chunk as { type?: string }).type === 'finish') as { replayState?: unknown }
    expect(secondFinish.replayState).not.toHaveProperty('response.nativeCompaction')
    const secondAssistant = { role: 'assistant', content: [{ type: 'text', text: 'ok' }], source: { kind: 'model', replayState: finish.replayState } }
    await collect(adapter.stream({ ...turn, messages: [...turn.messages, assistant, { role: 'user', content: [{ type: 'text', text: 'next' }] }, secondAssistant, { role: 'user', content: [{ type: 'text', text: 'after' }] }] } as never))
    expect(urls).toHaveLength(4)
    expect(bodies[3]?.input).toContainEqual(compaction)
    expect(bodies[3]?.input).toContainEqual({ role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] })
    expect(bodies[3]?.input).toContainEqual({ role: 'user', content: [{ type: 'input_text', text: 'after' }] })
    expect(bodies[3]?.input).not.toContainEqual({ type: 'compaction_trigger' })
    expect(readSub2ApiCacheStats()).toMatchObject({ requests: 3, cacheReadTokens: 12 })
  })

  it.each(['compact', 'checkpoint'] as const)('Sub2API 拒绝 %s 时沿用同一会话和原始前缀回退', async refusal => {
    const entry = modelEntry({ id: 'gpt-6-astra', vendor: 'openai', protocol: 'responses' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('responses'), '原生 GPT')
    const scenario = manualScenario('sub2api', entry.id, refusal)
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, ...scenario })
    await scenario.verifyFallback(turn => adapter.stream(turn))
  })

  it('Sub2API 在实际选中 Responses 时强制手动压缩并回放', async () => {
    const entry = modelEntry({ id: 'gpt-6-astra', vendor: 'openai', protocol: 'responses' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('responses'), '原生 GPT')
    const scenario = manualScenario('sub2api', entry.id)
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, ...scenario })
    await scenario.verify(turn => adapter.stream(turn))
  })

  it('Sub2API Responses 按服务端计数调度压缩，刚压缩的回答不写锚点', async () => {
    const entry = modelEntry({ id: 'gpt-6-astra', vendor: 'openai', protocol: 'responses' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('responses'), '原生 GPT')
    const scenario = createResponsesAnchorScenario('sub2api', entry.id)
    const currentSettings = settings()
    const adapter = new Sub2ApiAdapter(pool, store(currentSettings), catalog([entry]), { accountPool: pool, fetchFn: scenario.fetchFn })
    await scenario.verify((turn, contextWindow, percent) => {
      currentSettings.compactionThresholdPercent = percent
      currentSettings.contextWindowOverrides[entry.id] = contextWindow
      return adapter.stream(turn)
    })
  })

  it('uses Anthropic Messages with its version header and usage', async () => {
    const entry = modelEntry()
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('messages'), '原生 Claude')
    const calls: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = []
    const fetchFn: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(requestBodyText(init?.body)) as Record<string, unknown> })
      return sse([
        JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 3, cache_read_input_tokens: 1 } } }),
        JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
        JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hello' } }),
        JSON.stringify({ type: 'content_block_stop', index: 0 }),
        JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }),
        JSON.stringify({ type: 'message_stop' }),
      ])
    }
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, fetchFn })
    const chunks = await collect(adapter.stream({ provider: 'sub2api', model: 'claude-sonnet-5', sessionId: 'msg-session', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] } as never))
    expect(calls[0]?.url).toBe(BASE_URL + '/v1/messages')
    expect(calls[0]?.headers.get('anthropic-version')).toBe('2023-06-01')
    expect(calls[0]?.body.metadata).toMatchObject({ user_id: expect.any(String) })
    expect(calls[0]?.headers.get('x-session-affinity')).toBe((calls[0]?.body.metadata as { user_id: string }).user_id)
    expect(JSON.stringify(chunks)).toContain('hello')
    expect(readSub2ApiCacheStats()).toMatchObject({ requests: 1, cacheReadTokens: 1, outputTokens: 1 })
  })

  it('uses native Gemini streaming and rewrites its replay provider', async () => {
    const entry = modelEntry({ id: 'gemini-3-pro', name: 'Gemini 3 Pro', vendor: 'google' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('gemini'), '原生 Gemini')
    const calls: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = []
    const fetchFn: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(requestBodyText(init?.body)) as Record<string, unknown> })
      return sse([JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'hi' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 5, cachedContentTokenCount: 2, candidatesTokenCount: 1 },
      })])
    }
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, fetchFn })
    const chunks = await collect(adapter.stream({ provider: 'sub2api', model: 'gemini-3-pro', sessionId: 'gem-session', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] } as never))
    expect(calls[0]?.url).toBe(BASE_URL + '/v1beta/models/gemini-3-pro:streamGenerateContent?alt=sse')
    expect(calls[0]?.headers.get('x-goog-api-key')).toBe('sk_test')
    expect(calls[0]?.headers.get('x-session-affinity')).toBeTypeOf('string')
    expect(calls[0]?.body).toMatchObject({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] })
    const finish = chunks.find(chunk => (chunk as { type?: string }).type === 'finish') as { replayState?: { response?: { provider?: string; protocol?: string } } }
    expect(finish.replayState?.response).toMatchObject({ provider: 'sub2api', protocol: 'gemini' })
    expect(readSub2ApiCacheStats()).toMatchObject({ requests: 1, inputTokens: 3, cacheReadTokens: 2, outputTokens: 1 })
  })

  it('falls back to Chat in auto mode when a native endpoint is not served and remembers the fallback', async () => {
    const entry = modelEntry({ id: 'gpt-6-astra', vendor: 'openai', protocol: 'responses' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('auto'), '回退账号')
    const urls: string[] = []
    const calls: Array<{ headers: Headers; body: Record<string, unknown> }> = []
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input)
      urls.push(url)
      calls.push({ headers: new Headers(init?.headers), body: JSON.parse(requestBodyText(init?.body)) as Record<string, unknown> })
      if (url.endsWith('/v1/responses')) return jsonResponse({ error: { message: 'unsupported endpoint' } }, 404)
      return sse([JSON.stringify({ choices: [{ delta: { content: 'fallback' }, finish_reason: 'stop' }] })])
    }
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, fetchFn })
    const turn = { provider: 'sub2api', model: 'gpt-6-astra', sessionId: 'fallback-session', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] } as never
    expect(JSON.stringify(await collect(adapter.stream(turn)))).toContain('fallback')
    expect(JSON.stringify(await collect(adapter.stream(turn)))).toContain('fallback')
    expect(urls).toEqual([BASE_URL + '/v1/responses', BASE_URL + '/v1/chat/completions', BASE_URL + '/v1/chat/completions'])
    expect(calls[2]?.body.prompt_cache_key).toBeTypeOf('string')
    expect(calls[2]?.headers.get('x-session-affinity')).toBe(calls[2]?.body.prompt_cache_key)
    expect(sub2ApiRemoteCompactionOwns('fallback-session', 'gpt-6-astra')).toBe(false)
    expect(sub2ApiEffectiveProtocol(settings(), nativeCredentials('responses'), 'acc_1', 'chat')).toMatchObject({ protocol: 'responses', strict: true, source: 'account' })
    expect(sub2ApiEffectiveProtocol(settings(), nativeCredentials('auto'), 'acc_1', 'messages')).toMatchObject({ protocol: 'messages', strict: false, source: 'model' })
  })

  it('does not send the session affinity header for DeepSeek Chat requests', async () => {
    const entry = modelEntry({ id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', vendor: 'deepseek', protocol: 'chat' })
    const pool = new Sub2ApiAccountPool({ backend: memoryBackend() })
    await pool.addAccount(nativeCredentials('auto'), 'DeepSeek 分组')
    const calls: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = []
    const fetchFn: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(requestBodyText(init?.body)) as Record<string, unknown> })
      return sse([JSON.stringify({ choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] })])
    }
    const adapter = new Sub2ApiAdapter(pool, store(), catalog([entry]), { accountPool: pool, fetchFn })
    await collect(adapter.stream({ provider: 'sub2api', model: entry.id, sessionId: 'deepseek-session', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] } as never))
    expect(calls[0]?.url).toBe(BASE_URL + '/v1/chat/completions')
    expect(calls[0]?.body).not.toHaveProperty('prompt_cache_key')
    expect(calls[0]?.headers.get('x-session-affinity')).toBeNull()
  })

  it('releases local compaction only for a session actually served by Responses', () => {
    noteSub2ApiModelProtocol('gpt-6-astra', 'responses')
    expect(sub2ApiRemoteCompactionOwns('preflight-session', 'gpt-6-astra')).toBe(true)
    noteSub2ApiSessionProtocol('preflight-session', 'gpt-6-astra', 'chat')
    expect(sub2ApiRemoteCompactionOwns('preflight-session', 'gpt-6-astra')).toBe(false)
  })
})
