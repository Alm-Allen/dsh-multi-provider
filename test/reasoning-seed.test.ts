import { describe, expect, it } from 'vitest'
import type { GenerateOptions, Message } from '../src/host/common/llm-compat.ts'
import {
  REASONING_SEED_EXCHANGES,
  REASONING_SEED_ID_PREFIX,
  REASONING_SEED_INITIAL_EXCHANGES,
  buildReasoningSeedMessages,
  insertReasoningSeed,
  installDeepSeekV41FlashReasoningSeed,
  reasoningSeedCarriage,
  reasoningSeedFamilyOf,
  reasoningSeedProviderSupported,
  reasoningSeedSupport,
  resolveDeepSeekV41FlashReasoningSeedEnabled,
  shouldSeedRequest,
  type ReasoningSeedChunk,
  type ReasoningSeedStreamListener,
  type ReasoningSeedStreamOptions,
  type SeedMessage,
} from '../src/host/common/reasoning-seed.ts'
import { isDeepSeekV41Flash } from '../src/host/common/deepseek-v41-flash.ts'
import { reasoningSeedReplayText } from '../src/host/common/reasoning-seed-replay.ts'
import { buildArkChatRequest } from '../src/host/volcengine-ark/mapper.ts'
import { buildQianwenChatRequest } from '../src/host/qianwen-token-plan/mapper.ts'
import { buildOpenCodeZenChatRequest } from '../src/host/opencode-zen/mapper.ts'
import { buildOpenAIRequest as buildCommandCodeChatRequest } from '../src/host/command-code/mapper.ts'
import type { OpenCodeZenModelEntry } from '../src/host/opencode-zen/model-catalog.ts'

const TOOLS = [{ name: 'code_run', description: 'run', parameters: { type: 'object' } }]
const SEED_REASONING = REASONING_SEED_EXCHANGES
  .slice(0, REASONING_SEED_INITIAL_EXCHANGES)
  .map(exchange => exchange.reasoning)

function conversation(): SeedMessage[] {
  return [
    { role: 'system', content: [{ type: 'text', text: 'You are an assistant.' }] },
    { role: 'user', content: [{ type: 'text', text: 'fix the failing test' }] },
  ]
}

function request(overrides: Partial<ReasoningSeedStreamOptions> = {}): ReasoningSeedStreamOptions {
  return { provider: 'volcengine-ark', model: 'deepseek-v4.1-flash', tools: TOOLS, messages: conversation(), ...overrides }
}

async function* once(): AsyncIterable<ReasoningSeedChunk> {
  yield { type: 'finish' }
}

function harness(enabled: () => boolean, services: Record<string, unknown> = {}): () => ReasoningSeedStreamListener {
  let listener: ReasoningSeedStreamListener | undefined
  installDeepSeekV41FlashReasoningSeed({
    on: (_event: string, registered: ReasoningSeedStreamListener) => {
      listener = registered
      return () => { listener = undefined }
    },
    get: (name: string) => services[name],
  }, { enabled })
  return () => {
    if (listener === undefined) throw new Error('no llm/stream listener was registered')
    return listener
  }
}

async function drain(listener: ReasoningSeedStreamListener, options: ReasoningSeedStreamOptions): Promise<void> {
  for await (const _chunk of listener(options, once)) { /* consume */ }
}

