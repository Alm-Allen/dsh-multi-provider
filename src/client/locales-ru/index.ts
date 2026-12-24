/**
 * Russian language pack for this plugin's own settings surface.
 *
 * `@deepseek-ai/dsh-client-locale` has one registration form for a whole
 * namespace-bilingual dictionary (`register(ns, { zh, en })`, both shipped
 * locales required) and a single-locale form for everything a language pack
 * contributes. Russian goes through the second path: the language definition
 * first, then one dictionary per namespace.
 *
 * The declared fallback is `en`, so a key this pack misses reads as English
 * rather than as a raw key name. DSH 0.2.2 ships its own Russian UI locale;
 * this pack remains responsible only for the plugin-owned namespaces below.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { NS_MODEL_CHECKLIST } from '../common/model-checklist-labels.ts'
import { NS_CLAUDE } from '../claude/locales.ts'
import { NS_CLINE_PASS } from '../cline-pass/locales.ts'
import { NS_COMMAND_CODE } from '../command-code/locales.ts'
import { NS_GLM_CODING_PLAN } from '../glm-coding-plan/locales.ts'
import { NS_KIMI_CODE } from '../kimi-code/locales.ts'
import { NS_MINIMAX_CODE } from '../minimax-code/locales.ts'
import { NS_OLLAMA } from '../ollama/locales.ts'
import { NS_OPENDESIGN } from '../opendesign/locales.ts'
import { NS_QODER } from '../qoder/locales.ts'
import { NS_STEP_CODE } from '../step-code/locales.ts'
import { NS_WORKBUDDY } from '../workbuddy/locales.ts'
import { NS_QIANWEN } from '../qianwen-token-plan/locales.ts'
import { NS_RELAYONE } from '../relayone/locales.ts'
import { NS_CLAUDE_API } from '../claude-api/locales.ts'
import { NS_OPENCODE_GO } from '../opencode-go/locales.ts'
import { NS_LONGCAT } from '../longcat/locales.ts'
import { NS_QIANFAN } from '../qianfan-token-plan/locales.ts'
import { NS_XIAOMI_MIMO } from '../xiaomi-mimo/locales.ts'
import { NS_TOKENHUB } from '../tencent-tokenhub/locales.ts'
import { NS_ATP } from '../alibaba-token-plan/locales.ts'
import { NS_ARK } from '../volcengine-ark/locales.ts'
import { NS_OPENCODE_ZEN } from '../opencode-zen/locales.ts'
import { NS_COPILOT } from '../copilot/locales.ts'
import { NS_SUB2API } from '../sub2api/locales.ts'
import { NS_CHATGPT_API } from '../chatgpt-api/locales.ts'
import { NS_GROK } from '../grok/locales.ts'
import { NS_CODEARTS } from '../codearts/locales.ts'
import { NS_VERCEL_TOKEN_PASS } from '../vercel-token-pass/locales.ts'
import { NS_COMPOSIO } from '../composio/locales.ts'
import { NS_REMOTE_COMPACTION } from '../common/remote-compaction-locales.ts'
import { NS } from '../locales.ts'
import { dictionary as modelChecklist } from './model-checklist.ts'
import { dictionary as claude } from './claude.ts'
import { dictionary as clinePass } from './cline-pass.ts'
import { dictionary as commandCode } from './command-code.ts'
import { dictionary as glmCodingPlan } from './glm-coding-plan.ts'
import { dictionary as hub } from './hub.ts'
import { dictionary as kimiCode } from './kimi-code.ts'
import { dictionary as minimaxCode } from './minimax-code.ts'
import { dictionary as ollama } from './ollama.ts'
import { dictionary as openDesign } from './opendesign.ts'
import { dictionary as qoder } from './qoder.ts'
import { dictionary as stepCode } from './step-code.ts'
import { dictionary as workbuddy } from './workbuddy.ts'
import { dictionary as qianwen } from './qianwen-token-plan.ts'
import { dictionary as relayOne } from './relayone.ts'
import { dictionary as claudeApi } from './claude-api.ts'
import { dictionary as openCodeGo } from './opencode-go.ts'
import { dictionary as longcat } from './longcat.ts'
import { dictionary as qianfan } from './qianfan-token-plan.ts'
import { dictionary as xiaomiMimo } from './xiaomi-mimo.ts'
import { dictionary as tokenHub } from './tencent-tokenhub.ts'
import { dictionary as atp } from './alibaba-token-plan.ts'
import { dictionary as ark } from './volcengine-ark.ts'
import { dictionary as zen } from './opencode-zen.ts'
import { dictionary as copilot } from './copilot.ts'
import { dictionary as sub2Api } from './sub2api.ts'
import { dictionary as chatGptApi } from './chatgpt-api.ts'
import { dictionary as grok } from './grok.ts'
import { dictionary as codearts } from './codearts.ts'
import { dictionary as vercelTokenPass } from './vercel-token-pass.ts'
import { dictionary as composio } from './composio.ts'
import { dictionary as remoteCompaction } from './remote-compaction.ts'

/** Language id of this pack: the value stored as `locale.preference`. */
export const RU_LOCALE = 'ru'

