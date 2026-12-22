import { describe, expect, it } from 'vitest'
import { resolveModelFacts } from '../src/host/common/model-facts.ts'
import { resolveModelCapabilityTier } from '../src/host/common/model-capability-tier.ts'

describe('DeepSeek V4.1 Flash 1214 model facts', () => {
  it('keeps RelayOne 1017 facts and maps the rolling aliases to 1214', () => {
    for (const id of ['deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp']) {
      const record = resolveModelFacts('relayone', id)
      expect(record?.resolvedVersion, id).toBe('DeepSeek-V4.1-Flash-1214')
      expect(record?.fields.contextWindowTokens?.value, id).toBe(1_000_000)
      expect(record?.fields.maxOutputTokens?.value, id).toBe(393_216)
      expect(record?.fields.inputModalities?.value, id).toEqual(['text'])
    }
    expect(resolveModelFacts('relayone', 'deepseek-v4.1-flash-1017')?.resolvedVersion).toBe('DeepSeek-V4.1-Flash-1017')
    expect(resolveModelFacts('relayone', 'deepseek-v4.1-flash-1214-fast')).toBeUndefined()
  })

  it('records MiniMax Code DeepSeek-Flash as a provider alias to 1214', () => {
    const record = resolveModelFacts('minimax-code', 'DeepSeek-Flash')
    expect(record).toMatchObject({
      id: 'DeepSeek-Flash',
      provider: 'minimax-code',
      wireId: 'DeepSeek-Flash',
      identity: 'provider-alias',
      canonicalId: 'deepseek/deepseek-v4.1-flash-1214',
      resolvedVersion: 'DeepSeek-V4.1-Flash-1214',
    })
    expect(record?.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(record?.fields.maxOutputTokens?.value).toBe(393_216)
    expect(record?.fields.reasoningEfforts?.value).toEqual(['none', 'low', 'high', 'max'])
    expect(record?.fields.inputModalities?.value).toEqual(['text', 'image'])
  })

  it('records OpenDesign Eco 1214 context and image support as route-scoped facts', () => {
    const record = resolveModelFacts('opendesign', 'deepseek-v4.1-flash-eco-1214')
    expect(record?.identity).toBe('exact')
    expect(record?.resolvedVersion).toBe('DeepSeek-V4.1-Flash-Eco-1214')
    expect(record?.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(record?.fields.inputModalities?.value).toEqual(['text', 'image'])
    expect(resolveModelFacts('opendesign', 'deepseek-v4.1-flash-eco-12140')).toBeUndefined()
    expect(resolveModelFacts('relayone', 'deepseek-v4.1-flash-eco-1214')).toBeUndefined()
    expect(resolveModelCapabilityTier('deepseek-v4.1-flash-eco-1214', 'opendesign')).toBe('standard')
  })
})
