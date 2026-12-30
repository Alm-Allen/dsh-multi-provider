import type { Context } from '@deepseek-ai/cordis'
import { createRequire } from 'node:module'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-web'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import { CodexChatGptAdapter, PROVIDER_ID } from './host/adapter.ts'
import { ManualRemoteCompaction } from './host/common/manual-remote-compaction.ts'
import { loadCodexCatalog } from './host/codex-catalog.ts'
import { CodexAccountPool, codexAccountQuota } from './host/codex-account-pool.ts'
import { createCodexFetchProvider } from './host/codex-fetch.ts'
import { resolveFetchConfiguration, DEFAULT_FETCH_MAX_BODY_CHARS, DEFAULT_FETCH_MAX_RESPONSE_BYTES } from './host/fetch-configuration.ts'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import { DEFAULT_STREAM_IDLE_TIMEOUT_MS } from './host/common/idle-watchdog.ts'
import { HostLocaleRuntime, installHostLocale } from './host/common/i18n/index.ts'
import { createCodexSearchProvider } from './host/codex-search.ts'
import { OAuthService } from './host/oauth-service.ts'
import { ProxyManager } from './host/proxy-manager.ts'
import { CONTROLLED_PROVIDERS, createControlledModelFetch, readModelRequestLimits, type ControlledProvider } from './host/common/model-request-control.ts'
import { parsePromptCacheOverrides, promptCachePolicyKey, promptCachePolicyOf } from './host/common/prompt-cache-policy.ts'
import type { PromptCacheOverride } from './host/common/prompt-cache-policy.ts'
import { claimProviderRoute } from './host/common/provider-route.ts'
import { catalogTotal } from './host/common/catalog-snapshot.ts'
import { createDiagnosticFetch } from './host/common/request-diagnostics.ts'
import { registerPreferenceStore } from './host/preferences.ts'
import { ResponsesClient } from './host/responses-client.ts'
import { CodexWebSocketTransport, codexWebSocketEnabled } from './host/codex-websocket.ts'
import { CodexClientVersionResolver } from './host/codex-client-version.ts'
import { registerHubOverviewRoutes, type HubSummarySource } from './host/hub-overview.ts'
import { registerRoutes } from './host/routes.ts'
import { CODEX_MODEL_CATALOG } from './shared/model-catalog.ts'
import { createPlatformTokenStore } from './host/platform-token-store.ts'
import { SearchProviderSwitcher } from './host/search-provider-switcher.ts'
import { startWebProviderReconciler } from './host/web-provider-reconciler.ts'
import { UsageService } from './host/usage-service.ts'
import { configurePoolStorage } from './host/common/pool-storage.ts'
import { PoolStorageSettings } from './host/common/pool-storage-settings.ts'
import { asCredentialsSeam } from './host/common/credentials-compat.ts'
import { CommandCodeAdapter, resolveZeroDataRetention } from './host/command-code/adapter.ts'
import { CommandCodeAccountPool } from './host/command-code/account-pool.ts'
import { registerCommandCodeRoutes } from './host/command-code/routes.ts'
import {
  FileCredentialStore as CommandCodeCredentialStore,
  FileModelSettingsStore as CommandCodeModelSettingsStore,
  registerCommandCodePreferenceStore,
} from './host/command-code/token-store.ts'
import { PROVIDER_ID as COMMAND_CODE_PROVIDER_ID, PROVIDER_NAME as COMMAND_CODE_PROVIDER_NAME } from './host/command-code/types.ts'
import { OllamaAdapter } from './host/ollama/adapter.ts'
import { registerOllamaRoutes } from './host/ollama/routes.ts'
import { OllamaAccountPool } from './host/ollama/account-pool.ts'
import { PROVIDER_ID as OLLAMA_PROVIDER_ID, PROVIDER_NAME as OLLAMA_PROVIDER_NAME } from './host/ollama/types.ts'
import { FileCredentialStore as OllamaCredentialStore, FileModelSettingsStore as OllamaModelSettingsStore } from './host/ollama/token-store.ts'
import { KimiCodeAdapter } from './host/kimi-code/adapter.ts'
import { KimiSpeedAffinity } from './host/kimi-code/speed-affinity.ts'
import { KimiIdleWarmup } from './host/kimi-code/idle-warmup.ts'
import { IDLE_WARMUP_DEFAULTS } from './shared/kimi-code-idle.ts'
import {
  CACHE_WAIT_WARMUP_SETTING_DESCRIPTION,
  agentRegistry,
  createCacheWaitWorkReader,
  defaultTimer,
  installKimiCacheWait,
  resolveCacheWaitWarmupEnabled,
  type KimiCacheWaitContext,
} from './host/kimi-code/cache-wait.ts'
import { KimiCodeAccountPool } from './host/kimi-code/account-pool.ts'
import { registerKimiCodeRoutes } from './host/kimi-code/routes.ts'
import {
  FileCredentialStore as KimiCodeCredentialStore,
  FileModelSettingsStore as KimiCodeModelSettingsStore,
  registerKimiCodePreferenceStore,
} from './host/kimi-code/token-store.ts'
import {
  PROVIDER_ID as KIMI_CODE_PROVIDER_ID,
  PROVIDER_NAME as KIMI_CODE_PROVIDER_NAME,
  TRANSPORT_HEADERS_TIMEOUT_MS as KIMI_CODE_TRANSPORT_HEADERS_TIMEOUT_MS,
} from './host/kimi-code/types.ts'
import { MinimaxCodeAdapter } from './host/minimax-code/adapter.ts'
import { MinimaxCodeAccountPool } from './host/minimax-code/account-pool.ts'
import { registerMinimaxCodeRoutes } from './host/minimax-code/routes.ts'
// The line that does not persist its model catalog in model settings keeps it
// in memory; the overview reads the size from there (see `catalogTotal`).
// The quota reader rides the same import because the board's per-account hook
// needs the line's OWN client (see the `accountQuotaClients` wiring below).
import {
  catalogSize as minimaxCodeCatalogSize,
  fetchTokenPlanQuota as fetchMinimaxTokenPlanQuota,
} from './host/minimax-code/client.ts'
import {
  MinimaxCodeCredentialStore,
  MinimaxCodeModelSettingsStore,
  registerMinimaxCodePreferenceStore,
} from './host/minimax-code/token-store.ts'
import { PROVIDER_ID as MINIMAX_CODE_PROVIDER_ID, PROVIDER_NAME as MINIMAX_CODE_PROVIDER_NAME } from './host/minimax-code/types.ts'
import { ClaudeAdapter } from './host/claude/adapter.ts'
import { ClaudeAccountPool } from './host/claude/account-pool.ts'
import { registerClaudeRoutes } from './host/claude/routes.ts'
import { getCachedCatalog as getCachedClaudeCatalog } from './host/claude/client.ts'
import {
  FileCredentialStore as ClaudeCredentialStore,
  FileModelSettingsStore as ClaudeModelSettingsStore,
  registerClaudePreferenceStore,
} from './host/claude/token-store.ts'
import { PROVIDER_ID as CLAUDE_PROVIDER_ID, PROVIDER_NAME as CLAUDE_PROVIDER_NAME } from './host/claude/types.ts'
import { GlmCodingPlanAdapter } from './host/glm-coding-plan/adapter.ts'
import { GlmCodingPlanAccountPool } from './host/glm-coding-plan/account-pool.ts'
import { glmCodingPlanSettingsSource, registerGlmCodingPlanRoutes } from './host/glm-coding-plan/routes.ts'
import { catalogSize as glmCodingPlanCatalogSize } from './host/glm-coding-plan/model-catalog.ts'
import {
  GlmCodingPlanCredentialStore,
  GlmCodingPlanModelSettingsStore,
  registerGlmCodingPlanPreferenceStore,
} from './host/glm-coding-plan/token-store.ts'
import { PROVIDER_ID as GLM_CODING_PLAN_PROVIDER_ID, PROVIDER_NAME as GLM_CODING_PLAN_PROVIDER_NAME } from './host/glm-coding-plan/types.ts'
import { StepCodeAdapter, stepCodeCatalogSize } from './host/step-code/adapter.ts'
import { StepCodeAccountPool } from './host/step-code/account-pool.ts'
import { registerStepCodeRoutes, stepCodeSettingsSource } from './host/step-code/routes.ts'
import {
  StepCodeCredentialStore,
  StepCodeModelSettingsStore,
  registerStepCodePreferenceStore,
} from './host/step-code/token-store.ts'
import { PROVIDER_ID as STEP_CODE_PROVIDER_ID, PROVIDER_NAME as STEP_CODE_PROVIDER_NAME } from './host/step-code/types.ts'
import { createClinePassLine } from './host/cline-pass/line.ts'
import { QoderAdapter, cachedQoderModelCatalog, convergeQoderSelection } from './host/qoder/adapter.ts'
import { QoderAccountPool } from './host/qoder/account-pool.ts'
import { registerQoderRoutes, qoderSettingsSource, warmQoderCatalogOnStartup } from './host/qoder/routes.ts'
import {
  QoderCredentialStore,
  QoderModelSettingsStore,
  registerQoderPreferenceStore,
} from './host/qoder/token-store.ts'
import { loadQoderQuota, qoderCatalogIsLive } from './host/qoder/client.ts'
import { PROVIDER_ID as QODER_PROVIDER_ID, PROVIDER_NAME as QODER_PROVIDER_NAME } from './host/qoder/types.ts'
import { createOpenDesignLine } from './host/opendesign/line.ts'
import {
  CHECKIN_TICK_MS as MINIMAX_CODE_CHECKIN_TICK_MS,
  MinimaxCodeCheckinService,
} from './host/minimax-code/checkin.ts'
import type { PoolStorageMode } from './shared/contracts.ts'
import { sessionCacheState } from './host/kimi-code/session-cache-state.ts'
import {
  CACHE_AFFINITY_SETTING_DESCRIPTION,
  resolveCacheAffinityEnabled,
} from './host/kimi-code/cache-affinity.ts'
import { WorkBuddyAdapter } from './host/workbuddy/adapter.ts'
import { WorkBuddyAccountPool } from './host/workbuddy/account-pool.ts'
import { registerWorkBuddyRoutes } from './host/workbuddy/routes.ts'
import {
  fetchAccountQuota as fetchWorkBuddyAccountQuota,
  getCachedCatalog as getCachedWorkBuddyCatalog,
} from './host/workbuddy/client.ts'
import {
  FileCredentialStore as WorkBuddyCredentialStore,
  FileModelSettingsStore as WorkBuddyModelSettingsStore,
  WorkBuddyAtRestKeyStore,
  registerWorkBuddyPreferenceStore,
} from './host/workbuddy/token-store.ts'
import { WorkBuddyUsageLedger } from './host/workbuddy/guardrails.ts'
import { PROVIDER_ID as WORKBUDDY_PROVIDER_ID, PROVIDER_NAME as WORKBUDDY_PROVIDER_NAME } from './host/workbuddy/types.ts'
import { CHECKIN_TICK_MS as WORKBUDDY_CHECKIN_TICK_MS, WorkBuddyCheckinService } from './host/workbuddy/checkin.ts'
import { WorkBuddyTaskService } from './host/workbuddy/task-service.ts'
import { QianwenTokenPlanAdapter } from './host/qianwen-token-plan/adapter.ts'
import { registerQianwenTokenPlanRoutes } from './host/qianwen-token-plan/routes.ts'
import { QianwenCredentialStore, QianwenSettingsStore } from './host/qianwen-token-plan/token-store.ts'
import { QIANWEN_MODEL_CATALOG, catalogModelOptions as qianwenCatalogModelOptions } from './host/qianwen-token-plan/model-catalog.ts'
import { PROVIDER_ID as QIANWEN_PROVIDER_ID, PROVIDER_NAME as QIANWEN_PROVIDER_NAME } from './host/qianwen-token-plan/types.ts'
import { RelayOneAccountPool } from './host/relayone/account-pool.ts'
import { RelayOneAdapter } from './host/relayone/adapter.ts'
import { registerRelayOneRoutes, warmRelayOneCatalogOnStartup } from './host/relayone/routes.ts'
import { RelayOneCredentialStore, RelayOneSettingsStore } from './host/relayone/token-store.ts'
import { RelayOneCatalogManager } from './host/relayone/catalog-manager.ts'
import { relayOneModelOptions } from './host/relayone/model-catalog.ts'
import {
  PROVIDER_ID as RELAYONE_PROVIDER_ID,
  PROVIDER_NAME as RELAYONE_PROVIDER_NAME,
  RELAYONE_FETCH_OPTIONS,
} from './host/relayone/types.ts'
import { RelayOneQuotaReader } from './host/relayone/quota.ts'
import { OpenCodeGoAccountPool } from './host/opencode-go/account-pool.ts'
import { OpenCodeGoAdapter } from './host/opencode-go/adapter.ts'
import { OpenCodeGoCatalogManager, openCodeGoModelOptions } from './host/opencode-go/model-catalog.ts'
import { registerOpenCodeGoRoutes } from './host/opencode-go/routes.ts'
import { OpenCodeGoSettingsStore } from './host/opencode-go/token-store.ts'
import { OPENCODE_GO_PROVIDER_ID, OPENCODE_GO_PROVIDER_NAME } from './shared/opencode-go-contracts.ts'
import { ClaudeApiAdapter } from './host/claude-api/adapter.ts'
import { registerClaudeApiRoutes, warmClaudeApiCatalogOnStartup } from './host/claude-api/routes.ts'
import { ClaudeApiCredentialStore, ClaudeApiSettingsStore } from './host/claude-api/token-store.ts'
import { ClaudeApiAccountPool } from './host/claude-api/account-pool.ts'
import { ClaudeApiCatalogManager } from './host/claude-api/catalog-manager.ts'
// The lines added from upstream 1.3.x: plan, relay and API providers that speak
// the same OpenAI Chat / Responses / Anthropic Messages shapes as the rest.
import { LongcatAdapter } from './host/longcat/adapter.ts'
import { registerLongcatRoutes } from './host/longcat/routes.ts'
import { LongcatCredentialStore, LongcatSettingsStore } from './host/longcat/token-store.ts'
import { LongcatCatalogManager, LONGCAT_MODEL_CATALOG, longcatModelOptions } from './host/longcat/model-catalog.ts'
import { PROVIDER_ID as LONGCAT_PROVIDER_ID, PROVIDER_NAME as LONGCAT_PROVIDER_NAME } from './host/longcat/types.ts'
import { CodeartsAdapter } from './host/codearts/adapter.ts'
import { CodeartsAccountPool } from './host/codearts/account-pool.ts'
import { CodeartsCatalogManager, catalogModelOptions as codeartsCatalogModelOptions } from './host/codearts/catalog.ts'
import { CodeartsLoginManager } from './host/codearts/login.ts'
import { registerCodeartsRoutes } from './host/codearts/routes.ts'
import { CodeartsCredentialStore, CodeartsSettingsStore } from './host/codearts/token-store.ts'
import { PROVIDER_ID as CODEARTS_PROVIDER_ID, PROVIDER_NAME as CODEARTS_PROVIDER_NAME } from './host/codearts/types.ts'
import { QianfanTokenPlanAdapter } from './host/qianfan-token-plan/adapter.ts'
import { registerQianfanTokenPlanRoutes } from './host/qianfan-token-plan/routes.ts'
import { QianfanCredentialStore, QianfanSettingsStore } from './host/qianfan-token-plan/token-store.ts'
import { QIANFAN_MODEL_CATALOG, catalogModelOptions as qianfanCatalogModelOptions } from './host/qianfan-token-plan/model-catalog.ts'
import { PROVIDER_ID as QIANFAN_TOKEN_PLAN_PROVIDER_ID, PROVIDER_NAME as QIANFAN_TOKEN_PLAN_PROVIDER_NAME } from './host/qianfan-token-plan/types.ts'
import { XiaomiMimoTokenPlanAdapter } from './host/xiaomi-mimo/adapter.ts'
import { registerXiaomiMimoTokenPlanRoutes } from './host/xiaomi-mimo/routes.ts'
import { XiaomiMimoCredentialStore, XiaomiMimoSettingsStore } from './host/xiaomi-mimo/token-store.ts'
import { XIAOMI_MIMO_MODEL_CATALOG, catalogModelOptions as xiaomiMimoCatalogModelOptions } from './host/xiaomi-mimo/model-catalog.ts'
import { PROVIDER_ID as XIAOMI_MIMO_PROVIDER_ID, PROVIDER_NAME as XIAOMI_MIMO_PROVIDER_NAME } from './host/xiaomi-mimo/types.ts'
import { TencentTokenHubAdapter } from './host/tencent-tokenhub/adapter.ts'
import { registerTencentTokenHubRoutes } from './host/tencent-tokenhub/routes.ts'
import { TokenHubCredentialStore, TokenHubSettingsStore } from './host/tencent-tokenhub/token-store.ts'
import { TOKENHUB_MODEL_CATALOG, catalogModelOptions as tokenHubCatalogModelOptions } from './host/tencent-tokenhub/model-catalog.ts'
import { PROVIDER_ID as TENCENT_TOKENHUB_PROVIDER_ID, PROVIDER_NAME as TENCENT_TOKENHUB_PROVIDER_NAME } from './host/tencent-tokenhub/types.ts'
import { AlibabaTokenPlanAdapter } from './host/alibaba-token-plan/adapter.ts'
import { registerAlibabaTokenPlanRoutes } from './host/alibaba-token-plan/routes.ts'
import { AtpCredentialStore, AtpSettingsStore } from './host/alibaba-token-plan/token-store.ts'
import { ATP_MODEL_CATALOG, catalogModelOptions as atpCatalogModelOptions } from './host/alibaba-token-plan/model-catalog.ts'
import { PROVIDER_ID as ALIBABA_TOKEN_PLAN_PROVIDER_ID, PROVIDER_NAME as ALIBABA_TOKEN_PLAN_PROVIDER_NAME } from './host/alibaba-token-plan/types.ts'
import { VolcengineArkAdapter } from './host/volcengine-ark/adapter.ts'
import { registerVolcengineArkRoutes } from './host/volcengine-ark/routes.ts'
import { ArkCredentialStore, ArkSettingsStore } from './host/volcengine-ark/token-store.ts'
import { ARK_MODEL_CATALOG, catalogModelOptions as arkCatalogModelOptions } from './host/volcengine-ark/model-catalog.ts'
import { PROVIDER_ID as VOLCENGINE_ARK_PROVIDER_ID, PROVIDER_NAME as VOLCENGINE_ARK_PROVIDER_NAME } from './host/volcengine-ark/types.ts'
import { OpenCodeZenAdapter } from './host/opencode-zen/adapter.ts'
import { OpenCodeZenCatalogManager, OPENCODE_ZEN_MODEL_CATALOG, openCodeZenModelOptions } from './host/opencode-zen/model-catalog.ts'
import { registerOpenCodeZenRoutes } from './host/opencode-zen/routes.ts'
import { OpenCodeZenCredentialStore, OpenCodeZenSettingsStore } from './host/opencode-zen/token-store.ts'
import { PROVIDER_ID as OPENCODE_ZEN_PROVIDER_ID, PROVIDER_NAME as OPENCODE_ZEN_PROVIDER_NAME } from './host/opencode-zen/types.ts'
import { VercelTokenPassAdapter } from './host/vercel-token-pass/adapter.ts'
import { VercelTokenPassCredentialStore, VercelTokenPassSettingsStore } from './host/vercel-token-pass/token-store.ts'
import { VercelTokenPassCatalogManager, VERCEL_TOKEN_PASS_MODEL_CATALOG, vercelTokenPassModelOptions } from './host/vercel-token-pass/model-catalog.ts'
import { registerVercelTokenPassRoutes } from './host/vercel-token-pass/routes.ts'
import { VERCEL_TOKEN_PASS_PROVIDER_ID, VERCEL_TOKEN_PASS_PROVIDER_NAME } from './shared/vercel-token-pass-contracts.ts'
import { ComposioAdapter } from './host/composio/adapter.ts'
import { ComposioCredentialStore, ComposioSettingsStore } from './host/composio/token-store.ts'
import { ComposioAccountPool } from './host/composio/account-pool.ts'
import { COMPOSIO_MODEL_CATALOG, catalogModelOptions as composioCatalogModelOptions } from './host/composio/model-catalog.ts'
import { registerComposioRoutes } from './host/composio/routes.ts'
import { COMPOSIO_PROVIDER_ID, COMPOSIO_PROVIDER_NAME } from './shared/composio-contracts.ts'
import { CopilotAdapter } from './host/copilot/adapter.ts'
import { CopilotAccountPool } from './host/copilot/account-pool.ts'
import { CopilotCatalogManager } from './host/copilot/catalog-manager.ts'
import { registerCopilotRoutes } from './host/copilot/routes.ts'
import { CopilotSessionTokenCache } from './host/copilot/session-token.ts'
import { CopilotSettingsStore } from './host/copilot/token-store.ts'
import { convergeCopilotSelection } from './host/copilot/model-catalog.ts'
import { PROVIDER_ID as COPILOT_PROVIDER_ID, PROVIDER_NAME as COPILOT_PROVIDER_NAME } from './host/copilot/types.ts'
import { GrokAdapter } from './host/grok/adapter.ts'
import { GrokCatalogManager, grokModelOptions } from './host/grok/model-catalog.ts'
import { GrokLoginManager } from './host/grok/oauth.ts'
import { GrokAccountPool } from './host/grok/pool.ts'
import { registerGrokRoutes } from './host/grok/routes.ts'
import { GrokCredentialStore, GrokSettingsStore } from './host/grok/token-store.ts'
import { PROVIDER_ID as GROK_PROVIDER_ID, PROVIDER_NAME as GROK_PROVIDER_NAME } from './host/grok/types.ts'
import { Sub2ApiAdapter } from './host/sub2api/adapter.ts'
import { Sub2ApiAccountPool } from './host/sub2api/account-pool.ts'
import { Sub2ApiCatalogManager, sub2ApiModelOptions } from './host/sub2api/model-catalog.ts'
import { registerSub2ApiRoutes, warmSub2ApiCatalogOnStartup } from './host/sub2api/routes.ts'
import { Sub2ApiSettingsStore } from './host/sub2api/token-store.ts'
import { PROVIDER_ID as SUB2API_PROVIDER_ID, PROVIDER_NAME as SUB2API_PROVIDER_NAME } from './host/sub2api/types.ts'
import { ChatGptApiAdapter } from './host/chatgpt-api/adapter.ts'
import { ChatGptApiAccountPool } from './host/chatgpt-api/account-pool.ts'
import { ChatGptApiCatalogManager } from './host/chatgpt-api/catalog-manager.ts'
import { chatGptApiModelOptions } from './host/chatgpt-api/model-catalog.ts'
import { ChatGptApiCacheStats } from './host/chatgpt-api/cache-stats.ts'
import { registerChatGptApiRoutes, warmChatGptApiCatalogOnStartup } from './host/chatgpt-api/routes.ts'
import { ChatGptApiSettingsStore } from './host/chatgpt-api/token-store.ts'
import { PROVIDER_ID as CHATGPT_API_PROVIDER_ID, PROVIDER_NAME as CHATGPT_API_PROVIDER_NAME } from './host/chatgpt-api/types.ts'
import { createQoderTrafficGuardFetch } from './host/qoder/traffic-guard.ts'
import { ClaudeApiClientVersionResolver } from './host/claude-api/client-version.ts'
import { ClaudeApiCompactionStore } from './host/claude-api/compaction-store.ts'
import { claudeApiModelOptions } from './host/claude-api/model-catalog.ts'
import { PROVIDER_ID as CLAUDE_API_PROVIDER_ID, PROVIDER_NAME as CLAUDE_API_PROVIDER_NAME } from './host/claude-api/types.ts'
import {
  installSessionTitleGuard,
  resolveSessionTitleSkipped,
  type SessionTitleGuardContext,
} from './host/session-title-guard/index.ts'

