import { describe, expect, it } from 'vitest'
import type { GenerateOptions } from '../src/host/common/llm-compat.ts'
import { ReasoningDialectRegistry, ReasoningKeyDialect } from '../src/host/common/reasoning-dialect.ts'
import { buildClinePassBody, reasoningOf as clineReasoningOf } from '../src/host/cline-pass/mapper.ts'
import { buildOpenDesignBody, reasoningOf as openDesignReasoningOf } from '../src/host/opendesign/mapper.ts'
import { NO_RESOLVED_IMAGES } from '../src/host/common/request-images.ts'
import {
  buildQoderChatRequest,
  createQoderStreamState,
  DEFAULT_QODER_WIRE_REQUEST_OPTIONS,
  processQoderStreamLine,
} from '../src/host/qoder/mapper.ts'

function reasoningHistory(provider: string): GenerateOptions {
  return {
    provider,
    model: 'model',
    messages: [{ role: 'assistant', content: [{ type: 'reasoning', text: 'preserved' }] }],
  } as GenerateOptions
}

describe('ReasoningKeyDialect', () => {
  it('learns aliases and keeps provider registries isolated', () => {
    const dialect = new ReasoningKeyDialect()
    expect(dialect.outboundKey()).toBe('reasoning_content')
    expect(dialect.observe({ reasoning: 'text' })).toBe('text')
    expect(dialect.outboundKey()).toBe('reasoning')
    expect(dialect.observe({ reasoning_content: '' })).toBe('')
    expect(dialect.outboundKey()).toBe('reasoning_content')

    const registry = new ReasoningDialectRegistry()
    registry.for('a', 'chat').observe({ reasoning: 'a' })
    expect(registry.for('a', 'chat').outboundKey()).toBe('reasoning')
    expect(registry.for('b', 'chat').outboundKey()).toBe('reasoning_content')
  })
})

describe('provider reasoning replay', () => {
  it('Cline Pass replays under the learned key', () => {
    clineReasoningOf({ reasoning: 'learn' })
    const body = buildClinePassBody(reasoningHistory('cline-pass'), { maxTokens: 1024 }, new Map())
    expect(body.messages[0]).toMatchObject({ reasoning: 'preserved' })
    expect(body.messages[0]?.reasoning_content).toBeUndefined()
  })

  it('OpenDesign replays under the learned key', () => {
    openDesignReasoningOf({ reasoning: 'learn' })
    // 回放有来源门：没有来源标记的历史消息一律不回放，跨模型切换后不会把别人的
    // 思考当成这条线路自己的。
    const bare = buildOpenDesignBody(reasoningHistory('opendesign'), { maxTokens: 1024 }, NO_RESOLVED_IMAGES)
    expect(bare.messages[0]).not.toHaveProperty('reasoning')

    // 同一线路、同一模型产出的历史才回放，字段名用这条线路学到的那个。
    const history = reasoningHistory('opendesign')
    const message = history.messages[0] as { source?: unknown }
    message.source = {
      kind: 'model',
      provider: 'opendesign',
      model: 'model',
      replayState: { response: { provider: 'opendesign', model: 'model', form: 'full' } },
    }
    const body = buildOpenDesignBody(history, { maxTokens: 1024 }, NO_RESOLVED_IMAGES)
    expect(body.messages[0]).toMatchObject({ reasoning: 'preserved' })
    expect(body.messages[0]?.reasoning_content).toBeUndefined()
  })

  it('Qoder replays under the learned key', () => {
    const state = createQoderStreamState()
    processQoderStreamLine('data:' + JSON.stringify({
      headers: { 'Content-Type': ['application/json'] },
      body: JSON.stringify({ choices: [{ delta: { reasoning: 'learn' } }] }),
      statusCode: 'OK',
    }), state)
    // 回放现在有来源门：没有来源标记的历史消息一律不回放。这条用例考的是「学到的 key 名」，
    // 所以给它补一份同源的标记。
    const history = reasoningHistory('qoder')
    history.messages[0] = {
      ...history.messages[0],
      source: { replayState: { response: { provider: 'qoder', model: 'lite' }, blocks: [{}] } },
    } as never
    const body = buildQoderChatRequest(
      history,
      undefined as never,
      DEFAULT_QODER_WIRE_REQUEST_OPTIONS,
      { modelKey: 'lite', entry: undefined, cosyVersion: '1.1.72' },
    )
    const assistant = (body.messages as Array<Record<string, unknown>>).find(message => message.role === 'assistant')
    expect(assistant).toMatchObject({ reasoning: 'preserved' })
    expect(assistant?.reasoning_content).toBeUndefined()
  })
})
