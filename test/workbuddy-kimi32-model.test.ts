import { describe, expect, it } from 'vitest'
import { FALLBACK_MODELS, modelsForRegion, resolveWorkBuddyModel } from '../src/host/workbuddy/model-catalog.ts'

describe('WorkBuddy Kimi K3.2 Flash 模型目录', () => {
  it('只向 CN 提供带实时能力事实的 K3.2 Flash 行', () => {
    const flash = resolveWorkBuddyModel('kimi-k3.2-flash')
    expect(flash).toMatchObject({
      id: 'kimi-k3.2-flash',
      name: 'Kimi-K3.2-Flash',
      contextWindow: 1_000_000,
      maxContextWindow: 1_000_000,
      maxTokens: 128_000,
      regions: ['cn'],
      credits: { cn: '0.10' },
      supportsImage: true,
      reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      defaultReasoningEffort: 'high',
      canDisableThinking: false,
    })
    expect(FALLBACK_MODELS.filter((model) => model.id === 'kimi-k3.2-flash')).toHaveLength(1)
    expect(modelsForRegion('cn').some((model) => model.id === 'kimi-k3.2-flash')).toBe(true)
    expect(modelsForRegion('intl').some((model) => model.id === 'kimi-k3.2-flash')).toBe(false)
  })
})
