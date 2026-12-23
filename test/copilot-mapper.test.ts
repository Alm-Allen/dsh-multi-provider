import { describe, expect, it } from 'vitest'
import { assertCopilotStreamComplete, buildCopilotChatRequest, classifyCopilotFailure, copilotUsage, createCopilotStreamState, processCopilotStreamLine, projectDshMessages } from '../src/host/copilot/mapper.ts'
import { PROVIDER_NAME } from '../src/host/copilot/types.ts'
import { t } from '../src/host/common/i18n/index.ts'
import { CONTEXT_OVERFLOW_CODE } from '../src/host/common/context-overflow.ts'

const messages = [
  { role: 'system' as const, content: 'You are helpful.' },
  { role: 'user' as const, content: [{ type: 'text' as const, text: 'what is this?' }, { type: 'image_url' as const, image_url: { url: 'data:image/png;base64,AAA' } }] },
]

describe('Copilot request mapping', () => {
  it('sends reasoning effort only for a model that declares support', () => {
    const supported = buildCopilotChatRequest({ model: 'gpt-5.6-sol', messages, supportedEfforts: ['low', 'medium', 'high'], reasoningEffort: 'high' })
    expect(supported.body.reasoning_effort).toBe('high')
    expect(supported.sentReasoningEffort).toBe('high')

    const unsupported = buildCopilotChatRequest({ model: 'claude-sonnet-5', messages, supportedEfforts: [], reasoningEffort: 'high' })
    expect(unsupported.body.reasoning_effort).toBeUndefined()
    expect(unsupported.sentReasoningEffort).toBeNull()
  })

  it('forwards xhigh and max only when the model declares them', () => {
    for (const effort of ['xhigh', 'max'] as const) {
      const high = buildCopilotChatRequest({ model: 'claude-opus-5-6', messages, supportedEfforts: ['low', 'medium', 'high', 'xhigh', 'max'], reasoningEffort: effort })
      expect(high.body.reasoning_effort).toBe(effort)
      expect(high.sentReasoningEffort).toBe(effort)
    }
    const undeclared = buildCopilotChatRequest({ model: 'claude-opus-5-6', messages, supportedEfforts: ['low', 'medium', 'high'], reasoningEffort: 'max' })
    expect(undeclared.body.reasoning_effort).toBeUndefined()
    const previous = buildCopilotChatRequest({ model: 'claude-opus-5-5', messages, supportedEfforts: ['low', 'medium', 'high'], reasoningEffort: 'xhigh' })
    expect(previous.body.reasoning_effort).toBeUndefined()
    expect(previous.sentReasoningEffort).toBeNull()
  })

  it('carries tools as function specs beside the image parts', () => {

    const built = buildCopilotChatRequest({
      model: 'gpt-5.6-sol',
      messages,
      tools: [{ name: 'read_file', description: 'read a file', parameters: { type: 'object', properties: {} } }],
    })
    expect(built.body.tool_choice).toBe('auto')
    expect(built.body.tools).toEqual([{ type: 'function', function: { name: 'read_file', description: 'read a file', parameters: { type: 'object', properties: {} } } }])
    expect(built.body.stream).toBe(true)
    const [, user] = built.body.messages as Array<Record<string, unknown>>
    expect(user.content).toEqual([{ type: 'text', text: 'what is this?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }])
  })

  it('drops empty rows and refuses an empty request', () => {
    const built = buildCopilotChatRequest({ model: 'gpt-5.6-sol', messages: [{ role: 'assistant', content: '  ' }, { role: 'user', content: 'hi' }] })
    expect(built.body.messages).toEqual([{ role: 'user', content: 'hi' }])
    // The refusal is localized, so the assertion names the key rather than one language's text.
    expect(() => buildCopilotChatRequest({ model: 'gpt-5.6-sol', messages: [] })).toThrow(t('copilot.nothingToSend', { provider: PROVIDER_NAME }))
  })

  it('omits an explicit output cap unless the caller states one', () => {
    expect(buildCopilotChatRequest({ model: 'm', messages }).body.max_tokens).toBeUndefined()
    expect(buildCopilotChatRequest({ model: 'm', messages, maxOutputTokens: 4096 }).body.max_tokens).toBe(4096)
  })

  it('passes a sampling temperature and stop sequences through when given', () => {
    const bare = buildCopilotChatRequest({ model: 'm', messages })
    expect(bare.body.temperature).toBeUndefined()
    expect(bare.body.stop).toBeUndefined()
    const given = buildCopilotChatRequest({ model: 'm', messages, temperature: 0.2, stop: ['END'] })
    expect(given.body.temperature).toBe(0.2)
    expect(given.body.stop).toEqual(['END'])
    // 非有限温度不是一个可发送的值。
    expect(buildCopilotChatRequest({ model: 'm', messages, temperature: Number.NaN }).body.temperature).toBeUndefined()
  })
})

describe('Copilot stream parsing', () => {
  it('turns text, reasoning, tool calls and usage into chunks', () => {
    const state = createCopilotStreamState()
    const first = processCopilotStreamLine('data: ' + JSON.stringify({ choices: [{ delta: { reasoning_content: 'think' } }] }), state)
    expect(first[0]).toEqual({ type: 'block-start', index: 0, blockType: 'reasoning' })
    expect(first[1]).toEqual({ type: 'reasoning-delta', index: 0, text: 'think' })

    const second = processCopilotStreamLine('data: ' + JSON.stringify({ choices: [{ delta: { content: 'hello' } }] }), state)
    expect(second[0]).toEqual({ type: 'block-start', index: 1, blockType: 'text' })
    expect(second[1]).toEqual({ type: 'text-delta', index: 1, text: 'hello' })

    const third = processCopilotStreamLine('data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"p":' } }] } }] }), state)
    expect(third[0]).toEqual({ type: 'block-start', index: 2, blockType: 'tool-call' })
    expect(third[1]).toMatchObject({ type: 'tool-call-delta', id: 'call_1', name: 'read_file', argumentsDelta: '{"p":' })

    const final = processCopilotStreamLine('data: ' + JSON.stringify({
      choices: [{ delta: {}, finish_reason: 'tool_calls' }],
      usage: { prompt_tokens: 1000, completion_tokens: 20, total_tokens: 1020, prompt_tokens_details: { cached_tokens: 800 } },
    }), state)
    expect(final[0]).toEqual({ type: 'usage', usage: { inputTokens: 200, outputTokens: 20, totalTokens: 1020, cacheReadTokens: 800 } })
    expect(final[1]).toEqual({ type: 'finish', reason: { kind: 'tool-calls' } })
    expect(state.finished).toBe(true)
  })

  it('ignores keep-alives and ends on [DONE]', () => {
    const state = createCopilotStreamState()
    expect(processCopilotStreamLine(': ping', state)).toEqual([])
    expect(processCopilotStreamLine('', state)).toEqual([])
    expect(processCopilotStreamLine('data: not-json', state)).toEqual([])
    expect(processCopilotStreamLine('data: [DONE]', state)).toEqual([{ type: 'finish', reason: { kind: 'stop' } }])
    expect(() => assertCopilotStreamComplete(state)).not.toThrow()
  })

  it('flags a stream that ended without a finish', () => {
    const state = createCopilotStreamState()
    processCopilotStreamLine('data: ' + JSON.stringify({ choices: [{ delta: { content: 'half' } }] }), state)
    expect(() => assertCopilotStreamComplete(state)).toThrow(/without finishing/i)
  })

  it('classifies failures by what the caller must do', () => {
    expect(classifyCopilotFailure(401, '').code).toBe('AUTH')
    expect(classifyCopilotFailure(403, 'nope').code).toBe('AUTH')
    expect(classifyCopilotFailure(429, '').code).toBe('RATE_LIMIT')
    expect(classifyCopilotFailure(502, '').code).toBe('SERVER')
    // 上下文溢出单独成码：宿主对它压缩重试，对其余 400 直接放弃。
    expect(classifyCopilotFailure(400, '{"error":{"message":"prompt is too long: context length exceeded"}}').code).toBe(CONTEXT_OVERFLOW_CODE)
  })

  it('reads usage with cache fields already subtracted out of the prompt count', () => {
    expect(copilotUsage({ prompt_tokens: 500, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 400 }, completion_tokens_details: { reasoning_tokens: 4 } }))
      .toEqual({ inputTokens: 100, outputTokens: 10, cacheReadTokens: 400, reasoningTokens: 4 })
    expect(copilotUsage(undefined)).toBeNull()
  })
})

