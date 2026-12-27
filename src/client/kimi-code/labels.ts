/** Labels and reasoning levels shared by the Kimi model list and settings. */
import type { ModelChecklistItem } from '../common/ModelChecklist.tsx'
import type {
  KimiCodeModelOption,
  KimiCodeReasoningEffort,
  KimiCodeWire,
} from '../../shared/kimi-code-contracts.ts'
import { KIMI_CODE_MODEL_DESCRIPTIONS_EN, KIMI_CODE_REASONING_EFFORTS, type KimiCodeDescriptionKey } from '../../shared/kimi-code-contracts.ts'
import { formatEffortName } from '../../shared/effort-display-name.ts'
import type { KimiCodeDict } from './locales.ts'

/**
 * Name of the request/response dialect a model is served over.
 *
 * @param wire - dialect the adapter reports for this model.
 * @param t - dictionary of the card rendering it.
 */
export function wireLabel(wire: KimiCodeWire, t: KimiCodeDict): string {
  return wire === 'anthropic' ? t.wireAnthropic : t.wireOpenai
}

// Only localize the built-in text. A refreshed catalog can supply newer information.
const descriptionKeys: ReadonlyMap<string, KimiCodeDescriptionKey> = new Map(Object.entries(KIMI_CODE_MODEL_DESCRIPTIONS_EN).map(
  ([key, text]) => [text, key as KimiCodeDescriptionKey] as const,
))

/** Keep comparable facts in the model row and longer explanations in its info control. */
export function kimiChecklistItem(model: KimiCodeModelOption, t: KimiCodeDict): ModelChecklistItem {
  const ladder = effortLadder(model)
  const thinkingOnly = model.thinkingType === 'only'
  const quotaLabel = model.quotaHint === 'estimated' ? t.quotaEstimated : t.quotaCost
  const quotaHint = model.quotaMultiplier === null
    ? model.quotaHint === 'flash-allowance' ? t.flashAllowance : `${t.quotaCost} ${t.quotaUnknown}`
    : `${quotaLabel} ${model.quotaMultiplier}x`
  const hint = [
    ...(model.retiringSoon ? [t.retiringSoon] : []),
    wireLabel(model.wire, t),
    t.capImageOnly,
    thinkingOnly && t.capThinkingOnly,
    model.supportsDynamicTools ? t.capDynamicTools : !model.supportsToolUse && t.capNoTools,
    quotaHint,
    model.minimumPlan && t.capPlan.replace('{plan}', model.minimumPlan),
  ].filter(Boolean).join(' · ')
  const descriptionKey = model.descriptionKey ?? (model.description ? descriptionKeys.get(model.description) : undefined)
  const details = [
    descriptionKey ? t[descriptionKey] : model.description,
    ladder.length > 0 && t.capEfforts.replace('{list}', ladder.map((effort) => effortLabel(effort, t)).join(' / ')),
    model.defaultReasoningEffort && t.capDefaultEffort.replace('{level}', effortLabel(model.defaultReasoningEffort, t)),
    model.maxInputTokens !== undefined && t.capInputCap.replace('{tokens}', String(model.maxInputTokens)),
    thinkingOnly && t.capThinkingOnlyFootnote.replace(/^\*\s*/, ''),
  ].filter(Boolean).join('\n')
  return { id: model.id, name: model.name, enabled: model.enabled, hint, details }
}

/** Human label for one thinking level. */
export function effortLabel(effort: string, t: KimiCodeDict): string {
  switch (effort) {
    case 'low': return t.effortLow
    case 'high': return t.effortHigh
    case 'max': return t.effortMax
    case 'none': return t.effortNone
    default: return formatEffortName(effort)
  }
}

/**
 * Thinking levels one model publishes, in the order the card renders them.
 *
 * The ladder is read, never assumed: a model that declares no levels gets an
 * empty list, and the picker then offers none of them rather than the generic
 * four. `none` is dropped for a thinking-only model — the host already strips
 * it, and filtering again is what keeps an older host, or a live catalog that
 * says nothing about thinking, from putting "thinking off" back on a menu whose
 * request the service answers with HTTP 400.
 *
 * @param model - one entry from the model directory.
 */
export function effortLadder(model: KimiCodeModelOption): KimiCodeReasoningEffort[] {
  const declared = model.reasoningEfforts ?? []
  // Levels outside this set are never sent by the adapter, so offering one here
  // would promise a level the request builder refuses to put on the wire.
  const known = KIMI_CODE_REASONING_EFFORTS.filter((effort) => declared.includes(effort))
  return model.thinkingType === 'only' ? known.filter((effort) => effort !== 'none') : known
}

/**
 * Whether one model may be asked to stop reasoning.
 *
 * Read from the model's own declaration rather than assumed: `only` is the one
 * value that makes the question a hard no — the service answers a
 * disabled-thinking request with HTTP 400 and names the model — while `no`
 * describes a model that never reasons, so there is no switch to offer either.
 * `both`, and a registry that says nothing about the id, keep the switch,
 * because that is what this line offered before the flag existed and the
 * service, not the card, is the authority on refusing a level.
 *
 * @param model - one entry from the model directory.
 */
export function canDisableThinking(model: KimiCodeModelOption): boolean {
  return model.thinkingType !== 'only' && model.thinkingType !== 'no'
}

/**
 * Thinking levels a conversation can actually be set to.
 *
 * The setting is one level for the whole line, so the three thinking levels are
 * the union of what the CHECKED models declare: a level no checked model
 * declares would be stored and then rejected on the first turn. "Thinking off"
 * is not one of those declared levels on most rows — it is a switch, not a
 * ladder rung — so it is decided by {@link canDisableThinking} instead, and it
 * disappears exactly when every checked model refuses to be switched off.
 *
 * With nothing checked there is no model to narrow it down and the full ladder
 * is offered.
 *
 * @param models - every model in the directory, checked or not.
 */
export function effortOptions(models: readonly KimiCodeModelOption[]): KimiCodeReasoningEffort[] {
  const enabled = models.filter((model) => model.enabled)
  if (enabled.length === 0) return [...KIMI_CODE_REASONING_EFFORTS]
  const declared = new Set(enabled.flatMap((model) => effortLadder(model)))
  const switchable = enabled.some((model) => canDisableThinking(model))
  return KIMI_CODE_REASONING_EFFORTS.filter((effort) =>
    effort === 'none' ? switchable : declared.has(effort))
}

/** Models that reason at every level, and so have no "thinking off". */
export function thinkingOnlyModels(models: readonly KimiCodeModelOption[]): KimiCodeModelOption[] {
  return models.filter((model) => model.thinkingType === 'only')
}
