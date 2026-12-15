import { describe, expect, it } from 'vitest'
import { isDeepSeekV41Flash } from '../src/host/common/deepseek-v41-flash.ts'

describe('DeepSeek V4.1 Flash exact model matching', () => {
  it.each([
    ['deepseek-v4.1-flash-1214', undefined],
    ['deepseek-v4.1-flash-1214', 'relayone'],
    ['deepseek/deepseek-v4.1-flash-1214', 'opencode-zen'],
    ['deepseek-v4.1-flash-fast', 'opencode-zen'],
    ['deepseek-v4.1-flash-ultra-fast', 'opencode-zen'],
    ['deepseek-v4.1-flash-ultrafast', 'command-code'],
    ['deepseek/deepseek-flash', 'tencent-tokenhub'],
    ['deepseek-flash-1214', 'deepseek-official'],
    ['DeepSeek-Flash', 'qoder'],
    ['DeepSeek-V4-Flash', 'qoder'],
    ['dfmodel', 'qoder'],
    ['deepseek-flash', 'relayone'],
    ['deepseek-v4-flash-vision-exp', 'relayone'],
  ])('accepts %s on %s', (model, provider) => {
    expect(isDeepSeekV41Flash(model, provider)).toBe(true)
  })

  it.each([
    ['deepseek-v4.1-flash-1214-evil', 'relayone'],
    ['deepseek-v4.1-flash-12140', 'relayone'],
    ['deepseek-v4.1-flash-ultrafast-evil', 'command-code'],
    ['deepseek-v4.1-flash-ultra-faster', 'opencode-zen'],
    ['deepseek-v4.10-flash', 'opendesign'],
    ['deepseek-flash', 'opendesign'],
    ['deepseek-flash', undefined],
    ['deepseek-chat', 'deepseek-official'],
  ])('rejects %s on %s', (model, provider) => {
    expect(isDeepSeekV41Flash(model, provider)).toBe(false)
  })
})
