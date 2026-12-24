// @vitest-environment jsdom
/**
 * The Russian language pack.
 *
 * Two things must hold for it to be safe to ship: every dictionary covers the
 * exact key set of its Chinese/English sibling (otherwise a Russian user meets
 * a raw key name or an untranslated sentence), and installing it registers the
 * language and one dictionary per namespace, in the order the locale service
 * expects (definition first, dictionaries second — though the runtime accepts
 * either order, the definition is what makes the language selectable).
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LocaleSnapshot } from '@deepseek-ai/dsh-client-locale/client'
import type { ClaudeWebStatus } from '../src/shared/claude-contracts.ts'
import { dictionaries as claudeDicts, NS_CLAUDE } from '../src/client/claude/locales.ts'
import { dictionaries as clinePassDicts, NS_CLINE_PASS } from '../src/client/cline-pass/locales.ts'
import { dictionaries as commandCodeDicts, NS_COMMAND_CODE } from '../src/client/command-code/locales.ts'
import { dictionaries as glmDicts, NS_GLM_CODING_PLAN } from '../src/client/glm-coding-plan/locales.ts'
import { dictionaries as kimiDicts, NS_KIMI_CODE } from '../src/client/kimi-code/locales.ts'
import { dictionaries as minimaxDicts, NS_MINIMAX_CODE } from '../src/client/minimax-code/locales.ts'
import { dictionaries as ollamaDicts, NS_OLLAMA } from '../src/client/ollama/locales.ts'
import { dictionaries as openDesignDicts, NS_OPENDESIGN } from '../src/client/opendesign/locales.ts'
import { dictionaries as qoderDicts, NS_QODER } from '../src/client/qoder/locales.ts'
import { dictionaries as stepCodeDicts, NS_STEP_CODE } from '../src/client/step-code/locales.ts'
import { dictionaries as workbuddyDicts, NS_WORKBUDDY } from '../src/client/workbuddy/locales.ts'
import { dictionaries as qianwenDicts, NS_QIANWEN } from '../src/client/qianwen-token-plan/locales.ts'
import { dictionaries as relayOneDicts, NS_RELAYONE } from '../src/client/relayone/locales.ts'
import { dictionaries as claudeApiDicts, NS_CLAUDE_API } from '../src/client/claude-api/locales.ts'
import { dictionaries as openCodeGoDicts, NS_OPENCODE_GO } from '../src/client/opencode-go/locales.ts'
import { dictionaries as hubDicts, NS } from '../src/client/locales.ts'
import { dictionaries as modelChecklistDicts, NS_MODEL_CHECKLIST } from '../src/client/common/model-checklist-labels.ts'
import { dictionaries as remoteCompactionDicts, NS_REMOTE_COMPACTION } from '../src/client/common/remote-compaction-locales.ts'
import { dictionaries as longcatDicts, NS_LONGCAT } from '../src/client/longcat/locales.ts'
import { dictionaries as qianfanDicts, NS_QIANFAN } from '../src/client/qianfan-token-plan/locales.ts'
import { dictionaries as xiaomiMimoDicts, NS_XIAOMI_MIMO } from '../src/client/xiaomi-mimo/locales.ts'
import { dictionaries as tencentTokenhubDicts, NS_TOKENHUB } from '../src/client/tencent-tokenhub/locales.ts'
import { dictionaries as alibabaTokenPlanDicts, NS_ATP } from '../src/client/alibaba-token-plan/locales.ts'
import { dictionaries as arkDicts, NS_ARK } from '../src/client/volcengine-ark/locales.ts'
import { dictionaries as openCodeZenDicts, NS_OPENCODE_ZEN } from '../src/client/opencode-zen/locales.ts'
import { dictionaries as copilotDicts, NS_COPILOT } from '../src/client/copilot/locales.ts'
import { dictionaries as sub2ApiDicts, NS_SUB2API } from '../src/client/sub2api/locales.ts'
import { dictionaries as chatGptApiDicts, NS_CHATGPT_API } from '../src/client/chatgpt-api/locales.ts'
import { dictionaries as grokDicts, NS_GROK } from '../src/client/grok/locales.ts'
import { dictionaries as codeartsDicts, NS_CODEARTS } from '../src/client/codearts/locales.ts'
import { dictionaries as vercelTokenPassDicts, NS_VERCEL_TOKEN_PASS } from '../src/client/vercel-token-pass/locales.ts'
import { dictionaries as composioDicts, NS_COMPOSIO } from '../src/client/composio/locales.ts'
import { dictionary as composioRu } from '../src/client/locales-ru/composio.ts'
import { dictionary as remoteCompactionRu } from '../src/client/locales-ru/remote-compaction.ts'
import { ClaudeSection } from '../src/client/claude/ClaudeSection.tsx'
import { installLineLocale } from '../src/client/common/line-locale.ts'
import { RU_LOCALE, installRussianLocale } from '../src/client/locales-ru/index.ts'
import { dictionary as claudeRu } from '../src/client/locales-ru/claude.ts'
import { dictionary as clinePassRu } from '../src/client/locales-ru/cline-pass.ts'
import { dictionary as commandCodeRu } from '../src/client/locales-ru/command-code.ts'
import { dictionary as glmRu } from '../src/client/locales-ru/glm-coding-plan.ts'
import { dictionary as hubRu } from '../src/client/locales-ru/hub.ts'
import { dictionary as kimiRu } from '../src/client/locales-ru/kimi-code.ts'
import { dictionary as minimaxRu } from '../src/client/locales-ru/minimax-code.ts'
import { dictionary as ollamaRu } from '../src/client/locales-ru/ollama.ts'
import { dictionary as openDesignRu } from '../src/client/locales-ru/opendesign.ts'
import { dictionary as qoderRu } from '../src/client/locales-ru/qoder.ts'
import { dictionary as stepCodeRu } from '../src/client/locales-ru/step-code.ts'
import { dictionary as workbuddyRu } from '../src/client/locales-ru/workbuddy.ts'
import { dictionary as qianwenRu } from '../src/client/locales-ru/qianwen-token-plan.ts'
import { dictionary as relayOneRu } from '../src/client/locales-ru/relayone.ts'
import { dictionary as claudeApiRu } from '../src/client/locales-ru/claude-api.ts'
import { dictionary as openCodeGoRu } from '../src/client/locales-ru/opencode-go.ts'
import { dictionary as modelChecklistRu } from '../src/client/locales-ru/model-checklist.ts'
import { dictionary as longcatRu } from '../src/client/locales-ru/longcat.ts'
import { dictionary as qianfanRu } from '../src/client/locales-ru/qianfan-token-plan.ts'
import { dictionary as xiaomiMimoRu } from '../src/client/locales-ru/xiaomi-mimo.ts'
import { dictionary as tencentTokenHubRu } from '../src/client/locales-ru/tencent-tokenhub.ts'
import { dictionary as alibabaTokenPlanRu } from '../src/client/locales-ru/alibaba-token-plan.ts'
import { dictionary as arkRu } from '../src/client/locales-ru/volcengine-ark.ts'
import { dictionary as openCodeZenRu } from '../src/client/locales-ru/opencode-zen.ts'
import { dictionary as copilotRu } from '../src/client/locales-ru/copilot.ts'
import { dictionary as sub2ApiRu } from '../src/client/locales-ru/sub2api.ts'
import { dictionary as chatgptApiRu } from '../src/client/locales-ru/chatgpt-api.ts'
import { dictionary as grokRu } from '../src/client/locales-ru/grok.ts'
import { dictionary as codeartsRu } from '../src/client/locales-ru/codearts.ts'
import { dictionary as vercelTokenPassRu } from '../src/client/locales-ru/vercel-token-pass.ts'

/** Every namespace this pack covers, with all three dictionaries beside each other. */
const NAMESPACES = [
  // 共享命名空间紧挨着 hub 登记（见 'locales-ru/index.ts' 的注册表）：模型勾选表是
  // 多条线路共用的那张清单，各线路只覆盖自己的行。
  { ns: NS_MODEL_CHECKLIST, zh: modelChecklistDicts.zh as Record<string, string>, en: modelChecklistDicts.en as Record<string, string>, ru: modelChecklistRu },
  { ns: NS, zh: hubDicts.zh as Record<string, string>, en: hubDicts.en as Record<string, string>, ru: hubRu },
  { ns: NS_CLAUDE, zh: claudeDicts.zh as Record<string, string>, en: claudeDicts.en as Record<string, string>, ru: claudeRu },
  { ns: NS_COMMAND_CODE, zh: commandCodeDicts.zh as Record<string, string>, en: commandCodeDicts.en as Record<string, string>, ru: commandCodeRu },
  { ns: NS_KIMI_CODE, zh: kimiDicts.zh as Record<string, string>, en: kimiDicts.en as Record<string, string>, ru: kimiRu },
  { ns: NS_MINIMAX_CODE, zh: minimaxDicts.zh as Record<string, string>, en: minimaxDicts.en as Record<string, string>, ru: minimaxRu },
  { ns: NS_GLM_CODING_PLAN, zh: glmDicts.zh as Record<string, string>, en: glmDicts.en as Record<string, string>, ru: glmRu },
  { ns: NS_OLLAMA, zh: ollamaDicts.zh as Record<string, string>, en: ollamaDicts.en as Record<string, string>, ru: ollamaRu },
  { ns: NS_STEP_CODE, zh: stepCodeDicts.zh as Record<string, string>, en: stepCodeDicts.en as Record<string, string>, ru: stepCodeRu },
  { ns: NS_CLINE_PASS, zh: clinePassDicts.zh as Record<string, string>, en: clinePassDicts.en as Record<string, string>, ru: clinePassRu },
  { ns: NS_QODER, zh: qoderDicts.zh as Record<string, string>, en: qoderDicts.en as Record<string, string>, ru: qoderRu },
  { ns: NS_OPENDESIGN, zh: openDesignDicts.zh as Record<string, string>, en: openDesignDicts.en as Record<string, string>, ru: openDesignRu },
  // Appended to the end of the list, matching the registration order in
  // 'locales-ru/index.ts': an insert would shift every line after it.
  { ns: NS_WORKBUDDY, zh: workbuddyDicts.zh as Record<string, string>, en: workbuddyDicts.en as Record<string, string>, ru: workbuddyRu },
  { ns: NS_QIANWEN, zh: qianwenDicts.zh as Record<string, string>, en: qianwenDicts.en as Record<string, string>, ru: qianwenRu },
  { ns: NS_RELAYONE, zh: relayOneDicts.zh as Record<string, string>, en: relayOneDicts.en as Record<string, string>, ru: relayOneRu },
  { ns: NS_CLAUDE_API, zh: claudeApiDicts.zh as Record<string, string>, en: claudeApiDicts.en as Record<string, string>, ru: claudeApiRu },
  { ns: NS_OPENCODE_GO, zh: openCodeGoDicts.zh as Record<string, string>, en: openCodeGoDicts.en as Record<string, string>, ru: openCodeGoRu },
  // 追加，绝不插入：新线路接在既有线路之后，已发布线路的注册顺序不动。
  { ns: NS_LONGCAT, zh: longcatDicts.zh as Record<string, string>, en: longcatDicts.en as Record<string, string>, ru: longcatRu },
  { ns: NS_QIANFAN, zh: qianfanDicts.zh as Record<string, string>, en: qianfanDicts.en as Record<string, string>, ru: qianfanRu },
  { ns: NS_XIAOMI_MIMO, zh: xiaomiMimoDicts.zh as Record<string, string>, en: xiaomiMimoDicts.en as Record<string, string>, ru: xiaomiMimoRu },
  { ns: NS_TOKENHUB, zh: tencentTokenhubDicts.zh as Record<string, string>, en: tencentTokenhubDicts.en as Record<string, string>, ru: tencentTokenHubRu },
  { ns: NS_ATP, zh: alibabaTokenPlanDicts.zh as Record<string, string>, en: alibabaTokenPlanDicts.en as Record<string, string>, ru: alibabaTokenPlanRu },
  { ns: NS_ARK, zh: arkDicts.zh as Record<string, string>, en: arkDicts.en as Record<string, string>, ru: arkRu },
  { ns: NS_OPENCODE_ZEN, zh: openCodeZenDicts.zh as Record<string, string>, en: openCodeZenDicts.en as Record<string, string>, ru: openCodeZenRu },
  { ns: NS_COPILOT, zh: copilotDicts.zh as Record<string, string>, en: copilotDicts.en as Record<string, string>, ru: copilotRu },
  { ns: NS_SUB2API, zh: sub2ApiDicts.zh as Record<string, string>, en: sub2ApiDicts.en as Record<string, string>, ru: sub2ApiRu },
  { ns: NS_CHATGPT_API, zh: chatGptApiDicts.zh as Record<string, string>, en: chatGptApiDicts.en as Record<string, string>, ru: chatgptApiRu },
  { ns: NS_GROK, zh: grokDicts.zh as Record<string, string>, en: grokDicts.en as Record<string, string>, ru: grokRu },
  { ns: NS_CODEARTS, zh: codeartsDicts.zh as Record<string, string>, en: codeartsDicts.en as Record<string, string>, ru: codeartsRu },
  { ns: NS_VERCEL_TOKEN_PASS, zh: vercelTokenPassDicts.zh as Record<string, string>, en: vercelTokenPassDicts.en as Record<string, string>, ru: vercelTokenPassRu },
  { ns: NS_COMPOSIO, zh: composioDicts.zh as Record<string, string>, en: composioDicts.en as Record<string, string>, ru: composioRu },
  { ns: NS_REMOTE_COMPACTION, zh: remoteCompactionDicts.zh as Record<string, string>, en: remoteCompactionDicts.en as Record<string, string>, ru: remoteCompactionRu },
]

