import { describe, expect, it } from 'vitest'
import { resolveFetchConfiguration } from '../src/host/fetch-configuration.ts'
import { Config } from '../src/index.ts'

describe('fetch configuration', () => {
  it('preserves historical defaults', () => {
    expect(resolveFetchConfiguration({})).toEqual({ fetchMaxBodyChars: 100_000, fetchMaxResponseBytes: 2_097_152 })
    expect(Config({})).toMatchObject(resolveFetchConfiguration({}))
  })
  it('accepts larger positive limits', () => {
    const config = { fetchMaxBodyChars: 1_000_000, fetchMaxResponseBytes: 4_194_304 }
    expect(resolveFetchConfiguration(config)).toEqual(config)
    expect(Config(config)).toMatchObject(config)
  })
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid limits %s', value => {
    expect(() => resolveFetchConfiguration({ fetchMaxBodyChars: value })).toThrow(/positive safe integer/)
    expect(() => resolveFetchConfiguration({ fetchMaxResponseBytes: value })).toThrow(/positive safe integer/)
  })
  it('ignores a retired fetchProvider value without choosing a provider', () => {
    expect(resolveFetchConfiguration({ fetchProvider: 'other' } as never)).toEqual({ fetchMaxBodyChars: 100_000, fetchMaxResponseBytes: 2_097_152 })
    expect(() => Config({ fetchProvider: 'other' } as never)).not.toThrow()
  })
})
