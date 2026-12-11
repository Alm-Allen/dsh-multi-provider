import { describe, expect, it } from 'vitest'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { copilotGuardedFetch } from '../src/host/copilot/adapter.ts'
import { CopilotAdapter } from '../src/host/copilot/adapter.ts'
import type { CopilotModelRecord } from '../src/host/copilot/model-catalog.ts'
import type { CopilotCredentials } from '../src/host/copilot/types.ts'

// Inlined from the upstream test harness module: this round only adds test/<line>-*.test.ts.
const TEST_MODEL: CopilotModelRecord = {
  id: 'gpt-5.5',
  name: 'GPT-5.5',
  contextWindow: 400_000,
  maxOutputTokens: 32_768,
  supportsTools: true,
  supportsImages: false,
  reasoningEfforts: ['low', 'medium', 'high'],
  vendor: 'openai',
}

const NARROW_MODEL: CopilotModelRecord = {
  ...TEST_MODEL,
  id: 'gpt-5.5-narrow',
  name: 'GPT-5.5 Narrow',
  contextWindow: 100_000,
  maxOutputTokens: 64_000,
}

interface AdapterHarness {
  adapter: CopilotAdapter
  /** Bearer resolutions, so a test can prove the trade is late and per attempt. */
  bearerCalls: number
  /** Request bodies in the order they were sent. */
  bodies: Array<Record<string, unknown>>
}

function credentials(overrides: Partial<CopilotCredentials> = {}): CopilotCredentials {
  return {
    githubToken: 'ghu_test',
    login: 'octocat',
    plan: 'individual',
    accessTypeSku: 'individual',
    planLabel: 'Pro',
    host: 'github.com',
    authenticatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

/** Build the line's adapter over injected transports, without touching a real pool. */
function adapterHarness(
  fetchFn: typeof fetch,
  catalog: readonly CopilotModelRecord[] = [TEST_MODEL, NARROW_MODEL],
): AdapterHarness {
  const bodies: Array<Record<string, unknown>> = []
  const harness = { bearerCalls: 0 } as AdapterHarness
  const recorder = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body) as Record<string, unknown>)
    return await fetchFn(input, init)
  }) as typeof fetch
  const adapter = new CopilotAdapter(
    { getEffectiveAccount: async () => ({ account: { id: 'acc_1' }, credentials: credentials() }), markAuthFailed: async () => undefined } as never,
    { read: async () => ({ enabled: true, enabledModelIds: null, contextWindowOverrides: {}, defaultReasoningEffort: null, selectedAccountId: null }) } as never,
    {
      fetchFn: recorder,
      catalog: () => catalog,
      catalogSource: () => 'live',
      sessions: { bearerFor: async () => { harness.bearerCalls += 1; return { token: 'session-token', traded: true } } } as never,
    },
  )
  harness.adapter = adapter
  harness.bodies = bodies
  return harness
}

function options(overrides: Partial<Record<string, unknown>> = {}): GenerateOptions {
  // Block content, not a bare string: the harness normalizer keeps only blocks, so a
  // string-content message would reach the mapper as an empty row and be dropped.
  return {
    model: TEST_MODEL.id,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    sessionId: 'session-1',
    ...overrides,
  } as unknown as GenerateOptions
}

async function drain(stream: AsyncIterable<{ type: string; text?: string }>): Promise<string> {
  let text = ''
  for await (const chunk of stream) if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
  return text
}

const COMPLETION = [
  'data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}',
  'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}',
  'data: [DONE]',
  '',
].join('\n\n')

function sseResponse(body: string = COMPLETION): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

describe('Copilot same-prefix coordination', () => {
  it('serializes two concurrent requests that share one cached prefix', async () => {
    const startedAt: number[] = []
    let first = true
    const fetchFn = (async () => {
      startedAt.push(Date.now())
      const delayMs = first ? 120 : 0
      first = false
      await new Promise(resolve => setTimeout(resolve, delayMs))
      return sseResponse()
    }) as typeof fetch

    // A shared static prefix needs a system message: without one the line cannot
    // name a cache group and coordination is correctly a no-op.
    const shared = options({
      messages: [
        { role: 'system', content: [{ type: 'text', text: 'You are helpful.' }] },
        { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      ],
    })
    const harness = adapterHarness(fetchFn)
    await Promise.all([drain(harness.adapter.stream(shared)), drain(harness.adapter.stream(shared))])

    expect(startedAt).toHaveLength(2)
    // The follower waits for the leader's lease instead of racing it into a second cache entry.
    expect(startedAt[1]! - startedAt[0]!).toBeGreaterThanOrEqual(100)
  })
})

describe('Copilot session token timing', () => {
  it('trades the token at call time, once per attempt, not before coordination', async () => {
    let traded = 0
    const fetchFn = (async () => { traded += 1; return sseResponse() }) as typeof fetch
    const harness = adapterHarness(fetchFn)
    await drain(harness.adapter.stream(options()))
    expect(harness.bearerCalls).toBe(1)
    expect(traded).toBe(1)
  })
})

describe('Copilot context budget recovery', () => {
  it('retries a rejected output budget with the reduced one instead of failing the turn', async () => {
    // window 120000, prompt 50000, completion 50000 -> the 100000 asked for does not fit.
    const overflow = 'maximum context length is 120000 tokens, however you requested 150000 tokens (50000 in the messages, 100000 in the completion)'
    const budgets: string[] = []
    let attempt = 0
    let trades = 0
    const baseFetch = (async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      attempt += 1
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      budgets.push(String(body.max_tokens))
      if (attempt === 1) return new Response(JSON.stringify({ error: { message: overflow } }), { status: 400 })
      return new Response('ok', { status: 200 })
    }) as typeof fetch

    const guarded = copilotGuardedFetch(baseFetch, async () => { trades += 1; return { token: 'session-token' } })
    const response = await guarded('https://api.githubcopilot.com/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model: 'gpt-5.5', messages: [], max_tokens: 100_000 }),
    })

    expect(response.status).toBe(200)
    // 120000 - 50000 - 1024 = 68976.
    expect(budgets).toEqual(['100000', '68976'])
    expect(trades).toBe(2)
  })

  it('leaves a refusal it cannot diagnose on the ordinary failure path', async () => {
    let attempt = 0
    const baseFetch = (async () => {
      attempt += 1
      return new Response(JSON.stringify({ error: { message: 'model is unavailable' } }), { status: 400 })
    }) as typeof fetch
    const guarded = copilotGuardedFetch(baseFetch, async () => ({ token: 't' }))
    const response = await guarded('https://api.githubcopilot.com/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model: 'gpt-5.5', messages: [], max_tokens: 4096 }),
    })
    expect(response.status).toBe(400)
    expect(attempt).toBe(1)
  })

  it('sends the recovered retry through the same bearer decision', async () => {
    let attempt = 0
    const tokens: string[] = []
    const baseFetch = (async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      attempt += 1
      const headers = new Headers(init?.headers as HeadersInit)
      tokens.push(headers.get('Authorization') ?? '')
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { message: 'maximum context length is 120000 tokens, however you requested 150000 tokens (50000 in the messages, 100000 in the completion)' } }), { status: 400 })
      }
      return new Response('ok', { status: 200 })
    }) as typeof fetch
    const guarded = copilotGuardedFetch(baseFetch, async () => ({ token: 'fresh-token' }))
    await guarded('https://api.githubcopilot.com/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model: 'gpt-5.5', messages: [], max_tokens: 100_000 }),
    })
    expect(tokens).toHaveLength(2)
    expect(tokens[0]).toBe(tokens[1])
    expect(tokens[0]).toContain('fresh-token')
  })
})