describe('V4.1 Flash model matching', () => {
  it('recognizes every spelling of V4.1 Flash and nothing else', () => {
    for (const model of [
      'deepseek-v4.1-flash',
      'deepseek-v4.1-flash-1017',
      'deepseek-v4.1-flash-eco',
      'deepseek-v4.1-flash-fast',
      'deepseek-v4p1-flash-1017',
      'deepseek_v4_1_flash',
      'public_model_deepseek_v4_1_flash',
      'deepseek/deepseek-v4.1-flash',
    ]) expect(isDeepSeekV41Flash(model, 'opencode-go'), model).toBe(true)
    for (const model of [
      'deepseek-v4-flash',
      'deepseek-v4-pro',
      'deepseek-chat',
      'deepseek-reasoner',
      'k3.1-pro',
      'glm-5.3',
    ]) expect(isDeepSeekV41Flash(model, 'opencode-go'), model).toBe(false)
  })

  it('keeps the bare deepseek-flash alias and the Qoder names scoped to their own lines', () => {
    // The bare alias means V4.1 Flash on a first-party DeepSeek line only.
    expect(isDeepSeekV41Flash('deepseek-flash', 'deepseek-official')).toBe(true)
    expect(isDeepSeekV41Flash('deepseek-flash', 'opencode-go')).toBe(false)
    expect(isDeepSeekV41Flash('deepseek-flash')).toBe(false)
    // Qoder shows the same 1017 as DeepSeek-Flash / dfmodel; no other line may claim them.
    expect(isDeepSeekV41Flash('DeepSeek-Flash', 'qoder')).toBe(true)
    expect(isDeepSeekV41Flash('dfmodel', 'qoder')).toBe(true)
    expect(isDeepSeekV41Flash('deepseek-flash', 'volcengine-ark')).toBe(false)
  })
})

describe('reasoning seed gating', () => {
  it('is off unless the setting is explicitly true', () => {
    expect(resolveDeepSeekV41FlashReasoningSeedEnabled()).toBe(false)
    expect(resolveDeepSeekV41FlashReasoningSeedEnabled({ deepseekV41FlashReasoningSeed: true })).toBe(true)
    let live: boolean | undefined
    const config = { deepseekV41FlashReasoningSeed: { get: () => live } }
    expect(resolveDeepSeekV41FlashReasoningSeedEnabled(config)).toBe(false)
    live = true
    expect(resolveDeepSeekV41FlashReasoningSeedEnabled(config)).toBe(true)
  })

  it('covers V4.1 Flash on every line that can carry the seed reasoning', () => {
    for (const [provider, model] of [
      ['volcengine-ark', 'deepseek-v4.1-flash'],
      ['tencent-tokenhub', 'deepseek-v4.1-flash-1017'],
      ['qianfan-token-plan', 'deepseek-v4.1-flash'],
      ['alibaba-token-plan', 'deepseek-v4.1-flash'],
      ['qianwen-token-plan', 'deepseek-v4.1-flash'],
      ['opencode-zen', 'deepseek-v4.1-flash-free'],
      ['opencode-go', 'deepseek-v4.1-flash'],
      ['relayone', 'deepseek-v4.1-flash-1017'],
      ['command-code', 'deepseek/deepseek-v4.1-flash'],
      ['qoder', 'DeepSeek-Flash'],
      ['cline-pass', 'cline-pass/deepseek-v4.1-flash-1017'],
      ['opendesign', 'deepseek-v4.1-flash-eco'],
    ]) expect(shouldSeedRequest(request({ provider, model })), `${provider}/${model}`).toBe(true)
  })

  it('skips lines measured or expected to drop historical reasoning', () => {
    for (const provider of ['workbuddy-subscription', 'kimi-code', 'minimax-code', 'some-pi-ai-route']) {
      expect(reasoningSeedCarriage(provider)).toBeUndefined()
      expect(shouldSeedRequest(request({ provider, model: 'deepseek-v4.1-flash' }))).toBe(false)
    }
  })

  it('lets the host veto a line at request time', () => {
    const zdrOff = (provider: string) => provider !== 'command-code'
    expect(shouldSeedRequest(request({ provider: 'command-code', model: 'deepseek/deepseek-v4.1-flash' }), zdrOff)).toBe(false)
    expect(shouldSeedRequest(request({ provider: 'opencode-zen', model: 'deepseek-v4.1-flash' }), zdrOff)).toBe(true)
  })

  it('skips other models, auxiliary calls, tool-less requests and disabled thinking', () => {
    expect(shouldSeedRequest(request({ model: 'deepseek-v4-pro' }))).toBe(false)
    expect(shouldSeedRequest(request({ provider: 'kimi-code', model: 'k3.1-pro' }))).toBe(false)
    expect(shouldSeedRequest(request({ purpose: 'compaction' }))).toBe(false)
    expect(shouldSeedRequest(request({ purpose: 'session-title' }))).toBe(false)
    expect(shouldSeedRequest(request({ tools: [] }))).toBe(false)
    expect(shouldSeedRequest(request({ reasoningEffort: 'off' }))).toBe(false)
    expect(shouldSeedRequest(request({ reasoningEffort: 'none' }))).toBe(false)
    expect(shouldSeedRequest(request({ reasoningEffort: 'high' }))).toBe(true)
  })
})

