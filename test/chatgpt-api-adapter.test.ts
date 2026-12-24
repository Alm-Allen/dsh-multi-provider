import { manualScenario } from './support/manual-compaction.ts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import { zstdDecompressSync } from 'node:zlib'
import os from 'node:os'
import path from 'node:path'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import type { StreamChunk } from '../src/host/common/llm-compat.ts'
import type { CredentialStore } from '../src/host/token-store.ts'
import type { PoolData } from '../src/host/common/account-pool.ts'
import { ChatGptApiAccountPool, type ChatGptApiPoolAccount } from '../src/host/chatgpt-api/account-pool.ts'
import { ChatGptApiAdapter, resetChatGptApiServerCompactionLatch } from '../src/host/chatgpt-api/adapter.ts'
import { ChatGptApiCacheStats } from '../src/host/chatgpt-api/cache-stats.ts'
import { ChatGptApiAffinityStore } from '../src/host/chatgpt-api/affinity-store.ts'
import { ChatGptApiCatalogManager } from '../src/host/chatgpt-api/catalog-manager.ts'
import { ChatGptApiSettingsStore, defaultChatGptApiSettings } from '../src/host/chatgpt-api/token-store.ts'
import { oversizedAttachment, screenshotMessages } from './support/request-image-fixtures.ts'

const MODEL = 'gpt-6.2-sol'
let home = ''
let settingsStore: ChatGptApiSettingsStore
let pool: ChatGptApiAccountPool
let catalog: ChatGptApiCatalogManager

function memoryPool(): ChatGptApiAccountPool {
  let data: PoolData<ChatGptApiPoolAccount> = { version: 1, rotationStrategy: 'sequential', accounts: [] }
  const backend: CredentialStore<PoolData<ChatGptApiPoolAccount>> = {
    load: async () => structuredClone(data),
    save: async value => { data = structuredClone(value) },
    clear: async () => { data = { version: 1, rotationStrategy: 'sequential', accounts: [] } },
  }
  return new ChatGptApiAccountPool({ backend })
}

function options(): GenerateOptions {
  return {
    provider: 'chatgpt-api', model: MODEL,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
  } as GenerateOptions
}
function sse(text = 'ok'): Response {
  const frames = [
    { type: 'response.output_text.delta', delta: text },
    { type: 'response.completed', response: { output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 2, output_tokens: 1, input_tokens_details: { cached_tokens: 1 } } } },
  ]
  return new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const result: StreamChunk[] = []
  for await (const chunk of stream) result.push(chunk)
  return result
}

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-chatgpt-api-'))
  process.env.DSH_HOME = home
  settingsStore = new ChatGptApiSettingsStore(path.join(home, 'settings.json'))
  await settingsStore.write(defaultChatGptApiSettings())
  pool = memoryPool()
  catalog = new ChatGptApiCatalogManager(pool, settingsStore, { fetchFn: vi.fn() as unknown as typeof fetch })
  resetChatGptApiServerCompactionLatch()
})
afterEach(async () => {
  delete process.env.DSH_HOME
  await fs.unlink(path.join(home, 'settings.json')).catch(() => undefined)
  await fs.unlink(path.join(home, 'affinity.json')).catch(() => undefined)
  await fs.rmdir(home).catch(() => undefined)
})

