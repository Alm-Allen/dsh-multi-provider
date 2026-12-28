import { describe, expect, it } from 'vitest'
import { convergeModelSelection } from '../src/host/common/model-selection.ts'

describe('convergeModelSelection', () => {
  it('keeps a fallback-vocabulary whitelist when every id is in the catalog', () => {
    expect(convergeModelSelection(['a', 'b'], ['a', 'b', 'c'], false)).toEqual(['a', 'b'])
  })

  it('does not let an unrecognised old-vocabulary whitelist hide the whole catalog', () => {
    expect(convergeModelSelection(['gone'], ['a', 'b'], false)).toBeNull()
    expect(convergeModelSelection(['a', 'gone'], ['a', 'b'], false)).toBeNull()
  })

  it('keeps null as unfiltered and the explicit empty list as all off', () => {
    expect(convergeModelSelection(null, ['a', 'b'], false)).toBeNull()
    expect(convergeModelSelection([], ['a', 'b'], false)).toEqual([])
  })

  it('still filters a live catalog to the ids it knows', () => {
    expect(convergeModelSelection(['a', 'gone'], ['a', 'b'], true)).toEqual(['a'])
  })
})
