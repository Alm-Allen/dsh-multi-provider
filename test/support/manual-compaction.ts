import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { expect, onTestFinished } from 'vitest'
import { t } from '../../src/host/common/i18n/t.ts'
import { ManualRemoteCompaction } from '../../src/host/common/manual-remote-compaction.ts'

async function collect(stream: AsyncIterable<StreamChunk>) {
  const chunks: StreamChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

export function manualScenario(provider: string, model: string, refuse?: 'compact' | 'checkpoint') {
  const directory = mkdtempSync(path.join(tmpdir(), 'dsh-manual-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const file = path.join(directory, 'state.json')
  const sessionId = ('manual-' + provider) as NonNullable<GenerateOptions['sessionId']>
  const route = { provider, model }
  const directive = 'You are performing a CONTEXT CHECKPOINT COMPACTION. Create a handoff summary for another LLM that will resume the task.'
  const source = { kind: 'compact-checkpoint', compactionId: 'c1' }
  const checkpoint = { type: 'compaction', id: 'checkpoint-id', encrypted_content: 'opaque-checkpoint' }
  const text = (value: string) => ({ role: 'user' as const, content: [{ type: 'text' as const, text: value }] })
  const summary = { ...route, sessionId, maxTokens: 65536, purpose: 'compaction', messages: [text('history before compression'), text(directive)] } as GenerateOptions
  const status = t('compaction.completed')
  const next = { ...route, sessionId, messages: [{ role: 'user', content: [...text('Checkpoint:').content, ...text(status).content, ...text('End').content], source }, text('continue')] } as unknown as GenerateOptions
  const events: { seq: number; type: string; data: unknown }[] = [
    { seq: 0, type: 'user/message', data: summary.messages[0] },
    { seq: 1, type: 'compaction/summary', data: { compactionId: 'c1', summary: text(status).content, shadowedSeqs: [0] } },
  ]
  const session = {
    readEvents: async () => events,
    deriveEventMessage: (event: { data: unknown }) => event.data,
  }
  const manualCompaction = new ManualRemoteCompaction(file, id => id === sessionId ? session as never : undefined)
  const start = (turn: number | null = null, selected = route) => {
    manualCompaction.observe(sessionId, { type: 'compaction/start', data: { turn, compactionId: source.compactionId } }, () => selected)
  }
  const end = (committed = true) => {
    if (committed) manualCompaction.observe(sessionId, { type: 'user/message', data: next.messages[0] })
    manualCompaction.observe(sessionId, { type: 'compaction/end', data: { compactionId: source.compactionId } })
  }
  const bodies: Record<string, unknown>[] = []
  const urls: string[] = []
  const headers: Headers[] = []
  const fetchFn: typeof fetch = async (url, init) => {
    urls.push(String(url))
    headers.push(new Headers(init?.headers))
    const raw = init?.body
    const body = JSON.parse(typeof raw === 'string' ? raw : zstdDecompressSync(raw as Uint8Array).toString('utf8'))
    bodies.push(body)
    const compact = String(url).endsWith('/compact') || body.input.at(-1)?.type === 'compaction_trigger'
    if ((refuse === 'compact' && compact) || (refuse === 'checkpoint' && JSON.stringify(body).includes('opaque-checkpoint'))) {
      return Response.json({ error: { message: 'Unsupported compaction' } }, { status: 400 })
    }
    const usage = { input_tokens: 50, output_tokens: 2, input_tokens_details: { cached_tokens: 30 } }
    if (String(url).endsWith('/compact')) return Response.json({ output: [checkpoint], usage })
    const trigger = body.input.at(-1)?.type === 'compaction_trigger'
    const output = trigger ? [checkpoint] : [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'summary' }] }]
    const events = trigger ? [] : [{ type: 'response.output_text.delta', delta: 'summary' }]
    const completed = { type: 'response.completed', response: { output, usage } }
    return new Response([...events, completed].map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  const verify = async (stream: (turn: GenerateOptions) => AsyncIterable<StreamChunk>) => {
    start()
    const chunks = await collect(stream(summary))
    expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', text: status }))
    expect(chunks).toContainEqual({ type: 'usage', usage: { inputTokens: 20, outputTokens: 2, cacheReadTokens: 30 } })
    expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
    expect(JSON.stringify(chunks)).not.toContain('opaque-checkpoint')
    expect(bodies).toHaveLength(1)
    expect(JSON.stringify(bodies[0])).toContain('history before compression')
    expect(JSON.stringify(bodies[0])).not.toContain(directive)
    if (provider === 'chatgpt-api') {
      expect(urls[0]).toMatch(/\/v1\/responses\/compact$/)
      expect(bodies[0]).not.toHaveProperty('stream')
      expect(bodies[0]).not.toHaveProperty('context_management')
    } else {
      expect((bodies[0]?.input as unknown[]).at(-1)).toEqual({ type: 'compaction_trigger' })
    }
    await collect(stream(next))
    expect(JSON.stringify(bodies.at(-1))).toContain('history before compression')
    expect(bodies.at(-1)?.input).not.toContainEqual(checkpoint)
    end()
    await collect(stream(next))
    expect(bodies.at(-1)?.input).toContainEqual(checkpoint)
    expect(JSON.stringify(bodies.at(-1))).toContain('continue')
    expect(JSON.stringify(bodies.at(-1))).not.toContain(status)
    expect(JSON.stringify(bodies.at(-1))).not.toContain('history before compression')
    expect(JSON.stringify(next)).toContain(status)
    const count = bodies.length
    await expect(collect(stream({ ...next, sessionId: 'other' as GenerateOptions['sessionId'] }))).rejects.toThrow()
    expect(bodies).toHaveLength(count)
  }
  const verifyFallback = async (stream: (turn: GenerateOptions) => AsyncIterable<StreamChunk>) => {
    const common = {
      ...summary,
      tools: [{ name: 'lookup', description: 'lookup', parameters: { type: 'object' } }],
      messages: [{ ...text('stable system text'), role: 'system' }, ...summary.messages],
    } as GenerateOptions
    const main = { ...common, maxTokens: 32768, purpose: undefined, messages: common.messages.slice(0, -1), reasoningEffort: 'high' } as GenerateOptions
    await collect(stream(main))
    start()
    const chunks = await collect(stream(common))
    const first = bodies[0]!
    if (provider !== 'chatgpt-api') {
      const expected = structuredClone(first)
      // remote-v2 的触发请求不带 reasoning.summary，与自动路径一致。
      if (provider !== 'codex-chatgpt') delete (expected.reasoning as Record<string, unknown>).summary
      expect(bodies[1]).toEqual({ ...expected, input: [...first.input as unknown[], { type: 'compaction_trigger' }] })
    }
    if (refuse === 'checkpoint') {
      expect(bodies).toHaveLength(2)
      expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', text: status }))
      end()
      await collect(stream({ ...main, messages: [main.messages[0]!, ...next.messages] }))
      expect(bodies).toHaveLength(4)
      expect(bodies[2]?.input).toContainEqual(checkpoint)
      expect(JSON.stringify(bodies.at(-1))).toContain('continue')
      expect(JSON.stringify(bodies.at(-1))).not.toContain(status)
    } else {
      expect(bodies).toHaveLength(3)
      expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', text: 'summary' }))
      expect(JSON.stringify(bodies.at(-1))).toContain(directive)
      if (provider === 'relayone' || provider === 'sub2api') expect(bodies.at(-1)?.max_output_tokens).toBe(65536)
      end(false)
    }
    const fallback = bodies.at(-1)!
    expect(fallback.model).toBe(first.model)
    expect(fallback.instructions).toEqual(first.instructions)
    expect(fallback.tools).toEqual(first.tools)
    expect((fallback.input as unknown[]).slice(0, -1)).toEqual(first.input)
    expect(fallback.input).not.toContainEqual(checkpoint)
    expect(fallback.context_management).toBeUndefined()
    if (provider !== 'codex-chatgpt') expect(fallback.reasoning).toMatchObject({ effort: 'high' })
    if (refuse === 'checkpoint') {
      await collect(stream(next))
      expect(bodies).toHaveLength(5)
      expect(JSON.stringify(bodies.at(-1))).toContain('history before compression')
      expect(bodies.at(-1)?.input).not.toContainEqual(checkpoint)
    }
    if (provider !== 'chatgpt-api') {
      expect(first.prompt_cache_key).toBeTypeOf('string')
      for (const body of bodies) expect(body.prompt_cache_key).toBe(first.prompt_cache_key)
    }
    for (const request of headers) {
      expect(request.get('authorization') === headers[0]!.get('authorization')).toBe(true)
      if (provider === 'sub2api') expect(request.get('x-session-affinity')).toBe(first.prompt_cache_key)
      if (provider === 'codex-chatgpt') expect(request.get('session-id')).toBe(first.prompt_cache_key)
    }
  }
  return { manualCompaction, fetchFn, verify, verifyFallback, start, end, next, summary, file, bodies, urls, checkpoint, events, session, status }
}