describe('reasoning seed placement', () => {
  it('front-loads enough examples after the system message and before the first user turn', () => {
    const seeded = insertReasoningSeed(conversation(), 'volcengine-ark', 'deepseek-v4.1-flash')
    const seedCount = REASONING_SEED_INITIAL_EXCHANGES * 2
    expect(seeded).toHaveLength(2 + seedCount + 1)
    expect(seeded[0]?.role).toBe('system')
    expect(seeded.slice(1, 1 + seedCount).map(message => message.role)).toEqual(
      REASONING_SEED_EXCHANGES.slice(0, REASONING_SEED_INITIAL_EXCHANGES).flatMap(() => ['user', 'assistant']),
    )
    expect(seeded.at(-1)?.content).toEqual([{ type: 'text', text: 'fix the failing test' }])
  })

  it('keeps short live requests ahead of supplemental seeds and host reminders out of the stride', () => {
    const reminder = (kind: string): SeedMessage => ({
      role: 'user', source: { kind }, content: [{ type: 'text', text: '<system-reminder>host context</system-reminder>' }],
    })
    const short = (text: string): SeedMessage => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
    const history: SeedMessage[] = [conversation()[0]!, short('你好'), ...['agent-instructions', 'runtime-context', 'skill-catalog', 'progress-updates-language'].map(reminder)]
    const seeded = insertReasoningSeed(history, 'volcengine-ark', 'deepseek-v4.1-flash')
    expect(seeded.filter(message => /-(?:user|assistant)-/.test(message.id ?? ''))).toHaveLength(REASONING_SEED_INITIAL_EXCHANGES * 2)
    expect(seeded.filter(message => message.role !== 'system' && !message.id?.startsWith(REASONING_SEED_ID_PREFIX))).toEqual(history.slice(1))
    expect(seeded.at(-1)).toBe(history.at(-1))
    expect(JSON.stringify(seeded[seeded.indexOf(history[1]!) - 1]?.content)).toContain('not this session\'s history')
    expect(REASONING_SEED_EXCHANGES[0]!.user).toContain('Practice round 1')

    const followUp = short('继续')
    const followed = [...history, { role: 'assistant', content: [{ type: 'text', text: '你好' }] }, followUp, ...history.slice(2)] as SeedMessage[]
    const next = insertReasoningSeed(followed, 'volcengine-ark', 'deepseek-v4.1-flash')
    const current = next.indexOf(followUp)
    // 续写这一步也要重新示范一次：长等待或压缩之后模型最容易丢掉这种写法。
    expect(next[current - 1]?.id?.startsWith(REASONING_SEED_ID_PREFIX)).toBe(true)
    expect(next.at(-1)).toBe(followed.at(-1))
    const orphaned = [conversation()[0]!, short('继续'), ...history.slice(2)]
    expect(insertReasoningSeed(orphaned, 'volcengine-ark', 'deepseek-v4.1-flash')).toBe(orphaned)
  })

  it('keeps earlier seeded prefixes stable as history grows and never splits tool calls from results', () => {
    const history: SeedMessage[] = [conversation()[0]!]
    for (let index = 0; index < 8; index += 1) {
      history.push(
        { role: 'user', content: [{ type: 'text', text: `request ${index}` }] },
        { role: 'assistant', content: [{ type: 'tool-call', id: `call-${index}`, name: 'code_run', arguments: '{}' }] },
        { role: 'tool', content: [{ type: 'text', text: 'ok' }] },
        { role: 'assistant', content: [{ type: 'text', text: `answer ${index}` }] },
      )
    }
    const longest = insertReasoningSeed(history, 'volcengine-ark', 'deepseek-v4.1-flash')
    // Every shorter prefix seeds to exactly the head of the longest result: this is
    // what keeps the prefix cache hitting while history only ever grows.
    for (let length = 2; length < history.length; length += 1) {
      const shorter = insertReasoningSeed(history.slice(0, length), 'volcengine-ark', 'deepseek-v4.1-flash')
      expect(longest.slice(0, shorter.length)).toEqual(shorter)
    }
    for (let index = 1; index < longest.length; index += 1) {
      if (longest[index]?.role !== 'tool') continue
      expect(longest[index - 1]?.role).toBe('assistant')
      expect(longest[index - 1]?.id?.startsWith(REASONING_SEED_ID_PREFIX)).not.toBe(true)
    }
  })

  it('is inserted once and leaves unusual leading shapes alone', () => {
    const seeded = insertReasoningSeed(conversation(), 'volcengine-ark', 'deepseek-v4.1-flash')
    expect(insertReasoningSeed(seeded, 'volcengine-ark', 'deepseek-v4.1-flash')).toBe(seeded)
    // 前导 developer（DSH 0.2.3 起常见的工具声明）不阻止插入：示范排在它之后、
    // 第一条用户消息之前。
    const developerFirst: SeedMessage[] = [conversation()[0]!, { role: 'developer', content: [] }, conversation()[1]!]
    const seededDeveloper = insertReasoningSeed(developerFirst, 'volcengine-ark', 'deepseek-v4.1-flash')
    expect(seededDeveloper[0]?.role).toBe('system')
    expect(seededDeveloper[1]?.role).toBe('developer')
    expect(seededDeveloper[2]?.role).toBe('user')
    expect(seededDeveloper[2]?.id?.startsWith(REASONING_SEED_ID_PREFIX)).toBe(true)
  })

  it('carries telegraphic reasoning as a reasoning block, not as visible text', () => {
    for (const message of buildReasoningSeedMessages('volcengine-ark', 'deepseek-v4.1-flash')) {
      expect(message.id?.startsWith(REASONING_SEED_ID_PREFIX)).toBe(true)
      if (message.role !== 'assistant') continue
      const blocks = message.content as { type: string, text: string }[]
      expect(blocks.map(block => block.type)).toEqual(['reasoning'])
      expect(blocks[0]!.text.length).toBeGreaterThan(80)
    }
  })

  it('omits the replay envelope on native lines and adds a matching one on envelope lines', () => {
    const native = buildReasoningSeedMessages('cline-pass', 'cline-pass/deepseek-v4.1-flash-1017').find(message => message.role === 'assistant')
    expect(native?.source).toEqual({ kind: 'model', provider: 'cline-pass', model: 'cline-pass/deepseek-v4.1-flash-1017' })
    const ark = buildReasoningSeedMessages('volcengine-ark', 'deepseek-v4.1-flash').find(message => message.role === 'assistant')
    const state = (ark?.source as { replayState: { response: Record<string, unknown>, blocks: unknown[] } }).replayState
    expect(state.response).toMatchObject({ provider: 'volcengine-ark', model: 'deepseek-v4.1-flash', form: 'full' })
    expect(state.blocks).toHaveLength((ark?.content ?? []).length)
  })

  it('marks chat-wire seed turns without a line or blocks that signed replay readers would pick up', () => {
    for (const provider of ['opencode-zen', 'opencode-go', 'relayone', 'command-code']) {
      const seed = buildReasoningSeedMessages(provider, 'deepseek-v4.1-flash').find(message => message.role === 'assistant')
      expect((seed?.source as { replayState: unknown }).replayState).toEqual({ response: { kind: 'reasoning-seed' } })
      expect(reasoningSeedReplayText(seed)).toBe(REASONING_SEED_EXCHANGES[0]!.reasoning)
    }
    expect(reasoningSeedReplayText({ role: 'assistant', content: [{ type: 'reasoning', text: 'own' }], source: { kind: 'model' } })).toBeNull()
  })
})