describe('Copilot message projection', () => {
  it('turns block-shaped tool calls and tool results into their own wire rows', () => {
    const projected = projectDshMessages([
      { role: 'user', content: [{ type: 'text', text: 'list the files' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'listing' },
          { type: 'tool-call', id: 'call_1', name: 'list_dir', arguments: '{"path":"."}' },
        ],
      },
      // 工具结果单独成行，不能折进助手正文：否则模型会以为自己说过那句输出。
      { role: 'assistant', content: [{ type: 'tool-result', toolCallId: 'call_1', content: [{ type: 'text', text: 'a.ts' }] }] },
    ])
    expect(projected).toHaveLength(3)
    expect(projected[1]).toMatchObject({
      role: 'assistant',
      toolCalls: [{ id: 'call_1', name: 'list_dir', arguments: '{"path":"."}' }],
    })
    expect(projected[2]).toEqual({ role: 'tool', toolCallId: 'call_1', content: 'a.ts' })
  })

  it('prefers an explicit toolCalls field over block-shaped calls', () => {
    const projected = projectDshMessages([{
      role: 'assistant',
      content: [{ type: 'tool-call', id: 'blocked', name: 'blocked', arguments: '{}' }],
      toolCalls: [{ id: 'explicit', name: 'explicit', arguments: '{}' }],
    }])
    expect(projected[0]?.toolCalls?.map(call => call.id)).toEqual(['explicit'])
  })
})
