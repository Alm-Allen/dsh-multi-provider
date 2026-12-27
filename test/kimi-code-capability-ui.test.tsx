import { describe, expect, it } from 'vitest'
import type { KimiCodeModelOption } from '../src/shared/kimi-code-contracts.ts'
import { kimiChecklistItem } from '../src/client/kimi-code/labels.ts'
import { KIMI_CODE_MODELS } from '../src/host/kimi-code/model-catalog.ts'
import { buildModelOptions } from '../src/host/kimi-code/client.ts'
import { en, zh } from '../src/client/kimi-code/locales.ts'

function model(overrides: Partial<KimiCodeModelOption> = {}): KimiCodeModelOption {
  return {
    id: 'k3',
    name: 'K3',
    enabled: true,
    defaultContextWindow: 262144,
    contextWindow: 262144,
    // No separate input cap, so the prompt budget is the window itself.
    promptBudget: 262144,
    defaultMaxTokens: 32768,
    supportsToolUse: true,
    wire: 'openai',
    description: 'Flagship model',
    supportsVideo: true,
    supportsDynamicTools: true,
    minimumPlan: 'Moderato',
    quotaMultiplier: 2,
    ...overrides,
  }
}

describe('Kimi model checklist capabilities', () => {
  it.each(KIMI_CODE_MODELS)('localizes the built-in $id description and thinking levels', ({ id, description }) => {
    const option = model({ id, description, reasoningEfforts: ['low', 'high', 'max'], defaultReasoningEffort: 'high' })
    const details = kimiChecklistItem(option, zh).details
    expect(details).toMatch(/[\u4e00-\u9fff]/)
    expect(details).not.toContain(description)
    expect(details).toContain('思考档位：低 / 高 / 最高')
    expect(details).toContain('默认思考档位：高')
    expect(kimiChecklistItem(option, en).details).toContain(description)
  })


  it('flags retiring models and distinguishes estimated quota from a published multiplier', () => {
    const ids = KIMI_CODE_MODELS.map((model) => model.id)
    const options = buildModelOptions(KIMI_CODE_MODELS.map((model) => ({ id: model.id, contextWindow: model.contextWindow })), ids, {})
    expect(options.filter((option) => option.retiringSoon === true).map((option) => option.id)).toEqual(['k3', 'k3-256k'])
    const pro = options.find((option) => option.id === 'k3.1-pro')!
    expect(pro.quotaHint).toBe('estimated')
    expect(kimiChecklistItem(pro, zh).hint).toContain(zh.quotaEstimated + ' 2x')
    expect(kimiChecklistItem(options.find((option) => option.id === 'k3')!, zh).hint).toContain(zh.retiringSoon)
    expect(kimiChecklistItem(options.find((option) => option.id === 'k3')!, zh).details).toContain(zh.descK3)
  })

  it('keeps comparable facts in the hint, and prose and input caps in details', () => {
    const item = kimiChecklistItem(model({ maxInputTokens: 200000 }), zh)
    expect(item.hint).toContain('仅图片')
    expect(item.hint).toContain('动态工具')
    expect(item.hint).toContain('额度倍率 2x')
    expect(item.hint).toContain('Moderato')
    expect(item.hint).not.toContain('Flagship model')
    expect(item.details).toContain('Flagship model')
    expect(item.details).toContain('200000')
  })

  it('preserves an unfamiliar default level from a live catalog', () => {
    const item = kimiChecklistItem(model({ defaultReasoningEffort: 'ultra' }), zh)
    expect(item.details).toContain('默认思考档位：Ultra')
  })

  it('does not invent tool support or a price for an unpublished model', () => {
    const item = kimiChecklistItem(model({ description: null, supportsDynamicTools: false, supportsToolUse: false, quotaMultiplier: null }), zh)
    expect(item.hint).toContain(zh.capNoTools)
    expect(item.hint).not.toContain(zh.capDynamicTools)
    expect(item.hint).toContain('额度倍率 未公布')
    expect(item.details).not.toContain('null')
  })

  it('explains thinking-only restrictions and the supported effort ladder per model', () => {
    const item = kimiChecklistItem(model({ thinkingType: 'only', reasoningEfforts: ['none', 'low', 'high', 'max'], defaultReasoningEffort: 'max' }), zh)
    expect(item.hint).toContain(zh.capThinkingOnly)
    expect(item.details).toContain('思考档位：低 / 高 / 最高')
    expect(item.details).toContain('默认思考档位：最高')
    expect(item.details).toContain('400')
    expect(kimiChecklistItem(model(), zh).details).not.toContain('400')
  })
})
