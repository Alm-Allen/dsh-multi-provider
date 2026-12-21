/**
 * The hub's provider registry: one descriptor per subscription line.
 *
 * This is the single place the overview learns what a line is called, what
 * its card looks like, how its enable switch talks to the host, and which
 * section the detail page mounts. Adding a line to the hub means adding one
 * entry here — the overview, the navigation and the card rendering all read
 * this table.
 */
import type { ReactElement } from 'react'
import { ROUTE_PREFIX } from '../../compat.ts'
import type { LineProxyProviderId } from '../../shared/contracts.ts'
import { MINIMAX_CODE_ROUTE_PREFIX } from '../../shared/minimax-code-contracts.ts'
import {
  GLM_CODING_PLAN_PROVIDER_NAME,
  GLM_CODING_PLAN_ROUTE_PREFIX,
} from '../../shared/glm-coding-plan-contracts.ts'
import {
  STEP_CODE_PROVIDER_NAME,
  STEP_CODE_ROUTE_PREFIX,
} from '../../shared/step-code-contracts.ts'
import { CodexSubscriptionSection } from '../CodexSubscriptionSection.tsx'
import { CommandCodeSection } from '../command-code/CommandCodeSection.tsx'
import { KimiCodeSection } from '../kimi-code/KimiCodeSection.tsx'
import { MinimaxCodeSection } from '../minimax-code/MinimaxCodeSection.tsx'
import { GlmCodingPlanSection } from '../glm-coding-plan/GlmCodingPlanSection.tsx'
import { ClaudeSection } from '../claude/ClaudeSection.tsx'
import { OllamaSection } from '../ollama/OllamaSection.tsx'
import { StepCodeSection } from '../step-code/StepCodeSection.tsx'
import { ClinePassSection } from '../cline-pass/ClinePassSection.tsx'
import { CLINE_PASS_PROVIDER_NAME, CLINE_PASS_ROUTE_PREFIX } from '../../shared/cline-pass-contracts.ts'
import { QoderSection } from '../qoder/QoderSection.tsx'
import { QODER_PROVIDER_NAME, QODER_ROUTE_PREFIX } from '../../shared/qoder-contracts.ts'
import { CodeartsSection } from '../codearts/CodeartsSection.tsx'
import { CODEARTS_PROVIDER_NAME, CODEARTS_ROUTE_PREFIX } from '../../shared/codearts-contracts.ts'
import { VercelTokenPassSection } from '../vercel-token-pass/VercelTokenPassSection.tsx'
import { VERCEL_TOKEN_PASS_PROVIDER_NAME, VERCEL_TOKEN_PASS_ROUTE_PREFIX } from '../../shared/vercel-token-pass-contracts.ts'
import { ComposioSection } from '../composio/ComposioSection.tsx'
import { COMPOSIO_PROVIDER_NAME, COMPOSIO_ROUTE_PREFIX } from '../../shared/composio-contracts.ts'
import { OpenDesignSection } from '../opendesign/OpenDesignSection.tsx'
import { OPENDESIGN_PROVIDER_NAME, OPENDESIGN_ROUTE_PREFIX } from '../../shared/opendesign-contracts.ts'
import { WorkBuddySection } from '../workbuddy/WorkBuddySection.tsx'
import { QianwenTokenPlanSection } from '../qianwen-token-plan/QianwenTokenPlanSection.tsx'
import { QIANWEN_TOKEN_PLAN_PROVIDER_NAME, QIANWEN_TOKEN_PLAN_ROUTE_PREFIX } from '../../shared/qianwen-token-plan-contracts.ts'
import { RelayOneSection } from '../relayone/RelayOneSection.tsx'
import { RELAYONE_PROVIDER_NAME, RELAYONE_ROUTE_PREFIX } from '../../shared/relayone-contracts.ts'
import { ClaudeApiSection } from '../claude-api/ClaudeApiSection.tsx'
import { CLAUDE_API_PROVIDER_NAME, CLAUDE_API_ROUTE_PREFIX } from '../../shared/claude-api-contracts.ts'
import { OpenCodeGoSection } from '../opencode-go/OpenCodeGoSection.tsx'
import { OPENCODE_GO_PROVIDER_NAME, OPENCODE_GO_ROUTE_PREFIX } from '../../shared/opencode-go-contracts.ts'
import { LongcatSection } from '../longcat/LongcatSection.tsx'
import { LONGCAT_PROVIDER_NAME, LONGCAT_ROUTE_PREFIX } from '../../shared/longcat-contracts.ts'
import { QianfanTokenPlanSection } from '../qianfan-token-plan/QianfanSection.tsx'
import { QIANFAN_TOKEN_PLAN_PROVIDER_NAME, QIANFAN_TOKEN_PLAN_ROUTE_PREFIX } from '../../shared/qianfan-token-plan-contracts.ts'
import { XiaomiMimoTokenPlanSection } from '../xiaomi-mimo/MimoSection.tsx'
import { XIAOMI_MIMO_PROVIDER_NAME, XIAOMI_MIMO_ROUTE_PREFIX } from '../../shared/xiaomi-mimo-contracts.ts'
import { TencentTokenHubSection } from '../tencent-tokenhub/TokenHubSection.tsx'
import { TENCENT_TOKENHUB_PROVIDER_NAME, TENCENT_TOKENHUB_ROUTE_PREFIX } from '../../shared/tencent-tokenhub-contracts.ts'
import { AlibabaTokenPlanSection } from '../alibaba-token-plan/AtpSection.tsx'
import { ALIBABA_TOKEN_PLAN_PROVIDER_NAME, ALIBABA_TOKEN_PLAN_ROUTE_PREFIX } from '../../shared/alibaba-token-plan-contracts.ts'
import { VolcengineArkSection } from '../volcengine-ark/ArkSection.tsx'
import { VOLCENGINE_ARK_PROVIDER_NAME, VOLCENGINE_ARK_ROUTE_PREFIX } from '../../shared/volcengine-ark-contracts.ts'
import { OpenCodeZenSection } from '../opencode-zen/OpenCodeZenSection.tsx'
import { OPENCODE_ZEN_PROVIDER_NAME, OPENCODE_ZEN_ROUTE_PREFIX } from '../../shared/opencode-zen-contracts.ts'
import { CopilotSection } from '../copilot/CopilotSection.tsx'
import { COPILOT_PROVIDER_NAME, COPILOT_ROUTE_PREFIX } from '../../shared/copilot-contracts.ts'
import { Sub2ApiSection } from '../sub2api/Sub2ApiSection.tsx'
import { SUB2API_PROVIDER_NAME, SUB2API_ROUTE_PREFIX } from '../../shared/sub2api-contracts.ts'
import { ChatGptApiSection } from '../chatgpt-api/ChatGptApiSection.tsx'
import { CHATGPT_API_PROVIDER_NAME, CHATGPT_API_ROUTE_PREFIX } from '../../shared/chatgpt-api-contracts.ts'
import { GrokSection } from '../grok/GrokSection.tsx'
import { GROK_PROVIDER_NAME, GROK_ROUTE_PREFIX } from '../../shared/grok-contracts.ts'
import type { HubProviderId } from './brand-icons.tsx'