describe('reasoning seed carriers and model gates', () => {
  it('carries WorkBuddy by model: reasoning fields for chat models, visible content for DeepSeek, nothing else', () => {
    expect(reasoningSeedCarriage('workbuddy-subscription', 'glm-5.4')).toBe('chat-reasoning')
    expect(reasoningSeedCarriage('workbuddy-subscription', 'deepseek-v3.2')).toBe('visible')
    // 可见内容承载在 V4.1 Flash 上实测没有改善，两个区域 id 都关掉。
    expect(reasoningSeedCarriage('workbuddy-subscription', 'deepseek-v4.1-flash')).toBeUndefined()
    expect(reasoningSeedCarriage('workbuddy-subscription', 'deepseek-v4.1-flash-sg')).toBeUndefined()
    // 签名/密文族与动态路由不承载。
    expect(reasoningSeedCarriage('workbuddy-subscription', 'kimi-k3')).toBeUndefined()
    expect(reasoningSeedCarriage('workbuddy-subscription', 'claude-sonnet-5')).toBeUndefined()
    expect(reasoningSeedCarriage('workbuddy-subscription', 'gpt-5')).toBeUndefined()
    expect(reasoningSeedCarriage('workbuddy-subscription', 'default-model')).toBeUndefined()
    expect(reasoningSeedCarriage('workbuddy-subscription')).toBeUndefined()
  })

  it('marks codearts like the other chat-wire lines', () => {
    expect(reasoningSeedCarriage('codearts')).toBe('marker')
    expect(reasoningSeedProviderSupported('codearts')).toBe(true)
    const seed = buildReasoningSeedMessages('codearts', 'deepseek-v4.1-flash').find(message => message.role === 'assistant')
    expect((seed?.source as { replayState: unknown }).replayState).toEqual({ response: { kind: 'reasoning-seed' } })
  })

  it('recognises the registered families and refuses signatures it cannot fake', () => {
    expect(reasoningSeedFamilyOf('deepseek-v4.1-flash')).toBe('deepseek-v41-flash')
    expect(reasoningSeedFamilyOf('MiniMax-M4')).toBe('minimax-m4')
    expect(reasoningSeedFamilyOf('zai/GLM-5.4')).toBe('glm-5.4')
    expect(reasoningSeedSupport('qoder', 'glm-5.4')).toEqual({ family: 'glm-5.4' })
    // 未登记但线路能承载的模型也允许，只是没有家族证据。
    expect(reasoningSeedSupport('qoder', 'some-new-model')).toEqual({})
    expect(reasoningSeedSupport('qoder', 'deepseek-v4-pro')).toBeUndefined()
    expect(reasoningSeedSupport('qoder', 'kimi-k3.1-pro')).toBeUndefined()
    expect(reasoningSeedSupport('qoder', 'step-5')).toBeUndefined()
    expect(reasoningSeedSupport('qoder', 'claude-sonnet-5')).toBeUndefined()
    // 线路本身没有承载方式时，模型再好也不注入。
    expect(reasoningSeedSupport('claude-subscription', 'glm-5.4')).toBeUndefined()
  })

  it('keeps seeding after a compaction checkpoint replaced the history', () => {
    const checkpoint: SeedMessage = {
      role: 'user', source: { kind: 'compact-checkpoint' }, content: [{ type: 'text', text: '<compaction summary>' }],
    }
    const resumed: SeedMessage[] = [conversation()[0]!, checkpoint, { role: 'user', content: [{ type: 'text', text: '继续' }] }]
    const seeded = insertReasoningSeed(resumed, 'volcengine-ark', 'deepseek-v4.1-flash')
    expect(seeded).not.toBe(resumed)
    expect(seeded.some(message => message.id?.startsWith(REASONING_SEED_ID_PREFIX))).toBe(true)
  })
})

