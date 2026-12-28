import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import { ProviderHubSection } from './ProviderHubSection.tsx'
import { ProviderHubPage } from './ProviderHubPage.tsx'
import { ProviderPanelIcon } from './ProviderPanelIcon.tsx'
import { SubscriptionApi } from './api.ts'
import { dictionaries, NS, type LocaleKey } from './locales.ts'
import { PLUGIN_ID } from './common/plugin-style.ts'
import { installLineLocale } from './common/line-locale.ts'
import { installHostLocaleMirror } from './common/host-locale-mirror.ts'
import { installRussianLocale } from './locales-ru/index.ts'
import { installStyles } from './styles.ts'
import { installHubStyles } from './hub/hub-styles.ts'
import { installModelChecklistStyles } from './common/model-checklist-styles.ts'
import { dictionaries as modelChecklistDicts, NS_MODEL_CHECKLIST, type ModelChecklistLocaleKey } from './common/model-checklist-labels.ts'
import { dictionaries as remoteCompactionDicts, NS_REMOTE_COMPACTION, type RemoteCompactionLocaleKey } from './common/remote-compaction-locales.ts'
import { registerRemoteCompactionRow } from './common/remote-compaction-row.tsx'
import { installRemoteCompactionStyles } from './common/remote-compaction-styles.ts'
import { installPoolStyles } from './common/styles.ts'
import { dictionaries as claudeDicts, NS_CLAUDE, type ClaudeLocaleKey } from './claude/locales.ts'
import { installClaudeStyles } from './claude/styles.ts'
import { dictionaries as commandCodeDicts, NS_COMMAND_CODE, type CommandCodeLocaleKey } from './command-code/locales.ts'
import { dictionaries as kimiCodeDicts, NS_KIMI_CODE, type KimiCodeLocaleKey } from './kimi-code/locales.ts'
import { installKimiCodeStyles } from './kimi-code/styles.ts'
import { dictionaries as minimaxCodeDicts, NS_MINIMAX_CODE, type MinimaxCodeLocaleKey } from './minimax-code/locales.ts'
import { installMinimaxCodeStyles } from './minimax-code/styles.ts'
import { dictionaries as glmCodingPlanDicts, NS_GLM_CODING_PLAN, type GlmCodingPlanLocaleKey } from './glm-coding-plan/locales.ts'
import { installGlmCodingPlanStyles } from './glm-coding-plan/styles.ts'
import { dictionaries as ollamaDicts, NS_OLLAMA, type OllamaLocaleKey } from './ollama/locales.ts'
import { dictionaries as stepCodeDicts, NS_STEP_CODE, type StepCodeLocaleKey } from './step-code/locales.ts'
import { installStepCodeStyles } from './step-code/styles.ts'
import { dictionaries as clinePassDicts, NS_CLINE_PASS, type ClinePassLocaleKey } from './cline-pass/locales.ts'
import { installClinePassStyles } from './cline-pass/styles.ts'
import { dictionaries as qoderDicts, NS_QODER, type QoderLocaleKey } from './qoder/locales.ts'
import { installQoderStyles } from './qoder/styles.ts'
import { QoderComposerQuota } from './qoder/QoderComposerQuota.tsx'
import { dictionaries as openDesignDicts, NS_OPENDESIGN, type OpenDesignLocaleKey } from './opendesign/locales.ts'
import { installOpenDesignStyles } from './opendesign/styles.ts'
import { dictionaries as workBuddyDicts, NS_WORKBUDDY, type WorkBuddyLocaleKey } from './workbuddy/locales.ts'
import { installWorkBuddyStyles } from './workbuddy/styles.ts'
import { WorkBuddyComposerQuota } from './workbuddy/WorkBuddyComposerQuota.tsx'
import { CodexComposerQuota } from './CodexComposerQuota.tsx'
import { dictionaries as qianwenDicts, NS_QIANWEN, type QianwenLocaleKey } from './qianwen-token-plan/locales.ts'
import { installQianwenStyles } from './qianwen-token-plan/styles.ts'
import { QianwenTokenPlanComposerQuota } from './qianwen-token-plan/QianwenTokenPlanComposerQuota.tsx'
import { dictionaries as relayOneDicts, NS_RELAYONE, type RelayOneLocaleKey } from './relayone/locales.ts'
import { installRelayOneStyles } from './relayone/styles.ts'
import { RelayOneComposerQuota } from './relayone/RelayOneComposerQuota.tsx'
import { dictionaries as claudeApiDicts, NS_CLAUDE_API, type ClaudeApiLocaleKey } from './claude-api/locales.ts'
import { installClaudeApiStyles } from './claude-api/styles.ts'
import { dictionaries as openCodeGoDicts, NS_OPENCODE_GO, type OpenCodeGoLocaleKey } from './opencode-go/locales.ts'
import { installOpenCodeGoStyles } from './opencode-go/styles.ts'
import { dictionaries as longcatDicts, NS_LONGCAT, type LongcatLocaleKey } from './longcat/locales.ts'
import { installLongcatStyles } from './longcat/styles.ts'
import { dictionaries as codeartsDicts, NS_CODEARTS, type CodeartsLocaleKey } from './codearts/locales.ts'
import { installCodeartsStyles } from './codearts/styles.ts'
import { dictionaries as qianfanTokenPlanDicts, NS_QIANFAN, type QianfanLocaleKey } from './qianfan-token-plan/locales.ts'
import { installQianfanStyles } from './qianfan-token-plan/styles.ts'
import { dictionaries as xiaomiMimoDicts, NS_XIAOMI_MIMO, type XiaomiMimoLocaleKey } from './xiaomi-mimo/locales.ts'
import { installXiaomiMimoStyles } from './xiaomi-mimo/styles.ts'
import { dictionaries as tokenHubDicts, NS_TOKENHUB, type TokenHubLocaleKey } from './tencent-tokenhub/locales.ts'
import { installTokenHubStyles } from './tencent-tokenhub/styles.ts'
import { dictionaries as atpDicts, NS_ATP, type AtpLocaleKey } from './alibaba-token-plan/locales.ts'
import { installAtpStyles } from './alibaba-token-plan/styles.ts'
import { dictionaries as arkDicts, NS_ARK, type ArkLocaleKey } from './volcengine-ark/locales.ts'
import { installArkStyles } from './volcengine-ark/styles.ts'
import { dictionaries as zenDicts, NS_OPENCODE_ZEN, type ZenLocaleKey } from './opencode-zen/locales.ts'
import { installZenStyles } from './opencode-zen/styles.ts'
import { dictionaries as copilotDicts, NS_COPILOT, type CopilotLocaleKey } from './copilot/locales.ts'
import { installCopilotStyles } from './copilot/styles.ts'
import { dictionaries as sub2ApiDicts, NS_SUB2API, type Sub2ApiLocaleKey } from './sub2api/locales.ts'
import { installSub2ApiStyles } from './sub2api/styles.ts'
import { dictionaries as chatGptApiDicts, NS_CHATGPT_API, type ChatGptApiLocaleKey } from './chatgpt-api/locales.ts'
import { installChatGptApiStyles } from './chatgpt-api/styles.ts'
import { dictionaries as grokDicts, NS_GROK, type GrokLocaleKey } from './grok/locales.ts'
import { installGrokStyles } from './grok/styles.ts'
import { VercelTokenPassComposerQuota } from './vercel-token-pass/VercelTokenPassComposerQuota.tsx'
import { dictionaries as vercelTokenPassDicts, NS_VERCEL_TOKEN_PASS, type VercelTokenPassLocaleKey } from './vercel-token-pass/locales.ts'
import { installVercelTokenPassStyles } from './vercel-token-pass/styles.ts'
import { ComposioSection } from './composio/ComposioSection.tsx'
import { dictionaries as composioDicts, NS_COMPOSIO, type ComposioLocaleKey } from './composio/locales.ts'
import { installComposioStyles } from './composio/styles.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  /**
   * Every namespace this plugin registers, typed by that line's own dictionary.
   *
   * These were `any`, which made a renamed or misspelled key invisible to the
   * compiler: the card rendered the key name itself and only a human noticed.
   * Each line exports its key union beside its dictionaries, so this map is now
   * the compile-time half of the locale contract.
   */
  interface LocaleNamespaceMap {
    'dsh-multi-provider': LocaleKey
    /** The shared model checklist's own split-view wording; not a provider line. */
    'dsh-model-checklist': ModelChecklistLocaleKey
    /** Shared read-only remote-compaction rows for every provider line that persists checkpoints. */
    'dsh-multi-provider-compaction': RemoteCompactionLocaleKey
    'dsh-claude': ClaudeLocaleKey
    'dsh-command-code': CommandCodeLocaleKey
    'dsh-kimi-code': KimiCodeLocaleKey
    'dsh-minimax-code': MinimaxCodeLocaleKey
    'dsh-glm-coding-plan': GlmCodingPlanLocaleKey
    'dsh-ollama': OllamaLocaleKey
    'dsh-step-code': StepCodeLocaleKey
    'dsh-cline-pass': ClinePassLocaleKey
    'dsh-qoder': QoderLocaleKey
    'dsh-opendesign': OpenDesignLocaleKey
    'dsh-workbuddy': WorkBuddyLocaleKey
    'dsh-qianwen-token-plan': QianwenLocaleKey
    'dsh-relayone': RelayOneLocaleKey
    'dsh-claude-api': ClaudeApiLocaleKey
    'dsh-opencode-go': OpenCodeGoLocaleKey
    'dsh-longcat': LongcatLocaleKey
  'dsh-codearts': CodeartsLocaleKey
    'dsh-qianfan-token-plan': QianfanLocaleKey
    'dsh-xiaomi-mimo': XiaomiMimoLocaleKey
    'dsh-vercel-token-pass': VercelTokenPassLocaleKey
    'dsh-composio': ComposioLocaleKey
  }

  /**
   * The global sidebar entry and the main-column page it opens. Declared here
   * because both contracts live in host packages this self-contained browser
   * bundle cannot import, so the part read here is restated locally.
   */
  interface SlotMap {
    'sidebar.panellist': { kind: 'list'; scope: 'root'; owner: { size: number; active: boolean } }
    'main': { kind: 'keyed'; scope: 'root' }
  }
}