/** What the detail page hands to a mounted section. */
export interface HubDetailRenderProps {
  t: (key: any) => string
  onModelChange?: () => void
}

export interface HubProviderDescriptor {
  id: HubProviderId
  /**
   * Neutral literal name, used when the active language pack has no entry for
   * this card. The rendering path asks the dictionary first (see
   * {@link hubCardName}); this is the fallback, not the usual output.
   */
  name: string
  /**
   * Commit an enable/disable to the line's own settings endpoint.
   *
   * The overview deliberately reuses each line's existing mutation route
   * rather than adding a second mutator to the aggregated overview route —
   * the aggregated route stays read-only, and every line keeps exactly one
   * place that writes its `enabled` flag. Null when the line has no switch.
   */
  setEnabled: ((enabled: boolean) => Promise<void>) | null
  /** Per-line proxy preference key; null when an external CLI owns networking. */
  proxyLine: LineProxyProviderId | null
  renderDetail(props: HubDetailRenderProps): ReactElement
}

/** One POST to a line's settings endpoint, answered with that line's refreshed status. */
async function postLineSettings(prefix: string, body: Record<string, unknown>): Promise<void> {
  const response = await fetch(`${prefix}/settings`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const envelope = await response.json() as { ok: boolean; error?: { message?: string } | string }
  if (!response.ok || !envelope.ok) {
    const error = envelope.error
    throw new Error(typeof error === 'object' && error !== null ? error.message ?? 'Request failed' : String(error ?? 'Request failed'))
  }
}

async function setChatGptEnabled(enabled: boolean): Promise<void> {
  const response = await fetch(`${ROUTE_PREFIX}/preferences/update`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  })
  const envelope = await response.json() as { ok: boolean; error?: { message?: string } }
  if (!response.ok || !envelope.ok) throw new Error(envelope.error?.message ?? 'Request failed')
}

