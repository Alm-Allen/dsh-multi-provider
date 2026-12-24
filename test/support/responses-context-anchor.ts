import { createAssistantMessage, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { zstdDecompressSync } from 'node:zlib'
import { expect } from 'vitest'
import { estimateCodexPayloadTokens } from '../../src/host/codex-remote-compaction.ts'
import { isRecord } from '../../src/host/common/json-utils.ts'

async function readReplayState(stream: AsyncIterable<StreamChunk>) {
  const finishList: Extract<StreamChunk, { type: 'finish' }>[] = []
  for await (const chunk of stream) if (chunk.type === 'finish') finishList.push(chunk)
  expect(finishList).toHaveLength(1)
  const replayState = finishList[0]?.replayState
  if (!isRecord(replayState?.response)) throw new Error('Responses 回答缺少回放数据')
  return { ...replayState, response: replayState.response }
}

/** 三条 Responses 线路回放同一段历史，只有窗口和发起请求的方式不同 */
export function createResponsesAnchorScenario(provider: string, model: string) {
  const bodyList: Record<string, unknown>[] = []
  const trigger = { type: 'compaction_trigger' }
  const checkpoint = { type: 'compaction', id: `cp-${provider}`, encrypted_content: 'opaque-checkpoint' }
  const answer = { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'done' }] }
  const usage = { input_tokens: 2_000, input_tokens_details: { cached_tokens: 1_500 }, output_tokens: 3 }
  const fetchFn: typeof fetch = async (_url, init) => {
    const raw = init?.body
    const body = JSON.parse(typeof raw === 'string' ? raw : zstdDecompressSync(raw as Uint8Array).toString('utf8')) as Record<string, unknown>
    bodyList.push(body)
    const isTrigger = Array.isArray(body.input) && body.input.at(-1)?.type === trigger.type
    const output = isTrigger ? checkpoint : answer
    const events = [
      { type: 'response.output_item.done', item: output },
      { type: 'response.completed', response: { id: `resp-${bodyList.length}`, output: [output], usage } },
    ]
    return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    })
  }

  const verify = async (stream: (options: GenerateOptions, window: number, percent?: number) => AsyncIterable<StreamChunk>) => {
    const turn: GenerateOptions = {
      provider, model, sessionId: `${provider}-anchor-session` as GenerateOptions['sessionId'],
      messages: [{ role: 'user', content: [{ type: 'text', text: 'x'.repeat(48_000) }] }],
    }
    const replayState = await readReplayState(stream(turn, 1_000_000))
    expect(bodyList).toHaveLength(1)
    const payloadTokens = estimateCodexPayloadTokens(bodyList[0]!)
    expect(payloadTokens).toBeGreaterThan(12_000)
    expect(replayState.response).toMatchObject({
      provider, model, contextAnchor: { inputTokens: 2_000, payloadTokens },
    })

    const next = (previous: GenerateOptions, replay: unknown): GenerateOptions => ({
      ...previous,
      messages: [
        ...previous.messages,
        createAssistantMessage({ source: { provider, model, replayState: replay }, content: [{ type: 'text', text: 'done' }] }),
        { role: 'user', content: [{ type: 'text', text: 'next task' }] },
      ],
    })
    // 本地估算超过 8K，服务端的 2K 加本轮增量仍未到阈值
    bodyList.length = 0
    await readReplayState(stream(next(turn, replayState), 10_000))
    expect(bodyList).toHaveLength(1)
    expect(bodyList[0]!.input).not.toContainEqual(trigger)

    const { contextAnchor: _dropped, ...withoutAnchor } = replayState.response
    bodyList.length = 0
    const unanchored = next(turn, { response: withoutAnchor })
    const fresh = await readReplayState(stream(unanchored, 10_000))
    expect(bodyList).toHaveLength(2)
    expect((bodyList[0]!.input as unknown[]).at(-1)).toEqual(trigger)
    expect(bodyList[1]!.input).toContainEqual(checkpoint)
    expect(bodyList[1]!.input).not.toContainEqual(trigger)
    expect(fresh.response).toMatchObject({ nativeCompaction: { model, item: checkpoint } })
    expect(fresh.response).not.toHaveProperty('contextAnchor')

    // 复用旧检查点时请求已去掉上一轮尾部，可以重新写入计数
    bodyList.length = 0
    const resumedReplay = await readReplayState(stream(next(unanchored, fresh), 10_000))
    expect(bodyList).toHaveLength(1)
    expect(bodyList[0]!.input).toContainEqual(checkpoint)
    expect(resumedReplay.response).not.toHaveProperty('nativeCompaction')
    expect(resumedReplay.response).toMatchObject({
      provider, model, contextAnchor: { inputTokens: 2_000, payloadTokens: estimateCodexPayloadTokens(bodyList[0]!) },
    })

    // 本地估算不足 16K 时，服务端计数也能单独触发压缩
    const highUsage = { ...withoutAnchor, contextAnchor: { inputTokens: 16_000, payloadTokens } }
    bodyList.length = 0
    await readReplayState(stream(next(turn, { response: highUsage }), 20_000))
    expect(bodyList).toHaveLength(2)
    expect((bodyList[0]!.input as unknown[]).at(-1)).toEqual(trigger)

    // 仍然是服务端 2K 的上下文，自定义阈值使这次请求越过 1.8K。
    bodyList.length = 0
    await readReplayState(stream(next(turn, replayState), 12_000, 15))
    expect(bodyList).toHaveLength(2)
    expect((bodyList[0]!.input as unknown[]).at(-1)).toEqual(trigger)
  }
  return { fetchFn, verify }
}
