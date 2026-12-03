import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { CopilotAdapter } from '../src/host/copilot/adapter.ts'
import type { CopilotModelRecord } from '../src/host/copilot/model-catalog.ts'
import type { CopilotCredentials } from '../src/host/copilot/types.ts'

/**
 * Only this window is shortened. The watchdog itself stays real: shortening the
 * watchdog would prove nothing about whether transport activity resets it.
 */
vi.mock('../src/host/common/idle-watchdog.ts', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  STREAM_IDLE_TIMEOUT_MS: 250,
}))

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

/** Heartbeats must be far shorter than the window, or one slow machine fails a green case. */
const HEARTBEAT_GAP_MS = 40
/** A comment-only frame: the connection is alive, the parser emits nothing. */
const HEARTBEAT = ': ping\n\n'

/**
 * A body that hands out bytes on a real timeline and honours abort.
 *
 * The watchdog only *notifies* through its signal, so a body that ignored abort
 * would leave the silence case hanging instead of proving the timeout fires.
 */
function scheduledBody(
  signal: AbortSignal | null | undefined,
  plan: ReadonlyArray<{ text: string; afterMs: number }>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener('abort', () => {
        stop()
        try { controller.error(new Error('aborted')) } catch { /* already settled */ }
      }, { once: true })
      let index = 0
      const pump = (): void => {
        if (signal?.aborted === true) { stop(); return }
        const next = plan[index]
        index += 1
        if (next === undefined) { controller.close(); return }
        if (next.text !== '') controller.enqueue(encoder.encode(next.text))
        timer = setTimeout(pump, next.afterMs)
      }
      pump()
    },
    cancel() { stop() },
  })
}

function fetchWith(signalHolder?: { signal?: AbortSignal | null }, plan?: ReadonlyArray<{ text: string; afterMs: number }>): typeof fetch {
  return (async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => (
    new Response(scheduledBody(init?.signal, plan ?? []), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  )) as typeof fetch
}

afterEach(() => { vi.restoreAllMocks() })

describe('Copilot stream idle watchdog', () => {
  it('survives a heartbeat-only run that produces no chunk for four window widths', async () => {
    // 20 x 40ms = 800ms of pure heartbeats, then one completion: 3.2x the 250ms window.
    const plan = [
      ...Array.from({ length: 20 }, () => ({ text: HEARTBEAT, afterMs: HEARTBEAT_GAP_MS })),
      { text: 'data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}\n\n', afterMs: 0 },
      { text: 'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n', afterMs: 0 },
      { text: 'data: [DONE]\n\n', afterMs: 0 },
    ]
    const harness = adapterHarness(fetchWith(undefined, plan))
    expect(await drain(harness.adapter.stream(options()))).toBe('ok')
  })

  it('fails a truly silent stream with the idle-timeout code instead of hanging', async () => {
    // One heartbeat, then nothing: the connection is open and dead.
    const harness = adapterHarness(fetchWith(undefined, [{ text: HEARTBEAT, afterMs: 5_000 }]))
    const failure = await drain(harness.adapter.stream(options())).then(() => null, (error: unknown) => error as { code?: string; message: string })
    expect(failure).not.toBeNull()
    expect(failure?.code).toBe('TIMEOUT')
    expect(failure?.message).toContain('stream idle timeout')
  })
})

describe('Copilot transport carries the line name into its timeout message', () => {
  it('names the line so a support report can be tied to it', async () => {
    const harness = adapterHarness(fetchWith(undefined, [{ text: '', afterMs: 5_000 }]))
    const failure = await drain(harness.adapter.stream(options())).then(() => null, (error: unknown) => error as { message: string })
    expect(failure?.message).toContain('GitHub Copilot')
  })
})
