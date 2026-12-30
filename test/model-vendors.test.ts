import { describe, expect, it } from 'vitest'
import { modelRowMark, modelVendorGroup } from '../src/client/common/model-vendors.ts'

describe('modelVendorGroup Doubao', () => {
  it.each(['doubao/seed-1.6-flash', 'seed/doubao-1.5-pro', 'DOUBAO/seed-1.6'])('groups %s by its known prefix', (modelId) => {
    expect(modelVendorGroup(modelId, '其他')).toEqual({ key: 'doubao', label: 'Doubao', mark: null })
  })

  it.each([
    'doubao-1.5-pro',
    'doubao_1.5_pro',
    'doubao.1.5.pro',
    'seed-oss-36b',
    'seed_oss_36b',
    'seed.oss.36b',
    'doubao',
    'seed',
    'Doubao-1.5-Pro',
  ])('groups the bare %s family as Doubao', (modelId) => {
    expect(modelVendorGroup(modelId, '其他')).toEqual({ key: 'doubao', label: 'Doubao', mark: null })
  })

  it.each(['seedling-1.0', 'seedling-pro', 'seedy-model', 'doubaoish', 'doubao2', 'my-doubao-model'])('does not classify %s as Doubao', (modelId) => {
    expect(modelVendorGroup(modelId, '其他')).toEqual({ key: 'other', label: '其他', mark: null })
  })

  it.each([
    ['openai/doubao-1.5-pro', 'openai', 'OpenAI'],
    ['google/seed-oss-36b', 'google', 'Google'],
    ['moonshotai/doubao-pro', 'moonshot', 'Moonshot'],
    ['anthropic/seed-oss-36b', 'anthropic', 'Anthropic'],
  ])('keeps the known prefix of %s ahead of the Doubao family', (modelId, key, label) => {
    expect(modelVendorGroup(modelId, '其他')).toMatchObject({ key, label })
  })

  it('keeps the existing ByteDance modelBrandMark', () => {
    expect(modelVendorGroup('doubao-1.5-pro', '其他')).toEqual({ key: 'doubao', label: 'Doubao', mark: null })
    expect(modelRowMark('doubao-1.5-pro', 'Doubao 1.5 Pro')).toBe('bytedance')
    expect(modelRowMark('seed-oss-36b', 'Seed OSS 36B')).toBe('bytedance')
    expect(modelRowMark('catalog-alias', 'Doubao Seed 1.6')).toBe('bytedance')
  })
})
