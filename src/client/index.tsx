import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import { CodexComposerQuota } from './CodexComposerQuota.tsx'
import { ProviderHubSection } from './ProviderHubSection.tsx'
import { SubscriptionApi } from './api.ts'
import { dictionaries, NS, type LocaleKey } from './locales.ts'
import { installLineLocale } from './common/line-locale.ts'
import { installHostLocaleMirror } from './common/host-locale-mirror.ts'
import { installRussianLocale } from './locales-ru/index.ts'
import { installStyles } from './styles.ts'
import { installHubStyles } from './hub/hub-styles.ts'
import { installModelChecklistStyles } from './common/model-checklist-styles.ts'
import { installPoolStyles } from './common/styles.ts'
import { ClaudeComposerQuota } from './claude/ClaudeComposerQuota.tsx'
import { dictionaries as claudeDicts, NS_CLAUDE, type ClaudeLocaleKey } from './claude/locales.ts'
import { installClaudeStyles } from './claude/styles.ts'
import { CommandCodeComposerQuota } from './command-code/CommandCodeComposerQuota.tsx'
import { dictionaries as commandCodeDicts, NS_COMMAND_CODE, type CommandCodeLocaleKey } from './command-code/locales.ts'
import { KimiCodeComposerQuota } from './kimi-code/KimiCodeComposerQuota.tsx'
import { dictionaries as kimiCodeDicts, NS_KIMI_CODE, type KimiCodeLocaleKey } from './kimi-code/locales.ts'
import { installKimiCodeStyles } from './kimi-code/styles.ts'
import { MinimaxCodeComposerQuota } from './minimax-code/MinimaxCodeComposerQuota.tsx'
import { dictionaries as minimaxCodeDicts, NS_MINIMAX_CODE, type MinimaxCodeLocaleKey } from './minimax-code/locales.ts'
import { installMinimaxCodeStyles } from './minimax-code/styles.ts'
import { GlmCodingPlanComposerQuota } from './glm-coding-plan/GlmCodingPlanComposerQuota.tsx'
import { dictionaries as glmCodingPlanDicts, NS_GLM_CODING_PLAN, type GlmCodingPlanLocaleKey } from './glm-coding-plan/locales.ts'
import { installGlmCodingPlanStyles } from './glm-coding-plan/styles.ts'
import { dictionaries as ollamaDicts, NS_OLLAMA, type OllamaLocaleKey } from './ollama/locales.ts'
import { StepCodeComposerQuota } from './step-code/StepCodeComposerQuota.tsx'
import { dictionaries as stepCodeDicts, NS_STEP_CODE, type StepCodeLocaleKey } from './step-code/locales.ts'
import { installStepCodeStyles } from './step-code/styles.ts'
import { ClinePassComposerQuota } from './cline-pass/ClinePassComposerQuota.tsx'
import { dictionaries as clinePassDicts, NS_CLINE_PASS, type ClinePassLocaleKey } from './cline-pass/locales.ts'
import { installClinePassStyles } from './cline-pass/styles.ts'
import { QoderComposerQuota } from './qoder/QoderComposerQuota.tsx'
import { dictionaries as qoderDicts, NS_QODER, type QoderLocaleKey } from './qoder/locales.ts'
import { installQoderStyles } from './qoder/styles.ts'
import { OpenDesignComposerQuota } from './opendesign/OpenDesignComposerQuota.tsx'
import { dictionaries as openDesignDicts, NS_OPENDESIGN, type OpenDesignLocaleKey } from './opendesign/locales.ts'
import { installOpenDesignStyles } from './opendesign/styles.ts'
import { WorkBuddyComposerQuota } from './workbuddy/WorkBuddyComposerQuota.tsx'
import { dictionaries as workBuddyDicts, NS_WORKBUDDY, type WorkBuddyLocaleKey } from './workbuddy/locales.ts'
import { installWorkBuddyStyles } from './workbuddy/styles.ts'
import { QianwenComposerQuota } from './qianwen-token-plan/QianwenComposerQuota.tsx'
import { dictionaries as qianwenDicts, NS_QIANWEN, type QianwenLocaleKey } from './qianwen-token-plan/locales.ts'
import { installQianwenStyles } from './qianwen-token-plan/styles.ts'
import { RelayOneComposerQuota } from './relayone/RelayOneComposerQuota.tsx'
import { dictionaries as relayOneDicts, NS_RELAYONE, type RelayOneLocaleKey } from './relayone/locales.ts'
import { installRelayOneStyles } from './relayone/styles.ts'
import { dictionaries as claudeApiDicts, NS_CLAUDE_API, type ClaudeApiLocaleKey } from './claude-api/locales.ts'
import { installClaudeApiStyles } from './claude-api/styles.ts'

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
  }
}

