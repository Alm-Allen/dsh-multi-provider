import { describe, expect, it } from 'vitest'
import { normalizeSub2ApiBaseUrl, sub2ApiUrl } from '../src/shared/sub2api-contracts.ts'
import {
  parsePersistedSub2ApiModelEntries,
  parseSub2ApiModelListing,
  persistedSub2ApiModelEntries,
  resolveSub2ApiModel,
  sub2ApiModelOptions,
} from '../src/host/sub2api/model-catalog.ts'
import type { Sub2ApiModelEntry } from '../src/host/sub2api/model-catalog.ts'
import type { Sub2ApiSettings } from '../src/host/sub2api/token-store.ts'

function modelEntry(overrides: Partial<Sub2ApiModelEntry> = {}): Sub2ApiModelEntry {
  return { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', vendor: 'anthropic', protocol: 'messages', contextWindow: 200_000, maxOutputTokens: 32_000, supportsImages: true, reasoningEfforts: [], defaultReasoningEffort: null, ...overrides }
}

function settings(overrides: Partial<Sub2ApiSettings> = {}): Sub2ApiSettings {
  return { enabled: true, protocol: 'auto', accountProtocols: {}, enabledModelIds: null, contextWindowOverrides: {}, defaultReasoningEffort: null, ...overrides }
}

describe('Sub2API catalog', () => {
  it('fills exact 1214 metadata without inheriting it into other DeepSeek ids', () => {
    const [current, previous, unknown] = parseSub2ApiModelListing({ data: [
      { id: 'deepseek-v4.1-flash-1214' },
      { id: 'deepseek-v4.1-flash-1017' },
      { id: 'deepseek-v4.1-flash-1214-fast' },
    ] })
    expect(current).toMatchObject({
      id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash 1214', vendor: 'deepseek', protocol: 'chat',
      contextWindow: 1_000_000, maxOutputTokens: 128_000, supportsImages: true,
      reasoningEfforts: ['low', 'high', 'max'], defaultReasoningEffort: 'high',
    })
    expect(previous).toMatchObject({ contextWindow: 128_000, maxOutputTokens: 8_192, supportsImages: false, reasoningEfforts: [] })
    expect(unknown).toMatchObject({ contextWindow: 128_000, maxOutputTokens: 8_192, supportsImages: false, reasoningEfforts: [] })
  })

  it('fills exact Gemini Helium metadata without extending it to suffixed ids', () => {
    const [helium, unknown] = parseSub2ApiModelListing({ data: [
      { id: 'gemini-helium', owned_by: 'google' },
      { id: 'gemini-helium-preview', owned_by: 'google' },
    ] })
    expect(helium).toMatchObject({
      id: 'gemini-helium', name: 'Gemini Helium', vendor: 'google', protocol: 'chat',
      contextWindow: 1_048_576, maxOutputTokens: 65_536, supportsImages: true,
      reasoningEfforts: ['minimal', 'low', 'medium', 'high', 'xhigh'], defaultReasoningEffort: 'high',
    })
    expect(unknown).toMatchObject({ contextWindow: 128_000, maxOutputTokens: 8_192, supportsImages: false, reasoningEfforts: [], defaultReasoningEffort: null })
  })

  it('normalizes a deployment URL and strips the documented /v1 suffix', () => {
    expect(normalizeSub2ApiBaseUrl('https://sub2api.example.com/v1/')).toEqual({ ok: true, value: 'https://sub2api.example.com' })
    expect(normalizeSub2ApiBaseUrl('http://127.0.0.1:8080/gateway/v1')).toEqual({ ok: true, value: 'http://127.0.0.1:8080/gateway' })
    expect(normalizeSub2ApiBaseUrl('ftp://example.com')).toEqual({ ok: false, reason: 'scheme' })
    expect(normalizeSub2ApiBaseUrl('https://user:pass@example.com')).toEqual({ ok: false, reason: 'credentials' })
    expect(normalizeSub2ApiBaseUrl('https://example.com?x=1')).toEqual({ ok: false, reason: 'query' })
    expect(sub2ApiUrl('https://example.com/', '/v1/models')).toBe('https://example.com/v1/models')
  })

  it('parses OpenAI, Anthropic and Gemini listing shapes and fills exact known ids', () => {
    const openai = parseSub2ApiModelListing({
      object: 'list',
      data: [
        { id: 'gpt-6.2-astra', object: 'model', owned_by: 'openai', context_window: 400_000, max_output_tokens: 128_000, supports_images: true },
        { id: 'deepseek-v4.1-flash', object: 'model' },
      ],
    })
    expect(openai).toEqual([
      { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', vendor: 'openai', protocol: 'responses', contextWindow: 500_000, maxOutputTokens: 128_000, supportsImages: true, reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultReasoningEffort: 'medium' },
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', vendor: 'deepseek', protocol: 'chat', contextWindow: 1_000_000, maxOutputTokens: 128_000, supportsImages: true, reasoningEfforts: ['low', 'high', 'max'], defaultReasoningEffort: 'high' },
    ])
    const anthropic = parseSub2ApiModelListing({ data: [{ id: 'claude-opus-5', type: 'model', display_name: 'Claude Opus 5' }] })
    expect(anthropic[0]).toMatchObject({ id: 'claude-opus-5', name: 'Claude Opus 5', supportsImages: true })
    const gemini = parseSub2ApiModelListing({ models: [{ name: 'models/gemini-4-argon', displayName: 'Gemini 4 Argon', inputTokenLimit: 1_048_576, outputTokenLimit: 65_536 }] })
    expect(gemini[0]).toMatchObject({ id: 'gemini-4-argon', name: 'Gemini 4 Argon', contextWindow: 1_048_576, maxOutputTokens: 65_536 })
  })

  it('round-trips the production snapshot codec', () => {
    const entries = [modelEntry(), modelEntry({ id: 'gemini-4-argon', name: 'Gemini 4 Argon', vendor: 'google', protocol: 'chat', supportsImages: true })]
    const restored = parsePersistedSub2ApiModelEntries(persistedSub2ApiModelEntries(entries))
    expect(restored).toEqual(entries)
    expect(resolveSub2ApiModel(restored!, 'gemini-4-argon')?.name).toBe('Gemini 4 Argon')
  })

  it('keeps selection tri-state and reflects a context override in the hint', () => {
    const entries = [modelEntry()]
    expect(sub2ApiModelOptions(entries, settings({ enabledModelIds: null }))[0]?.enabled).toBe(true)
    expect(sub2ApiModelOptions(entries, settings({ enabledModelIds: [] }))[0]?.enabled).toBe(false)
    expect(sub2ApiModelOptions(entries, settings({ enabledModelIds: ['other'] }))[0]?.enabled).toBe(false)
    const overridden = sub2ApiModelOptions(entries, settings({ enabledModelIds: ['claude-sonnet-5'], contextWindowOverrides: { 'claude-sonnet-5': 1_000_000 } }))[0]
    expect(overridden?.contextWindow).toBe(1_000_000)
    expect(overridden?.hint).toContain('1M')
  })
})