describe('ChatGPT API adapter', () => {
  it.each(['compact', 'checkpoint'] as const)('ChatGPT API 拒绝 %s 时沿用同一会话和原始前缀回退', async refusal => {
    await pool.saveAccount({ baseUrl: 'https://api.example.com', apiKey: 'sk-one' })
    const scenario = manualScenario('chatgpt-api', MODEL, refusal)
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, scenario)
    await scenario.verifyFallback(turn => adapter.stream(turn))
  })

  it('ChatGPT API 的手动事务调用独立压缩端点并回放已提交的检查点', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.example.com', apiKey: 'sk-one' })
    const scenario = manualScenario('chatgpt-api', MODEL)
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, scenario)
    await scenario.verify(turn => adapter.stream(turn))
    await settingsStore.update({ serverCompaction: false })
    await collect(adapter.stream(scenario.next))
    expect(JSON.stringify(scenario.bodies.at(-1))).toContain('history before compression')
  })

  it('posts to the versioned Responses endpoint with bearer auth and compaction control', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => sse('hello'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    const chunks = await collect(adapter.stream(options()))
    expect(chunks.some(chunk => chunk.type === 'finish')).toBe(true)
    const [url, init] = fetchFn.mock.calls[0]!
    expect(String(url)).toBe('https://api.openai.com/v1/responses')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk-one')
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>
    expect(body.model).toBe(MODEL)
    expect(body.stream).toBe(true)
    expect(body.store).toBe(false)
    expect(body.context_management).toEqual([{ type: 'compaction', compact_threshold: 400_000 }])
  })

  it('按图片预算向宿主申请请求版本，并把派生的 WebP 发到 Responses', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const { ref, attachments } = oversizedAttachment()
    const fetchFn = vi.fn<typeof fetch>(async () => sse())
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn, attachments })
    const target = adapter.imageRequestTarget('chatgpt-api', MODEL, ref)
    expect(target).toMatchObject({ width: 800, height: 600, maxBytes: 562_500, maxImageBytes: 562_500, imageTargetBytes: 562_500 })

    await collect(adapter.stream({
      ...options(), messages: [{ role: 'user', content: [{ type: 'image', attachment: ref }] }],
    }))

    expect(attachments.readImageRequest).toHaveBeenCalledWith(ref, target, expect.any(AbortSignal))
    expect(attachments.readImage).not.toHaveBeenCalled()
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))
    expect(body.input).toContainEqual({ role: 'user', content: [{ type: 'input_image', image_url: 'data:image/webp;base64,AQID' }] })
  })

  it('把工具返回的超限截图缩小后随工具结果发送', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const { ref, attachments } = oversizedAttachment()
    const fetchFn = vi.fn<typeof fetch>(async () => sse())
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn, attachments })
    await collect(adapter.stream({ ...options(), messages: screenshotMessages('chatgpt-api', MODEL, ref) }))
    expect(attachments.readImageRequest).toHaveBeenCalledOnce()
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))
    expect(JSON.stringify(body.input)).toContain('data:image/webp;base64,AQID')
  })

  it('resolves a GPT model at the Codex-scale window and planning reservation', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: vi.fn() as unknown as typeof fetch })
    const resolved = await adapter.resolveModel('chatgpt-api', MODEL)
    expect(resolved.context?.contextWindow).toBe(500_000)
    expect(resolved.defaultMaxTokens).toBe(32_768)
  })

  it('answers a role-tool result with function_call_output instead of forwarding the role', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => sse('ok'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    await collect(adapter.stream({
      ...options(),
      messages: [
        { id: 'm1', role: 'user', content: [{ type: 'text', text: 'read a.ts' }] },
        { id: 'm2', role: 'assistant', content: [{ type: 'tool-call', id: 'call_1', name: 'read_file', arguments: '{}' }], source: { kind: 'model', provider: 'chatgpt-api', model: MODEL } },
        { id: 'm3', role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'file body' }], source: { kind: 'tool', callId: 'call_1' } },
      ],
    } as unknown as GenerateOptions))
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body)) as { input: Array<Record<string, unknown>> }
    expect(body.input).toContainEqual({ type: 'function_call_output', call_id: 'call_1', output: 'file body' })
    expect(body.input.some(item => item.role === 'tool')).toBe(false)
  })

  it('retries once without context_management when the endpoint refuses compaction', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'context_management is not supported' } }), { status: 400 }))
      .mockResolvedValueOnce(sse('after fallback'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    const chunks = await collect(adapter.stream(options()))
    expect(fetchFn).toHaveBeenCalledTimes(2)
    const second = JSON.parse(String(fetchFn.mock.calls[1]?.[1]?.body)) as Record<string, unknown>
    expect(second.context_management).toBeUndefined()
    expect(chunks.some(chunk => chunk.type === 'text-delta' && chunk.text === 'after fallback')).toBe(true)
  })

  it('keeps one session on the account that warmed its prefix cache', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-first' })
    await pool.saveAccount({ baseUrl: 'https://second.example', apiKey: 'sk-second' })
    await pool.setStrategy('round-robin')
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => sse('cached'))
    const affinityPath = path.join(home, 'affinity.json')
    const affinity = new ChatGptApiAffinityStore(affinityPath)
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, {
      fetchFn: fetchFn as unknown as typeof fetch,
      affinityStore: affinity,
    })
    const sessionOptions = { ...options(), sessionId: 'session-a' } as GenerateOptions
    await collect(adapter.stream(sessionOptions))
    await affinity.flush()
    const restarted = new ChatGptApiAdapter(pool, settingsStore, catalog, {
      fetchFn: fetchFn as unknown as typeof fetch,
      affinityStore: new ChatGptApiAffinityStore(affinityPath),
    })
    await collect(restarted.stream(sessionOptions))
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('https://first.example/v1/responses')
    expect(String(fetchFn.mock.calls[1]?.[0])).toBe('https://first.example/v1/responses')
  })

  it('records cache read and write counters from usage', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-first' })
    const cacheStats = new ChatGptApiCacheStats()
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, {
      fetchFn: (async () => sse('cached')) as unknown as typeof fetch,
      cacheStats,
    })
    await collect(adapter.stream(options()))
    expect(cacheStats.snapshot()).toMatchObject({ requests: 1, measuredRequests: 1, cachedTokens: 1, cacheWriteTokens: 0, measuredInputTokens: 2 })
  })

  it('fails over to the next account with that account endpoint and key', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-first' })
    await pool.saveAccount({ baseUrl: 'https://second.example', apiKey: 'sk-second' })
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }))
      .mockResolvedValueOnce(sse('second'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    await collect(adapter.stream(options()))
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('https://first.example/v1/responses')
    expect(String(fetchFn.mock.calls[1]?.[0])).toBe('https://second.example/v1/responses')
    expect(new Headers(fetchFn.mock.calls[1]?.[1]?.headers).get('authorization')).toBe('Bearer sk-second')
  })

  it('never fails over across keys for a request-shape refusal such as a context overflow', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-first' })
    await pool.saveAccount({ baseUrl: 'https://second.example', apiKey: 'sk-second' })
    // 两个账号、两次请求机会：如果实现会换号重试，fetchFn 会被调用两次。
    const fetchFn = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: "This model's maximum context length is 1050000 tokens. However, your messages resulted in 1200000 tokens." } }),
      { status: 400 },
    ))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    await expect(collect(adapter.stream(options()))).rejects.toMatchObject({ code: 'CONTEXT_WINDOW_EXCEEDED' })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('does not fail over once a chunk has already reached the caller', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-first' })
    await pool.saveAccount({ baseUrl: 'https://second.example', apiKey: 'sk-second' })
    let attempt = 0
    const fetchFn = vi.fn(async () => {
      attempt += 1
      if (attempt > 1) return sse('second-account')
      // 第一段已经吐给调用方，随后流断在半路。
      const body = 'data: ' + JSON.stringify({ type: 'response.output_text.delta', delta: 'partial' }) + '\n\n'
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    })
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    const seen: string[] = []
    await expect((async () => {
      for await (const chunk of adapter.stream(options())) {
        if (chunk.type === 'text-delta') seen.push(chunk.text)
      }
    })()).rejects.toBeTruthy()
    // 前半段答案不能被一个新账号的后半段接上。
    expect(seen).toEqual(['partial'])
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('stamps the provider and the model on the replay envelope', async () => {
    await pool.saveAccount({ baseUrl: 'https://first.example', apiKey: 'sk-one' })
    const fetchFn = vi.fn(async () => sse('hello'))
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    const chunks = await collect(adapter.stream(options()))
    const finish = chunks.find(chunk => chunk.type === 'finish') as { replayState?: { response?: Record<string, unknown> } }
    expect(finish.replayState?.response).toMatchObject({ provider: 'chatgpt-api', model: MODEL })
  })

  it('zstd-compresses large official Responses bodies and recompresses the compaction retry', async () => {
    await pool.saveAccount({ baseUrl: 'https://api.openai.com', apiKey: 'sk-one' })
    const text = Array.from({ length: 500 }, (_, i) => '条目 ' + i + ': 工具结果与缓存前缀 ' + Math.imul(i, 2654435761)).join('\n')
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (fetchFn.mock.calls.length === 1) return new Response(JSON.stringify({ error: { message: 'context_management is not supported' } }), { status: 400 })
      return sse('ok')
    })
    const adapter = new ChatGptApiAdapter(pool, settingsStore, catalog, { fetchFn: fetchFn as unknown as typeof fetch })
    await collect(adapter.stream({ ...options(), messages: [{ role: 'user', content: [{ type: 'text', text }] }] } as GenerateOptions))
    expect(fetchFn).toHaveBeenCalledTimes(2)
    for (let index = 0; index < 2; index += 1) {
      const init = fetchFn.mock.calls[index]?.[1]
      expect(new Headers(init?.headers).get('content-encoding')).toBe('zstd')
      expect(init?.body).toBeInstanceOf(Uint8Array)
      const wire = zstdDecompressSync(init?.body as Uint8Array).toString('utf8')
      expect(wire).toContain(JSON.stringify(text))
      if (index === 1) expect((JSON.parse(wire) as Record<string, unknown>).context_management).toBeUndefined()
    }
  })
})