describe('reasoning seed on real line serializers', () => {
  function seededOptions(provider: string, model: string): GenerateOptions {
    const messages = insertReasoningSeed(conversation(), provider, model)
    return { provider, model, tools: TOOLS, messages: messages as unknown as Message[] } as unknown as GenerateOptions
  }

  function seedReasoningOf(messages: unknown): unknown[] {
    return (messages as Record<string, unknown>[]).filter(message => message.role === 'assistant').map(message => message.reasoning_content)
  }

  it('reaches Ark as reasoning_content on the seed assistant turns', () => {
    const body = buildArkChatRequest(seededOptions('volcengine-ark', 'deepseek-v4.1-flash')).body
    expect(seedReasoningOf(body.messages)).toEqual(SEED_REASONING)
    expect(JSON.stringify(body.messages)).not.toContain(REASONING_SEED_EXCHANGES[0]!.reasoning)
  })

  it('reaches Qianwen as reasoning_content with empty visible content', () => {
    const body = buildQianwenChatRequest(seededOptions('qianwen-token-plan', 'deepseek-v4.1-flash')).body
    const assistants = (body.messages as Record<string, unknown>[]).filter(message => message.role === 'assistant')
    expect(assistants.map(message => message.reasoning_content)).toEqual(SEED_REASONING)
    expect(assistants.map(message => message.content)).toEqual(SEED_REASONING.map(() => ''))
  })

  it('reaches OpenCode Zen chat as reasoning_content', () => {
    const entry = {
      id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', description: null, canonicalId: null, contextWindow: 1_000_000,
      maxOutputTokens: 384_000, reasoningEfforts: [], supportsTools: true, supportsImages: false, free: false, protocol: 'chat',
    } as unknown as OpenCodeZenModelEntry
    const settings = { enabled: true, enabledModelIds: null, selectionVersion: 2, contextWindowOverrides: {}, defaultReasoningEffort: null }
    const body = buildOpenCodeZenChatRequest(seededOptions('opencode-zen', 'deepseek-v4.1-flash'), new Map() as never, entry, settings as never)
    expect(seedReasoningOf(body.messages)).toEqual(SEED_REASONING)
  })

  it('reaches Command Code chat as reasoning_content', () => {
    const body = buildCommandCodeChatRequest(seededOptions('command-code', 'deepseek/deepseek-v4.1-flash'))
    expect(seedReasoningOf(body.messages)).toEqual(SEED_REASONING)
  })

  it('never replays another model\'s reasoning or a non-DeepSeek model\'s', () => {
    const history: GenerateOptions = { provider: 'command-code', model: 'deepseek/deepseek-v4.1-flash', tools: TOOLS, messages: [
      { role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } },
      { role: 'assistant', content: [{ type: 'reasoning', text: 'own-trace' }, { type: 'text', text: 'hello' }], source: { kind: 'model', provider: 'kimi-code', model: 'k3.1-pro' } },
      { role: 'user', content: [{ type: 'text', text: 'again' }], source: { kind: 'user' } },
    ] } as unknown as GenerateOptions
    expect(JSON.stringify(buildCommandCodeChatRequest(history))).not.toContain('own-trace')
  })
})

