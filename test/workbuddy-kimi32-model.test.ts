import { describe, expect, it } from 'vitest'
import { FALLBACK_MODELS, modelsForRegion, resolveWorkBuddyModel } from '../src/host/workbuddy/model-catalog.ts'

describe('WorkBuddy Kimi K3.2 Flash 模型目录', () => {
  it('在双区提供 K3.2 Flash，并单独提供国际区 paid 行', () => {
    const flash = resolveWorkBuddyModel('kimi-k3.2-flash')
    expect(flash).toMatchObject({
      id: 'kimi-k3.2-flash',
      name: 'Kimi-K3.2-Flash',
      contextWindow: 300_000,
      maxContextWindow: 1_000_000,
      maxTokens: 128_000,
      regions: ['intl', 'cn'],
      credits: { cn: '0.10', intl: '0.00' },
      supportsImage: true,
      reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      defaultReasoningEffort: 'high',
      canDisableThinking: false,
    })
    expect(FALLBACK_MODELS.filter((model) => model.id === 'kimi-k3.2-flash')).toHaveLength(1)
    for (const region of ['cn', 'intl'] as const) {
      expect(modelsForRegion(region).some((model) => model.id === 'kimi-k3.2-flash')).toBe(true)
    }

    const paid = resolveWorkBuddyModel('kimi-k3.2-flash-paid')
    expect(paid).toMatchObject({
      id: 'kimi-k3.2-flash-paid',
      name: 'Kimi-K3.2-Flash',
      contextWindow: 300_000,
      maxContextWindow: 1_000_000,
      maxTokens: 128_000,
      regions: ['intl'],
      credits: { intl: '0.10' },
      supportsImage: true,
      reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      defaultReasoningEffort: 'high',
      canDisableThinking: false,
    })
    expect(FALLBACK_MODELS.filter((model) => model.id === 'kimi-k3.2-flash-paid')).toHaveLength(1)
    expect(modelsForRegion('intl').some((model) => model.id === 'kimi-k3.2-flash-paid')).toBe(true)
    expect(modelsForRegion('cn').some((model) => model.id === 'kimi-k3.2-flash-paid')).toBe(false)
  })
})