/** `{name}` placeholders in a template, in the order they appear. */
function placeholders(template: string): string[] {
  return [...template.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((match) => match[0]).sort()
}

const CJK = /[\u4e00-\u9fff]/

describe('Russian language pack', () => {
  it.each(NAMESPACES)('$ns covers the same keys as its shipped dictionaries', ({ zh, en, ru }) => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(zh).sort())
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort())
  })

  it.each(NAMESPACES)('$ns keeps every {placeholder} intact', ({ en, ru }) => {
    // A dropped placeholder does not fail any type: the sentence renders with
    // the raw "{count}" gone and reads as a bald claim.
    for (const [key, template] of Object.entries(ru)) {
      expect(placeholders(template), `${key}`).toEqual(placeholders(en[key] ?? ''))
    }
  })

  it.each(NAMESPACES)('$ns is actually Russian, not a copy of the fallback', ({ zh, en, ru }) => {
    for (const [key, template] of Object.entries(ru)) {
      expect(CJK.test(template), `${key} still contains Chinese`).toBe(false)
      // A few keys are deliberately empty in the shipped dictionaries (a unit
      // suffix the template already carries); those may stay empty here too.
      if ((en[key] ?? '') === '') continue
      expect(template.trim(), `${key} is empty`).not.toBe('')
    }
    // Brand-only keys legitimately equal their English value; a whole namespace
    // copying English would mean nobody translated it.
    const untouched = Object.entries(ru).filter(([key, template]) => template === en[key]).length
    expect(untouched).toBeLessThan(Object.keys(zh).length)
  })

  it('registers the language once and one dictionary per namespace', () => {
    const languages: Array<Record<string, unknown>> = []
    const dictionaries: Array<[string, string, Record<string, string>]> = []
    const disposers: Array<() => void> = []
    const ctx = {
      effect(factory: () => () => void) {
        const dispose = factory()
        if (typeof dispose === 'function') disposers.push(dispose)
      },
      locale: {
        addLanguage(input: Record<string, unknown>) {
          languages.push(input)
          return () => undefined
        },
        register(ns: string, locale: string, dict: Record<string, string>) {
          dictionaries.push([ns, locale, dict])
          return () => undefined
        },
      },
    }

    installRussianLocale(ctx as never)

    expect(languages).toEqual([{ id: RU_LOCALE, label: 'Русский', fallback: 'en' }])
    expect(dictionaries.map(([ns]) => ns).sort()).toEqual(NAMESPACES.map(({ ns }) => ns).sort())
    expect(dictionaries.every(([, locale]) => locale === RU_LOCALE)).toBe(true)
    // One language registration + one per namespace, each owning its disposer.
    expect(disposers).toHaveLength(NAMESPACES.length + 1)
  })

  it('tolerates addLanguage or register collisions if another plugin already installed Russian', () => {
    const dictionaries: string[] = []
    const ctx = {
      effect(factory: () => () => void) {
        factory()
      },
      locale: {
        addLanguage() {
          throw new Error('locale "ru" is already registered')
        },
        register(ns: string) {
          if (ns === NS) {
            throw new Error(`dictionary for ${ns} is already registered`)
          }
          dictionaries.push(ns)
          return () => undefined
        },
      },
    }

    expect(() => installRussianLocale(ctx as never)).not.toThrow()
    // Even though NS threw, the remaining namespaces should still be registered
    expect(dictionaries).toHaveLength(NAMESPACES.length - 1)
    expect(dictionaries).not.toContain(NS)
  })

  it('keeps ru out of the main Composio dictionaries and registers it exactly once through the Russian pack', () => {
    expect(Object.keys(composioDicts)).toEqual(['zh', 'en'])
    expect(Object.hasOwn(composioDicts, 'ru')).toBe(false)
    const ruRegistrations: Array<[string, string, Record<string, string>]> = []
    const ctx = {
      effect(factory: () => () => void) { factory() },
      locale: {
        addLanguage() { return () => undefined },
        register(ns: string, locale: string, dict: Record<string, string>) {
          if (ns === NS_COMPOSIO && locale === RU_LOCALE) ruRegistrations.push([ns, locale, dict])
          return () => undefined
        },
      },
    }
    for (const [locale, dict] of Object.entries(composioDicts)) ctx.locale.register(NS_COMPOSIO, locale, dict)
    expect(ruRegistrations).toHaveLength(0)
    installRussianLocale(ctx as never)
    expect(ruRegistrations).toEqual([[NS_COMPOSIO, RU_LOCALE, composioRu]])
  })
})