describe('Copilot session effort memory', () => {
  it("gives an auxiliary request the main turn's named effort", async () => {
    const harness = adapterHarness((async () => sseResponse()) as typeof fetch)

    await drain(harness.adapter.stream(options({ reasoningEffort: 'high' })))
    await drain(harness.adapter.stream(options({ purpose: 'compaction' })))

    expect(harness.bodies[0]?.reasoning_effort).toBe('high')
    // Without the memory the compaction call would go out at the model default and
    // re-read the conversation as a cold prefix.
    expect(harness.bodies[1]?.reasoning_effort).toBe('high')
  })

  it('does not carry an effort across sessions', async () => {
    const harness = adapterHarness((async () => sseResponse()) as typeof fetch)
    await drain(harness.adapter.stream(options({ sessionId: 'session-a', reasoningEffort: 'high' })))
    await drain(harness.adapter.stream(options({ sessionId: 'session-b', purpose: 'compaction' })))
    expect(harness.bodies[1]?.reasoning_effort).toBeUndefined()
  })
})

describe('Copilot output reservation', () => {
  it('keeps the model output budget when it fits the compaction policy', async () => {
    const harness = adapterHarness((async () => sseResponse()) as typeof fetch)
    const resolved = await harness.adapter.resolveModel('copilot', TEST_MODEL.id)
    expect(resolved.defaultMaxTokens).toBe(TEST_MODEL.maxOutputTokens)
  })

  it('omits the reservation on a window too small to hold it', async () => {
    const harness = adapterHarness((async () => sseResponse()) as typeof fetch)
    const resolved = await harness.adapter.resolveModel('copilot', NARROW_MODEL.id)
    expect(resolved.defaultMaxTokens).toBeUndefined()
    expect(resolved.context?.contextWindow).toBe(NARROW_MODEL.contextWindow)
  })
})

describe('Copilot request shaping from the harness options', () => {
  it('sends the settings default effort when the request names none, and passes temperature and stop through', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const fetchFn = (async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return sseResponse()
    }) as typeof fetch
    const adapter = new CopilotAdapter(
      { getEffectiveAccount: async () => ({ account: { id: 'acc_1' }, credentials: credentials() }), markAuthFailed: async () => undefined } as never,
      {
        read: async () => ({
          enabled: true, enabledModelIds: null, contextWindowOverrides: {},
          defaultReasoningEffort: 'high', selectedAccountId: null,
        }),
      } as never,
      {
        fetchFn,
        catalog: () => [TEST_MODEL],
        catalogSource: () => 'live',
        sessions: { bearerFor: async () => ({ token: 'session-token', traded: true }) } as never,
      },
    )
    // 请求没点名档位：设置里的默认档生效。
    await drain(adapter.stream(options({ temperature: 0.3, stop: ['END'], maxTokens: 1024 })))
    expect(bodies[0]?.reasoning_effort).toBe('high')
    expect(bodies[0]?.temperature).toBe(0.3)
    expect(bodies[0]?.stop).toEqual(['END'])
    expect(bodies[0]?.max_tokens).toBe(1024)

    // 请求点名了就按请求走。
    await drain(adapter.stream(options({ reasoningEffort: 'low' })))
    expect(bodies[1]?.reasoning_effort).toBe('low')
  })

  it('puts the harness system prompt on the wire as the leading system row', async () => {
    const bodies: Array<Record<string, unknown>> = []
    const fetchFn = (async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return sseResponse()
    }) as typeof fetch
    const harness = adapterHarness(fetchFn)
    await drain(harness.adapter.stream(options({ system: 'You are DSH.' })))
    const messages = harness.bodies[0]?.messages as Array<Record<string, unknown>>
    expect(messages[0]).toEqual({ role: 'system', content: 'You are DSH.' })
  })
})
