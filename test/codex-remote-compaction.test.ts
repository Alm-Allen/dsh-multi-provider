import { manualScenario } from './support/manual-compaction.ts'
import { zstdDecompressSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { OAuthService } from '../src/host/oauth-service.ts'
import { ResponsesClient } from '../src/host/responses-client.ts'
import { MemoryTokenStore } from '../src/host/token-store.ts'
import type { Message } from '../src/host/common/llm-compat.ts'
import { createResponsesAnchorScenario } from './support/responses-context-anchor.ts'
import {
  checkpointFromMetadata,
  checkpointFromOutputItems,
  codexCompactionPressure,
  codexRemoteCompactionEnabled,
  codexRemoteCompactionThreshold,
  estimateCodexPayloadTokens,
  latestCodexContextAnchor,
  projectFreshCodexCompaction,
  resetCodexRemoteCompaction,
  shouldCompactCodexPayload,
} from '../src/host/codex-remote-compaction.ts'

function requestBodyText(body: unknown): string {
  return typeof body === 'string' ? body : zstdDecompressSync(body as Uint8Array).toString('utf8')
}

const capabilities = {
  useResponsesLite: false,
  contextWindow: 1000,
  autoCompactTokenLimit: 1,
  compHash: 'config-1',
}

describe('Codex remote compaction v2', () => {
  beforeEach(() => resetCodexRemoteCompaction())

  it('derives the official threshold and caps a catalog override at 80% of the window', () => {
    expect(codexRemoteCompactionThreshold({ contextWindow: 1000, autoCompactTokenLimit: null, compHash: null })).toBe(800)
    expect(codexRemoteCompactionThreshold({ contextWindow: 1000, autoCompactTokenLimit: 2000, compHash: null })).toBe(800)
    expect(codexRemoteCompactionThreshold({ contextWindow: null, autoCompactTokenLimit: null, compHash: null })).toBeNull()
    expect(codexRemoteCompactionThreshold({ ...capabilities, compactionThresholdPercent: 95 })).toBe(950)
    expect(codexRemoteCompactionThreshold({ ...capabilities, compactionThresholdPercent: null })).toBe(1)
    expect(codexRemoteCompactionThreshold({ contextWindow: 999, compactionThresholdPercent: 33 })).toBe(329)
  })

  it('budgets inline images by detail, not transfer size, without changing the wire payload', () => {
    const image = (size: number, detail = 'auto') => Object.freeze({
      type: 'input_image', detail, image_url: 'data:image/png;base64,' + 'A'.repeat(size),
    })
    const payload = (part: unknown) => ({ input: [{ role: 'user', content: [part] }] })
    const large = image(1_000_000)
    const largePayload = payload(large)
    const wirePayload = JSON.stringify(largePayload)
    const estimate = estimateCodexPayloadTokens(largePayload)
    expect(estimate).toBe(estimateCodexPayloadTokens(payload(image(128))))
    expect(estimate).toBeGreaterThan(estimateCodexPayloadTokens(payload(image(128, 'low'))))
    expect(shouldCompactCodexPayload(largePayload, { contextWindow: 272_000 }, {})).toBe(false)
    expect(shouldCompactCodexPayload(payload({ type: 'input_text', text: large.image_url }),
      { contextWindow: 272_000 }, {})).toBe(true)
    expect(JSON.stringify(largePayload)).toBe(wirePayload)
    const tool = { input: [{ type: 'function_call_output', output: [large, large] }] }
    expect(estimateCodexPayloadTokens(tool)).toBeGreaterThan(estimate * 1.9)
    expect(estimateCodexPayloadTokens(tool)).toBeLessThan(estimate * 2.1)
  })

  it('按服务端计数加估算增量计算压力，历史缩短时限制扣减比例', () => {
    const overestimated = { inputTokens: 60_000, payloadTokens: 100_000 }
    expect(codexCompactionPressure(120_000, null)).toBe(120_000)
    expect(codexCompactionPressure(100_000, overestimated)).toBe(60_000)
    expect(codexCompactionPressure(110_000, overestimated)).toBe(70_000)
    expect(codexCompactionPressure(50_000, overestimated)).toBe(30_000)
    expect(codexCompactionPressure(90_000, { inputTokens: 120_000, payloadTokens: 100_000 })).toBe(110_000)
  })

  it('按校正后的压力判断是否达到窗口的 80%，保留目录给出的更低阈值', () => {
    const payload = { input: [{ role: 'user', content: 'x'.repeat(4_000) }] }
    const payloadTokens = estimateCodexPayloadTokens(payload)
    const window = { contextWindow: 1_000 }
    expect(shouldCompactCodexPayload(payload, window, {})).toBe(true)
    expect(shouldCompactCodexPayload(payload, window, {}, { inputTokens: 799, payloadTokens })).toBe(false)
    expect(shouldCompactCodexPayload(payload, window, {}, { inputTokens: 800, payloadTokens })).toBe(true)
    expect(shouldCompactCodexPayload(payload, { ...window, autoCompactTokenLimit: 700 }, {}, { inputTokens: 700, payloadTokens })).toBe(true)
    expect(shouldCompactCodexPayload(payload, { contextWindow: 2_000 }, {}, { inputTokens: 1_600, payloadTokens })).toBe(true)
  })

  it('只认最近一次回答，换线路、换模型或缺失有效计数时不回溯旧锚点', () => {
    const model = 'gpt-6.3-astra'
    const provider = 'codex-chatgpt'
    const anchor = { inputTokens: 10, payloadTokens: 20 }
    const answer = (response: unknown, sourceProvider = provider): Message => ({
      role: 'assistant', content: [],
      source: { kind: 'model', provider: sourceProvider, replayState: { response } },
    })
    const response = { provider, model, contextAnchor: anchor }
    const user: Message = { role: 'user', content: [{ type: 'text', text: 'next' }] }
    const history = [answer(response), user]
    expect(latestCodexContextAnchor([user], model)).toBeNull()
    expect(latestCodexContextAnchor(history, model)).toEqual(anchor)
    const newer = { inputTokens: 60, payloadTokens: 80 }
    expect(latestCodexContextAnchor([...history, answer({ ...response, contextAnchor: newer }), user], model)).toEqual(newer)
    const invalidAnswerList: Message[] = [
      { role: 'assistant', content: [] },
      answer({ provider, model }),
      answer({ ...response, model: 'gpt-6.2-astra' }),
      answer(response, 'sub2api'),
      answer({ ...response, provider: 'relayone' }),
      answer({ ...response, contextAnchor: { ...anchor, inputTokens: 0 } }),
      answer({ ...response, contextAnchor: { ...anchor, payloadTokens: 1.5 } }),
    ]
    for (const latest of invalidAnswerList) {
      expect(latestCodexContextAnchor([...history, latest, user], model), JSON.stringify(latest)).toBeNull()
    }
  })

  it('keeps the static head and latest user turn around a fresh checkpoint', () => {
    const payload = {
      model: 'gpt-6.2-astra',
      input: [
        { type: 'message', role: 'developer', content: [] },
        { type: 'message', role: 'user', content: 'old' },
        { type: 'message', role: 'assistant', content: 'old answer' },
        { type: 'message', role: 'user', content: 'current' },
      ],
    }
    const projected = projectFreshCodexCompaction(payload, {
      model: 'gpt-6.2-astra',
      item: { type: 'compaction', encrypted_content: 'opaque' },
    })
    expect(projected.input).toEqual([
      payload.input[0],
      { type: 'compaction', encrypted_content: 'opaque' },
      payload.input[3],
    ])
    // 压缩点之前的历史已被 checkpoint 取代，只剩 developer 与 system 消息随请求发出
    const withHistory = projectFreshCodexCompaction({
      model: 'gpt-6.2-astra',
      input: [
        { type: 'message', role: 'developer', content: [] },
        { type: 'message', role: 'system', content: [] },
        { type: 'message', role: 'user', content: 'old' },
        { type: 'function_call', call_id: 'c1', name: 'lookup', arguments: '{}' },
        { type: 'function_call_output', call_id: 'c1', output: 'x' },
        { type: 'message', role: 'user', content: 'current' },
      ],
    }, { model: 'gpt-6.2-astra', item: { type: 'compaction', encrypted_content: 'opaque' } })
    expect(withHistory.input).toEqual([
      { type: 'message', role: 'developer', content: [] },
      { type: 'message', role: 'system', content: [] },
      { type: 'compaction', encrypted_content: 'opaque' },
      { type: 'message', role: 'user', content: 'current' },
    ])
  })

  it('rejects checkpoints from an incompatible model configuration', () => {
    expect(checkpointFromMetadata({
      model: 'gpt-6.2-astra',
      compHash: 'config-a',
      item: compaction,
    }, 'gpt-6.2-astra', 'config-b')).toBeNull()
  })

  it('keeps the Lite additional_tools item in the static head', () => {
    const toolItem = {
      type: 'additional_tools',
      id: 'at_1',
      role: 'developer',
      tools: [{ type: 'namespace', name: 'functions', tools: [{ type: 'function', name: 'bash' }] }],
    }
    const developerItem = { type: 'message', role: 'developer', content: [] }
    const current = { type: 'message', role: 'user', content: 'current' }
    const projected = projectFreshCodexCompaction({
      model: 'gpt-6.3-astra',
      input: [toolItem, developerItem, { type: 'message', role: 'user', content: 'old' }, current],
    }, {
      model: 'gpt-6.3-astra',
      item: { type: 'compaction', encrypted_content: 'opaque' },
    })
    expect(projected.input).toEqual([
      toolItem,
      developerItem,
      { type: 'compaction', encrypted_content: 'opaque' },
      current,
    ])
  })

  it('requires exactly one encrypted compaction item', () => {
    expect(checkpointFromOutputItems([], 'gpt-6.2-astra', null)).toBeNull()
    expect(checkpointFromOutputItems([
      { type: 'compaction', encrypted_content: 'a' },
      { type: 'compaction', encrypted_content: 'b' },
    ], 'gpt-6.2-astra', null)).toBeNull()
  })

  it('runs remote-v2 before the answer, persists the checkpoint, and projects later history', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetchFn = vi.fn<typeof fetch>(async (_input, init) => {
      const body = JSON.parse(requestBodyText(init?.body)) as Record<string, unknown>
      bodies.push(body)
      if (bodies.length === 1) return sse([
        { type: 'response.output_item.done', item: compaction },
        { type: 'response.completed', response: { id: 'compact-1', output: [compaction] } },
      ])
      const answer = {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: bodies.length === 2 ? 'first answer' : 'second answer' }],
      }
      return sse([
        { type: 'response.output_item.done', item: answer },
        { type: 'response.completed', response: { id: `answer-${bodies.length}`, output: [answer] } },
      ])
    })
    const client = await clientWith(fetchFn)
    const first = await collect(client.stream(options('current task'), () => capabilities))
    expect(bodies).toHaveLength(2)
    expect((bodies[0]!.input as unknown[]).at(-1)).toEqual({ type: 'compaction_trigger' })
    expect(bodies[1]!.input).toEqual([compaction, expect.objectContaining({ role: 'user' })])
    const finish = first.at(-1) as any
    expect(finish.replayState.response.nativeCompaction).toMatchObject({
      model: 'gpt-6.2-astra',
      compHash: 'config-1',
      item: compaction,
    })
    expect(finish.replayState.response.outputItems[0]).toEqual(compaction)

    const secondOptions = {
      ...options('next task'),
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'old task' }] },
        {
          role: 'assistant',
          content: [{ type: 'text', text: 'first answer' }],
          source: { kind: 'model', provider: 'codex-chatgpt', model: 'gpt-6.2-astra', replayState: finish.replayState },
        },
        { role: 'user', content: [{ type: 'text', text: 'next task' }] },
      ],
    } as GenerateOptions
    await collect(client.stream(secondOptions, () => ({ ...capabilities, autoCompactTokenLimit: 1_000_000 })))
    expect(bodies).toHaveLength(3)
    const thirdInput = bodies[2]!.input as Record<string, unknown>[]
    expect(thirdInput.filter(item => item.type === 'compaction')).toEqual([compaction])
    expect(JSON.stringify(thirdInput)).not.toContain('old task')
    expect(JSON.stringify(thirdInput)).toContain('next task')
  })

  it.each(['compact', 'checkpoint'] as const)('Codex 拒绝 %s 时沿用同一会话和原始前缀回退', async refusal => {
    const scenario = manualScenario('codex-chatgpt', 'gpt-6.2-astra', refusal)
    const client = await clientWith(scenario.fetchFn, scenario.manualCompaction)
    await scenario.verifyFallback(turn => client.stream(turn, () => ({
      ...capabilities, contextWindow: 500_000, autoCompactTokenLimit: null,
    })))
  })

  it('Codex 更换凭据后从 DSH 恢复原始历史，不发送其他账号的检查点', async () => {
    const scenario = manualScenario('codex-chatgpt', 'gpt-6.2-astra')
    const store = new MemoryTokenStore()
    const save = (accessToken: string) => store.save({ accessToken, refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000 })
    await save('test-account-a')
    const client = new ResponsesClient(new OAuthService(store), { readImage: async () => { throw new Error('unused') } }, scenario)
    const resolve = () => ({ ...capabilities, contextWindow: 500_000, autoCompactTokenLimit: null })
    scenario.start()
    await collect(client.stream(scenario.summary, resolve))
    scenario.end()
    await save('test-account-b')
    await collect(client.stream(scenario.next, resolve))
    expect(scenario.bodies).toHaveLength(2)
    expect(scenario.bodies.at(-1)?.input).not.toContainEqual(scenario.checkpoint)
    expect(JSON.stringify(scenario.bodies.at(-1))).toContain('history before compression')
  })

  it.each([false, true])('Codex 手动压缩只请求一次并回放已提交的检查点，Lite=%s', async useResponsesLite => {
    const scenario = manualScenario('codex-chatgpt', 'gpt-6.2-astra')
    const client = await clientWith(scenario.fetchFn, scenario.manualCompaction)
    await scenario.verify(turn => client.stream(turn, () => ({
      ...capabilities, useResponsesLite, contextWindow: 500_000, autoCompactTokenLimit: null,
    })))
  })

  it('Codex Responses 按服务端计数调度压缩，刚压缩的回答不写锚点', async () => {
    const scenario = createResponsesAnchorScenario('codex-chatgpt', 'gpt-6.2-astra')
    const client = await clientWith(scenario.fetchFn)
    await scenario.verify((turn, contextWindow, compactionThresholdPercent) => client.stream(turn, () => ({
      ...capabilities, contextWindow, compactionThresholdPercent, autoCompactTokenLimit: null,
    })))
  })

  it('404 回退后按实际回答的模型记录计数锚点', async () => {
    const requestedModelList: string[] = []
    const client = await clientWith(async (_url, init) => {
      const { model } = JSON.parse(requestBodyText(init?.body))
      requestedModelList.push(model)
      if (model === 'gpt-5.6-sol') return new Response('model not found', { status: 404 })
      return sse([{ type: 'response.completed', response: { output: [], usage: { input_tokens: 200, output_tokens: 1 } } }])
    })
    const chunks = await collect(client.stream({ ...options('hello'), model: 'gpt-5.6-sol' }))
    expect(requestedModelList).toEqual(['gpt-5.6-sol', 'gpt-5.6-terra'])
    expect(chunks.find(chunk => chunk.type === 'finish')?.replayState?.response).toMatchObject({
      model: 'gpt-5.6-terra', contextAnchor: { inputTokens: 200 },
    })
  })

  it('falls back to the untouched full window after a definite remote-v2 refusal', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetchFn = vi.fn<typeof fetch>(async (_input, init) => {
      bodies.push(JSON.parse(requestBodyText(init?.body)) as Record<string, unknown>)
      if (bodies.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'unsupported' } }), { status: 400 })
      }
      return sse([{ type: 'response.completed', response: { output: [] } }])
    })
    const client = await clientWith(fetchFn)
    await collect(client.stream(options('current task'), () => capabilities))
    expect(bodies).toHaveLength(2)
    expect(bodies[1]!.input).not.toContainEqual({ type: 'compaction_trigger' })
    expect(JSON.stringify(bodies[1]!.input)).toContain('current task')
    expect(codexRemoteCompactionEnabled()).toBe(false)
  })

  it('zstd-compresses large HTTP Responses payloads to the Codex backend', async () => {
    const calls: Array<{ url: string; headers: Headers; body: unknown }> = []
    const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers), body: init?.body })
      return sse([{ type: 'response.completed', response: { id: 'answer-zstd', output: [], usage: { input_tokens: 10, output_tokens: 1 } } }])
    })
    const client = await clientWith(fetchFn)
    const text = Array.from({ length: 500 }, (_, i) => '条目 ' + i + ': 工具结果与缓存前缀 ' + Math.imul(i, 2654435761)).join('\n')
    await collect(client.stream(options(text), () => ({ ...capabilities, contextWindow: 1_000_000, autoCompactTokenLimit: null })))
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://chatgpt.com/backend-api/codex/responses')
    expect(calls[0]!.headers.get('content-encoding')).toBe('zstd')
    expect(calls[0]!.headers.has('content-length')).toBe(false)
    expect(calls[0]!.body).toBeInstanceOf(Uint8Array)
    const wire = zstdDecompressSync(calls[0]!.body as Uint8Array).toString('utf8')
    expect(wire).toContain(JSON.stringify(text))
  })
})

const compaction = { type: 'compaction', id: 'cp-1', encrypted_content: 'opaque-state' }

function options(text: string): GenerateOptions {
  return {
    provider: 'codex-chatgpt',
    model: 'gpt-6.2-astra',
    sessionId: 'session-1',
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
  } as unknown as GenerateOptions
}

async function clientWith(fetchFn: typeof fetch, manualCompaction?: ReturnType<typeof manualScenario>['manualCompaction']): Promise<ResponsesClient> {
  const store = new MemoryTokenStore()
  await store.save({ accessToken: 'access', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000 })
  return new ResponsesClient(
    new OAuthService(store),
    { readImage: async () => { throw new Error('unused') } },
    { fetchFn, manualCompaction },
  )
}

function sse(events: unknown[]): Response {
  return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  })
}

async function collect(iterable: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const result: StreamChunk[] = []
  for await (const chunk of iterable) result.push(chunk)
  return result
}