describe('reasoning seed listener', () => {
  it('leaves the request untouched while the switch is off', async () => {
    const listener = harness(() => false)()
    const options = request()
    const before = options.messages
    await drain(listener, options)
    expect(options.messages).toBe(before)
  })

  it('seeds with byte-identical content on every step', async () => {
    const listener = harness(() => true)()
    const first = request()
    const second = request()
    await drain(listener, first)
    await drain(listener, second)
    expect(first.messages).toHaveLength(2 + REASONING_SEED_INITIAL_EXCHANGES * 2 + 1)
    expect(JSON.stringify(first.messages)).toBe(JSON.stringify(second.messages))
  })

  it('re-dispatches a frozen request through llm.stream instead of dropping the seed', async () => {
    const dispatched: ReasoningSeedStreamOptions[] = []
    const services = { llm: {
      stream: (options: ReasoningSeedStreamOptions) => {
        dispatched.push(options)
        return once()
      },
    } }
    const listener = harness(() => true, services)()
    const options = Object.freeze(request())
    const before = options.messages
    await drain(listener, options)
    // The frozen original stays untouched, and the copy carries the seed.
    expect(options.messages).toBe(before)
    expect(dispatched).toHaveLength(1)
    expect((dispatched[0]!.messages ?? []).length).toBeGreaterThan(before!.length)
  })

  it('does nothing on a host that exposes no event bus', () => {
    expect(() => installDeepSeekV41FlashReasoningSeed({}, { enabled: () => true })).not.toThrow()
    expect(installDeepSeekV41FlashReasoningSeed({}, { enabled: () => true })()).toBeUndefined()
  })
})