interface Volatile<T> {
  get(): T
}

/**
 * 运行期配置形状：标了 `volatile()` 的字段在 loader 解析之后是**活引用**。
 *
 * 这一份是插件体在 `apply` 里真正拿到的形状，也是 {@link Config} schema 的输出
 * 类型；{@link ConfigInput} 才是 profile 里写的普通值。
 */
export interface Config {
  /**
   * 「账号缓存亲和」开关：Kimi Code 号池在轮换时优先选「这条前缀的缓存还热着」
   * 的账号，前提是该账号剩余额度不低于 20%。默认开启；关闭后完全按原轮换策略。
   */
  cacheAffinity?: Volatile<boolean>
  /** Kimi K3.1 Pro 新会话优先尝试历史表现较快的缓存键；默认开启，热生效。 */
  kimiSpeedAffinity?: Volatile<boolean>
  /** 等待缓存续热：Kimi 主会话等待子代理时每 20 分钟续热一次，防止 25 分钟缓存过期重建。 */
  cacheWaitWarmup?: Volatile<boolean>
  idleCacheWarmup?: Volatile<boolean>
  idleCacheWarmupMaxCount?: Volatile<number>
  idleCacheWarmupMaxMinutes?: Volatile<number>
  idleCacheWarmupMinTokens?: Volatile<number>
  /** 部署级缓存语义覆盖；非 volatile，修改后重载插件。 */
  promptCacheOverrides?: Record<string, PromptCacheOverride>
  /** Independent web fetch selection; auto preserves proxy/search-driven selection.
   * Plugin mode uses the plugin destination policy, not DSH DNS pinning, even without a proxy. */
  fetchProvider?: 'auto' | 'plugin' | 'dsh'
  /** Plugin fetch decoded character limit (positive safe integer); the DSH tool may truncate again. */
  fetchMaxBodyChars?: number
  /** Plugin fetch response byte limit (positive safe integer). */
  fetchMaxResponseBytes?: number
  /**
   * Idle budget for one Codex Responses stream, in milliseconds.
   *
   * Counted on transport activity rather than on visible chunks, so status
   * frames and truncated reasoning keep the connection alive. `0` is not a
   * disable switch: the floor is 1ms, and a real stall still times out.
   */
  codexStreamIdleTimeoutMs?: number
  /**
   * Where every provider line's account pool is stored.
   *
   * `keyring` (default) is the platform store — DPAPI on Windows, the Keychain on
   * macOS, the Secret Service on Linux — which is what every existing install has.
   * `credentials` puts the pool in DSH's own credential store through the
   * credentials seam, which is the value a server without a desktop keyring needs:
   * there the keyring is absent, and the account could not be saved at all.
   *
   * The settings card writes its own choice into the plugin's storage document,
   * which then takes precedence over this value; a profile that never mentions the
   * key keeps the default.
   */
  poolStorage?: PoolStorageMode
  /**
   * Skip the automatic session-title request on this plugin's own lines.
   *
   * DSH titles a fresh session with one extra auxiliary `llm/stream` call
   * (`purpose: 'session-title'`) through the conversation's own provider, charged
   * to that subscription's quota. Skipping it short-circuits the call at the
   * `llm/stream` waterfall, so the adapter is never dispatched and nothing is
   * spent; the sidebar falls back to DSH's deterministic first-message title.
   * Default on.
   */
  skipSessionTitle?: Volatile<boolean>
}

/**
 * profile 里写的配置形状：volatile 字段在这里仍是普通值。
 *
 * 两者必须分开声明——schemastery 的 `z<S, T>` 是「输入 / 输出」二元组，写成一个
 * 合并的接口会让 schema 与声明互相矛盾（`volatile()` 的字段输出是引用，输入是
 * 值）。分开放还有一个好处：测试与部署方写配置时用的是 {@link ConfigInput}，
 * 手写活引用不会被误认为合法部署配置。
 */
export interface ConfigInput {
  /** Independent web fetch selection; auto preserves proxy/search-driven selection.
   * Plugin mode uses the plugin destination policy, not DSH DNS pinning, even without a proxy. */
  fetchProvider?: 'auto' | 'plugin' | 'dsh'
  /** Plugin fetch decoded character limit (positive safe integer); the DSH tool may truncate again. */
  fetchMaxBodyChars?: number
  /** Plugin fetch response byte limit (positive safe integer). */
  fetchMaxResponseBytes?: number
  /** 「账号缓存亲和」开关（默认开启；轮换优先选前缀缓存还热的账号）。 */
  cacheAffinity?: boolean
  kimiSpeedAffinity?: boolean
  /** 等待缓存续热：Kimi 主会话等待子代理时每 20 分钟续热一次，防止 25 分钟缓存过期重建。 */
  cacheWaitWarmup?: boolean
  idleCacheWarmup?: boolean
  idleCacheWarmupMaxCount?: number
  idleCacheWarmupMaxMinutes?: number
  idleCacheWarmupMinTokens?: number
  /** 部署级缓存语义覆盖；非 volatile，修改后重载插件。 */
  promptCacheOverrides?: Record<string, PromptCacheOverride>
  /** Idle budget for one Codex Responses stream, in milliseconds. */
  codexStreamIdleTimeoutMs?: number
  /**
   * 号池存储后端：`keyring`（默认，平台密钥环）或 `credentials`（DSH 凭据库，服务器推荐）。
   *
   * 没有 `auto`：按探测结果换存储会让一个号池在两份存储之间来回搬，而「号池搬家了」
   * 和「号池里的账号丢了」在界面上长得一模一样。不可用的选择照实报错，不替换。
   */
  poolStorage?: PoolStorageMode
  /**
   * 跳过本插件自有线路上的自动会话标题请求（默认开启）。
   *
   * DSH 在首条消息之后再发一次辅助 `llm/stream`（`purpose: 'session-title'`），
   * 走会话当前线路、花同一份订阅额度。开启后在 `llm/stream` 瀑布层短路这次请求，
   * 不触达适配器、零消耗，标题改用 DSH 的确定性首条消息回退标题。
   */
  skipSessionTitle?: boolean
}

export const Config: z<ConfigInput, Config> = z.object({
  fetchProvider: z.union([z.const('auto'), z.const('plugin'), z.const('dsh')]).default('auto'),
  fetchMaxBodyChars: z.number().min(1).max(Number.MAX_SAFE_INTEGER).step(1).default(DEFAULT_FETCH_MAX_BODY_CHARS),
  fetchMaxResponseBytes: z.number().min(1).max(Number.MAX_SAFE_INTEGER).step(1).default(DEFAULT_FETCH_MAX_RESPONSE_BYTES),
  // 多账号轮换与缓存亲和的取舍：热账号能直接继承前缀，额度更足的账号能让会话跑得
  // 更久。默认开启并要求剩余额度不低于 20%，把「为了省一次 prefix 而把一个窗口提前
  // 打穿」这条路堵住；volatile，设置保存即生效，无需重挂。
  cacheAffinity: z.boolean().default(true).volatile()
    .description(CACHE_AFFINITY_SETTING_DESCRIPTION),
  kimiSpeedAffinity: z.boolean().default(true).volatile()
    .description('Kimi K3.1 Pro 新会话优先尝试历史表现较快的线路。重启后保留记录，不额外发送测速请求。'),
  cacheWaitWarmup: z.boolean().default(true).volatile()
    .description(CACHE_WAIT_WARMUP_SETTING_DESCRIPTION),
  idleCacheWarmup: z.boolean().default(false).volatile()
    .description('空闲时按限额为 Kimi 会话续热，可能产生额外请求费用。'),
  idleCacheWarmupMaxCount: z.number().min(1).max(6).step(1)
    .default(IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxCount).volatile().description('每次空闲最多续热次数。'),
  idleCacheWarmupMaxMinutes: z.number().min(1).max(240).step(1)
    .default(IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxMinutes).volatile().description('允许续热的最长空闲分钟数。'),
  idleCacheWarmupMinTokens: z.number().min(1).max(1048576).step(1)
    .default(IDLE_WARMUP_DEFAULTS.idleCacheWarmupMinTokens).volatile().description('允许续热的最低缓存命中量。'),
  promptCacheOverrides: z.object({}).default({})
    .description('按线路覆盖缓存语义（ttlMs、scope、coldStart、affinity、waitWarmup 等）；仅用于已有证据的部署，修改后重载插件。'),
  // `min(1)` on purpose: this is a deadline, not a switch. There is no "off".
  codexStreamIdleTimeoutMs: z.number().min(1).max(MAX_TIMER_DELAY_MS).step(1).default(DEFAULT_STREAM_IDLE_TIMEOUT_MS),
  // 号池存储后端。默认 `keyring`：桌面照旧走平台存储（DPAPI / 钥匙串 / Secret
  // Service），现有安装零变化；没有桌面密钥环的服务器要显式选 `credentials`，
  // 把号池放进 DSH 自己的凭据库——原先这里在 Linux 上硬编码 Secret Service，
  // 那种主机上令牌换成功了却存不下来。设置卡把选择写进插件自己的存储文档，
  // 并优先于这里的值。
  poolStorage: z.union([z.const('keyring'), z.const('credentials')]).default('keyring')
    .description('号池存储后端：keyring（默认，桌面平台的系统密钥环）或 credentials（DSH 凭据库，服务器推荐）。'),
  // 会话标题的额外一次模型请求由 DSH 内置 title provider 在首条消息后发出，走会话当前
  // 线路，花的是同一条额度。这里在本插件自有线路上一律短路掉这次请求（不触达适配器、
  // 零消耗），标题回退到 DSH 的确定性首条消息标题。volatile：保存即生效，无需重挂。
  skipSessionTitle: z.boolean().default(true).volatile()
    .description('在本插件自有线路上跳过自动会话标题的额外一次模型请求（不触达模型、零消耗），标题改用首条消息的确定性回退标题；默认开启。'),
})

export const inject = ['webServer', 'llm', 'attachments', 'tools', 'settings', 'loader']

