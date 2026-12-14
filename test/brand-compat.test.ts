import { describe, expect, it } from 'vitest'
import { toToolCallId } from '../src/host/common/brand-compat.ts'

describe('toToolCallId', () => {
  it('brands tool call ids without error', () => {
    const res = toToolCallId('call_123')
    expect(String(res)).toBe('call_123')
  })
})