/**
 * Register the Russian language and every dictionary it covers.
 *
 * The runtime lives in `locale`, which the client plugin already injects, so
 * this cannot be mounted without it.
 *
 * @param ctx - client plugin context owning the locale service.
 */
export function installRussianLocale(ctx: ClientContext): void {
  // `addLanguage` arrived with the language-pack half of the locale contract. A
  // harness generation without it cannot offer the language at all, so the
  // dictionaries would be unreachable — skip the pack instead of failing the
  // whole client plugin on a service that simply lacks the seam.
  if (typeof ctx.locale?.addLanguage !== 'function') return

  ctx.effect(
    () => {
      try {
        return ctx.locale.addLanguage({ id: RU_LOCALE, label: 'Русский', fallback: 'en' })
      } catch {
        // DSH 0.2.2 or another language pack may already have registered Russian;
        // keep going so our provider dictionaries still attach.
        return () => {}
      }
    },
    'dsh-multi-provider: ru language',
  )

  // Namespace to dictionary. Order follows the hub card order so a gap in one
  // line is easy to spot next to its neighbours.
  const dictionaries: Array<readonly [string, Record<string, string>]> = [
    [NS, hub],
    // The shared model checklist is not a line: its split-view wording belongs to
    // every provider tab at once, so it registers with the hub.
    [NS_MODEL_CHECKLIST, modelChecklist],
    [NS_CLAUDE, claude],
    [NS_COMMAND_CODE, commandCode],
    [NS_KIMI_CODE, kimiCode],
    [NS_MINIMAX_CODE, minimaxCode],
    [NS_GLM_CODING_PLAN, glmCodingPlan],
    [NS_OLLAMA, ollama],
    [NS_STEP_CODE, stepCode],
    [NS_CLINE_PASS, clinePass],
    [NS_QODER, qoder],
    [NS_OPENDESIGN, openDesign],
    // Appended, never inserted: a new line joins the end of the list so the
    // registration order of the lines that were already shipped never moves.
    [NS_WORKBUDDY, workbuddy],
    [NS_QIANWEN, qianwen],
    [NS_RELAYONE, relayOne],
    [NS_CLAUDE_API, claudeApi],
    [NS_OPENCODE_GO, openCodeGo],
    [NS_LONGCAT, longcat],
    [NS_QIANFAN, qianfan],
    [NS_XIAOMI_MIMO, xiaomiMimo],
    [NS_TOKENHUB, tokenHub],
    [NS_ATP, atp],
    [NS_ARK, ark],
    [NS_OPENCODE_ZEN, zen],
    [NS_COPILOT, copilot],
    [NS_SUB2API, sub2Api],
    [NS_CHATGPT_API, chatGptApi],
    [NS_GROK, grok],
    [NS_CODEARTS, codearts],
    [NS_VERCEL_TOKEN_PASS, vercelTokenPass],
    [NS_COMPOSIO, composio],
    [NS_REMOTE_COMPACTION, remoteCompaction],
  ]

  for (const [ns, dictionary] of dictionaries) {
    ctx.effect(
      () => {
        try {
          return ctx.locale.register(ns, RU_LOCALE, dictionary)
        } catch {
          // In case another pack already contributed this namespace's Russian text.
          return () => {}
        }
      },
      `dsh-multi-provider: ru dictionary ${ns}`,
    )
  }
}
