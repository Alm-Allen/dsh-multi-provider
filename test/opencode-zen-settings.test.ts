import { describe, expect, it } from 'vitest'
import {
  defaultOpenCodeZenSettings,
  mergeOpenCodeZenSettings,
  parseOpenCodeZenCredentials,
  parseOpenCodeZenSettings,
} from '../src/host/opencode-zen/token-store.ts'

describe('opencode-zen settings', () => {
  it('keeps unset and empty apart', () => {
    expect(parseOpenCodeZenSettings({}).enabledModelIds).toBeNull()
    expect(parseOpenCodeZenSettings({ enabledModelIds: [] }).enabledModelIds).toEqual([])
    expect(parseOpenCodeZenSettings({ enabledModelIds: ['big-pickle'] }).enabledModelIds).toEqual(['big-pickle'])
  })

  it('merges a patch without collapsing the tri-state', () => {
    const current = { ...defaultOpenCodeZenSettings(), enabledModelIds: ['big-pickle'] }
    expect(mergeOpenCodeZenSettings(current, { enabled: false }).enabledModelIds).toEqual(['big-pickle'])
    expect(mergeOpenCodeZenSettings(current, { enabledModelIds: [] }).enabledModelIds).toEqual([])
    expect(mergeOpenCodeZenSettings(current, {}).enabled).toBe(true)
  })

  it('drops an effort the line never sends', () => {
    expect(parseOpenCodeZenSettings({ defaultReasoningEffort: 'turbo' }).defaultReasoningEffort).toBeNull()
    expect(parseOpenCodeZenSettings({ defaultReasoningEffort: 'high' }).defaultReasoningEffort).toBe('high')
    expect(parseOpenCodeZenSettings({ defaultReasoningEffort: 'xhigh' }).defaultReasoningEffort).toBe('xhigh')
    expect(parseOpenCodeZenSettings({ defaultReasoningEffort: 'max' }).defaultReasoningEffort).toBe('max')
  })

  it('accepts a credential with no key, which is the free tier', () => {
    expect(parseOpenCodeZenCredentials({}).apiKey).toBeNull()
    expect(parseOpenCodeZenCredentials({ apiKey: '  ' }).apiKey).toBeNull()
    expect(parseOpenCodeZenCredentials({ apiKey: '  sk-zen  ' }).apiKey).toBe('sk-zen')
  })
})