/** The id shared by the sidebar entry and the main-column page it opens. */
const PROVIDER_PANEL_ID = 'dsh-multi-provider'

export const inject = [
  'slots',
  'locale',
  'modelDirectories',
  'conversation',
  'sessions',
  'remote',
  'remote:session',
]

export function apply(ctx: ClientContext): void {
  // The provider cards resolve their copy through this runtime instead of their
  // own dictionary object, so their text follows the active locale.
  installLineLocale(ctx.locale)
// The Host composes provider names and its own errors without any locale of its
// own; this is the one seam that tells it which language the page is in.
ctx.effect(() => installHostLocaleMirror(ctx.locale), 'dsh-multi-provider: host locale mirror')
  // Russian is a language pack, not a third column of the shipped dictionaries:
  // it registers itself as a selectable language and one dictionary per namespace.
  installRussianLocale(ctx)
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-multi-provider: dictionaries')
  ctx.effect(() => ctx.locale.register(NS_REMOTE_COMPACTION, remoteCompactionDicts), 'dsh-multi-provider-compaction: dictionaries')
  const hubText = ctx.locale.bind(NS)
  ctx.effect(() => installStyles(), 'dsh-multi-provider: styles')
  ctx.effect(() => {
    installHubStyles()
    installModelChecklistStyles()
    return () => {}
  }, 'dsh-multi-provider: hub styles')
  ctx.effect(() => {
    installRemoteCompactionStyles()
    return () => {}
  }, 'dsh-multi-provider-compaction: styles')
  // The shared checklist owns its six split-view words, so no provider line
  // carries a copy of them; every tab reads them through this namespace.
  ctx.effect(() => ctx.locale.register(NS_MODEL_CHECKLIST, modelChecklistDicts), 'dsh-model-checklist: dictionaries')
  ctx.effect(() => ctx.locale.register(NS_CLAUDE, claudeDicts), 'dsh-claude: dictionaries')
  ctx.effect(() => {
    installClaudeStyles()
    return () => {}
  }, 'dsh-claude: styles')
  ctx.effect(() => ctx.locale.register(NS_COMMAND_CODE, commandCodeDicts), 'dsh-command-code: dictionaries')
  ctx.effect(() => ctx.locale.register(NS_KIMI_CODE, kimiCodeDicts), 'dsh-kimi-code: dictionaries')
  ctx.effect(() => {
    installKimiCodeStyles()
    return () => {}
  }, 'dsh-kimi-code: styles')
  ctx.effect(() => ctx.locale.register(NS_MINIMAX_CODE, minimaxCodeDicts), 'dsh-minimax-code: dictionaries')
  ctx.effect(() => {
    installMinimaxCodeStyles()
    return () => {}
  }, 'dsh-minimax-code: styles')
  ctx.effect(() => ctx.locale.register(NS_GLM_CODING_PLAN, glmCodingPlanDicts), 'dsh-glm-coding-plan: dictionaries')
  ctx.effect(() => {
    installGlmCodingPlanStyles()
    return () => {}
  }, 'dsh-glm-coding-plan: styles')
  ctx.effect(() => ctx.locale.register(NS_OLLAMA, ollamaDicts), 'dsh-ollama: dictionaries')
  ctx.effect(() => ctx.locale.register(NS_STEP_CODE, stepCodeDicts), 'dsh-step-code: dictionaries')
  ctx.effect(() => {
    installStepCodeStyles()
    return () => {}
  }, 'dsh-step-code: styles')
  ctx.effect(() => ctx.locale.register(NS_CLINE_PASS, clinePassDicts), 'dsh-cline-pass: dictionaries')
  ctx.effect(() => {
    installClinePassStyles()
    return () => {}
  }, 'dsh-cline-pass: styles')
  ctx.effect(() => ctx.locale.register(NS_QODER, qoderDicts), 'dsh-qoder: dictionaries')
  ctx.effect(() => {
    installQoderStyles()
    return () => {}
  }, 'dsh-qoder: styles')
  ctx.effect(() => ctx.locale.register(NS_OPENDESIGN, openDesignDicts), 'dsh-opendesign: dictionaries')
  ctx.effect(() => {
    installOpenDesignStyles()
    return () => {}
  }, 'dsh-opendesign: styles')
  ctx.effect(() => ctx.locale.register(NS_WORKBUDDY, workBuddyDicts), 'dsh-workbuddy: dictionaries')
  ctx.effect(() => {
    installWorkBuddyStyles()
    return () => {}
  }, 'dsh-workbuddy: styles')
  ctx.effect(() => ctx.locale.register(NS_QIANWEN, qianwenDicts), 'dsh-qianwen-token-plan: dictionaries')
  ctx.effect(() => {
    installQianwenStyles()
    return () => {}
  }, 'dsh-qianwen-token-plan: styles')
  ctx.effect(() => ctx.locale.register(NS_RELAYONE, relayOneDicts), 'dsh-relayone: dictionaries')
  ctx.effect(() => {
    installRelayOneStyles()
    return () => {}
  }, 'dsh-relayone: styles')
  // Claude API: dictionaries and styles only. The line has no quota badge, so it
  // registers no conversation.input.right slot (a user decision).
  ctx.effect(() => ctx.locale.register(NS_CLAUDE_API, claudeApiDicts), 'dsh-claude-api: dictionaries')
  ctx.effect(() => {
    installClaudeApiStyles()
    return () => {}
  }, 'dsh-claude-api: styles')
  ctx.effect(() => ctx.locale.register(NS_OPENCODE_GO, openCodeGoDicts), 'dsh-opencode-go: dictionaries')
  ctx.effect(() => {
    installOpenCodeGoStyles()
    return () => {}
  }, 'dsh-opencode-go: styles')
  ctx.effect(() => ctx.locale.register(NS_LONGCAT, longcatDicts), 'dsh-longcat: dictionaries')
  ctx.effect(() => {
    installLongcatStyles()
    return () => {}
  }, 'dsh-longcat: styles')
  ctx.effect(() => ctx.locale.register(NS_QIANFAN, qianfanTokenPlanDicts), 'dsh-qianfan-token-plan: dictionaries')
  ctx.effect(() => {
    installQianfanStyles()
    return () => {}
  }, 'dsh-qianfan-token-plan: styles')
  ctx.effect(() => ctx.locale.register(NS_XIAOMI_MIMO, xiaomiMimoDicts), 'dsh-xiaomi-mimo: dictionaries')
  ctx.effect(() => {
    installXiaomiMimoStyles()
    return () => {}
  }, 'dsh-xiaomi-mimo: styles')
  ctx.effect(() => ctx.locale.register(NS_TOKENHUB, tokenHubDicts), 'dsh-tencent-tokenhub: dictionaries')
  ctx.effect(() => {
    installTokenHubStyles()
    return () => {}
  }, 'dsh-tencent-tokenhub: styles')
  ctx.effect(() => ctx.locale.register(NS_ATP, atpDicts), 'dsh-alibaba-token-plan: dictionaries')
  ctx.effect(() => {
    installAtpStyles()
    return () => {}
  }, 'dsh-alibaba-token-plan: styles')
  ctx.effect(() => ctx.locale.register(NS_ARK, arkDicts), 'dsh-volcengine-ark: dictionaries')
  ctx.effect(() => {
    installArkStyles()
    return () => {}
  }, 'dsh-volcengine-ark: styles')
  ctx.effect(() => ctx.locale.register(NS_OPENCODE_ZEN, zenDicts), 'dsh-opencode-zen: dictionaries')
  ctx.effect(() => {
    installZenStyles()
    return () => {}
  }, 'dsh-opencode-zen: styles')
  ctx.effect(() => ctx.locale.register(NS_COPILOT, copilotDicts), 'dsh-copilot: dictionaries')
  ctx.effect(() => {
    installCopilotStyles()
    return () => {}
  }, 'dsh-copilot: styles')
  ctx.effect(() => ctx.locale.register(NS_SUB2API, sub2ApiDicts), 'dsh-sub2api: dictionaries')
  ctx.effect(() => {
    installSub2ApiStyles()
    return () => {}
  }, 'dsh-sub2api: styles')
  ctx.effect(() => ctx.locale.register(NS_CHATGPT_API, chatGptApiDicts), 'dsh-chatgpt-api: dictionaries')
  ctx.effect(() => {
    installChatGptApiStyles()
    return () => {}
  }, 'dsh-chatgpt-api: styles')
  ctx.effect(() => ctx.locale.register(NS_GROK, grokDicts), 'dsh-grok: dictionaries')
  ctx.effect(() => {
    installGrokStyles()
    return () => {}
  }, 'dsh-grok: styles')
  ctx.effect(() => ctx.locale.register(NS_CODEARTS, codeartsDicts), 'dsh-codearts: dictionaries')
  ctx.effect(() => {
    installCodeartsStyles()
    return () => {}
  }, 'dsh-codearts: styles')
  ctx.effect(() => ctx.locale.register(NS_VERCEL_TOKEN_PASS, vercelTokenPassDicts), 'dsh-vercel-token-pass: dictionaries')
  ctx.effect(() => ctx.locale.register(NS_COMPOSIO, composioDicts), 'dsh-composio: dictionaries')
  ctx.effect(() => {
    installVercelTokenPassStyles()
    return () => {}
  }, 'dsh-vercel-token-pass: styles')
  ctx.effect(() => {
    installComposioStyles()
    return () => {}
  }, 'dsh-composio: styles')
  // Badge variants the shared account-pool card adds on top of each provider's
  // own stylesheet; additive, so it never restyles an existing tab.
  ctx.effect(() => {
    installPoolStyles()
    return () => {}
  }, 'dsh-multi-provider: pool styles')

  const handleModelDirectoryReload = () => {
    try {
      const conv = ctx.conversation as unknown as { activeSessionId?: string; currentSessionId?: string; activeId?: string }
      const activeSessionId = conv?.activeSessionId || conv?.currentSessionId || conv?.activeId
      if (activeSessionId && ctx.modelDirectories) {
        const dir = ctx.modelDirectories.directoryFor(activeSessionId as any)
        void dir?.load?.().catch?.(() => undefined)
      }
    } catch {
      // best-effort
    }
  }

  // The hub is its own global panel, next to Plugins in the sidebar. Its
  // configurations used to sit inside the Plugins page where the outer page
  // supplied the heading, margin and scroller; this page now does that itself.
  const ProviderHubPageWrapper: React.FC<React.ComponentProps<typeof ProviderHubPage>> = (props) => {
    // The hub reuses the refresh callback contract so a model toggle in any
    // provider tab repaints the conversation model picker.
    return <ProviderHubPage {...props} onModelChange={handleModelDirectoryReload} />
  }

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PROVIDER_PANEL_ID,
    locale: NS,
  }, ProviderHubPageWrapper))

  // Plugins uses order 0 and Automation tasks order 10; sit directly after
  // Plugins. Without a saved pin every registered panel is shown in the list.
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PROVIDER_PANEL_ID,
    order: 5,
    label: () => hubText('hubTitle'),
    locale: NS,
  }, ProviderPanelIcon))

  // MOSSBRIDGE 余额和 activity、usage 一起排在 conversation.composer.dock，位于缓存命中之后、上下文环之前。
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'relayone-quota',
    order: 2,
    locale: NS_RELAYONE,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, RelayOneComposerQuota))
  // WorkBuddy 的积分余额也排在同一状态栏，只显示状态页所选账号的剩余积分数字
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'workbuddy-quota',
    order: 3,
    locale: NS_WORKBUDDY,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, WorkBuddyComposerQuota))
  // Qoder 的剩余额度也排在输入框下方同一统计栏，只显示当前所选 Qoder 模型账号的 personal 桶余额
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'qoder-quota',
    order: 6,
    locale: NS_QODER,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, QoderComposerQuota))
  // 千问套餐积分余额也排在输入框下方同一统计栏，只显示所选 Qwen 模型所属套餐的剩余 Credits
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'qianwen-token-plan-quota',
    order: 4,
    locale: NS_QIANWEN,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, QianwenTokenPlanComposerQuota))
  // ChatGPT 订阅的 5 小时剩余百分比也排在输入框下方同一统计栏，周额度只在悬停 Tooltip 里
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'codex-quota',
    order: 5,
    locale: NS,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, CodexComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right',
    id: 'vercel-token-pass-quota',
    order: 64,
    locale: NS_VERCEL_TOKEN_PASS,
    inject: (sessionId) => {
      const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
      return {
        directory: directory.store,
        loadModelDirectory: () => { void directory.load().catch(() => undefined) },
      }
    },
  }, VercelTokenPassComposerQuota))

  registerRemoteCompactionRow(ctx)
}
