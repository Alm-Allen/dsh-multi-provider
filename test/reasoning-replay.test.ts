import { describe, expect, it } from 'vitest'
import { chatReasoningReplayText } from '../src/host/common/reasoning-replay.ts'

function own(provider: string, model: string): Record<string, unknown> {
  return {
    role: 'assistant',
    content: [{ type: 'reasoning', text: 'own' }],
    source: { kind: 'model', provider, model },
  }
}

describe('chat reasoning replay', () => {
  it('replays own reasoning only for the measured chat families, and for codearts on any model', () => {
    // 只有实测会保留历史思考的家族回放；别的模型的思考会被当成自己的风格学走
    expect(chatReasoningReplayText(own('opencode-zen', 'deepseek-v4.1-flash'), 'opencode-zen', 'deepseek-v4.1-flash')).toBe('own')
    expect(chatReasoningReplayText(own('opencode-go', 'minimax-m4'), 'opencode-go', 'minimax-m4')).toBe('own')
    expect(chatReasoningReplayText(own('relayone', 'glm-5.4'), 'relayone', 'glm-5.4')).toBeNull()
    // CodeArts 转发整个 assistant 消息，任何模型自己的思考都能回放
    expect(chatReasoningReplayText(own('codearts', 'glm-5.4'), 'codearts', 'glm-5.4')).toBe('own')
    // 换线路或换模型的思考一律拒绝
    expect(chatReasoningReplayText(own('codearts', 'glm-5.4'), 'codearts', 'glm-5.3')).toBeNull()
    expect(chatReasoningReplayText(own('opencode-zen', 'deepseek-v4.1-flash'), 'opencode-go', 'deepseek-v4.1-flash')).toBeNull()
  })
})
