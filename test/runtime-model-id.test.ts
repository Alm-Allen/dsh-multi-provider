import { describe, expect, it } from 'vitest'
import { runtimeModelId, withoutRelayOnePrice } from '../src/host/common/runtime-model-id.ts'
import { resolveModelCapabilityTier } from '../src/host/common/model-capability-tier.ts'

describe('runtime model identity', () => {
  it('strips a RelayOne price multiplier only for RelayOne', () => {
    expect(withoutRelayOnePrice('Gemini-4-Argon-按次 (1.5x)')).toBe('gemini-4-argon-按次')
    expect(runtimeModelId('Gemini-4-Argon-按次 (1.5x)', 'relayone')).toBe('gemini-4-argon-按次')
    expect(runtimeModelId('Gemini-4-Argon-按次 (1.5x)', 'opencode-go')).toBe('gemini-4-argon-按次 (1.5x)')
  })

  it('recognizes a RelayOne priced model as its registered capability tier', () => {
    expect(resolveModelCapabilityTier('Gemini-4-Argon-按次 (1.5x)', 'relayone')).toBe('frontier')
    expect(resolveModelCapabilityTier('gemini-3.8-flash')).toBe('lightweight')
  })

  it('normalizes route and context suffixes without touching the original id', () => {
    const original = 'Vendor/Model-Name[1m]'
    expect(runtimeModelId(original, 'other')).toBe('model-name')
    expect(original).toBe('Vendor/Model-Name[1m]')
  })
})
