import { describe, expect, it } from 'vitest'
import { NullableSessionEffortMemory } from '../../src/host/common/session-effort-memory.ts'

describe('NullableSessionEffortMemory', () => {
  it('distinguishes an explicit null sentinel from an unrecorded session', () => {
    const memory = new NullableSessionEffortMemory()
    expect(memory.get('s1')).toBeUndefined()
    memory.remember('s1', null)
    expect(memory.get('s1')).toBeNull()
    memory.remember('s1', 'high')
    expect(memory.get('s1')).toBe('high')
  })

  it('drops the least recently used session past the cap', () => {
    const memory = new NullableSessionEffortMemory(2)
    memory.remember('a', 'low')
    memory.remember('b', null)
    memory.remember('a', 'high')
    memory.remember('c', 'max')
    expect(memory.get('b')).toBeUndefined()
    expect(memory.get('a')).toBe('high')
    expect(memory.get('c')).toBe('max')
  })
})