export function apply(ctx: Context, pluginConfig: Config = {}): void {
  const promptCacheOverrides = parsePromptCacheOverrides(pluginConfig.promptCacheOverrides)
  const manualCompaction = new ManualRemoteCompaction(undefined, id => ctx.get?.('sessions')?.get(id))
  const remoteProviders = new Set<string>([PROVIDER_ID, RELAYONE_PROVIDER_ID, SUB2API_PROVIDER_ID, CHATGPT_API_PROVIDER_ID])
  ctx.on?.('llm/stream', (options, next) => {
    if (remoteProviders.has(options.provider) || !manualCompaction.needsFallback(options)) return next()
    return manualCompaction.otherProvider(options, next, request => ctx.llm.stream(request))
  }, { global: true })
  ctx.on?.('session/event', (session, event) => {
    manualCompaction.observe(session.id, event,
      () => ctx.get?.('agents')?.get(session.id)?.model?.current?.(),
      () => session.requestHeader?.()?.config,
    )
  }, { global: true })
  // The language every Host-side composer answers in. Created once per apply and
  // published to the module-level slot, because thirteen adapters and the route
  // table all speak without sharing a constructor: they read the language at the
  // moment they compose a sentence, and the client mirrors the browser's resolved
  // locale into it through POST /i18n/locale. Detached on dispose so a reload
  // cannot leave a stale runtime behind.
  const localeRuntime = new HostLocaleRuntime()
  installHostLocale(localeRuntime)
  ctx.effect(() => () => installHostLocale(undefined), 'dsh-multi-provider: host locale')
  // The automatic session-title request is one extra model call on the session's own
  // line, charged to that line's quota. On this plugin's lines it is skipped:
  // short-circuit it at `llm/stream` so the adapter is never dispatched (no request,
  // no spend) and the title falls back to DSH's deterministic first-message title.
  // Other providers a user configured keep their titles.
  ctx.effect(() => {
    const handle = installSessionTitleGuard(
      {
        on: (event, listener, options) =>
          (ctx as unknown as SessionTitleGuardContext).on?.(event, listener, options),
      },
      {
        providers: CONTROLLED_PROVIDERS,
        enabled: () => resolveSessionTitleSkipped(pluginConfig.skipSessionTitle),
      },
    )
    return () => handle?.dispose()
  }, 'dsh-multi-provider: session title guard')
  /** 该线路自动续热使用的缓存档；无续热时 undefined。 */
  const keepaliveTierMs = (provider: string): number | undefined => {
    try {
      const override = promptCacheOverrides[provider] ?? promptCacheOverrides[promptCachePolicyKey(provider)]
      const policy = promptCachePolicyOf(provider, override)
      return policy.waitWarmup ? policy.ttlMs : undefined
    } catch {
      return undefined
    }
  }
  let idleWarmup: KimiIdleWarmup | undefined
  let idleAdapter: KimiCodeAdapter | undefined
  ctx.effect(() => {
    const host = ctx as unknown as KimiCacheWaitContext
    idleWarmup = new KimiIdleWarmup({
      timer: defaultTimer(), agents: agentRegistry(host), work: createCacheWaitWorkReader(host),
      policy: () => ({
        enabled: pluginConfig.idleCacheWarmup?.get() === true,
        ttlMs: keepaliveTierMs(KIMI_CODE_PROVIDER_ID),
        maxCount: pluginConfig.idleCacheWarmupMaxCount?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxCount,
        maxMinutes: pluginConfig.idleCacheWarmupMaxMinutes?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxMinutes,
        minTokens: pluginConfig.idleCacheWarmupMinTokens?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMinTokens,
      }),
      report: (id, reason, nextAt) => sessionCacheState.noteIdleWarmupStatus(id, reason, nextAt),
      onWarmed: (id, accountId, success) => sessionCacheState.noteIdleWarmupSuccess(id, accountId, success),
      send: async (...args) => await idleAdapter?.sendIdleWarmup(...args) ?? 'failed',
    })
    const dispose = installKimiCacheWait(host, {
      idle: idleWarmup,
      warmup: () => resolveCacheWaitWarmupEnabled(pluginConfig, process.env),
      overrides: promptCacheOverrides,
    })
    return dispose ?? (() => undefined)
  }, 'dsh-multi-provider: Kimi cache wait')
  const fetchConfiguration = resolveFetchConfiguration(pluginConfig)
  // Where every line's account pool lives. Read here, once, because the choice is
  // one per deployment: the twelve multi-account pools are built below from that one value.
  //
  // Two sources, in this order: the settings card's own document (written by
  // `POST /storage`, remembered across restarts) and the profile's `poolStorage`.
  // The getter is a function rather than a captured value because the card may
  // change it while the host runs — `PoolStorageSettings.update` bumps the
  // revision every pool checks before using its cached backend.
  //
  // The credential store is OPTIONAL and read through `get`: harnesses before 0.2
  // have no such service, and declaring it in `inject` would make the whole plugin
  // fail to mount on those hosts — turning "your pools go somewhere else here"
  // into "this plugin does not load".
  const poolStorageSettings = new PoolStorageSettings()
  void poolStorageSettings.hydrate().catch(() => undefined)
  configurePoolStorage({
    mode: () => poolStorageSettings.effective(pluginConfig.poolStorage),
    ready: () => poolStorageSettings.hydrate().catch(() => undefined),
    // A getter, not a captured value: `credentials` is not in `inject`, so nothing
    // orders it before this `apply`, and a service captured here would stay
    // `undefined` for the life of the process on a host that mounts it a moment
    // later — `poolStorage: 'credentials'` would report `no-credentials-service`
    // forever, with no retry on the revision the settings card bumps.
    credentials: () => asCredentialsSeam(ctx.get('credentials')),
    logger: ctx.logger,
  })

  const store = createPlatformTokenStore()
  const preferences = registerPreferenceStore(ctx.settings)
  // The fallback document is read off the plugin-load path: the store reports
  // the shipped defaults until the file lands, and a read failure is harmless.
  void preferences.hydrate().catch(() => undefined)


  const commandCodeStore = new CommandCodeCredentialStore()
  // One credential per Command Code key, with the pre-pool file projected as the
  // primary account so an existing install needs no migration.
  const commandCodeAccountPool = new CommandCodeAccountPool({ store: commandCodeStore })
  const commandCodeModelSettings = new CommandCodeModelSettingsStore()
  const commandCodePreferences = registerCommandCodePreferenceStore(ctx.settings, commandCodeModelSettings)

  const kimiCodeStore = new KimiCodeCredentialStore()
  // One credential per signed-in Kimi Code account, with the pre-pool file
  // projected as the primary account so an existing install needs no migration.
  const kimiCodeAccountPool = new KimiCodeAccountPool({ store: kimiCodeStore })
  const kimiCodeModelSettings = new KimiCodeModelSettingsStore()
  const kimiCodePreferences = registerKimiCodePreferenceStore(ctx.settings, kimiCodeModelSettings)

  // MiniMax Code owns its own credential file and keeps it fresh, so this line
  // reads and renews that file rather than keeping a second one of its own.
  const minimaxCodeStore = new MinimaxCodeCredentialStore()
  // The model selection is registered when the harness still has that seam and
  // mirrored into the JSON file beside it otherwise. The card's routes and the
  // adapter are handed the same store, so a toggle in the card is what the next
  // model pick and the next request both see.
  const minimaxCodeModelSettings = new MinimaxCodeModelSettingsStore()
  const minimaxCodePreferences = registerMinimaxCodePreferenceStore(ctx.settings, minimaxCodeModelSettings)
  // The account pool. This line pools a credential it does not own: MiniMax
  // Code's own `auth.json` is adopted and renewed in place but never deleted,
  // which is what lets a user who is already signed in to the desktop app
  // rotate between accounts without signing in twice.
  const minimaxCodeAccountPool = new MinimaxCodeAccountPool({ store: minimaxCodeStore })

  const claudeStore = new ClaudeCredentialStore()
  const claudeModelSettings = new ClaudeModelSettingsStore()
  const claudePreferences = registerClaudePreferenceStore(ctx.settings, claudeModelSettings)
  // The pool is the routing table and the credential document is its mirrored
  // primary, so a pre-pool sign-in needs no migration. The card's pinned account
  // is read on each pick, because it can change while the adapter serves.
  const claudeAccountPool = new ClaudeAccountPool({
    store: claudeStore,
    preferAccountId: () => claudePreferences.status().selectedAccountId,
  })

  // GLM（ZCode 账号）：浏览器 OAuth 登录与 adopt 产出同一种凭据，一个池里可以同时
  // 有国区与国际区账号。凭据文件是号池主账号的镜像，只在号池为空时投影出一个账号。
  const glmCodingPlanStore = new GlmCodingPlanCredentialStore()
  const glmCodingPlanModelSettings = new GlmCodingPlanModelSettingsStore()
  const glmCodingPlanPreferences = registerGlmCodingPlanPreferenceStore(ctx.settings, glmCodingPlanModelSettings)
  const glmCodingPlanAccountPool = new GlmCodingPlanAccountPool({
    store: glmCodingPlanStore,
    // 卡片可以钉住一个账号，而它能在适配器服务请求期间改变，所以每次选号都读一次。
    preferAccountId: () => glmCodingPlanPreferences.status().selectedAccountId ?? null,
  })

  // Step Code（Step Plan 订阅）：国区与国际区可以同时在池里，区域由凭据的 profile
  // 唯一决定（一个区的 Key 打另一区的端点会被拒，所以去重键里带着区域）。
  // 这条线路的凭据永不过期也没有刷新链，号池的 refresh 钩子因此恒抛错——那是刻意的。
  const stepCodeStore = new StepCodeCredentialStore()
  const stepCodeModelSettings = new StepCodeModelSettingsStore()
  const stepCodePreferences = registerStepCodePreferenceStore(ctx.settings, stepCodeModelSettings)
  const stepCodeAccountPool = new StepCodeAccountPool({
    // 卡片可以钉住一个账号，而它能在适配器服务请求期间改变，所以每次选号都读一次。
    preferAccountId: () => stepCodePreferences.status().selectedAccountId,
  })

  // Qoder（订阅）：全球区与中国站可以同时在池里，区域由凭据唯一决定
  // （一个区的 token 打另一区的端点会被拒，所以去重键里带着区域）。
  // 与 step-code 不同，这条线路的凭据会过期、可刷新，号池的 refresh 钩子是活的。
  const qoderStore = new QoderCredentialStore()
  const qoderModelSettings = new QoderModelSettingsStore()
  const qoderPreferences = registerQoderPreferenceStore(ctx.settings, qoderModelSettings)
  const qoderAccountPool = new QoderAccountPool({
    // 卡片可以钉住一个账号，而它能在适配器服务请求期间改变，所以每次选号都读一次。
    preferAccountId: () => qoderPreferences.status().selectedAccountId,
  })

  const workBuddyStore = new WorkBuddyCredentialStore()
  const workBuddyUsageLedger = new WorkBuddyUsageLedger()
  void workBuddyUsageLedger.load().catch(() => undefined)
  const workBuddyAtRestKey = new WorkBuddyAtRestKeyStore()
  void workBuddyAtRestKey.load().catch(() => null)
  const workBuddyModelSettings = new WorkBuddyModelSettingsStore()
  const workBuddyPreferences = registerWorkBuddyPreferenceStore(ctx.settings, workBuddyModelSettings)
  const workBuddyAccountPool = new WorkBuddyAccountPool({
    store: workBuddyStore,
    selection: () => {
      const current = workBuddyPreferences.status()
      return {
        selectedAccountId: current.selectedAccountId,
        hiddenAccountIds: current.hiddenAccountIds,
        modelRules: current.modelRules,
        preferExpiringCredits: current.preferExpiringCredits,
      }
    },
  })

  ctx.effect(() => {
    const proxyManager = new ProxyManager({
      getPreferences: () => preferences.status(),
      logger: ctx.logger,
    })
    // One proxy chain per provider line. The manager resolves each line's own
    // stored choice, so two lines can sit behind different proxies (or one
    // direct) at the same time; the cached wrapper keeps the object identity
    // stable for consumers that compare it.
    const lineProxyFetches = new Map<string, ReturnType<ProxyManager['createFetch']>>()
    const proxyFetchFor = (line: string): ReturnType<ProxyManager['createFetch']> => {
      let fetchForLine = lineProxyFetches.get(line)
      if (fetchForLine === undefined) {
        // Kimi's 360 s first-chunk budget must precede its transport safety
        // net; undici's default 300 s header deadline would otherwise surface a
        // retryable TRANSPORT failure before the application can reject the retry.
        fetchForLine = proxyManager.createFetch({
          line,
          ...(line === 'kimi-code' ? { headersTimeoutMs: KIMI_CODE_TRANSPORT_HEADERS_TIMEOUT_MS } : {}),
          ...(line === RELAYONE_PROVIDER_ID ? RELAYONE_FETCH_OPTIONS : {}),
        })
        lineProxyFetches.set(line, fetchForLine)
      }
      return fetchForLine
    }
    // Plugin-owned requests that belong to no single provider line (web fetch
    // takeover, search, update check, media tools) follow the ChatGPT line:
    // they are the ChatGPT subscription's own capabilities, and a deployment
    // that routes ChatGPT through the local proxy needs them to go with it.
    const proxyFetch = proxyFetchFor('codex-chatgpt')
    const providerLimits = readModelRequestLimits()
    const baseFetchFor = (provider: ControlledProvider) => proxyFetchFor(provider === 'claude' ? 'claude-subscription' : provider)
    const modelFetch = Object.fromEntries(CONTROLLED_PROVIDERS.map(provider => [
      provider, createControlledModelFetch(createDiagnosticFetch(baseFetchFor(provider), {
        provider,
        onRecord: record => ctx.logger.info('[provider-diagnostics] ' + JSON.stringify(record)),
      }), { provider, limits: providerLimits }),
    ])) as Record<ControlledProvider, typeof fetch>
    const disposeCommandCodeRoutes = registerCommandCodeRoutes(
      ctx,
      commandCodeStore,
      commandCodeModelSettings,
      commandCodePreferences,
      {
        fetchFn: proxyFetchFor('command-code'),
        serving: () => commandCodeClaim.serving(),
        conflict: () => commandCodeClaim.conflict(),
      },
      commandCodeAccountPool,
    )
    const commandCodeAdapter = new CommandCodeAdapter(
      commandCodeStore,
      commandCodeModelSettings,
      commandCodePreferences,
      { fetchFn: modelFetch['command-code'], attachments: ctx.attachments },
      commandCodeAccountPool,
    )

    // Ollama: API-key accounts rotated through the shared pool kernel.
    const ollamaStore = new OllamaCredentialStore()
    const ollamaModelSettings = new OllamaModelSettingsStore()
    const ollamaAccountPool = new OllamaAccountPool({ store: ollamaStore })
    const ollamaAdapter = new OllamaAdapter(
      ollamaStore,
      ollamaModelSettings,
      { fetchFn: modelFetch.ollama, attachments: ctx.attachments },
      ollamaAccountPool,
    )
    const kimiSpeedAffinity = new KimiSpeedAffinity(() => pluginConfig.kimiSpeedAffinity?.get() !== false)
    const kimiCodeAdapter = new KimiCodeAdapter(
      kimiCodeStore,
      kimiCodeModelSettings,
      kimiCodePreferences,
      {
        fetchFn: modelFetch['kimi-code'],
        attachments: ctx.attachments,
        // Live getter: the switch is volatile in settings, so a captured value
        // would keep routing by an answer the user has already changed.
        cacheAffinity: () => resolveCacheAffinityEnabled(pluginConfig, process.env),
        speedAffinity: kimiSpeedAffinity,
        idleWarmup,
      },
      kimiCodeAccountPool,
    )
    idleAdapter = kimiCodeAdapter
    const kimiCodeClaim = claimProviderRoute(ctx, {
      providerId: KIMI_CODE_PROVIDER_ID,
      label: KIMI_CODE_PROVIDER_NAME,
      adapter: kimiCodeAdapter,
    })

    const ollamaClaim = claimProviderRoute(ctx, {
      providerId: OLLAMA_PROVIDER_ID,
      label: OLLAMA_PROVIDER_NAME,
      adapter: ollamaAdapter,
      // This line has never watched `llm/adapters-updated`; it claims once at
      // setup and keeps that behaviour here.
      watch: false,
    })
    // The settings API is registered unconditionally: the card is how a user adds
    // their first key, so gating it on the adapter winning the route would leave a
    // contested id with no way to configure it at all.
    const disposeOllamaRoutes = registerOllamaRoutes(ctx, {
      accountPool: ollamaAccountPool,
      modelSettings: ollamaModelSettings,
      fetchFn: proxyFetchFor('ollama'),
    })


    const commandCodeClaim = claimProviderRoute(ctx, {
      providerId: COMMAND_CODE_PROVIDER_ID,
      label: COMMAND_CODE_PROVIDER_NAME,
      adapter: commandCodeAdapter,
    })

    const disposeKimiCodeRoutes = registerKimiCodeRoutes(
      ctx,
      kimiCodeStore,
      kimiCodeModelSettings,
      kimiCodePreferences,
      {
        fetchFn: proxyFetchFor('kimi-code'),
        serving: () => kimiCodeClaim.serving(),
        conflict: () => kimiCodeClaim.conflict(),
        cacheSettings: () => ({
          cacheAffinity: resolveCacheAffinityEnabled(pluginConfig, process.env),
          kimiSpeedAffinity: pluginConfig.kimiSpeedAffinity?.get() !== false,
          cacheWaitWarmup: resolveCacheWaitWarmupEnabled(pluginConfig, process.env),
          idleCacheWarmup: pluginConfig.idleCacheWarmup?.get() === true,
          idleCacheWarmupMaxCount: pluginConfig.idleCacheWarmupMaxCount?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxCount,
          idleCacheWarmupMaxMinutes: pluginConfig.idleCacheWarmupMaxMinutes?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMaxMinutes,
          idleCacheWarmupMinTokens: pluginConfig.idleCacheWarmupMinTokens?.get() ?? IDLE_WARMUP_DEFAULTS.idleCacheWarmupMinTokens,
        }),
        updateCacheSettings: async patch => {
          const fiber = (ctx as unknown as { fiber?: { entry?: unknown } }).fiber
          const editor = ctx.get('configEditor') as {
            edit?: (entry: unknown, change: (current: Record<string, unknown>) => Record<string, unknown>) => Promise<unknown>
          } | undefined
          if (fiber?.entry === undefined || editor === undefined || typeof editor.edit !== 'function') {
            throw new Error('Plugin configuration cannot be saved in this profile.')
          }
          await editor.edit(fiber.entry, current => ({ ...current, ...patch }))
        },
      },
      kimiCodeAccountPool,
    )

    const glmCodingPlanAdapter = new GlmCodingPlanAdapter(
      glmCodingPlanStore,
      glmCodingPlanModelSettings,
      glmCodingPlanPreferences,
      {
        fetchFn: modelFetch[GLM_CODING_PLAN_PROVIDER_ID],
        attachments: ctx.attachments,
        accountPool: glmCodingPlanAccountPool,
      },
    )
    const glmCodingPlanClaim = claimProviderRoute(ctx, {
      providerId: GLM_CODING_PLAN_PROVIDER_ID,
      label: GLM_CODING_PLAN_PROVIDER_NAME,
      adapter: glmCodingPlanAdapter,
    })
    // Registered unconditionally: the card is how a user signs in for the first
    // time, so gating it on winning the route would leave a contested id with no
    // way to configure it at all.
    const disposeGlmCodingPlanRoutes = registerGlmCodingPlanRoutes(
      ctx,
      glmCodingPlanSettingsSource(glmCodingPlanPreferences, glmCodingPlanModelSettings),
      {
        fetchFn: proxyFetchFor('glm-coding-plan'),
        serving: () => glmCodingPlanClaim.serving(),
        conflict: () => glmCodingPlanClaim.conflict(),
        accountPool: glmCodingPlanAccountPool,
      },
    )

    const minimaxCodeAdapter = new MinimaxCodeAdapter(
      minimaxCodeStore,
      { fetchFn: modelFetch['minimax-code'], attachments: ctx.attachments, accountPool: minimaxCodeAccountPool, promptCache: promptCacheOverrides['minimax-code'] },
      minimaxCodeModelSettings,
      minimaxCodePreferences,
    )
    const minimaxCodeClaim = claimProviderRoute(ctx, {
      providerId: MINIMAX_CODE_PROVIDER_ID,
      label: MINIMAX_CODE_PROVIDER_NAME,
      adapter: minimaxCodeAdapter,
    })

    // The daily check-in scheduler (official-client recipe; both regions). The
    // host owns the cadence: the startup pass is the daily run, the interval
    // covers a process that survives midnight.
    let minimaxCodeAppVersion: string | undefined
    try {
      const requireFn = createRequire(import.meta.url)
      const manifest = requireFn('../package.json') as { version?: unknown }
      if (typeof manifest.version === 'string') minimaxCodeAppVersion = manifest.version
    } catch {
      minimaxCodeAppVersion = undefined
    }
    const minimaxCodeCheckin = new MinimaxCodeCheckinService(minimaxCodeAccountPool, {
      fetchFn: proxyFetchFor('minimax-code'),
      settings: () => minimaxCodePreferences.status().checkin ?? { enabled: true },
      // The preference store may still be warming up on a harness without the
      // register seam; without this the startup pass reads shipped defaults and
      // signs in even though the user had switched check-in off.
      ready: () => minimaxCodePreferences.ready(),
      ...(minimaxCodeAppVersion === undefined ? {} : { appVersion: minimaxCodeAppVersion }),
      logger: ctx.logger,
    })
    const minimaxCodeCheckinTick = (): void => {
      void minimaxCodeCheckin.tick().catch((error) => {
        ctx.logger.warn(`[dsh-multi-provider] MiniMax Code check-in tick failed: ${error instanceof Error ? error.message : String(error)}`)
      })
    }
    const minimaxCodeCheckinTimer = setInterval(minimaxCodeCheckinTick, MINIMAX_CODE_CHECKIN_TICK_MS)
    minimaxCodeCheckinTick()

    const disposeMinimaxCodeRoutes = registerMinimaxCodeRoutes(ctx, minimaxCodeStore, {
      fetchFn: proxyFetchFor('minimax-code'),
      serving: () => minimaxCodeClaim.serving(),
      conflict: () => minimaxCodeClaim.conflict(),
      accountPool: minimaxCodeAccountPool,
      checkin: minimaxCodeCheckin,
    }, minimaxCodeModelSettings, minimaxCodePreferences)

    const claudeCodeVersion = new ClaudeApiClientVersionResolver({ fetchFn: proxyFetchFor('claude-subscription') })
    const claudeAdapter = new ClaudeAdapter(
      claudeStore,
      claudeModelSettings,
      claudePreferences,
      { fetchFn: modelFetch.claude, attachments: ctx.attachments, accountPool: claudeAccountPool, promptCache: promptCacheOverrides.claude, version: claudeCodeVersion },
    )
    // Registered unconditionally: there is no acknowledgement, flag or other
    // prior state that can hold this line back. The only thing that can keep the
    // route unclaimed is another adapter family already owning the id, and that
    // is reported rather than hidden by {@link claimProviderRoute}'s catch.
    const claudeClaim = claimProviderRoute(ctx, {
      providerId: CLAUDE_PROVIDER_ID,
      label: CLAUDE_PROVIDER_NAME,
      adapter: claudeAdapter,
    })

    const disposeClaudeRoutes = registerClaudeRoutes(
      ctx,
      claudeStore,
      claudeModelSettings,
      claudePreferences,
      {
        fetchFn: proxyFetchFor('claude-subscription'),
        version: claudeCodeVersion,
        serving: () => claudeClaim.serving(),
        conflict: () => claudeClaim.conflict(),
        accountPool: claudeAccountPool,
      },
    )

    const stepCodeAdapter = new StepCodeAdapter(
      stepCodeStore,
      stepCodeModelSettings,
      stepCodePreferences,
      {
        fetchFn: modelFetch[STEP_CODE_PROVIDER_ID],
        attachments: ctx.attachments,
        accountPool: stepCodeAccountPool,
        promptCache: promptCacheOverrides['step-code'],
      },
    )
    const stepCodeClaim = claimProviderRoute(ctx, {
      providerId: STEP_CODE_PROVIDER_ID,
      label: STEP_CODE_PROVIDER_NAME,
      adapter: stepCodeAdapter,
    })
    // Registered unconditionally: the card is how a user signs in for the first
    // time, so gating it on winning the route would leave a contested id with no
    // way to configure it at all.
    const disposeStepCodeRoutes = registerStepCodeRoutes(
      ctx,
      stepCodeSettingsSource(stepCodePreferences, stepCodeModelSettings),
      {
        fetchFn: proxyFetchFor('step-code'),
        serving: () => stepCodeClaim.serving(),
        conflict: () => stepCodeClaim.conflict(),
        accountPool: stepCodeAccountPool,
        promptCache: promptCacheOverrides['step-code'],
      },
    )

    // Cline Pass: the API-key subscription line. Its stores, pool, engine,
    // adapter and settings routes are assembled inside the line module; this
    // wiring only registers the claim and keeps the disposers together.
    const clinePassLine = createClinePassLine(ctx, {
      fetchFn: proxyFetchFor('cline-pass'),
      modelFetchFn: modelFetch['cline-pass'],
      attachments: ctx.attachments,
    })

    const qoderAdapter = new QoderAdapter(
      qoderStore,
      qoderModelSettings,
      qoderPreferences,
      {
        // Serialized per account: Qoder maintains its own upstream queue and
        // prefix cache per credential, so concurrent calls from this side only
        // push our own queue deeper.
        fetchFn: createQoderTrafficGuardFetch(modelFetch[QODER_PROVIDER_ID]),
        attachments: ctx.attachments,
        accountPool: qoderAccountPool,
        cacheAffinity: () => resolveCacheAffinityEnabled(pluginConfig, process.env),
      },
    )
    const qoderClaim = claimProviderRoute(ctx, {
      providerId: QODER_PROVIDER_ID,
      label: QODER_PROVIDER_NAME,
      adapter: qoderAdapter,
    })
    // Registered unconditionally: the card is how a user signs in for the first
    // time, so gating it on winning the route would leave a contested id with no
    // way to configure it at all.
    const disposeQoderRoutes = registerQoderRoutes(
      ctx,
      qoderSettingsSource(qoderPreferences, qoderModelSettings),
      {
        fetchFn: proxyFetchFor('qoder'),
        serving: () => qoderClaim.serving(),
        conflict: () => qoderClaim.conflict(),
        accountPool: qoderAccountPool,
      },
    )
    // 启动时预热 Qoder 的模型目录，跑在插件装载**背后**。
    //
    // 为什么要在启动时预热：进程内的 cachedCatalog 在宿主重启后是空的，可磁盘快照
    // （~/.dsh/storages/qoder-global-catalog.json）里躺着上一次的真实目录。原先唯一
    // 回填它的入口是设置页的 GET /status / 登录 / adopt / POST /catalog/refresh，
    // 于是「重启之后、第一次打开设置页之前」，adapter.listModels 读到的是随包兜底表
    // （全球区 15 条缺省模型），模型选择器先把这一大片假模型摊出来，打开一次设置页
    // 才恢复正常。预热把这段空窗压到进程启动的第一拍（快照是本地读，几十毫秒）。
    //
    // 为什么不能 await：没有快照的机器上，预热就是一次真实的上游请求（COSY 版本 +
    // 签名 + 目录端点，上限 DISCOVERY_TIMEOUT_MS）。await 在装配里等于让整个插件的
    // 装载挂在一条可降级的网络请求上——离线、上游抽风都会变成「插件装不上」，而这条
    // 线路在没有目录时本来就有一张随包兜底表可用。所以：不等待，失败一律吞掉。
    void warmQoderCatalogOnStartup(ctx, {
      fetchFn: proxyFetchFor('qoder'),
      accountPool: qoderAccountPool,
    }).catch(() => undefined)

    // OpenDesign: the API-key subscription line. Its stores, pool, adapter and
    // settings routes are assembled inside the line module; this wiring only
    // keeps the disposers together. The live catalog needs no warm-up call here:
    // synced entries persist in the line's own settings document, so a restart
    // rehydrates them from a local read with no network in the path.
    const openDesignLine = createOpenDesignLine(ctx, {
      fetchFn: proxyFetchFor('opendesign'),
      modelFetchFn: modelFetch['opendesign'],
      attachments: ctx.attachments,
    })

    const workBuddyAdapter = new WorkBuddyAdapter(
      workBuddyStore,
      workBuddyModelSettings,
      workBuddyPreferences,
      {
        fetchFn: modelFetch[WORKBUDDY_PROVIDER_ID],
        attachments: ctx.attachments,
        accountPool: workBuddyAccountPool,
        usageLedger: workBuddyUsageLedger,
      },
    )
    const workBuddyClaim = claimProviderRoute(ctx, {
      providerId: WORKBUDDY_PROVIDER_ID,
      label: WORKBUDDY_PROVIDER_NAME,
      adapter: workBuddyAdapter,
    })
    const workBuddyCheckin = new WorkBuddyCheckinService(workBuddyStore, {
      fetchFn: proxyFetchFor('workbuddy-subscription'),
      logger: ctx.logger,
    })
    const workBuddyCheckinTick = (): void => {
      void workBuddyCheckin.tick().catch((error) => {
        ctx.logger.warn(`[dsh-multi-provider] WorkBuddy check-in tick failed: ${error instanceof Error ? error.message : String(error)}`)
      })
    }
    const workBuddyTaskService = new WorkBuddyTaskService(workBuddyStore, {
      fetchFn: proxyFetchFor('workbuddy-subscription'),
    })
    const workBuddyCheckinTimer = setInterval(workBuddyCheckinTick, WORKBUDDY_CHECKIN_TICK_MS)
    workBuddyCheckinTick()
    const disposeWorkBuddyRoutes = registerWorkBuddyRoutes(
      ctx,
      workBuddyStore,
      workBuddyModelSettings,
      workBuddyPreferences,
      {
        fetchFn: proxyFetchFor('workbuddy-subscription'),
        serving: () => workBuddyClaim.serving(),
        conflict: () => workBuddyClaim.conflict(),
        accountPool: workBuddyAccountPool,
        checkin: workBuddyCheckin,
        taskService: workBuddyTaskService,
        atRestKey: workBuddyAtRestKey,
      },
    )
    void workBuddyAccountPool.syncDesktopAccounts().catch(() => undefined)

    // Qwen Token Plan: one encrypted API key, a static official Qwen4 catalog,
    // explicit prefix caching and native encrypted-thinking replay. No pool.
    const qianwenStore = new QianwenCredentialStore()
    const qianwenSettings = new QianwenSettingsStore()
    const qianwenAdapter = new QianwenTokenPlanAdapter(qianwenStore, qianwenSettings, {
      fetchFn: modelFetch[QIANWEN_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[QIANWEN_PROVIDER_ID],
    })
    const qianwenClaim = claimProviderRoute(ctx, {
      providerId: QIANWEN_PROVIDER_ID, label: QIANWEN_PROVIDER_NAME, adapter: qianwenAdapter,
    })
    const disposeQianwenRoutes = registerQianwenTokenPlanRoutes(ctx, qianwenStore, qianwenSettings, {
      fetchFn: proxyFetchFor(QIANWEN_PROVIDER_ID),
      serving: () => qianwenClaim.serving(),
      conflict: () => qianwenClaim.conflict(),
    })

    // RelayOne: a multi-key pool over one line, credential-scoped live groups and
    // three wire protocols. Keys are switched by hand — a RelayOne token is billed
    // per key, so a request silently landing on an unselected key is the wrong
    // behaviour — and the pool mirrors its primary key into the pre-pool
    // single-key file, so an existing install keeps working without re-entering it.
    const relayOneStore = new RelayOneCredentialStore()
    const relayOneSettings = new RelayOneSettingsStore()
    const relayOnePool = new RelayOneAccountPool({ store: relayOneStore })
    const relayOneEndpoint = async () => (await relayOneSettings.read()).endpoint
    const relayOneCatalog = new RelayOneCatalogManager(relayOnePool, {
      fetchFn: proxyFetchFor(RELAYONE_PROVIDER_ID),
      endpoint: relayOneEndpoint,
      onChanged: () => ctx.emit?.('llm/adapters-updated'),
    })
    const relayOneQuota = new RelayOneQuotaReader(relayOnePool, { fetchFn: proxyFetchFor(RELAYONE_PROVIDER_ID), endpoint: relayOneEndpoint })
    const relayOneAdapter = new RelayOneAdapter(relayOneStore, relayOneSettings, relayOneCatalog, {
      manualCompaction,
      fetchFn: modelFetch[RELAYONE_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[RELAYONE_PROVIDER_ID],
      accountPool: relayOnePool,
    })
    const relayOneClaim = claimProviderRoute(ctx, {
      providerId: RELAYONE_PROVIDER_ID, label: RELAYONE_PROVIDER_NAME, adapter: relayOneAdapter,
    })
    const disposeRelayOneRoutes = registerRelayOneRoutes(ctx, relayOneStore, relayOneSettings, relayOneCatalog, {
      quota: relayOneQuota,
      accountPool: relayOnePool,
      // Verifying a new key goes through the line's proxy: a direct probe would
      // judge a usable key rejected on a deployment that routes through one.
      fetchFn: proxyFetchFor(RELAYONE_PROVIDER_ID),
      serving: () => relayOneClaim.serving(),
      conflict: () => relayOneClaim.conflict(),
    })
    void warmRelayOneCatalogOnStartup(relayOneCatalog).catch(() => undefined)

    // OpenCode Go: pooled API keys over one live catalog, and four native wire
    // protocols chosen per model entry (chat, Responses, Messages, Gemini). The
    // pool rotates by projected allowance pressure, which needs the catalog, so
    // the adapter hands the picked account's model entry to the selection hint.
    const openCodeGoSettings = new OpenCodeGoSettingsStore()
    const openCodeGoPool = new OpenCodeGoAccountPool()
    const openCodeGoCatalog = new OpenCodeGoCatalogManager()
    const openCodeGoAdapter = new OpenCodeGoAdapter(openCodeGoSettings, openCodeGoCatalog, {
      fetchFn: modelFetch[OPENCODE_GO_PROVIDER_ID],
      attachments: ctx.attachments,
      accountPool: openCodeGoPool,
      promptCache: promptCacheOverrides[OPENCODE_GO_PROVIDER_ID],
    })
    const openCodeGoClaim = claimProviderRoute(ctx, {
      providerId: OPENCODE_GO_PROVIDER_ID, label: OPENCODE_GO_PROVIDER_NAME, adapter: openCodeGoAdapter,
    })
    const disposeOpenCodeGoRoutes = registerOpenCodeGoRoutes(ctx, openCodeGoPool, openCodeGoSettings, openCodeGoCatalog, {
      fetchFn: proxyFetchFor(OPENCODE_GO_PROVIDER_ID),
      serving: () => openCodeGoClaim.serving(),
      conflict: () => openCodeGoClaim.conflict(),
    })

    // Claude API: an encrypted account pool (primary/backup, rotation, sticky
    // sessions), each account carrying its own Base URL and API key. The
    // single-credential store stays as the legacy projection the pool mirrors
    // its primary account into, so an installation that signed in before the
    // pool existed keeps working without a migration step.
    const claudeApiStore = new ClaudeApiCredentialStore()
    const claudeApiSettings = new ClaudeApiSettingsStore()
    const claudeApiPool = new ClaudeApiAccountPool({ store: claudeApiStore, settingsStore: claudeApiSettings })
    const claudeApiVersion = claudeCodeVersion
    const stopClaudeApiVersion = claudeApiVersion.start()
    const claudeApiCompaction = new ClaudeApiCompactionStore()
    void claudeApiCompaction.warm().catch(() => undefined)
    const claudeApiCatalog = new ClaudeApiCatalogManager(claudeApiPool, claudeApiSettings, {
      version: claudeApiVersion,
      fetchFn: proxyFetchFor(CLAUDE_API_PROVIDER_ID),
      onChanged: () => ctx.emit?.('llm/adapters-updated'),
    })
    const claudeApiAdapter = new ClaudeApiAdapter(claudeApiPool, claudeApiSettings, claudeApiCatalog, {
      fetchFn: modelFetch[CLAUDE_API_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[CLAUDE_API_PROVIDER_ID],
      version: claudeApiVersion,
      compactionStore: claudeApiCompaction,
    })
    const claudeApiClaim = claimProviderRoute(ctx, {
      providerId: CLAUDE_API_PROVIDER_ID, label: CLAUDE_API_PROVIDER_NAME, adapter: claudeApiAdapter,
    })
    const disposeClaudeApiRoutes = registerClaudeApiRoutes(ctx, claudeApiPool, claudeApiSettings, claudeApiCatalog, {
      version: claudeApiVersion,
      serving: () => claudeApiClaim.serving(),
      conflict: () => claudeApiClaim.conflict(),
      fetchFn: proxyFetchFor(CLAUDE_API_PROVIDER_ID),
    })
    void warmClaudeApiCatalogOnStartup(claudeApiCatalog).catch(() => undefined)

    // ── The plan and relay lines added from upstream 1.3.x ──────────────────
    // Each one is an isolated line: its own credential store, settings store and
    // model catalog, sharing only the kernel (pool core, cache policy, proxy).

    const longcatStore = new LongcatCredentialStore()
    const longcatSettings = new LongcatSettingsStore()
    const longcatCatalog = new LongcatCatalogManager()
    const longcatAdapter = new LongcatAdapter(longcatStore, longcatSettings, longcatCatalog, {
      fetchFn: modelFetch[LONGCAT_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[LONGCAT_PROVIDER_ID],
    })
    const longcatClaim = claimProviderRoute(ctx, {
      providerId: LONGCAT_PROVIDER_ID, label: LONGCAT_PROVIDER_NAME, adapter: longcatAdapter,
    })
    const disposeLongcatRoutes = registerLongcatRoutes(ctx, longcatStore, longcatSettings, longcatCatalog, {
      fetchFn: proxyFetchFor(LONGCAT_PROVIDER_ID),
      serving: () => longcatClaim.serving(),
      conflict: () => longcatClaim.conflict(),
    })
    void longcatCatalog.restore().catch(() => undefined)

    // CodeArts：OAuth2（PKCE + DPoP）换临时 STS AK/SK，再用华为云签名打 Chat
    // Completions。号池负责轮换，目录发现后落盘快照。
    const codeartsStore = new CodeartsCredentialStore()
    const codeartsSettings = new CodeartsSettingsStore()
    const codeartsPool = new CodeartsAccountPool({ store: codeartsStore })
    const codeartsCatalog = new CodeartsCatalogManager(proxyFetchFor(CODEARTS_PROVIDER_ID))
    const codeartsLogin = new CodeartsLoginManager(codeartsPool, codeartsCatalog, codeartsStore, {
      fetchFn: proxyFetchFor(CODEARTS_PROVIDER_ID),
      onCatalogChanged: () => ctx.emit?.('llm/adapters-updated'),
    })
    const codeartsAdapter = new CodeartsAdapter(codeartsPool, codeartsSettings, codeartsCatalog, {
      fetchFn: modelFetch[CODEARTS_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[CODEARTS_PROVIDER_ID],
    })
    const codeartsClaim = claimProviderRoute(ctx, {
      providerId: CODEARTS_PROVIDER_ID, label: CODEARTS_PROVIDER_NAME, adapter: codeartsAdapter,
    })
    const disposeCodeartsRoutes = registerCodeartsRoutes(ctx, {
      pool: codeartsPool, settings: codeartsSettings, catalog: codeartsCatalog, login: codeartsLogin,
      options: {
        fetchFn: proxyFetchFor(CODEARTS_PROVIDER_ID),
        serving: () => codeartsClaim.serving(),
        conflict: () => codeartsClaim.conflict(),
      },
    })
    void codeartsCatalog.warm().catch(() => undefined)

    const qianfanStore = new QianfanCredentialStore()
    const qianfanSettings = new QianfanSettingsStore()
    const qianfanAdapter = new QianfanTokenPlanAdapter(qianfanStore, qianfanSettings, {
      fetchFn: modelFetch[QIANFAN_TOKEN_PLAN_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[QIANFAN_TOKEN_PLAN_PROVIDER_ID],
    })
    const qianfanClaim = claimProviderRoute(ctx, {
      providerId: QIANFAN_TOKEN_PLAN_PROVIDER_ID, label: QIANFAN_TOKEN_PLAN_PROVIDER_NAME, adapter: qianfanAdapter,
    })
    const disposeQianfanRoutes = registerQianfanTokenPlanRoutes(ctx, qianfanStore, qianfanSettings, {
      fetchFn: proxyFetchFor(QIANFAN_TOKEN_PLAN_PROVIDER_ID),
      serving: () => qianfanClaim.serving(),
      conflict: () => qianfanClaim.conflict(),
    })

    const xiaomiMimoStore = new XiaomiMimoCredentialStore()
    const xiaomiMimoSettings = new XiaomiMimoSettingsStore()
    const xiaomiMimoAdapter = new XiaomiMimoTokenPlanAdapter(xiaomiMimoStore, xiaomiMimoSettings, {
      fetchFn: modelFetch[XIAOMI_MIMO_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[XIAOMI_MIMO_PROVIDER_ID],
    })
    const xiaomiMimoClaim = claimProviderRoute(ctx, {
      providerId: XIAOMI_MIMO_PROVIDER_ID, label: XIAOMI_MIMO_PROVIDER_NAME, adapter: xiaomiMimoAdapter,
    })
    const disposeXiaomiMimoRoutes = registerXiaomiMimoTokenPlanRoutes(ctx, xiaomiMimoStore, xiaomiMimoSettings, {
      fetchFn: proxyFetchFor(XIAOMI_MIMO_PROVIDER_ID),
      serving: () => xiaomiMimoClaim.serving(),
      conflict: () => xiaomiMimoClaim.conflict(),
    })

    const tokenHubStore = new TokenHubCredentialStore()
    const tokenHubSettings = new TokenHubSettingsStore()
    const tokenHubAdapter = new TencentTokenHubAdapter(tokenHubStore, tokenHubSettings, {
      fetchFn: modelFetch[TENCENT_TOKENHUB_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[TENCENT_TOKENHUB_PROVIDER_ID],
    })
    const tokenHubClaim = claimProviderRoute(ctx, {
      providerId: TENCENT_TOKENHUB_PROVIDER_ID, label: TENCENT_TOKENHUB_PROVIDER_NAME, adapter: tokenHubAdapter,
    })
    const disposeTokenHubRoutes = registerTencentTokenHubRoutes(ctx, tokenHubStore, tokenHubSettings, {
      fetchFn: proxyFetchFor(TENCENT_TOKENHUB_PROVIDER_ID),
      serving: () => tokenHubClaim.serving(),
      conflict: () => tokenHubClaim.conflict(),
    })

    const atpStore = new AtpCredentialStore()
    const atpSettings = new AtpSettingsStore()
    const atpAdapter = new AlibabaTokenPlanAdapter(atpStore, atpSettings, {
      fetchFn: modelFetch[ALIBABA_TOKEN_PLAN_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[ALIBABA_TOKEN_PLAN_PROVIDER_ID],
    })
    const atpClaim = claimProviderRoute(ctx, {
      providerId: ALIBABA_TOKEN_PLAN_PROVIDER_ID, label: ALIBABA_TOKEN_PLAN_PROVIDER_NAME, adapter: atpAdapter,
    })
    const disposeAtpRoutes = registerAlibabaTokenPlanRoutes(ctx, atpStore, atpSettings, {
      fetchFn: proxyFetchFor(ALIBABA_TOKEN_PLAN_PROVIDER_ID),
      serving: () => atpClaim.serving(),
      conflict: () => atpClaim.conflict(),
    })

    const arkStore = new ArkCredentialStore()
    const arkSettings = new ArkSettingsStore()
    const arkAdapter = new VolcengineArkAdapter(arkStore, arkSettings, {
      fetchFn: modelFetch[VOLCENGINE_ARK_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[VOLCENGINE_ARK_PROVIDER_ID],
    })
    const arkClaim = claimProviderRoute(ctx, {
      providerId: VOLCENGINE_ARK_PROVIDER_ID, label: VOLCENGINE_ARK_PROVIDER_NAME, adapter: arkAdapter,
    })
    const disposeArkRoutes = registerVolcengineArkRoutes(ctx, arkStore, arkSettings, {
      fetchFn: proxyFetchFor(VOLCENGINE_ARK_PROVIDER_ID),
      serving: () => arkClaim.serving(),
      conflict: () => arkClaim.conflict(),
    })

    // OpenCode Zen is the one line that works without a credential: its free
    // models need no key, so the public catalog is warmed at startup.
    const zenStore = new OpenCodeZenCredentialStore()
    const zenSettings = new OpenCodeZenSettingsStore()
    const zenCatalog = new OpenCodeZenCatalogManager()
    const zenAdapter = new OpenCodeZenAdapter(zenStore, zenSettings, {
      fetchFn: modelFetch[OPENCODE_ZEN_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[OPENCODE_ZEN_PROVIDER_ID],
      catalog: zenCatalog,
    })
    const zenClaim = claimProviderRoute(ctx, {
      providerId: OPENCODE_ZEN_PROVIDER_ID, label: OPENCODE_ZEN_PROVIDER_NAME, adapter: zenAdapter,
    })
    const disposeZenRoutes = registerOpenCodeZenRoutes(ctx, zenStore, zenSettings, {
      fetchFn: proxyFetchFor(OPENCODE_ZEN_PROVIDER_ID),
      serving: () => zenClaim.serving(),
      conflict: () => zenClaim.conflict(),
      catalog: zenCatalog,
    })
    void zenCatalog.warm(null).catch(() => undefined)

    // Token Pass uses one encrypted Gateway key and a featured-only public catalog.
    const vercelTokenPassStore = new VercelTokenPassCredentialStore()
    const vercelTokenPassSettings = new VercelTokenPassSettingsStore()
    const vercelTokenPassCatalog = new VercelTokenPassCatalogManager()
    const vercelTokenPassAdapter = new VercelTokenPassAdapter(vercelTokenPassStore, vercelTokenPassSettings, vercelTokenPassCatalog, {
      fetchFn: modelFetch[VERCEL_TOKEN_PASS_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[VERCEL_TOKEN_PASS_PROVIDER_ID],
    })
    const vercelTokenPassClaim = claimProviderRoute(ctx, {
      providerId: VERCEL_TOKEN_PASS_PROVIDER_ID, label: VERCEL_TOKEN_PASS_PROVIDER_NAME, adapter: vercelTokenPassAdapter,
    })
    const disposeVercelTokenPassRoutes = registerVercelTokenPassRoutes(ctx, vercelTokenPassStore, vercelTokenPassSettings, vercelTokenPassCatalog, {
      fetchFn: proxyFetchFor(VERCEL_TOKEN_PASS_PROVIDER_ID),
      serving: () => vercelTokenPassClaim.serving(),
      conflict: () => vercelTokenPassClaim.conflict(),
    })
    void vercelTokenPassCatalog.restore().catch(() => undefined)

    // Composio: experimental Arena bridge with per-model image input and a local-tool text protocol.
    const composioStore = new ComposioCredentialStore()
    const composioSettings = new ComposioSettingsStore()
    const composioAccountPool = new ComposioAccountPool({ store: composioStore })
    const composioAdapter = new ComposioAdapter(composioStore, composioSettings, {
      fetchFn: modelFetch[COMPOSIO_PROVIDER_ID],
      attachments: ctx.attachments,
      accountPool: composioAccountPool,
    })
    const composioClaim = claimProviderRoute(ctx, {
      providerId: COMPOSIO_PROVIDER_ID, label: COMPOSIO_PROVIDER_NAME, adapter: composioAdapter,
    })
    const disposeComposioRoutes = registerComposioRoutes(ctx, composioStore, composioSettings, {
      fetchFn: proxyFetchFor(COMPOSIO_PROVIDER_ID),
      serving: () => composioClaim.serving(),
      conflict: () => composioClaim.conflict(),
    }, composioAccountPool)

    const copilotPool = new CopilotAccountPool()
    const copilotSettings = new CopilotSettingsStore()
    const copilotSessions = new CopilotSessionTokenCache()
    const copilotCatalog = new CopilotCatalogManager(copilotPool, copilotSessions, {
      fetchFn: proxyFetchFor(COPILOT_PROVIDER_ID),
      onChanged: () => ctx.emit?.('llm/adapters-updated'),
    })
    const copilotAdapter = new CopilotAdapter(copilotPool, copilotSettings, {
      fetchFn: modelFetch[COPILOT_PROVIDER_ID],
      catalog: () => copilotCatalog.snapshot().models,
      catalogSource: () => copilotCatalog.snapshot().source,
      sessions: copilotSessions,
      promptCache: promptCacheOverrides[COPILOT_PROVIDER_ID],
    })
    const copilotClaim = claimProviderRoute(ctx, {
      providerId: COPILOT_PROVIDER_ID, label: COPILOT_PROVIDER_NAME, adapter: copilotAdapter,
    })
    const disposeCopilotRoutes = registerCopilotRoutes(ctx, {
      settings: copilotSettings,
      accountPool: copilotPool,
      fetchFn: proxyFetchFor(COPILOT_PROVIDER_ID),
      catalog: () => copilotCatalog.snapshot(),
      serving: () => copilotClaim.serving(),
      conflict: () => copilotClaim.conflict(),
    })

    const grokStore = new GrokCredentialStore()
    const grokSettings = new GrokSettingsStore()
    const grokCatalog = new GrokCatalogManager()
    const grokPool = new GrokAccountPool({ store: grokStore })
    const grokLogin = new GrokLoginManager(grokStore, (credentials) => grokPool.addAccount(credentials).then(() => undefined))
    const grokAdapter = new GrokAdapter(grokStore, grokSettings, grokCatalog, {
      fetchFn: modelFetch[GROK_PROVIDER_ID],
      attachments: ctx.attachments,
      promptCache: promptCacheOverrides[GROK_PROVIDER_ID],
      login: grokLogin,
      pool: grokPool,
    })
    const grokClaim = claimProviderRoute(ctx, {
      providerId: GROK_PROVIDER_ID, label: GROK_PROVIDER_NAME, adapter: grokAdapter,
    })
    const disposeGrokRoutes = registerGrokRoutes(ctx, grokStore, grokSettings, grokCatalog, grokLogin, grokPool, {
      fetchFn: proxyFetchFor(GROK_PROVIDER_ID),
      serving: () => grokClaim.serving(),
      conflict: () => grokClaim.conflict(),
    })
    void grokCatalog.restore().catch(() => undefined)

    const sub2ApiSettings = new Sub2ApiSettingsStore()
    const sub2ApiPool = new Sub2ApiAccountPool()
    const sub2ApiCatalog = new Sub2ApiCatalogManager()
    const sub2ApiAdapter = new Sub2ApiAdapter(sub2ApiPool, sub2ApiSettings, sub2ApiCatalog, {
      manualCompaction,
      fetchFn: modelFetch[SUB2API_PROVIDER_ID],
      attachments: ctx.attachments,
      accountPool: sub2ApiPool,
      promptCache: promptCacheOverrides[SUB2API_PROVIDER_ID],
    })
    const sub2ApiClaim = claimProviderRoute(ctx, {
      providerId: SUB2API_PROVIDER_ID, label: SUB2API_PROVIDER_NAME, adapter: sub2ApiAdapter,
    })
    const disposeSub2ApiRoutes = registerSub2ApiRoutes(ctx, sub2ApiPool, sub2ApiSettings, sub2ApiCatalog, {
      fetchFn: proxyFetchFor(SUB2API_PROVIDER_ID),
      serving: () => sub2ApiClaim.serving(),
      conflict: () => sub2ApiClaim.conflict(),
    })
    void warmSub2ApiCatalogOnStartup(sub2ApiPool, sub2ApiCatalog, proxyFetchFor(SUB2API_PROVIDER_ID)).catch(() => undefined)

    const chatgptApiSettings = new ChatGptApiSettingsStore()
    const chatgptApiPool = new ChatGptApiAccountPool()
    const chatgptApiCacheStats = new ChatGptApiCacheStats()
    const chatgptApiCatalog = new ChatGptApiCatalogManager(chatgptApiPool, chatgptApiSettings, {
      fetchFn: proxyFetchFor(CHATGPT_API_PROVIDER_ID),
      onChanged: () => ctx.emit?.('llm/adapters-updated'),
    })
    const chatgptApiAdapter = new ChatGptApiAdapter(chatgptApiPool, chatgptApiSettings, chatgptApiCatalog, {
      manualCompaction,
      fetchFn: modelFetch[CHATGPT_API_PROVIDER_ID],
      attachments: ctx.attachments,
      cacheStats: chatgptApiCacheStats,
      cacheAffinity: () => resolveCacheAffinityEnabled(pluginConfig, process.env),
      promptCache: promptCacheOverrides[CHATGPT_API_PROVIDER_ID],
    })
    const chatgptApiClaim = claimProviderRoute(ctx, {
      providerId: CHATGPT_API_PROVIDER_ID, label: CHATGPT_API_PROVIDER_NAME, adapter: chatgptApiAdapter,
    })
    const disposeChatGptApiRoutes = registerChatGptApiRoutes(ctx, chatgptApiPool, chatgptApiSettings, chatgptApiCatalog, {
      serving: () => chatgptApiClaim.serving(),
      conflict: () => chatgptApiClaim.conflict(),
      fetchFn: proxyFetchFor(CHATGPT_API_PROVIDER_ID),
      cacheStats: chatgptApiCacheStats,
    })
    void warmChatGptApiCatalogOnStartup(chatgptApiCatalog).catch(() => undefined)


    // The ChatGPT account pool. Its mirror store is the same platform store the
    // plugin used before the pool existed, so a pre-pool sign-in is projected as
    // the primary account and nothing has to be migrated up front.
    const codexAccountPool = new CodexAccountPool({ store })
    const oauth = new OAuthService(store, { fetchFn: proxyFetch, logger: ctx.logger, pool: codexAccountPool })
    const usage = new UsageService(oauth, { fetchFn: proxyFetch })
    // Rank the pool by what the last snapshot says about each account: a window still
    // inside its plan goes first, an account with no observation second, and one whose
    // plan is spent but whose credits are still spendable last. Skipping the spent ones
    // outright would strand those credits; spending them before a plan with usage left
    // would charge the wallet for nothing.
    codexAccountPool.setModelQuota((account, now) => usage.modelQuotaFor(account.id, account.credentials, now))
    // The same per-account snapshots answer the settings card: each account row
    // draws its own window progress, instead of one figure that belongs to
    // whichever account was active when it was read. The row id keys it, so a
    // token refresh cannot strand a row's meters on the credential it rotated
    // away from.
    codexAccountPool.setQuotaSnapshot((account) => {
      const snapshot = usage.snapshotFor(account.id, account.credentials)
      return snapshot === undefined ? undefined : codexAccountQuota(snapshot)
    })
    // Codex CLI client version: npm latest is only adopted when it is a source-verified release.
    const codexClientVersion = new CodexClientVersionResolver({ fetchFn: proxyFetchFor('codex-chatgpt') })
    const stopCodexClientVersion = codexClientVersion.start()
    // Main-turn requests continue their conversation over a WebSocket, as the official client
    // does, so history and images already sent are not uploaded again on every request.
    const codexWebSocket = new CodexWebSocketTransport({
      enabled: () => codexWebSocketEnabled(process.env, preferences.status().responsesWebSocket),
      dispatcher: (url) => proxyManager.webSocketDispatcher('codex-chatgpt', url),
      firstEventTimeoutMs: pluginConfig.codexStreamIdleTimeoutMs,
      logger: ctx.logger,
    })
    const responses = new ResponsesClient(oauth, ctx.attachments, {
      manualCompaction,
      fetchFn: modelFetch['codex-chatgpt'],
      accountPool: codexAccountPool,
      localRawImages: { baseUrl: ctx.webServer.getOrigin() },
      onGenerationFinished: () => usage.invalidate(),
      outputVerbosity: () => preferences.status().outputVerbosity,
      fastMode: () => preferences.status().fastMode,
      reasoningSummary: () => preferences.status().reasoningSummary,
      maxImageBytes: () => preferences.status().maxImageBytes ?? null,
      codexStreamIdleTimeoutMs: pluginConfig.codexStreamIdleTimeoutMs,
      promptCache: promptCacheOverrides['codex-chatgpt'],
      webSocket: codexWebSocket,
      version: codexClientVersion,
    })
    // The live listing is the authority on what this plan serves; without a
    // credential the loader reports none and the shipped table stands in.
    const adapter = new CodexChatGptAdapter(responses, preferences, (options) => (
      oauth.credentials(undefined, { purpose: 'tool' })
        .then((credentials) => loadCodexCatalog(credentials, { fetchFn: proxyFetch, signal: options?.signal, clientVersion: codexClientVersion.current().value }))
        .catch(() => [])
    ))

    const searchSwitcher = new SearchProviderSwitcher(ctx.loader)
    // DSH's built-in fetch provider resolves and pins the addresses this machine's resolver
    // returns, and it proxies only when the process environment names a proxy — the OS proxy this
    // plugin reads is invisible to it. On a machine whose proxy tool answers DNS with its own
    // fake-ip range (Clash/Mihomo's 198.18.0.0/15, the usual companion of a system proxy) that
    // combination fails every `web_fetch` with WEB_BLOCKED_URL before the proxy is ever consulted.
    // While this plugin has a proxy to route through, its own provider serves the tool instead:
    // the proxy resolves the origin, exactly like a hop DSH routes through a proxy, and the
    // provider still refuses non-public addresses a URL states outright. With no proxy configured
    // the built-in provider keeps the tool, resolution pinning and all.
    let lastFetchDiagnostic: string | undefined
    // The selection must be computed from the STORED preferences, never from the
    // shipped defaults. Those defaults are exactly what the `web` entry already
    // holds (`deepseek-official` search, `http` fetch), so a pass that runs before
    // the preferences document has hydrated is not merely stale: it agrees with
    // the entry, returns `applied` without writing anything, and leaves DSH's own
    // fetch provider in place with no later event to repair it. That is the state
    // this machine was found in — the user had picked the Codex line and a proxy,
    // every `web_fetch` still failed on the built-in provider's resolve-and-pin
    // step, and the switcher kept reporting `applied` because nothing had ever
    // asked it to look again.
    const applyWebProviders = (): void => {
      void preferences.hydrate().then(() => {
        const current = preferences.status()
        const pluginFetch = proxyManager.resolveActiveProxyUrl() !== null
        return searchSwitcher.select(current.searchProvider, { pluginFetch, fetchProvider: fetchConfiguration.fetchProvider }).then(() => {
          const status = searchSwitcher.status()
          if (status.state === 'missing' || status.state === 'failed') return
          const reason = fetchConfiguration.fetchProvider !== 'auto' ? 'explicit configuration'
            : current.searchProvider === 'codex' ? 'Codex search selected'
            : pluginFetch ? 'active proxy detected' : 'no proxy or Codex search'
          const diagnostic = `${status.configuredFetchProvider ?? 'DSH default'} (mode=${fetchConfiguration.fetchProvider}; ${reason}; plugin limits=${fetchConfiguration.fetchMaxBodyChars} chars/${fetchConfiguration.fetchMaxResponseBytes} bytes)`
          if (diagnostic !== lastFetchDiagnostic) {
            lastFetchDiagnostic = diagnostic
            ctx.logger.info(`[dsh-multi-provider] Web fetch provider configured: ${diagnostic}`)
          }
        })
      }).catch(error => {
        ctx.logger.warn(`[dsh-multi-provider] Web provider selection could not be applied: ${error instanceof Error ? error.message : String(error)}`)
      })
    }


    // Each provider's own "is there a local sign-in to reuse?" answer is its
    // own reader's business: the ChatGPT line stats the Codex CLI credential on
    // its own /status, and the Claude line answers the same question on its own
    // route. Nothing aggregates them here, so no collaborator is threaded through
    // this wiring just to produce a row of stats about someone else's file.
    const disposeRoutes = registerRoutes(
      ctx, oauth, usage, preferences, proxyManager, searchSwitcher, codexAccountPool, fetchConfiguration,
      // The one mutable deployment choice this table owns; the object is the
      // writer, so the route cannot store a mode without invalidating the pools.
      { storage: poolStorageSettings, version: codexClientVersion })

    // The hub overview's one-request summary of every subscription line. Each
    // line's read closure stays beside the stores it reads; the aggregation
    // module itself learns nothing about how a line stores accounts. All reads
    // are local snapshots — no upstream call is ever triggered by the settings
    // page's opening screen.
    const routable = (accounts: readonly { authStatus?: string }[]): boolean =>
      accounts.some((account) => account.authStatus === undefined || account.authStatus === 'ok')
    // What the overview card's "N/M models" counts. Every line already holds its
    // catalog: Command Code, Kimi Code and Ollama persist the last
    // successful sync in their model settings, while Claude and MiniMax Code
    // keep it in memory. All of these are reads of what the line
    // already has — opening the settings page must not trigger a catalog fetch —
    // and a line that has never synced one reports null rather than a zero that
    // would read as "this line has no models".
    const hubSources: HubSummarySource[] = [
      {
        id: 'chatgpt',
        providerId: PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = preferences.status()
          const accounts = await codexAccountPool.listAccounts().catch(() => [])
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: current.visibleModelIds.length,
            totalModelCount: CODEX_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'command-code',
        providerId: COMMAND_CODE_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = commandCodePreferences.status()
          const accounts = await commandCodeAccountPool.listAccounts().catch(() => [])
          const total = catalogTotal((await commandCodeModelSettings.read()).catalogModels.length)
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'kimi-code',
        providerId: KIMI_CODE_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = kimiCodePreferences.status()
          const accounts = await kimiCodeAccountPool.listAccounts().catch(() => [])
          const total = catalogTotal((await kimiCodeModelSettings.read()).catalogModels.length)
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'minimax-code',
        providerId: MINIMAX_CODE_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = minimaxCodePreferences.status()
          const accounts = await minimaxCodeAccountPool.listAccounts().catch(() => [])
          const total = catalogTotal(minimaxCodeCatalogSize())
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'claude',
        providerId: CLAUDE_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = claudePreferences.status()
          const accounts = await claudeAccountPool.listAccounts().catch(() => [])
          const total = catalogTotal(getCachedClaudeCatalog().length)
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'claude-api', providerId: CLAUDE_API_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([claudeApiSettings.read(), claudeApiStore.read(), claudeApiCatalog.warm()])
          const snapshot = claudeApiCatalog.snapshot()
          const models = claudeApiModelOptions(snapshot.entries, current, snapshot.live)
          const total = catalogTotal(models.length)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: credentials === null ? null : models.filter(model => model.enabled).length,
            totalModelCount: credentials === null ? null : total,
          }
        },
      },
      {
        id: 'glm-coding-plan',
        providerId: GLM_CODING_PLAN_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = glmCodingPlanPreferences.status()
          const accounts = await glmCodingPlanAccountPool.listAccounts().catch(() => [])
          // This line ships its catalog with the build (the live listing only
          // refreshes the per-account context windows), so the packaged size is
          // the total there is.
          const total = catalogTotal(glmCodingPlanCatalogSize())
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'ollama',
        providerId: OLLAMA_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const accounts = await ollamaAccountPool.listAccounts().catch(() => [])
          const current = await ollamaModelSettings.read()
          const total = catalogTotal(current.catalogModels.length)
          // The selection is a tri-state: null is "no filter" (every synced
          // model), an array is explicit — and an empty one switches all off.
          const selected = current.enabledModelIds === null ? total : current.enabledModelIds.length
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null || selected === null ? null : Math.min(selected, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'step-code',
        providerId: STEP_CODE_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = stepCodePreferences.status()
          const accounts = await stepCodeAccountPool.listAccounts().catch(() => [])
          // This line ships no model catalog at all (the official one is empty too),
          // so the packaged size is 0 and catalogTotal reports "nothing synced yet"
          // rather than a fabricated count; the real list is discovered at runtime.
          const total = catalogTotal(stepCodeCatalogSize())
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      // Cline Pass: appended last, like every line added after the first one, so
      // no existing card position moves.
      clinePassLine.hubSource,
      // Qoder（订阅）：再往后追加一格，既有线路的卡片顺序保持不动。
      {
        id: 'qoder',
        providerId: QODER_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = qoderPreferences.status()
          const accounts = await qoderAccountPool.listAccounts().catch(() => [])
          // 目录与适配器同一个读口（运行时目录优先、随包兜底表垫底）。分子分母必须
          // 取自**同一份**目录：两区的随包表条目数不同（全球区 15、中国站 9），
          // 混用会让卡片显示一个根本不存在的总数。
          const region = accounts.find((account) => account.isPrimary)?.region
            ?? accounts[0]?.region
            ?? 'global'
          const catalog = cachedQoderModelCatalog(region)
          const total = catalogTotal(catalog.length)
          // 勾选是三态：null = 不过滤（可用模型数就是目录总数），数组 = 白名单。
          // 白名单里残留的 id 不算可用——它们在上游已经不存在了，把它们计进分子
          // 会让卡片显示「3/2 个模型可用」。
          //
          // 口径与适配器、状态面**同一处**（convergeQoderSelection）：兜底表阶段不按
          // 白名单筛。否则冷启动时这张卡会说「0 个可用」，而选择器里明明有模型。
          const selected = convergeQoderSelection(
            current.enabledModelIds,
            qoderCatalogIsLive(region),
            catalog,
          )
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null
              ? null
              : selected === null
                ? total
                : Math.min(selected.length, total),
            totalModelCount: total,
          }
        },
      },
      // OpenDesign（订阅，API Key）：再往后追加一格，既有线路的卡片顺序保持不动。
      openDesignLine.hubSource,
      {
        id: 'workbuddy',
        providerId: WORKBUDDY_PROVIDER_ID,
        canToggle: true,
        read: async () => {
          const current = workBuddyPreferences.status()
          const accounts = await workBuddyAccountPool.listAccounts().catch(() => [])
          const total = catalogTotal(getCachedWorkBuddyCatalog().length)
          return {
            enabled: current.enabled !== false,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? 0, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'qianwen-token-plan', providerId: QIANWEN_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([qianwenSettings.read(), qianwenStore.read()])
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: qianwenCatalogModelOptions(current).filter(model => model.enabled).length,
            totalModelCount: QIANWEN_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'relayone', providerId: RELAYONE_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, accounts] = await Promise.all([relayOneSettings.read(), relayOnePool.listAccounts().catch(() => []), relayOneCatalog.warm()])
          const models = relayOneModelOptions(relayOneCatalog.snapshot().entries, current).filter(model => model.kind === 'chat')
          const total = catalogTotal(models.length)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: accounts.length > 0,
            enabledModelCount: accounts.length === 0 ? null : models.filter(model => model.enabled).length,
            totalModelCount: accounts.length === 0 ? null : total,
          }
        },
      },
      {
        id: 'opencode-go', providerId: OPENCODE_GO_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, data] = await Promise.all([openCodeGoSettings.read(), openCodeGoPool.read()])
          const activeId = current.selectedAccountId ?? data.activeAccountId ?? data.accounts.find(account => account.isPrimary)?.id ?? data.accounts[0]?.id
          if (activeId !== undefined) await openCodeGoCatalog.restore(activeId)
          const accounts = openCodeGoPool.summariesOf(data)
          const models = openCodeGoModelOptions(openCodeGoCatalog.snapshot().entries, current)
          const enabledModels = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: accounts.length > 0,
            enabledModelCount: enabledModels.length,
            totalModelCount: catalogTotal(models.length),
            ...(enabledModels.length > 0 ? { modelIds: enabledModels.map(model => model.id) } : {}),
          }
        },
      },
      // ── The plan and relay lines added from upstream 1.3.x ──────────────
      {
        id: 'longcat', providerId: LONGCAT_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([longcatSettings.read(), longcatStore.read()])
          await longcatCatalog.restore().catch(() => undefined)
          const snapshot = longcatCatalog.snapshot()
          const models = longcatModelOptions(snapshot.entries, current, snapshot.source)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: catalogTotal(models.length),
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'qianfan-token-plan', providerId: QIANFAN_TOKEN_PLAN_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([qianfanSettings.read(), qianfanStore.read()])
          const models = qianfanCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: QIANFAN_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'xiaomi-mimo', providerId: XIAOMI_MIMO_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([xiaomiMimoSettings.read(), xiaomiMimoStore.read()])
          const models = xiaomiMimoCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: XIAOMI_MIMO_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'tencent-tokenhub', providerId: TENCENT_TOKENHUB_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([tokenHubSettings.read(), tokenHubStore.read()])
          const models = tokenHubCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: TOKENHUB_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'alibaba-token-plan', providerId: ALIBABA_TOKEN_PLAN_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([atpSettings.read(), atpStore.read()])
          const models = atpCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: ATP_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'volcengine-ark', providerId: VOLCENGINE_ARK_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([arkSettings.read(), arkStore.read()])
          const models = arkCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: ARK_MODEL_CATALOG.length,
          }
        },
      },
      {
        id: 'opencode-zen', providerId: OPENCODE_ZEN_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([zenSettings.read(), zenStore.read()])
          const models = openCodeZenModelOptions(zenCatalog.entriesNow(), current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            // A key is optional here: the free models are a usable state, not a
            // missing sign-in.
            authenticated: true,
            enabledModelCount: enabled.length,
            totalModelCount: catalogTotal(models.length),
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'copilot', providerId: COPILOT_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, data] = await Promise.all([copilotSettings.read(), copilotPool.read()])
          const accounts = copilotPool.summariesOf(data)
          const snapshot = copilotCatalog.snapshot()
          const models = convergeCopilotSelection(snapshot.models, current.enabledModelIds ?? null, snapshot.source)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: models.length,
            totalModelCount: catalogTotal(snapshot.models.length),
            ...(models.length > 0 ? { modelIds: models.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'grok', providerId: GROK_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, data] = await Promise.all([grokSettings.read(), grokPool.read()])
          const accounts = grokPool.summariesOf(data)
          const snapshot = grokCatalog.snapshot()
          const models = grokModelOptions(snapshot.entries, current, snapshot.source)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: enabled.length,
            totalModelCount: catalogTotal(models.length),
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'sub2api', providerId: SUB2API_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, data] = await Promise.all([sub2ApiSettings.read(), sub2ApiPool.read()])
          const accounts = sub2ApiPool.summariesOf(data)
          const snapshot = sub2ApiCatalog.snapshot()
          const models = sub2ApiModelOptions(snapshot.entries, current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: enabled.length,
            totalModelCount: catalogTotal(models.length),
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'chatgpt-api', providerId: CHATGPT_API_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, data] = await Promise.all([chatgptApiSettings.read(), chatgptApiPool.read()])
          const accounts = chatgptApiPool.summariesOf(data)
          const snapshot = chatgptApiCatalog.snapshot()
          const models = chatGptApiModelOptions(snapshot.entries, current, snapshot.live)
          const total = catalogTotal(models.length)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: routable(accounts),
            enabledModelCount: total === null ? null : Math.min(current.enabledModelIds?.length ?? total, total),
            totalModelCount: total,
          }
        },
      },
      {
        id: 'codearts', providerId: CODEARTS_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, accounts] = await Promise.all([
            codeartsSettings.read(),
            codeartsPool.listAccounts().catch(() => []),
          ])
          const enabledModels = codeartsCatalogModelOptions(codeartsCatalog.current(), current, codeartsCatalog.isLive()).filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: accounts.length > 0,
            enabledModelCount: enabledModels.length,
            totalModelCount: codeartsCatalog.current().length,
            ...(enabledModels.length > 0 ? { modelIds: enabledModels.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'vercel-token-pass', providerId: VERCEL_TOKEN_PASS_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, credentials] = await Promise.all([vercelTokenPassSettings.read(), vercelTokenPassStore.read()])
          const models = vercelTokenPassModelOptions(vercelTokenPassCatalog.snapshot().entries, current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: credentials === null ? 0 : 1,
            authenticated: credentials !== null,
            enabledModelCount: enabled.length,
            totalModelCount: VERCEL_TOKEN_PASS_MODEL_CATALOG.length,
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
      {
        id: 'composio', providerId: COMPOSIO_PROVIDER_ID, canToggle: true,
        read: async () => {
          const [current, accounts] = await Promise.all([composioSettings.read(), composioAccountPool.listAccounts().catch(() => [])])
          const models = composioCatalogModelOptions(current)
          const enabled = models.filter(model => model.enabled)
          return {
            enabled: current.enabled,
            accountCount: accounts.length,
            authenticated: accounts.length > 0,
            enabledModelCount: enabled.length,
            totalModelCount: COMPOSIO_MODEL_CATALOG.length,
            ...(enabled.length > 0 ? { modelIds: enabled.map(model => model.id) } : {}),
          }
        },
      },
    ]
    const disposeHubOverview = registerHubOverviewRoutes(ctx, hubSources)
    const disposeAdapter = ctx.llm.registerAdapter([PROVIDER_ID], adapter)

    // Rebind providers when web reloads without resetting the saved default provider selection.
    ctx.inject(['web'], ctx => {
      ctx.web.registerSearchProvider(createCodexSearchProvider(oauth, { fetchFn: proxyFetch }))
      ctx.web.registerFetchProvider(createCodexFetchProvider({
        fetchFn: proxyFetch,
        maxBodyChars: fetchConfiguration.fetchMaxBodyChars,
        maxResponseBytes: fetchConfiguration.fetchMaxResponseBytes,
      }))
      // Registering a provider is safe here; selecting one is not. A selection
      // rewrites the `web` entry's config, which restarts it and unloads every
      // entry that injects `web`. The profile composes as one loader update and
      // the host audits that composition the moment it settles, so a restart
      // started from this callback is read mid-unload and reported as
      // "N entries did not activate", naming `web` and its consumers at
      // `fiber state 5` (UNLOADING). Defer past that audit; readiness and every
      // later preference or proxy change still reconcile the selection.
      setTimeout(applyWebProviders, 0)
    })

    // Any preference can change the selection: the search picker chooses the search backend, and
    // the proxy settings decide whether this plugin's provider is the one that can reach the web.
    // The selection re-reads the hydrated store, so the changed document is what
    // it acts on whether or not the callback's own snapshot is threaded through.
    const disposePreferenceWatch = preferences.watch(() => applyWebProviders())

    // The launcher publishes readiness only after the full host tree has settled.
    // Reconcile then as well as on service injection; neither timers nor a user
    // preference toggle should be needed to repair a startup configuration race.
    const appReady = ctx.get('appReady') as { onReady(listener: () => void): () => void } | undefined
    const disposeReadyWatch = appReady?.onReady(() => applyWebProviders())

    // A proxy that only becomes known after startup — the tool that provides it wasn't running yet,
    // or the first detection failed — must re-select too, or the built-in provider keeps the tool
    // for the rest of the process and every fetch it cannot reach fails.
    const disposeProxyWatch = proxyManager.onSystemProxyDetected(() => {
      applyWebProviders()
    })

    // Every trigger above is an event this plugin does not own the timing of, and
    // a selection only holds for as long as the loader keeps the config it was
    // written into. Re-check on a timer, which is the one trigger that needs no
    // event at all: it repairs a write a later composition discarded, and it
    // costs a loader scan when nothing drifted.
    const disposeWebProviderReconciler = startWebProviderReconciler({ reconcile: () => applyWebProviders() })

    return () => {
      searchSwitcher.dispose()
      disposeReadyWatch?.()
      disposeProxyWatch()
      disposePreferenceWatch()
      disposeWebProviderReconciler()
      disposeAdapter()
      disposeRoutes()
      disposeHubOverview()
      disposeOllamaRoutes()
      ollamaClaim.dispose()
      disposeCommandCodeRoutes()
      commandCodeClaim.dispose()
      disposeKimiCodeRoutes()
      kimiSpeedAffinity.flush()
      kimiCodeClaim.dispose()
      disposeMinimaxCodeRoutes()
      minimaxCodeClaim.dispose()
      clearInterval(minimaxCodeCheckinTimer)
      disposeClaudeRoutes()
      claudeClaim.dispose()
      disposeGlmCodingPlanRoutes()
      glmCodingPlanClaim.dispose()
      oauth.dispose()
      codexWebSocket.dispose()
      stopCodexClientVersion()
      proxyManager.dispose()
      disposeStepCodeRoutes()
      stepCodeClaim.dispose()
      clinePassLine.dispose()
      disposeQoderRoutes()
      qoderClaim.dispose()
      openDesignLine.dispose()
      disposeWorkBuddyRoutes()
      workBuddyClaim.dispose()
      clearInterval(workBuddyCheckinTimer)
      disposeQianwenRoutes()
      qianwenClaim.dispose()
      disposeRelayOneRoutes()
      relayOneClaim.dispose()
      disposeOpenCodeGoRoutes()
      openCodeGoClaim.dispose()
      disposeClaudeApiRoutes()
      claudeApiClaim.dispose()
      stopClaudeApiVersion()
      disposeLongcatRoutes()
      longcatClaim.dispose()
      disposeCodeartsRoutes()
      codeartsLogin.dispose()
      codeartsClaim.dispose()
      disposeQianfanRoutes()
      qianfanClaim.dispose()
      disposeXiaomiMimoRoutes()
      xiaomiMimoClaim.dispose()
      disposeTokenHubRoutes()
      tokenHubClaim.dispose()
      disposeAtpRoutes()
      atpClaim.dispose()
      disposeArkRoutes()
      arkClaim.dispose()
      disposeZenRoutes()
      zenClaim.dispose()
      disposeVercelTokenPassRoutes()
      vercelTokenPassClaim.dispose()
      disposeComposioRoutes()
      composioClaim.dispose()
      disposeCopilotRoutes()
      copilotClaim.dispose()
      disposeGrokRoutes()
      grokClaim.dispose()
      disposeSub2ApiRoutes()
      sub2ApiClaim.dispose()
      disposeChatGptApiRoutes()
      chatgptApiClaim.dispose()
    }
  }, 'dsh-multi-provider: adapter, routes, and lifecycle')
}


export { ProxyManager, detectSystemProxy } from './host/proxy-manager.ts'
export { OAuthService } from './host/oauth-service.ts'
export {
  CodexAccountPool,
  codexPoolPath,
  parseCodexPoolData,
  type CodexPoolAccount,
  type CodexTokenRefresher,
} from './host/codex-account-pool.ts'
export { AccountPoolCore, normalizeRotationStrategy } from './host/common/account-pool.ts'
export { dshHomeDir } from './host/common/home.ts'
export { CodexChatGptAdapter } from './host/adapter.ts'
export { createCodexSearchProvider } from './host/codex-search.ts'
export { createCodexFetchProvider } from './host/codex-fetch.ts'
export { SearchProviderSwitcher, type SearchProviderSwitcherStatus } from './host/search-provider-switcher.ts'
export { ResponsesClient, parseResponsesStream } from './host/responses-client.ts'
export { CodexClientVersionResolver } from './host/codex-client-version.ts'
export { UsageService, mapCodexUsage, parseCodexUsage } from './host/usage-service.ts'
export { createPlatformTokenStore } from './host/platform-token-store.ts'
export { MacKeychainTokenStore } from './host/token-store-macos.ts'
export { LinuxFileTokenStore } from './host/token-store-linux.ts'
export { WindowsDpapiTokenStore } from './host/token-store-windows.ts'
export type { TokenStore, StoredOAuthCredentials } from './host/token-store.ts'

export {
  CommandCodeAccountPool,
  commandCodePoolPath,
  commandCodeAccountKey,
  parseCommandCodePoolData,
  type CommandCodePoolAccount,
  type CommandCodeAccountSummaryDto,
} from './host/command-code/account-pool.ts'
export { CommandCodeAdapter } from './host/command-code/adapter.ts'
export {
  FileCredentialStore as CommandCodeCredentialStore,
  FileModelSettingsStore as CommandCodeModelSettingsStore,
  credentialPath as commandCodeCredentialPath,
  modelSettingsPath as commandCodeModelSettingsPath,
  registerCommandCodePreferenceStore,
} from './host/command-code/token-store.ts'
export {
  beginWebLogin as startCommandCodeLogin,
  getWebLoginStatus as getCommandCodeLoginStatus,
  saveApiKey as saveCommandCodeApiKey,
} from './host/command-code/oauth.ts'
export { getCommandCodeWebStatus, registerCommandCodeRoutes } from './host/command-code/routes.ts'
export {
  fetchAccountQuota as fetchCommandCodeQuota,
  clearCachedQuota as clearCommandCodeQuota,
  getCachedQuota as getCommandCodeQuota,
  loadProviderModels as loadCommandCodeModels,
} from './host/command-code/client.ts'
export { KimiCodeAdapter, classifyKimiFailure, KIMI_CODE_RETRY_POLICY_CONFIG } from './host/kimi-code/adapter.ts'
export {
  FileCredentialStore as KimiCodeCredentialStore,
  FileModelSettingsStore as KimiCodeModelSettingsStore,
  credentialPath as kimiCodeCredentialPath,
  modelSettingsPath as kimiCodeModelSettingsPath,
  registerKimiCodePreferenceStore,
  resolveRegion as resolveKimiCodeRegion,
} from './host/kimi-code/token-store.ts'
export {
  beginWebLogin as beginKimiCodeLogin,
  ensureAccessToken as ensureKimiCodeAccessToken,
  getWebLoginStatus as getKimiCodeLoginStatus,
  refreshAccessToken as refreshKimiCodeToken,
  requestDeviceAuthorization as requestKimiCodeDeviceAuthorization,
} from './host/kimi-code/oauth.ts'
export {
  fetchAccountQuota as fetchKimiCodeQuota,
  fetchUserInfo as fetchKimiCodeUserInfo,
  loadProviderModels as loadKimiCodeModels,
  clearCachedQuota as clearKimiCodeQuota,
  getCachedQuota as getKimiCodeQuota,
} from './host/kimi-code/client.ts'
export { getKimiCodeWebStatus, registerKimiCodeRoutes } from './host/kimi-code/routes.ts'
export { MinimaxCodeCheckinService } from './host/minimax-code/checkin.ts'
export {
  ClaudeAdapter,
  codeForFailure as claudeCodeForFailure,
  toLlmError as claudeToLlmError,
} from './host/claude/adapter.ts'
export {
  ClaudeAccountPool,
  claudePoolPath,
  parseClaudePoolData,
  adoptedPoolAccountKey,
  isAdoptedPoolCredential,
  type ClaudePoolAccount,
  type ClaudeAccountSummaryDto,
} from './host/claude/account-pool.ts'
export {
  FileCredentialStore as ClaudeCredentialStore,
  FileModelSettingsStore as ClaudeModelSettingsStore,
  credentialPath as claudeCredentialPath,
  modelSettingsPath as claudeModelSettingsPath,
  parseClaudeCredentials,
  parseClaudeCredentialDocument,
  registerClaudePreferenceStore,
  type ClaudeCredentials,
  type ClaudeModelSettings,
  type ClaudePreferenceStore,
} from './host/claude/token-store.ts'
export {
  beginLogin as beginClaudeLogin,
  cancelLogin as cancelClaudeLogin,
  ensureAccessToken as ensureClaudeAccessToken,
  getLoginStatus as getClaudeLoginStatus,
  refreshAccessToken as refreshClaudeToken,
  resolveLoginInput as resolveClaudeLoginInput,
  submitLoginInput as submitClaudeLoginInput,
} from './host/claude/oauth.ts'
export {
  claudeCodeCredentialPaths,
  claudeCodeCredentialPresence,
  isAdoptedClaudeCredential,
  isAdoptedCredentialExpired,
  readClaudeCodeCredentials,
  ADOPTED_CREDENTIAL_EXPIRED_HINT as CLAUDE_ADOPTED_CREDENTIAL_EXPIRED_HINT,
} from './host/claude/adopt.ts'
export {
  clearCachedCatalog as clearClaudeCatalog,
  clearCachedQuota as clearClaudeQuota,
  classifyFailure as classifyClaudeFailure,
  fetchAccountQuota as fetchClaudeQuota,
  getCachedQuota as getClaudeQuota,
  loadCatalog as loadClaudeCatalog,
  parseUsagePayload as parseClaudeUsagePayload,
  probeConnection as probeClaudeConnection,
} from './host/claude/client.ts'
export {
  getClaudeWebStatus,
  registerClaudeRoutes,
  ROUTE_PREFIX as CLAUDE_ROUTE_PREFIX,
  buildClaudeModelOptions as buildClaudeModelOptions,
  resolveEnabledModelIds as resolveClaudeEnabledModelIds,
} from './host/claude/routes.ts'
export {
  CLAUDE_MODELS,
  CLAUDE_MODEL_IDS,
  DEFAULT_VISIBLE_MODEL_IDS as CLAUDE_DEFAULT_VISIBLE_MODELS,
  FALLBACK_MODELS as CLAUDE_FALLBACK_MODELS,
  claudeModelCanDisableThinking,
  claudeModelSupportsImage,
  claudeModelSupportsTemperature,
  claudeReasoningEfforts,
  claudeThinkingMode,
  defaultContextWindowFor as claudeDefaultContextWindow,
  maxOutputTokensFor as claudeMaxOutputTokens,
  resolveClaudeModel,
  type ClaudeModelEntry,
} from './host/claude/model-catalog.ts'
export {
  API_BASE as CLAUDE_API_BASE,
  MESSAGES_PATH as CLAUDE_MESSAGES_PATH,
  PROVIDER_ID as CLAUDE_PROVIDER_ID,
  PROVIDER_NAME as CLAUDE_PROVIDER_NAME,
  QUOTA_CACHE_TTL_MS as CLAUDE_QUOTA_CACHE_TTL_MS,
  claudeCliVersion,
  setClaudeCliVersion,
} from './host/claude/types.ts'
export {
  CLAUDE_REASONING_EFFORTS,
  isClaudeReasoningEffort,
  type ClaudeAccountQuota,
  type ClaudeConnectionDto,
  type ClaudeLoginFlowDto,
  type ClaudeModelOption,
  type ClaudeQuotaWindow,
  type ClaudeReasoningEffort,
  type ClaudeSettingsUpdateDto,
  type ClaudeWebStatus,
} from './shared/claude-contracts.ts'
export {
  KimiCodeAccountPool,
  kimiCodePoolPath,
  parseKimiCodePoolData,
  type KimiCodePoolAccount,
} from './host/kimi-code/account-pool.ts'
export {
  KIMI_CODE_MODELS,
  kimiCodeModelDef,
} from './host/kimi-code/model-catalog.ts'
// --- GLM（ZCode 账号）-------------------------------------------------------------
export {
  GlmCodingPlanAdapter,
  GLM_CODING_PLAN_RETRY_POLICY_CONFIG,
  GLM_POOL_COOLDOWN_MS,
  buildGlmRequestPlan,
  glmCooldownDecision,
  readGlmResetAt,
  type GlmRequestPlan,
} from './host/glm-coding-plan/adapter.ts'
export {
  GlmAdoptedCredentialRefreshError,
  GlmCodingPlanAccountPool,
  glmCodingPlanPoolIdentity,
  glmCodingPlanPoolPath,
  glmCodingPlanPoolQuota,
  glmCodingPlanPoolStatus,
  parseGlmCodingPlanPoolData,
  type GlmCodingPlanAccountSummary,
  type GlmCodingPlanPoolAccount,
  type GlmCodingPlanPoolStatus,
} from './host/glm-coding-plan/account-pool.ts'
export {
  GLM_CODING_PLAN_PREFERENCES_NAMESPACE,
  GlmCodingPlanCredentialStore,
  GlmCodingPlanModelSettingsStore,
  credentialPath as glmCodingPlanCredentialPath,
  credentialsFromAdopt,
  credentialsFromCliLogin,
  isAdoptedCredential as isAdoptedGlmCodingPlanCredential,
  mergeGlmCodingPlanSettings,
  modelSettingsPath as glmCodingPlanModelSettingsPath,
  parseGlmCodingPlanCredentials,
  registerGlmCodingPlanPreferenceStore,
  type GlmCodingPlanCredentialOrigin,
  type GlmCodingPlanCredentials,
  type GlmCodingPlanModelSettings,
  type GlmCodingPlanPreferenceStore,
  type GlmCodingPlanSettingsPatch,
} from './host/glm-coding-plan/token-store.ts'
export {
  getGlmCodingPlanStatus,
  glmCatalogSize,
  glmCodingPlanSettingsSource,
  glmSubPathOf,
  registerGlmCodingPlanRoutes,
  type GlmCodingPlanRouteOptions,
  type GlmCodingPlanSettingsSource,
} from './host/glm-coding-plan/routes.ts'
export {
  GLM_MODEL_CATALOG,
  GLM_MODEL_IDS,
  catalogModelOptions,
  catalogSize as glmCodingPlanCatalogCount,
  modelsForRegion as glmCodingPlanModelsForRegion,
  resolveGlmModel,
  type GlmModelEntry as GlmCodingPlanModelEntry,
} from './host/glm-coding-plan/model-catalog.ts'
export {
  PROVIDER_ID as GLM_CODING_PLAN_ROUTE_PROVIDER_ID,
  PROVIDER_NAME as GLM_CODING_PLAN_ROUTE_PROVIDER_NAME,
  QUOTA_WINDOW_MINUTES as GLM_CODING_PLAN_QUOTA_WINDOW_MINUTES,
  authorizeUrl as glmCodingPlanAuthorizeUrl,
  convergeGlmEffort,
  isGlmReasoningEffort,
  normalizeRegion as normalizeGlmCodingPlanRegion,
} from './host/glm-coding-plan/types.ts'
export {
  adoptZcodeSignIn as adoptGlmZcodeSignIn,
  isAdoptedZcodeCredential as isAdoptedGlmZcodeCredential,
  zcodeCredentialsPath,
} from './host/glm-coding-plan/adopt.ts'
export {
  fetchGlmQuota,
  getCachedQuota as getCachedGlmCodingPlanQuota,
  loadCatalog as loadGlmCodingPlanCatalog,
  verifyCodingPlanKey as verifyGlmCodingPlanKey,
} from './host/glm-coding-plan/client.ts'

// --- MiniMax Code -----------------------------------------------------------------
export { MinimaxCodeAdapter, classifyMinimaxFailure, MINIMAX_CODE_RETRY_POLICY_CONFIG } from './host/minimax-code/adapter.ts'
export {
  MinimaxCodeAccountPool,
  minimaxCodePoolPath,
  minimaxCodePoolIdentity,
  minimaxCodePoolStatus,
  parseMinimaxCodePoolData,
  createMinimaxCodeAccountsHandler,
  type MinimaxCodePoolAccount,
  type MinimaxCodeAccountSummaryDto,
} from './host/minimax-code/account-pool.ts'
export {
  MinimaxCodeCredentialStore,
  MinimaxCodeModelSettingsStore,
  authJsonPath as minimaxCodeAuthJsonPath,
  authStateJsonPath as minimaxCodeAuthStateJsonPath,
  credentialIsFresh as minimaxCodeCredentialIsFresh,
  minimaxHomeDir as minimaxCodeHomeDir,
  modelSettingsPath as minimaxCodeModelSettingsPath,
  parseMinimaxCodeCredentials,
  pluginCredentialPath as minimaxCodePluginCredentialPath,
  registerMinimaxCodePreferenceStore,
  type MinimaxCodeCredentialSource,
  type MinimaxCodeCredentials,
  type MinimaxCodeModelSettings,
  type MinimaxCodePreferenceStore,
} from './host/minimax-code/token-store.ts'
export {
  accountFromCredentials as minimaxCodeAccountFromCredentials,
  beginWebLogin as beginMinimaxCodeLogin,
  cancelWebLogin as cancelMinimaxCodeLogin,
  ensureAccessToken as ensureMinimaxCodeAccessToken,
  getWebLogin as getMinimaxCodeLogin,
  isRefreshTokenRejected as isMinimaxCodeRefreshTokenRejected,
  pollWebLogin as pollMinimaxCodeLogin,
  refreshAccessToken as refreshMinimaxCodeToken,
  requestDeviceAuthorization as requestMinimaxCodeDeviceAuthorization,
  resetWebLogins as resetMinimaxCodeLogins,
  revokeToken as revokeMinimaxCodeToken,
  createPkcePair as createMinimaxCodePkcePair,
  type DeviceAuthorization as MinimaxCodeDeviceAuthorization,
  type MinimaxToken,
} from './host/minimax-code/oauth.ts'
export {
  PROBE_MODEL as MINIMAX_CODE_PROBE_MODEL,
  catalogSize as minimaxCodeCatalogSize,
  createMessage as createMinimaxCodeMessage,
  describeCredentials as describeMinimaxCodeCredentials,
  listModelIds as listMinimaxCodeModelIds,
  modelRequestHeaders as minimaxCodeModelRequestHeaders,
  parseAnthropicUsage as parseMinimaxCodeUsage,
  testConnection as testMinimaxCodeConnection,
  summarizeFailureBody as summarizeMinimaxCodeFailureBody,
  clearCachedQuota as clearMinimaxCodeQuota,
  fetchTokenPlanQuota as fetchMinimaxCodeQuota,
  getCachedQuota as getMinimaxCodeQuota,
  parseTokenPlanQuota as parseMinimaxCodeQuota,
  quotaRequestHeaders as minimaxCodeQuotaRequestHeaders,
  resolveQuotaCounts as resolveMinimaxCodeQuotaCounts,
  type MinimaxProbeResult,
  type MinimaxUsage,
} from './host/minimax-code/client.ts'
export {
  MINIMAX_CODE_MODELS,
  buildMinimaxCodeModelOptions,
  contextWindowForModel,
  effortForModel as minimaxCodeEffortForModel,
  isThinkingDisabledEffort,
  minimaxCodeModelDef,
  minimaxCodeModelIds,
  minimaxCodeModelName,
  resolveMinimaxCodeEnabledModelIds,
  resolveMinimaxCodeModelId,
  type MinimaxCodeCatalogModel,
  type MinimaxCodeThinkingMode,
} from './host/minimax-code/model-catalog.ts'
export {
  assertRequestBodyFits as assertMinimaxCodeBodyFits,
  assertStreamComplete as assertMinimaxCodeStreamComplete,
  buildMinimaxRequest,
  clampOutputToContext as clampMinimaxCodeOutputToContext,
  closeMinimaxStream,
  createStreamState as createMinimaxCodeStreamState,
  DEFAULT_MAX_MESSAGE_BODY_BYTES as MINIMAX_CODE_MAX_MESSAGE_BODY_BYTES,
  maxMessageBodyBytes as minimaxCodeMaxMessageBodyBytes,
  maxOutputTokensFor as minimaxCodeMaxOutputTokens,
  processMinimaxStreamLine,
  outputConfigFor as minimaxCodeOutputConfig,
  type MinimaxStreamState,
} from './host/minimax-code/mapper.ts'
export {
  getMinimaxCodeWebStatus,
  registerMinimaxCodeRoutes,
  subPathOf as minimaxCodeSubPathOf,
} from './host/minimax-code/routes.ts'
export {
  AGENT_LLM_PREFIX as MINIMAX_CODE_AGENT_LLM_PREFIX,
  MESSAGES_PATH as MINIMAX_CODE_MESSAGES_PATH,
  REGION_HOSTS as MINIMAX_CODE_REGION_HOSTS,
  accountHost as minimaxCodeAccountHost,
  agentBaseUrl as minimaxCodeAgentBaseUrl,
  isMinimaxCodeReasoningEffort,
  quotaHostCandidates as minimaxCodeQuotaHostCandidates,
  tokenPlanRemainsUrl as minimaxCodeTokenPlanRemainsUrl,
  messagesUrl as minimaxCodeMessagesUrl,
  redactToken as redactMinimaxCodeToken,
} from './host/minimax-code/types.ts'
export {
  MINIMAX_CODE_PROVIDER_ID,
  MINIMAX_CODE_PROVIDER_NAME,
  MINIMAX_CODE_REASONING_EFFORTS,
  MINIMAX_CODE_ROUTE_PREFIX,
  type MinimaxCodeAccount,
  type MinimaxCodeCredentialStorage,
  type MinimaxCodeModelOption,
  type MinimaxCodeQuota,
  type MinimaxCodeReasoningEffort,
  type MinimaxCodeRegion,
  type MinimaxCodeThinkingModeDto,
  type MinimaxCodeWebLogin,
  type MinimaxCodeWebStatus,
} from './shared/minimax-code-contracts.ts'

// --- Step Code（Step Plan 订阅）---------------------------------------------------
export {
  StepCodeAdapter,
  STEP_CODE_POOL_COOLDOWN_MS,
  STEP_CODE_RETRY_POLICY_CONFIG,
  cachedStepCodeModelCatalog,
  readStepCodeCacheStats,
  rememberStepCodeCacheUsage,
  stepCodeCatalogSize,
  stepCodeModelCatalogFrom,
  type StepCodeAdapterOptions,
  type StepCodePickedCredential,
} from './host/step-code/adapter.ts'
export {
  StepCodeAccountPool,
  StepCodeCredentialRefreshError,
  stepCodePoolIdentity,
  stepCodePoolPath,
  stepCodePoolQuota,
  stepCodePoolStatus,
  stepCodePoolStatusSlice,
  type StepCodePoolAccount,
  type StepCodePoolStatus,
} from './host/step-code/account-pool.ts'
export {
  getStepCodeStatus,
  registerStepCodeRoutes,
  stepCodeSettingsSource,
  stepCodeSubPathOf,
  type StepCodePoolSlice,
  type StepCodeRouteOptions,
  type StepCodeSettingsSource,
  type StepCodeStatusSources,
} from './host/step-code/routes.ts'
export {
  StepCodeCredentialStore,
  StepCodeModelSettingsStore,
  StepCodeQuotaCredentialStore,
  credentialPath as stepCodeCredentialPath,
  modelSettingsPath as stepCodeModelSettingsPath,
  quotaCredentialPath as stepCodeQuotaCredentialPath,
  registerStepCodePreferenceStore,
  type StepCodeCredentials,
  type StepCodeModelSettings,
  type StepCodePreferenceStore,
  type StepCodeQuotaCredential,
  type StepCodeSettingsPatch,
} from './host/step-code/token-store.ts'
export {
  STEP_CODE_PROVIDER_ID,
  STEP_CODE_PROVIDER_NAME,
  STEP_CODE_ROUTE_PREFIX,
  STEP_CODE_PROFILES,
  type StepCodeAccountSummaryDto,
  type StepCodeAdoptResultDto,
  type StepCodeCacheStatsDto,
  type StepCodeConnectionDto,
  type StepCodeLoginFlowStatus,
  type StepCodeModelOption,
  type StepCodeProfile,
  type StepCodeQuotaSnapshotDto,
  type StepCodeReasoningEffort,
  type StepCodeStatusDto,
} from './shared/step-code-contracts.ts'
// --- Cline Pass（API Key 订阅线路）------------------------------------------------
export {
  ClinePassAdapter,
  type ClinePassAdapterOptions,
} from './host/cline-pass/adapter.ts'
export {
  ClinePassEngine,
  type ClinePassAccount,
  type ClinePassEngineOptions,
} from './host/cline-pass/engine.ts'
export {
  CLINE_PASS_API_KEY_ENV,
  ClinePassAccountPool,
  clinePassAccountKey,
  clinePassPoolPath,
  parseClinePassPoolData,
  type ClinePassPoolAccount,
} from './host/cline-pass/account-pool.ts'
export {
  CLINE_PASS_ROUTES,
  getClinePassWebStatus,
  registerClinePassRoutes,
  type ClinePassRouteOptions,
} from './host/cline-pass/routes.ts'
export {
  ClinePassModelSettingsStore,
  FileCredentialStore as ClinePassCredentialStore,
  credentialPath as clinePassCredentialPath,
  modelSettingsPath as clinePassModelSettingsPath,
  parseClinePassCredentials,
  parseClinePassModelSettings,
  type ClinePassCatalogModel,
  type ClinePassCredentials,
  type ClinePassModelSettings,
  type ClinePassPreferenceStore,
} from './host/cline-pass/token-store.ts'
export {
  createClinePassLine,
  clinePassKnownModelIds,
  clinePassVisibleModelIds,
  type ClinePassLine,
  type ClinePassLineOptions,
} from './host/cline-pass/line.ts'
export { createClinePassStore, type ClinePassStore } from './host/cline-pass/store.ts'
export {
  chatCompletion as clinePassChatCompletion,
  chatURL as clinePassChatURL,
  fetchGatewayCatalog as fetchClinePassGatewayCatalog,
  fetchOfficialModels as fetchClinePassOfficialModels,
  fetchUsageLimits as fetchClinePassUsageLimits,
  openChatStream as openClinePassChatStream,
  sendJSON as sendClinePassJSON,
  trimBase as trimClinePassBase,
  type ClinePassHttpResult,
  type ClinePassRawUsageLimit,
} from './host/cline-pass/client.ts'
export {
  buildClinePassBody,
  mapFinishReason,
  mapUsage,
  parseServerSentEvents,
  reasoningOf,
  serializeMessages,
  streamErrorCode,
  translate,
  type ClinePassWireBody,
  type ClinePassWireMessage,
} from './host/cline-pass/mapper.ts'
export {
  parseRouting,
  type RoutingFacts,
} from './host/cline-pass/protocol.ts'
export {
  DEFAULT_BASE_URL as CLINE_PASS_DEFAULT_BASE_URL,
  DEFAULT_MODELS as CLINE_PASS_DEFAULT_MODELS,
  MODEL_CATALOG as CLINE_PASS_MODEL_CATALOG,
  POOL_COOLDOWN_MS as CLINE_PASS_POOL_COOLDOWN_MS,
  REASONING_EFFORTS as CLINE_PASS_REASONING_EFFORTS,
  catalogEntry as clinePassCatalogEntry,
  type ClinePassConnection,
  type ClinePassModelInfo,
  type ClinePassModelMeta,
  type ClinePassReasoningEffort,
} from './host/cline-pass/types.ts'
export {
  CLINE_PASS_PROVIDER_ID as CLINE_PASS_ROUTE_PROVIDER_ID,
  CLINE_PASS_PROVIDER_NAME as CLINE_PASS_ROUTE_PROVIDER_NAME,
  CLINE_PASS_ROUTE_PREFIX,
  clinePassAccountQuota,
  clinePassWindowDurationMins,
  clinePassWindowLabel,
  type ClinePassAccountAction,
  type ClinePassAccountSummaryDto,
  type ClinePassAuthResult,
  type ClinePassHistoryRowDto,
  type ClinePassModelDto,
  type ClinePassPoolStatusDto,
  type ClinePassSettingsDto,
  type ClinePassSettingsUpdateDto,
  type ClinePassTestResultDto,
  type ClinePassUsageAccountDto,
  type ClinePassUsageDto,
  type ClinePassUsageWindowDto,
  type ClinePassWebStatus,
} from './shared/cline-pass-contracts.ts'

export {
  QoderAdapter,
  QODER_POOL_COOLDOWN_MS,
  QODER_RETRY_POLICY_CONFIG,
  cachedQoderModelCatalog,
  qoderCatalogSize,
  readQoderCacheStats,
  rememberQoderCacheUsage,
  type QoderAdapterOptions,
  type QoderPickedCredential,
} from './host/qoder/adapter.ts'
export {
  QoderAccountPool,
  qoderPoolIdentity,
  qoderPoolPath,
  qoderPoolQuota,
  qoderPoolStatus,
  qoderPoolStatusSlice,
  qoderRefreshFailureStatus,
  type QoderPoolAccount,
  type QoderPoolStatus,
} from './host/qoder/account-pool.ts'
export {
  getQoderStatus,
  qoderSettingsSource,
  qoderSubPathOf,
  registerQoderRoutes,
  warmQoderCatalogOnStartup,
  type QoderPoolSlice,
  type QoderRouteOptions,
  type QoderSettingsSource,
  type QoderStatusSources,
} from './host/qoder/routes.ts'
export {
  QoderCredentialStore,
  QoderModelSettingsStore,
  credentialPath as qoderCredentialPath,
  modelSettingsPath as qoderModelSettingsPath,
  parseQoderCredentials,
  qoderCredentialsExpireAt,
  qoderCredentialsNeedRefresh,
  registerQoderPreferenceStore,
  type QoderCredentials,
  type QoderModelSettings,
  type QoderPreferenceStore,
  type QoderSettingsPatch,
} from './host/qoder/token-store.ts'
export {
  QODER_PROVIDER_ID,
  QODER_PROVIDER_NAME,
  QODER_ROUTE_PREFIX,
  QODER_REGIONS,
  type QoderAccountSummaryDto,
  type QoderAdoptResultDto,
  type QoderCacheStatsDto,
  type QoderConnectionDto,
  type QoderLoginFlowStatus,
  type QoderModelOption,
  type QoderQuotaSnapshotDto,
  type QoderReasoningEffort,
  type QoderRegion,
  type QoderStatusDto,
} from './shared/qoder-contracts.ts'
export {
  OpenDesignAdapter,
  REASONING_EFFORT_IDS as OPENDESIGN_REASONING_EFFORT_IDS,
  type OpenDesignAdapterOptions,
} from './host/opendesign/adapter.ts'
export {
  OpenDesignAccountPool,
  OPENDESIGN_API_KEY_ENV,
  opendesignAccountKey,
  opendesignPoolPath,
  parseOpenDesignPoolData,
  type OpenDesignAccountPoolOptions,
  type OpenDesignPoolAccount,
  type OpenDesignPoolStatusDto,
} from './host/opendesign/account-pool.ts'
export {
  resolveModelInfo as resolveOpenDesignModelInfo,
  resolveOutputBudget as resolveOpenDesignOutputBudget,
} from './host/opendesign/catalog.ts'
export {
  chatURL as openDesignChatURL,
  fetchGatewayCatalog as fetchOpenDesignGatewayCatalog,
  firstMessage as openDesignFirstMessage,
  modelsURL as openDesignModelsURL,
  openChatStream as openOpenDesignChatStream,
  sendJSON as sendOpenDesignJSON,
  testApiKey as testOpenDesignApiKey,
  trimBase as trimOpenDesignBase,
  withTimeout as withOpenDesignTimeout,
  type OpenDesignHttpResult,
} from './host/opendesign/client.ts'
export {
  buildOpenDesignBody,
  isAuthenticationError as isOpenDesignAuthenticationError,
  mapFinishReason as mapOpenDesignFinishReason,
  mapUsage as mapOpenDesignUsage,
  NO_ANSWER_PHRASE as OPENDESIGN_NO_ANSWER_PHRASE,
  parseServerSentEvents as parseOpenDesignServerSentEvents,
  reasoningOf as openDesignReasoningOf,
  serializeMessages as serializeOpenDesignMessages,
  streamErrorCode as openDesignStreamErrorCode,
  translate as translateOpenDesignStream,
  type OpenDesignWireBody,
  type OpenDesignWireMessage,
} from './host/opendesign/mapper.ts'
export {
  getOpenDesignWebStatus,
  OPENDESIGN_ROUTES,
  registerOpenDesignRoutes,
  type OpenDesignRouteOptions,
} from './host/opendesign/routes.ts'
export {
  bearerFor as openDesignBearerFor,
  credentialPath as openDesignCredentialPath,
  credentialsIdentity as openDesignCredentialsIdentity,
  defaultOpenDesignModelSettings,
  FileCredentialStore as OpenDesignCredentialStore,
  modelSettingsPath as openDesignModelSettingsPath,
  OpenDesignModelSettingsStore,
  parseOpenDesignCredentials,
  parseOpenDesignModelSettings,
  type OpenDesignApiKeyCredentials,
  type OpenDesignCatalogModel,
  type OpenDesignCredentials,
  type OpenDesignModelSettings,
  type OpenDesignPreferenceStore,
} from './host/opendesign/token-store.ts'
export {
  createOpenDesignLine,
  openDesignKnownModelIds,
  openDesignVisibleModelIds,
  type OpenDesignLine,
  type OpenDesignLineOptions,
} from './host/opendesign/line.ts'
export {
  catalogEntry as openDesignCatalogEntry,
  DEFAULT_BASE_URL as OPENDESIGN_DEFAULT_BASE_URL,
  DEFAULT_CONTEXT_WINDOW as OPENDESIGN_DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_CONCURRENT_REQUESTS as OPENDESIGN_DEFAULT_MAX_CONCURRENT_REQUESTS,
  DEFAULT_MAX_TOKENS as OPENDESIGN_DEFAULT_MAX_TOKENS,
  DEFAULT_MODELS as OPENDESIGN_DEFAULT_MODELS,
  DEFAULT_STREAM_IDLE_TIMEOUT_MS as OPENDESIGN_DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  MODEL_CATALOG as OPENDESIGN_MODEL_CATALOG,
  MODEL_PRICES_URL as OPENDESIGN_MODEL_PRICES_URL,
  POOL_COOLDOWN_MS as OPENDESIGN_POOL_COOLDOWN_MS,
  PROVIDER_ID as OPENDESIGN_HOST_PROVIDER_ID,
  PROVIDER_NAME as OPENDESIGN_HOST_PROVIDER_NAME,
  type OpenDesignDiscoveredModel,
  type OpenDesignModelInfo,
  type OpenDesignModelMeta,
} from './host/opendesign/types.ts'
export {
  OPENDESIGN_CONSOLE_URL,
  OPENDESIGN_PROVIDER_ID,
  OPENDESIGN_PROVIDER_NAME,
  OPENDESIGN_ROUTE_PREFIX,
  type OpenDesignAccountAction,
  type OpenDesignAccountSummaryDto,
  type OpenDesignAuthResult,
  type OpenDesignModelDto,
  type OpenDesignModelPricingDto,
  type OpenDesignPoolStatusDto as OpenDesignPoolStatusDtoContract,
  type OpenDesignSettingsDto,
  type OpenDesignSettingsUpdateDto,
  type OpenDesignWebStatus,
} from './shared/opendesign-contracts.ts'
export { WorkBuddyAdapter, classifyFailure as classifyWorkBuddyFailure } from './host/workbuddy/adapter.ts'
export {
  FileCredentialStore as WorkBuddyCredentialStore,
  FileModelSettingsStore as WorkBuddyModelSettingsStore,
  modelSettingsPath as workBuddyModelSettingsPath,
  parseCredentialFile as parseWorkBuddyCredential,
  registerWorkBuddyPreferenceStore,
  scanCredentials as scanWorkBuddyCredentials,
} from './host/workbuddy/token-store.ts'
export {
  fetchAccountQuota as fetchWorkBuddyQuota,
  clearCachedQuota as clearWorkBuddyQuota,
  getCachedQuota as getWorkBuddyQuota,
  clearCachedCatalog as clearWorkBuddyCatalog,
  loadConfigCatalog as loadWorkBuddyModels,
  parseConfigModels as parseWorkBuddyConfigModels,
  refreshCredentials as refreshWorkBuddyCredentials,
  parseBilling as parseWorkBuddyBilling,
} from './host/workbuddy/client.ts'
export { getWorkBuddyWebStatus, registerWorkBuddyRoutes } from './host/workbuddy/routes.ts'
export { WorkBuddyCheckinService } from './host/workbuddy/checkin.ts'
export {
  FALLBACK_MODELS as WORKBUDDY_MODELS,
  WORKBUDDY_MODEL_IDS,
  resolveWorkBuddyModel,
  modelsForRegion as workBuddyModelsForRegion,
} from './host/workbuddy/model-catalog.ts'
export { QianwenTokenPlanAdapter, readQianwenCacheHint } from './host/qianwen-token-plan/adapter.ts'
export { registerQianwenTokenPlanRoutes, getQianwenTokenPlanWebStatus } from './host/qianwen-token-plan/routes.ts'
export { QianwenCredentialStore, QianwenSettingsStore } from './host/qianwen-token-plan/token-store.ts'
export { QIANWEN_MODEL_CATALOG } from './host/qianwen-token-plan/model-catalog.ts'
export * from './shared/qianwen-token-plan-contracts.ts'
export { RelayOneAdapter } from './host/relayone/adapter.ts'
export { registerRelayOneRoutes, getRelayOneWebStatus, warmRelayOneCatalogOnStartup } from './host/relayone/routes.ts'
export { RelayOneCredentialStore, RelayOneSettingsStore } from './host/relayone/token-store.ts'
export { RelayOneCatalogManager } from './host/relayone/catalog-manager.ts'
export { RelayOneQuotaReader } from './host/relayone/quota.ts'
export * from './shared/relayone-contracts.ts'
export { OpenCodeGoAdapter } from './host/opencode-go/adapter.ts'
export { OpenCodeGoAccountPool, parseOpenCodeGoPoolData } from './host/opencode-go/account-pool.ts'
export { OpenCodeGoCatalogManager } from './host/opencode-go/model-catalog.ts'
export { OpenCodeGoSettingsStore } from './host/opencode-go/token-store.ts'
export { registerOpenCodeGoRoutes, getOpenCodeGoWebStatus } from './host/opencode-go/routes.ts'
export * from './shared/opencode-go-contracts.ts'
export { ClaudeApiAdapter } from './host/claude-api/adapter.ts'
export { registerClaudeApiRoutes, getClaudeApiWebStatus, warmClaudeApiCatalogOnStartup } from './host/claude-api/routes.ts'
export { ClaudeApiCredentialStore, ClaudeApiSettingsStore } from './host/claude-api/token-store.ts'
export { ClaudeApiAccountPool, claudeApiPoolFor, claudeApiPoolPath } from './host/claude-api/account-pool.ts'
export { LongcatAdapter } from './host/longcat/adapter.ts'
export { registerLongcatRoutes } from './host/longcat/routes.ts'
export { LongcatCredentialStore, LongcatSettingsStore } from './host/longcat/token-store.ts'
export { LONGCAT_MODEL_CATALOG, LongcatCatalogManager, longcatModelOptions } from './host/longcat/model-catalog.ts'
export * from './shared/longcat-contracts.ts'
export { CodeartsAdapter } from './host/codearts/adapter.ts'
export { CodeartsAccountPool } from './host/codearts/account-pool.ts'
export { CodeartsCatalogManager, CODEARTS_FALLBACK_MODELS } from './host/codearts/catalog.ts'
export { CodeartsLoginManager } from './host/codearts/login.ts'
export { registerCodeartsRoutes, getCodeartsWebStatus } from './host/codearts/routes.ts'
export { CodeartsCredentialStore, CodeartsSettingsStore } from './host/codearts/token-store.ts'
export * from './shared/codearts-contracts.ts'
export { QianfanTokenPlanAdapter } from './host/qianfan-token-plan/adapter.ts'
export { registerQianfanTokenPlanRoutes } from './host/qianfan-token-plan/routes.ts'
export { QianfanCredentialStore, QianfanSettingsStore } from './host/qianfan-token-plan/token-store.ts'
export { QIANFAN_MODEL_CATALOG } from './host/qianfan-token-plan/model-catalog.ts'
export * from './shared/qianfan-token-plan-contracts.ts'
export { XiaomiMimoTokenPlanAdapter } from './host/xiaomi-mimo/adapter.ts'
export { registerXiaomiMimoTokenPlanRoutes } from './host/xiaomi-mimo/routes.ts'
export { XiaomiMimoCredentialStore, XiaomiMimoSettingsStore } from './host/xiaomi-mimo/token-store.ts'
export { XIAOMI_MIMO_MODEL_CATALOG } from './host/xiaomi-mimo/model-catalog.ts'
export * from './shared/xiaomi-mimo-contracts.ts'
export { TencentTokenHubAdapter } from './host/tencent-tokenhub/adapter.ts'
export { registerTencentTokenHubRoutes } from './host/tencent-tokenhub/routes.ts'
export { TokenHubCredentialStore, TokenHubSettingsStore } from './host/tencent-tokenhub/token-store.ts'
export { TOKENHUB_MODEL_CATALOG } from './host/tencent-tokenhub/model-catalog.ts'
export * from './shared/tencent-tokenhub-contracts.ts'
export { AlibabaTokenPlanAdapter } from './host/alibaba-token-plan/adapter.ts'
export { registerAlibabaTokenPlanRoutes } from './host/alibaba-token-plan/routes.ts'
export { AtpCredentialStore, AtpSettingsStore } from './host/alibaba-token-plan/token-store.ts'
export { ATP_MODEL_CATALOG } from './host/alibaba-token-plan/model-catalog.ts'
export * from './shared/alibaba-token-plan-contracts.ts'
export { VolcengineArkAdapter } from './host/volcengine-ark/adapter.ts'
export { registerVolcengineArkRoutes } from './host/volcengine-ark/routes.ts'
export { ArkCredentialStore, ArkSettingsStore } from './host/volcengine-ark/token-store.ts'
export { ARK_MODEL_CATALOG } from './host/volcengine-ark/model-catalog.ts'
export * from './shared/volcengine-ark-contracts.ts'
export { OpenCodeZenAdapter } from './host/opencode-zen/adapter.ts'
export { registerOpenCodeZenRoutes } from './host/opencode-zen/routes.ts'
export { OpenCodeZenCredentialStore, OpenCodeZenSettingsStore } from './host/opencode-zen/token-store.ts'
export { OpenCodeZenCatalogManager, OPENCODE_ZEN_MODEL_CATALOG, openCodeZenModelOptions } from './host/opencode-zen/model-catalog.ts'
export * from './shared/opencode-zen-contracts.ts'
export { VercelTokenPassAdapter } from './host/vercel-token-pass/adapter.ts'
export { VercelTokenPassCredentialStore, VercelTokenPassSettingsStore } from './host/vercel-token-pass/token-store.ts'
export { VercelTokenPassCatalogManager } from './host/vercel-token-pass/model-catalog.ts'
export { registerVercelTokenPassRoutes, getVercelTokenPassWebStatus } from './host/vercel-token-pass/routes.ts'
export * from './shared/vercel-token-pass-contracts.ts'
export { ComposioAdapter } from './host/composio/adapter.ts'
export { ComposioConversationStore } from './host/composio/conversation-store.ts'
export { ComposioCredentialStore, ComposioSettingsStore } from './host/composio/token-store.ts'
export { COMPOSIO_MODEL_CATALOG, catalogModelOptions as composioCatalogModelOptions } from './host/composio/model-catalog.ts'
export { registerComposioRoutes, getComposioWebStatus } from './host/composio/routes.ts'
export * from './shared/composio-contracts.ts'
export { CopilotAdapter } from './host/copilot/adapter.ts'
export { CopilotAccountPool } from './host/copilot/account-pool.ts'
export { CopilotCatalogManager } from './host/copilot/catalog-manager.ts'
export { registerCopilotRoutes } from './host/copilot/routes.ts'
export { CopilotSessionTokenCache } from './host/copilot/session-token.ts'
export { CopilotSettingsStore } from './host/copilot/token-store.ts'
export * from './shared/copilot-contracts.ts'
export { GrokAdapter } from './host/grok/adapter.ts'
export { GrokCatalogManager } from './host/grok/model-catalog.ts'
export { GrokLoginManager } from './host/grok/oauth.ts'
export { GrokAccountPool } from './host/grok/pool.ts'
export { registerGrokRoutes } from './host/grok/routes.ts'
export { GrokCredentialStore, GrokSettingsStore } from './host/grok/token-store.ts'
export * from './shared/grok-contracts.ts'
export { Sub2ApiAdapter } from './host/sub2api/adapter.ts'
export { Sub2ApiAccountPool } from './host/sub2api/account-pool.ts'
export { Sub2ApiCatalogManager } from './host/sub2api/model-catalog.ts'
export { registerSub2ApiRoutes, warmSub2ApiCatalogOnStartup } from './host/sub2api/routes.ts'
export { Sub2ApiSettingsStore } from './host/sub2api/token-store.ts'
export * from './shared/sub2api-contracts.ts'
export { ChatGptApiAdapter } from './host/chatgpt-api/adapter.ts'
export { ChatGptApiAccountPool } from './host/chatgpt-api/account-pool.ts'
export { ChatGptApiCatalogManager } from './host/chatgpt-api/catalog-manager.ts'
export { ChatGptApiCacheStats } from './host/chatgpt-api/cache-stats.ts'
export { registerChatGptApiRoutes, warmChatGptApiCatalogOnStartup } from './host/chatgpt-api/routes.ts'
export { ChatGptApiSettingsStore } from './host/chatgpt-api/token-store.ts'
export * from './shared/chatgpt-api-contracts.ts'
export { ClaudeApiCatalogManager } from './host/claude-api/catalog-manager.ts'
export { ClaudeApiClientVersionResolver } from './host/claude-api/client-version.ts'
export { ClaudeApiCompactionStore } from './host/claude-api/compaction-store.ts'
export * from './shared/claude-api-contracts.ts'