/** Card order on the overview; also the former tab order. */
/**
 * Card name for one provider in the language in force.
 *
 * The dictionary owns the name so a language pack can translate it; the
 * descriptor's literal is what a build without that key renders, and comparing
 * the lookup against the key itself is how a miss is recognised (the locale
 * service answers with the key when nothing declares it).
 *
 * @param descriptor - Provider whose card is being rendered.
 * @param t - Bound translator of the hub's namespace.
 * @returns Localized card name.
 */
export function hubCardName(descriptor: HubProviderDescriptor, t: (key: string) => string): string {
  const key = `cardName.${descriptor.id}`
  const text = t(key)
  return text === key ? descriptor.name : text
}

export const HUB_PROVIDERS: readonly HubProviderDescriptor[] = [
  {
    id: 'chatgpt',
    proxyLine: 'codex-chatgpt',
    name: 'ChatGPT',
    setEnabled: setChatGptEnabled,
    renderDetail: ({ t }) => <CodexSubscriptionSection t={t} />,
  },
  {
    id: 'command-code',
    proxyLine: 'command-code',
    name: 'Command Code',
    setEnabled: (enabled) => postLineSettings('/command-code/api', { enabled }),
    renderDetail: ({ onModelChange }) => <CommandCodeSection onModelChange={onModelChange} />,
  },
  {
    id: 'kimi-code',
    proxyLine: 'kimi-code',
    name: 'Kimi Code',
    setEnabled: (enabled) => postLineSettings('/kimi-code/api', { enabled }),
    renderDetail: ({ onModelChange }) => <KimiCodeSection onModelChange={onModelChange} />,
  },
  {
    id: 'minimax-code',
    proxyLine: 'minimax-code',
    name: 'MiniMax Code',
    setEnabled: (enabled) => postLineSettings(MINIMAX_CODE_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <MinimaxCodeSection onModelChange={onModelChange} />,
  },
  {
    // GLM（ZCode 账号）：位置与 host 侧注册顺序一致（minimax-code 之后、claude 之前）。
    id: 'glm-coding-plan',
    proxyLine: 'glm-coding-plan',
    name: GLM_CODING_PLAN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(GLM_CODING_PLAN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <GlmCodingPlanSection onModelChange={onModelChange} />,
  },
  {
    id: 'claude',
    proxyLine: 'claude-subscription',
    name: 'Claude',
    setEnabled: (enabled) => postLineSettings('/claude/api', { enabled }),
    renderDetail: ({ onModelChange }) => <ClaudeSection onModelChange={onModelChange} />,
  },
  {
    // Claude API (single API key): the one entry placed mid-list on purpose, directly
    // after `claude`, because the two cards share a vendor and a mark (a user decision).
    // No other entry moved; every other line is still appended at the end.
    id: 'claude-api',
    proxyLine: 'claude-api',
    name: CLAUDE_API_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(CLAUDE_API_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <ClaudeApiSection onModelChange={onModelChange} />,
  },
  {
    id: 'ollama',
    proxyLine: 'ollama',
    name: 'Ollama',
    setEnabled: (enabled) => postLineSettings('/ollama/api', { enabled }),
    renderDetail: ({ onModelChange }) => <OllamaSection onModelChange={onModelChange} />,
  },
  {
    // Step Code（Step Plan 订阅）：追加在最后，与 host 侧注册顺序一致（ollama 之后）。
    // 既有条目一个字符都没有移动——给已上线的线路重排卡片位置没有收益，只有风险。
    id: 'step-code',
    proxyLine: 'step-code',
    name: STEP_CODE_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(STEP_CODE_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <StepCodeSection onModelChange={onModelChange} />,
  },
  {
    // Cline Pass（API Key 订阅）：再往后追加一格，既有线路的卡片顺序保持不动。
    id: 'cline-pass',
    proxyLine: 'cline-pass',
    name: CLINE_PASS_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(CLINE_PASS_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <ClinePassSection onModelChange={onModelChange} />,
  },
  {
    // Qoder（订阅）：追加在最后，与 host 侧注册顺序一致（cline-pass 之后）。
    // 既有条目一个字符都没有移动——给已上线的线路重排卡片位置没有收益，只有风险。
    id: 'qoder',
    proxyLine: 'qoder',
    name: QODER_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(QODER_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <QoderSection onModelChange={onModelChange} />,
  },
  {
    // OpenDesign（订阅，API Key）：再往后追加一格，既有线路的卡片顺序保持不动。
    id: 'opendesign',
    proxyLine: 'opendesign',
    name: OPENDESIGN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(OPENDESIGN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <OpenDesignSection onModelChange={onModelChange} />,
  },
  {
    // WorkBuddy：追加在既有卡片之后，不回填历史中间位置。
    id: 'workbuddy',
    proxyLine: 'workbuddy-subscription',
    name: 'WorkBuddy',
    setEnabled: (enabled) => postLineSettings('/workbuddy/api', { enabled }),
    renderDetail: ({ onModelChange }) => <WorkBuddySection onModelChange={onModelChange} />,
  },
  {
    id: 'qianwen-token-plan', proxyLine: 'qianwen-token-plan', name: QIANWEN_TOKEN_PLAN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(QIANWEN_TOKEN_PLAN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <QianwenTokenPlanSection onModelChange={onModelChange} />,
  },
  {
    id: 'relayone', proxyLine: 'relayone', name: RELAYONE_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(RELAYONE_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <RelayOneSection onModelChange={onModelChange} />,
  },
  {
    // OpenCode Go（订阅）：同样追加在末尾。既有多账号线路的顺序一个都没有挪动。
    id: 'opencode-go', proxyLine: 'opencode-go', name: OPENCODE_GO_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(OPENCODE_GO_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <OpenCodeGoSection onModelChange={onModelChange} />,
  },
  // The plan lines added from upstream 1.3.x: appended in order, so no existing
  // card position moves.
  {
    id: 'longcat', proxyLine: 'longcat', name: LONGCAT_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(LONGCAT_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <LongcatSection onModelChange={onModelChange} />,
  },
  {
    id: 'qianfan-token-plan', proxyLine: 'qianfan-token-plan', name: QIANFAN_TOKEN_PLAN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(QIANFAN_TOKEN_PLAN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <QianfanTokenPlanSection onModelChange={onModelChange} />,
  },
  {
    id: 'xiaomi-mimo', proxyLine: 'xiaomi-mimo', name: XIAOMI_MIMO_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(XIAOMI_MIMO_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <XiaomiMimoTokenPlanSection onModelChange={onModelChange} />,
  },
  {
    id: 'tencent-tokenhub', proxyLine: 'tencent-tokenhub', name: TENCENT_TOKENHUB_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(TENCENT_TOKENHUB_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <TencentTokenHubSection onModelChange={onModelChange} />,
  },
  {
    id: 'alibaba-token-plan', proxyLine: 'alibaba-token-plan', name: ALIBABA_TOKEN_PLAN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(ALIBABA_TOKEN_PLAN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <AlibabaTokenPlanSection onModelChange={onModelChange} />,
  },
  {
    id: 'volcengine-ark', proxyLine: 'volcengine-ark', name: VOLCENGINE_ARK_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(VOLCENGINE_ARK_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <VolcengineArkSection onModelChange={onModelChange} />,
  },
  {
    // The one line that works without a credential: its free models need no key.
    id: 'opencode-zen', proxyLine: 'opencode-zen', name: OPENCODE_ZEN_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(OPENCODE_ZEN_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <OpenCodeZenSection onModelChange={onModelChange} />,
  },
  {
    id: 'copilot', proxyLine: 'copilot', name: COPILOT_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(COPILOT_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <CopilotSection onModelChange={onModelChange} />,
  },
  {
    id: 'sub2api', proxyLine: 'sub2api', name: SUB2API_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(SUB2API_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <Sub2ApiSection onModelChange={onModelChange} />,
  },
  {
    id: 'chatgpt-api', proxyLine: 'chatgpt-api', name: CHATGPT_API_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(CHATGPT_API_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <ChatGptApiSection onModelChange={onModelChange} />,
  },
  {
    id: 'grok', proxyLine: 'grok', name: GROK_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(GROK_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <GrokSection onModelChange={onModelChange} />,
  },
  {
    id: 'codearts', proxyLine: 'codearts', name: CODEARTS_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(CODEARTS_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <CodeartsSection onModelChange={onModelChange} />,
  },
  {
    id: 'vercel-token-pass', proxyLine: 'vercel-token-pass', name: VERCEL_TOKEN_PASS_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(VERCEL_TOKEN_PASS_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <VercelTokenPassSection onModelChange={onModelChange} />,
  },
  {
    id: 'composio', proxyLine: 'composio', name: COMPOSIO_PROVIDER_NAME,
    setEnabled: (enabled) => postLineSettings(COMPOSIO_ROUTE_PREFIX, { enabled }),
    renderDetail: ({ onModelChange }) => <ComposioSection onModelChange={onModelChange} />,
  },
]

export function hubProviderDescriptor(id: string): HubProviderDescriptor | undefined {
  return HUB_PROVIDERS.find((provider) => provider.id === id)
}