export const inject = [
  'slots',
  'locale',
  'modelDirectories',
  'conversation',
  'sessions',
  'remote',
  'remote.session',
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
  ctx.effect(() => installStyles(), 'dsh-multi-provider: styles')
  ctx.effect(() => {
    installHubStyles()
    installModelChecklistStyles()
    return () => {}
  }, 'dsh-multi-provider: hub styles')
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
  // Badge variants the shared account-pool card adds on top of each provider's
  // own stylesheet; additive, so it never restyles an existing tab.
  ctx.effect(() => {
    installPoolStyles()
    return () => {}
  }, 'dsh-multi-provider: pool styles')

  const t = ctx.locale.bind(NS)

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

  // One sidebar entry hosts every subscription provider behind tabs instead
  // of registering a separate settings page per provider.
  const ProviderHubSectionWrapper: React.FC<React.ComponentProps<typeof ProviderHubSection>> = (props) => {
    // The hub reuses the refresh callback contract so a model toggle in any
    // provider tab repaints the conversation model picker.
    return <ProviderHubSection {...props} onModelChange={handleModelDirectoryReload} />
  }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'subscription-hub',
    order: 45,
    label: () => t('hubTitle'),
    locale: NS,
  }, ProviderHubSectionWrapper))

  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'codex-subscription-quota', order: 35, locale: NS,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId, { withApi: true }),
  }, CodexComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'command-code-quota', order: 37, locale: NS_COMMAND_CODE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, CommandCodeComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'kimi-code-quota', order: 38, locale: NS_KIMI_CODE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, KimiCodeComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'minimax-code-quota', order: 40, locale: NS_MINIMAX_CODE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, MinimaxCodeComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'claude-quota', order: 41, locale: NS_CLAUDE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, ClaudeComposerQuota))
  // 顺序 42：接在 claude-quota(41) 之后顺延，而不是插进既有号之间。
  // 这串 order 只要求互不撞号且保持递增；给新线路重排既有线路的号，会让一条已经
  // 上线的线路的槽位位置无谓地变一次，顺延则旧号全部不动。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'glm-coding-plan-quota', order: 42, locale: NS_GLM_CODING_PLAN,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, GlmCodingPlanComposerQuota))
  // 顺序 43：接在 glm-coding-plan-quota(42) 之后顺延，理由与 42 那条注释相同——
  // 既有槽位一个 order 都不动，新线路只往后拿号。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'step-code-quota', order: 43, locale: NS_STEP_CODE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, StepCodeComposerQuota))
  // 顺序 44：同样接在既有线路之后顺延，不动 35–43 任何一格。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'cline-pass-quota', order: 44, locale: NS_CLINE_PASS,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, ClinePassComposerQuota))
  // 顺序 45：接在 cline-pass-quota(44) 之后顺延，理由同上——既有槽位一个 order 都不动。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'qoder-quota', order: 45, locale: NS_QODER,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, QoderComposerQuota))
  // 顺序 46：接在 qoder-quota(45) 之后顺延，理由同上——既有槽位一个 order 都不动。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'opendesign-quota', order: 46, locale: NS_OPENDESIGN,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, OpenDesignComposerQuota))
  // 顺序 47：WorkBuddy 只取新末尾，历史 39 空位不复用。
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'workbuddy-quota', order: 47, locale: NS_WORKBUDDY,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, WorkBuddyComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'qianwen-token-plan-quota', order: 49, locale: NS_QIANWEN,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, QianwenComposerQuota))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: 'relayone-quota', order: 50, locale: NS_RELAYONE,
    inject: (sessionId) => composerBadgeInject(ctx, sessionId),
  }, RelayOneComposerQuota))


}


/**
 * The seats every composer badge is handed.
 *
 * Seven registrations each repeated this eight-line factory verbatim, and the
 * only difference between them was whether ChatGPT's own badge also reads the
 * subscription API directly. It lives here so a badge added later cannot forget
 * the directory seat (the badge resolves the session's model list through it) or
 * the reload callback that keeps that list fresh.
 *
 * The session id arrives as a plain string while the directory service takes the
 * branded one, so the cast lives here rather than at seven call sites.
 */
function composerBadgeInject(ctx: ClientContext, sessionId: string, options: { withApi?: boolean } = {}) {
  const directory = ctx.modelDirectories.directoryFor(sessionId as SessionId)
  return {
    ...(options.withApi === true ? { api: new SubscriptionApi() } : {}),
    directory: directory.store,
    loadModelDirectory: () => {
      void directory.load().catch(() => undefined)
    },
  }
}

/**
 * Why the seven registrations below are spelled out rather than driven from a
 * table.
 *
 * `ctx.slots.register` is generic over the slot key *and* the locale namespace,
 * and it is overloaded; the component's props are composed from both. A table
 * would have to hold components of different namespaces, so the correlation
 * between a row's `locale` and its `component` would be erased — and a helper
 * that keeps the correlation generically fails overload resolution inside its
 * own body, because the namespace parameter is still unresolved there. Both
 * roads end in a cast against the harness's composed-props internals, which is a
 * version-sensitive seam this plugin does not add. What each row repeats is only
 * the registration object; the eight-line seat factory is
 * {@link composerBadgeInject}.
 */


