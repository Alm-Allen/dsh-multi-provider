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

describe('Kimi K3.2 Flash gateway model facts', () => {
  it('records the 2026-12-23 K3.2 Flash gateway rows with route-specific limits and ladders', () => {
    const go = resolveModelFacts('opencode-go', 'kimi-k3.2-flash')
    expect(go?.asOf).toBe('2026-12-23')
    expect(go?.canonicalId).toBe('moonshotai/kimi-k3.2-flash')
    expect(go?.fields.contextWindowTokens?.value).toBe(1_048_576)
    expect(go?.fields.maxOutputTokens?.value).toBe(1_048_576)
    expect(go?.fields.reasoningEfforts?.value).toEqual(['low', 'high', 'max'])
    expect(go?.fields.defaultReasoningEffort?.value).toBe('high')
    expect(go?.fields.inputModalities?.value).toEqual(['text', 'image', 'video'])

    const qoder = resolveModelFacts('qoder', 'Kimi-K3.2-Flash')
    expect(qoder?.identity).toBe('exact')
    expect(qoder?.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(qoder?.fields.maxOutputTokens?.status).toBe('not-disclosed')
    expect(qoder?.fields.reasoningEfforts?.value).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(qoder?.fields.inputModalities?.value).toEqual(['text', 'image'])

    const workbuddy = resolveModelFacts('workbuddy-subscription', 'kimi-k3.2-flash')
    expect(workbuddy?.identity).toBe('exact')
    expect(workbuddy?.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(workbuddy?.fields.maxOutputTokens?.value).toBe(128_000)
    expect(workbuddy?.fields.reasoningEfforts?.value).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(workbuddy?.fields.defaultReasoningEffort?.value).toBe('high')
    expect(workbuddy?.fields.inputModalities?.value).toEqual(['text', 'image'])

    const relay = resolveModelFacts('relayone', 'kimi-k3.2-flash')
    expect(relay?.identity).toBe('exact')
    expect(relay?.fields.contextWindowTokens?.value).toBe(1_048_576)
    expect(relay?.fields.maxOutputTokens?.status).toBe('not-disclosed')
    expect(relay?.fields.reasoningEfforts?.value).toEqual(['low', 'high', 'max'])
    expect(relay?.fields.inputModalities?.value).toEqual(['text', 'image'])
  })
})

describe('WorkBuddy 2026-12-25 desktop catalog facts', () => {
  it('records the international K3.2 Flash paid alias without losing the base row', () => {
    const base = resolveModelFacts('workbuddy-subscription', 'kimi-k3.2-flash')!
    expect(base.asOf).toBe('2026-12-25')
    expect(base.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(base.fields.maxOutputTokens?.value).toBe(128_000)
    expect(base.fields.reasoningEfforts?.value).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])

    const paid = resolveModelFacts('workbuddy-subscription', 'kimi-k3.2-flash-paid')!
    expect(paid.identity).toBe('provider-alias')
    expect(paid.canonicalId).toBe('kimi-k3.2-flash')
    expect(paid.asOf).toBe('2026-12-25')
    expect(paid.fields.contextWindowTokens?.value).toBe(1_000_000)
    expect(paid.fields.maxOutputTokens?.value).toBe(128_000)
    expect(paid.fields.reasoningEfforts?.value).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(paid.fields.defaultReasoningEffort?.value).toBe('high')
    expect(paid.fields.inputModalities?.value).toEqual(['text', 'image'])
  })
})

describe('Hy4.1 flash model facts and capability tier', () => {
  it('records the 2026-12-24 Hy4.1 flash rows without crossing the legacy wire ids into other routes', () => {
    for (const [wireId, identity, canonicalId] of [
      ['hy4.1-flash', 'exact', 'hy4.1-flash'],
      ['hy4.1-flash-paid', 'provider-alias', 'hy4.1-flash'],
    ] as const) {
      const workbuddy = resolveModelFacts('workbuddy-subscription', wireId)!
      expect(workbuddy.identity, wireId).toBe(identity)
      expect(workbuddy.canonicalId, wireId).toBe(canonicalId)
      expect(workbuddy.resolvedVersion, wireId).toBe('Hy4.1 flash')
      expect(workbuddy.asOf, wireId).toBe('2026-12-24')
      expect(workbuddy.fields.contextWindowTokens?.value, wireId).toBe(1_000_000)
      expect(workbuddy.fields.maxOutputTokens?.value, wireId).toBe(64_000)
      expect(workbuddy.fields.reasoningEfforts?.value, wireId).toEqual(['high'])
      expect(workbuddy.fields.defaultReasoningEffort?.value, wireId).toBe('high')
      expect(workbuddy.fields.inputModalities?.value, wireId).toEqual(['text', 'image'])
      expect(workbuddy.fields.openWeights?.value, wireId).toBe(true)
    }

    const go = resolveModelFacts('opencode-go', 'hy4-flash')!
    expect(go.identity).toBe('provider-alias')
    expect(go.resolvedVersion).toBe('Hy4.1 flash')
    expect(go.canonicalId).toBe('tencent/hy4-flash')
    expect(go.fields.contextWindowTokens?.value).toBe(1_048_576)
    expect(go.fields.maxOutputTokens?.value).toBe(65_536)
    expect(go.fields.reasoningEfforts?.value).toEqual(['none', 'high'])
    expect(go.fields.inputModalities?.value).toEqual(['text', 'image'])

    const zen = resolveModelFacts('opencode-zen', 'hy4-flash-free')!
    expect(zen.identity).toBe('provider-alias')
    expect(zen.resolvedVersion).toBe('Hy4.1 flash Free')
    expect(zen.canonicalId).toBe('tencent/hy4-flash')
    expect(zen.fields.contextWindowTokens?.value).toBe(1_048_576)
    expect(zen.fields.maxOutputTokens?.value).toBe(65_536)
    expect(zen.fields.inputModalities?.value).toEqual(['text', 'image'])

    const commandCode = resolveModelFacts('command-code', 'tencent/hy4.1-flash')!
    expect(commandCode.identity).toBe('exact')
    expect(commandCode.resolvedVersion).toBe('Hy4.1 flash')
    expect(commandCode.canonicalId).toBe('tencent/hy4.1-flash')
    expect(commandCode.fields.contextWindowTokens?.value).toBe(1_024_000)
    expect(commandCode.fields.maxOutputTokens?.status).toBe('not-disclosed')
    expect(commandCode.fields.reasoningEfforts?.value).toEqual(['high'])
    expect(commandCode.fields.defaultReasoningEffort?.value).toBe('high')
    expect(commandCode.fields.inputModalities?.value).toEqual(['text', 'image'])
    expect(commandCode.fields.openWeights?.value).toBe(true)

    expect(resolveModelFacts('tencent-tokenhub', 'hy4.1-flash')).toBeUndefined()
    expect(resolveModelFacts('opencode-go', 'hy4.1-flash')).toBeUndefined()
  })

  it('sets the route-scoped capability tiers and leaves unrelated routes alone', () => {
    expect(resolveModelCapabilityTier('hy4.1-flash', 'workbuddy-subscription')).toBe('lightweight')
    expect(resolveModelCapabilityTier('hy4.1-flash-paid', 'workbuddy-subscription')).toBe('lightweight')
    expect(resolveModelCapabilityTier('hy4-flash', 'opencode-go')).toBe('lightweight')
    expect(resolveModelCapabilityTier('hy4-flash-free', 'opencode-zen')).toBe('lightweight')
    expect(resolveModelCapabilityTier('tencent/hy4.1-flash', 'command-code')).toBe('lightweight')
    expect(resolveModelCapabilityTier('hy4.1-flash-paid', 'opencode-go')).toBeUndefined()
    expect(resolveModelCapabilityTier('hy4-flash-free', 'tencent-tokenhub')).toBeUndefined()
    expect(resolveModelCapabilityTier('hy4.1-flash-free', 'workbuddy-subscription')).toBeUndefined()
    expect(resolveModelCapabilityTier('kimi-k3.2-flash-paid', 'workbuddy-subscription')).toBe('standard')
  })
})