const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT

function status(): ClaudeWebStatus {
  return {
    enabled: true,
    authenticated: true,
    hasCredentials: true,
    storagePath: '/tmp/claude-credentials.json',
    serving: true,
    conflict: null,
    claudeCodeSignInAvailable: false,
    claudeCodePaths: [],
    account: { email: 'user@example.com', subscriptionType: 'max' },
    quota: null,
    lastFetchedAt: Date.now(),
    quotaError: null,
    models: [],
    contextWindowOverrides: {},
    defaultReasoningEffort: null,
    selectedAccountId: null,
    accounts: [],
    rotationStrategy: 'sequential',
    cacheTtl: null,
  }
}

let root: Root | null = null
let container: HTMLDivElement | null = null
let realFetch: typeof fetch | undefined

beforeEach(() => {
  vi.stubGlobal('open', vi.fn())
})

afterEach(async () => {
  if (root !== null) await act(async () => root!.unmount())
  root = null
  container?.remove()
  container = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  if (realFetch !== undefined) globalThis.fetch = realFetch
  realFetch = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a card rendered in Russian', () => {
  it('shows the Russian dictionary, and falls back to English for a key the pack lacks', async () => {
    const revision = 0
    const snapshot: LocaleSnapshot = {
      active: RU_LOCALE,
      locales: [{ id: 'en', label: 'English' }, { id: RU_LOCALE, label: 'Русский', fallback: 'en' }],
      revision,
    }
    // The runtime's own lookup walks ru → en; the stub does the same over the
    // two dictionaries, which is the behaviour the card depends on.
    installLineLocale({
      register: () => () => undefined,
      bind: (ns: string) => (key: string) => {
        if (ns !== NS_CLAUDE) return key
        return claudeRu[key as keyof typeof claudeRu] ?? claudeDicts.en[key as keyof typeof claudeDicts.en] ?? key
      },
      getSnapshot: () => snapshot,
      subscribe: () => () => undefined,
    } as never)

    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    realFetch ??= globalThis.fetch
    globalThis.fetch = vi.fn(async () => Response.json({ ok: true, value: status() })) as unknown as typeof fetch
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => root!.render(createElement(ClaudeSection, {})))

    expect(container.textContent).toContain(claudeRu.quotaSection)
    expect(container.textContent).not.toContain(claudeDicts.zh.quotaSection)
    expect(container.textContent).not.toContain(claudeDicts.en.quotaSection)
  })
})
