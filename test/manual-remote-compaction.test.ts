import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizeGenerateOptions } from '../src/host/common/llm-compat.ts'
import { ManualRemoteCompaction } from '../src/host/common/manual-remote-compaction.ts'
import { manualScenario } from './support/manual-compaction.ts'

function fixture() {
  const scenario = manualScenario('relayone', 'gpt-6-astra')
  const request = normalizeGenerateOptions(scenario.summary)
  const body = { input: request.messages.map(message => ({ role: message.role, content: message.content })) }
  return { ...scenario, request, body, replay: normalizeGenerateOptions(scenario.next) }
}

describe('DSH 手动压缩事务', () => {
  it('压力压缩、不同的摘要模型、无事务和普通请求都不强制压缩', () => {
    const { manualCompaction, request, body, start, end } = fixture()
    expect(manualCompaction.prepare(request, body)).toBeUndefined()
    start(3)
    expect(manualCompaction.prepare(request, body)).toBeUndefined()
    start(null, { provider: 'sub2api', model: request.model })
    expect(manualCompaction.prepare(request, body)).toBeUndefined()
    start(null, { provider: request.provider, model: 'other' })
    expect(manualCompaction.prepare(request, body)).toBeUndefined()
    start()
    expect(manualCompaction.prepare({ ...request, purpose: undefined }, body)).toBeUndefined()
    expect(manualCompaction.prepare(request, { input: body.input.slice(0, 1) })).toBeUndefined()
    expect(manualCompaction.prepare(request, body)).toBeDefined()
    end(false)
    expect(manualCompaction.prepare(request, body)).toBeUndefined()
  })

  it('重启后采用 DSH 主请求头，优先使用同一模型实际发出的输出上限', () => {
    const { manualCompaction, request, body } = fixture()
    const start = () => manualCompaction.observe(request.sessionId!, { type: 'compaction/start', data: { turn: null, compactionId: 'c1' } },
      undefined, () => ({ provider: request.provider, model: request.model, maxTokens: 32768, reasoningEffort: 'xhigh' }))
    const original = { ...body, max_output_tokens: 65536 }
    start()
    expect(manualCompaction.prepare(request, original)?.payload).toMatchObject({ max_output_tokens: 32768, reasoning: { effort: 'xhigh' } })
    const main = { ...request, purpose: undefined }
    manualCompaction.prepare(main, { max_output_tokens: 8192, reasoning: { effort: 'medium' } })
    manualCompaction.prepare({ ...main, sessionId: 'unrelated' as typeof main.sessionId }, { max_output_tokens: 4096 })
    start()
    expect(manualCompaction.prepare(request, original)?.payload).toMatchObject({ max_output_tokens: 8192, reasoning: { effort: 'medium' } })
    expect(original.max_output_tokens).toBe(65536)
  })

  it('DSH 按剩余窗口缩小本次输出预算时，手动压缩及回退都不超过该上限', () => {
    const { manualCompaction, request, body, start } = fixture()
    manualCompaction.prepare({ ...request, purpose: undefined }, { max_output_tokens: 32768 })
    start()
    const fitted = { ...body, max_output_tokens: 21355 }
    const manual = manualCompaction.prepare(request, fitted)
    expect(manual?.payload.max_output_tokens).toBe(21355)
    expect(fitted.max_output_tokens).toBe(21355)
    expect(fitted.input).toHaveLength(2)
    expect(manualCompaction.prepare(request, body)?.payload).not.toHaveProperty('max_output_tokens')
  })

  it('仅在内存中回放带用户输入项的完整结果，重启后从 DSH 取回原历史', async () => {
    const { manualCompaction, request, body, replay, start, end, checkpoint, file, session } = fixture()
    const output = [{ role: 'user', content: 'private input' }, checkpoint]
    start()
    const chunks = manualCompaction.prepare(request, body)!.complete(checkpoint, undefined, output)
    end()
    expect(JSON.stringify(chunks)).not.toMatch(/private input|opaque-checkpoint/)
    expect(existsSync(file)).toBe(false)
    expect(manualCompaction.restore(replay)?.options.messages[0]).toMatchObject({
      source: { replayState: { response: { outputItems: output } } },
    })
    const restarted = new ManualRemoteCompaction(file, () => session as never)
    expect(restarted.restore(replay)).toBeUndefined()
    expect(JSON.stringify(await restarted.fallback(replay))).toContain('history before compression')
  })

  it('连续压缩后切到其他线路按原顺序恢复历史，并丢弃旧模型的加密回放项', async () => {
    const { manualCompaction, next, events, status } = fixture()
    const reply = { role: 'assistant', content: [{ type: 'text', text: 'reply' }],
      source: { kind: 'model', provider: next.provider, replayState: { secret: 'opaque' } } }
    events.push(
      { seq: 2, type: 'user/message', data: next.messages[0] },
      { seq: 3, type: 'assistant/message', data: reply },
      { seq: 4, type: 'compaction/summary', data: { compactionId: 'c2', summary: [{ type: 'text', text: status }], shadowedSeqs: [2, 3] } },
    )
    const newer = { ...next.messages[0], source: { kind: 'compact-checkpoint', compactionId: 'c2' } }
    const options = { ...next, provider: 'other', messages: [newer, next.messages[1]] } as unknown as typeof next
    expect(manualCompaction.needsFallback(options)).toBe(true)
    const stream = manualCompaction.otherProvider(options, () => { throw new Error('unexpected dispatch') }, async function* (restored) {
      expect(manualCompaction.needsFallback(restored)).toBe(false)
      expect(restored.messages.map(message => message.role)).toEqual(['user', 'assistant', 'user'])
      expect(JSON.stringify(restored)).not.toContain('opaque')
      yield { type: 'finish', reason: { kind: 'stop' } }
    })
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    expect(chunks).toEqual([{ type: 'finish', reason: { kind: 'stop' } }])
    expect(reply.source.replayState.secret).toBe('opaque')
  })

  it('正常 DSH 摘要始终可用，历史缺失时不把完成提示传给模型', async () => {
    const { manualCompaction, replay, events } = fixture()
    const ordinary = { ...replay, messages: [{ ...replay.messages[0]!, content: [{ type: 'text' as const, text: 'DSH readable summary' }] }] }
    expect(await manualCompaction.fallback(ordinary)).toBe(ordinary)
    events.length = 0
    await expect(manualCompaction.fallback(replay)).rejects.toThrow()
  })

  it('宿主取消、校验失败或收到其他事务的摘要时不保存检查点', () => {
    const { manualCompaction, request, body, replay, start, end, checkpoint, file } = fixture()
    start()
    manualCompaction.prepare(request, body)!.complete(checkpoint)
    manualCompaction.observe(request.sessionId!, {
      type: 'user/message', data: { source: { kind: 'compact-checkpoint', compactionId: 'other' } },
    })
    end(false)
    expect(manualCompaction.restore(replay)).toBeUndefined()
    expect(existsSync(file)).toBe(false)
  })

  it('重启只恢复同一会话、线路、模型、凭据和端点的密文，不落盘明文', () => {
    const { manualCompaction, request, body, replay, start, end, checkpoint, file } = fixture()
    start()
    manualCompaction.prepare(request, body, 'credential-scope', 'endpoint')!.complete({ ...checkpoint, summary: 'must not persist' })
    end()
    const disk = readFileSync(file, 'utf8')
    expect(disk).not.toMatch(/must not persist|credential-scope|history before compression|DSH readable summary|manual-relayone/)
    const restored = new ManualRemoteCompaction(file)
    expect(restored.restore(replay, 'credential-scope', 'endpoint')?.options.messages[0]).toMatchObject({
      role: 'assistant', source: { replayState: { response: { outputItems: [checkpoint] } } },
    })
    expect(restored.restore(replay, 'other-key', 'endpoint')).toBeUndefined()
    expect(restored.restore(replay, 'credential-scope', 'other')).toBeUndefined()
    expect(restored.restore({ ...replay, model: 'other' }, 'credential-scope', 'endpoint')).toBeUndefined()
    expect(restored.restore({ ...replay, provider: 'other' }, 'credential-scope', 'endpoint')).toBeUndefined()
  })
})
