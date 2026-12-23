import { describe, expect, it } from 'vitest'
import { resolveModelCapabilityTier } from '../src/host/common/model-capability-tier.ts'

describe('Claude 5.6 model capability tiers', () => {
  it('registers hyphen and dotted Claude 5.6 ids as frontier', () => {
    for (const model of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5.6', 'claude-sonnet-5.6']) {
      expect(resolveModelCapabilityTier(model)).toBe('frontier')
    }
    expect(resolveModelCapabilityTier('claude-opus-5-6-fast')).toBeUndefined()
  })
})
