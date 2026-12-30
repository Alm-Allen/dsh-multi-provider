/**
 * Per-model capabilities for the Claude subscription line.
 *
 * TRANSCRIPTION NOTICE — read this before trusting any row below.
 *
 * This table is a transcription of a snapshot catalog that ships inside a
 * locally installed reference implementation
 * (`@earendil-works/pi-ai`, `dist/providers/data/anthropic.json`, key
 * `anthropic-messages`). It is therefore **not proof that the server accepts
 * these models**, not proof of the context window or output cap it grants this
 * account, and not proof that any of them is entitled on the signed-in plan. It
 * is a starting point that is at least *read* rather than guessed, and nothing
 * more.
 *
 * The authority is the server's own `GET /v1/models`, read through this
 * account's credential. Where that listing speaks, it wins over every row here.
 *
 * 目录以随包快照为基准。快照外保留两个 Sonnet 4.5 标识，已有配置仍能使用原能力。
 * 快照覆盖的行按字段核对，少量协议差异在目录测试里单独声明
 *
 * Nothing in this file is inferred from a model's name. Image support and the
 * thinking form are per-model facts that the family name does not decide:
 * `claude-sonnet-4-5` and `claude-sonnet-4-6` share a family and disagree on
 * the thinking form, and `claude-opus-4-6` accepts a temperature its immediate
 * successor `claude-opus-4-7` refuses.
 *
 * ---------------------------------------------------------------------------
 * The mapping rules, each derived from the reference's own code
 * ---------------------------------------------------------------------------
 *
 * **thinkingMode** — FOUR cases, and the order of the guards is the whole point.
 * Source: `dist/api/anthropic-messages.js` lines 842-874, evaluated in this
 * order:
 *
 * 1. `compat.supportsMidConvoEffort === true` (lines 842-849) -> `'mid-convo'`.
 *    This branch is checked FIRST and it is unconditional: it applies even when
 *    the caller asked for thinking off. It sends `{ type: 'adaptive', display,
 *    block_binding: { prefix_mismatch_behavior: 'drop_block' } }` AND
 *    `output_config = { effort: 'high' }`. The reference's own comment states
 *    why the block_binding is not optional: "Managed effort models always use
 *    adaptive thinking so prefix mismatches can be dropped instead of surfacing
 *    as persistent 400 responses."
 * 2. else `compat.forceAdaptiveThinking === true` (line 855) -> `'adaptive'`,
 *    sending `{ type: 'adaptive', display }` (+ `output_config.effort` when the
 *    caller named an effort). The budget form is rejected by these models.
 * 3. else `reasoning === true` (line 863) -> `'budget'`, sending
 *    `{ type: 'enabled', budget_tokens: ..., display }` — the branch the
 *    reference comments "Budget-based thinking for older models".
 * 4. else -> `'none'`, no thinking field at all.
 *
 * Both guards are strict `=== true` comparisons, so an absent flag means the
 * weaker behaviour. Collapsing cases 1 and 2 into one value loses a real wire
 * requirement: `block_binding` and `output_config` would not be sent, and the
 * reference documents that omission as producing persistent 400s.
 *
 * **supportsTemperature** — `compat.supportsTemperature ?? true`, i.e. absent
 * means supported.
 * Source: `dist/api/anthropic-messages.js` line 126
 * (`supportsTemperature: model.compat?.supportsTemperature ?? true`), consumed at
 * line 831 where a temperature is only attached when the flag is true. Three
 * entries declare `false`; the other eleven are silent and therefore true.
 *
 * **reasoningEfforts** — the ladder a model exposes, derived in two steps, both
 * from the reference's own code rather than from the raw map.
 *
 * 1. Which levels a model *has*: `dist/models.js` lines 550-562
 *    (`getSupportedThinkingLevels`). A model with `reasoning !== true` has no
 *    ladder at all. Otherwise the fixed order
 *    `['off','minimal','low','medium','high','xhigh','max']` is filtered, and the
 *    two conditions are the ones that matter:
 *    - a level mapped to `null` is REMOVED (`mapped === null -> false`), which is
 *      how `off: null` states "this model cannot be told to stop thinking";
 *    - `xhigh` and `max` exist only when the map literally names them
 *      (`mapped !== undefined`) — silence means the level is not offered.
 *    Every other level defaults to available. The map is an *exclusion* list for
 *    the middle rungs and an *inclusion* list for the top two, which is why a
 *    model with no map at all still has `minimal` through `high`.
 *
 * 2. What each level is called on the wire: `dist/api/anthropic-messages.js`
 *    lines 638-653 (`mapThinkingLevelToEffort`). A string in the map is sent
 *    verbatim; `minimal` and `low` both collapse to `low`, `medium` to
 *    `medium`, `high` to `high`, and anything else to `high`.
 *
 * The ladder stored below is the de-duplicated wire vocabulary in that order, and
 * its distinct values are exactly the levels worth exposing: offering two rungs
 * that both send `high` would advertise a distinction the model cannot make.
 * `off` is NOT in the ladder — it is carried separately as
 * {@link ClaudeModelEntry.canDisableThinking}, because "stop thinking" is the
 * absence of a thinking block rather than an effort level, and `off: null`
 * forbids it outright (line 871 only sends `{ type: 'disabled' }` when
 * `thinkingLevelMap.off !== null`).
 *
 * The de-duplication is the one deliberate departure from the raw reference map,
 * and it is applied uniformly to every row: no entry is special-cased.
 *
 * ---------------------------------------------------------------------------
 * RULE 4 — the budget form's clamp, carried here for the mapper chunk
 * ---------------------------------------------------------------------------
 *
 * This table decides WHICH form a model takes; it does not send anything. The
 * arithmetic below is recorded here because the budget branch is the one that
 * can silently produce a wrong request, and the chunk that builds the body must
 * reproduce it rather than re-derive it.
 *
 * `adjustMaxTokensForThinking` and `clampMaxTokensToContext` are called at
 * `dist/api/anthropic-messages.js` lines 676-685 and are **not defined** in that
 * file — they are imported from `./simple-options.js` (line 14). Their exact
 * arithmetic, transcribed from `dist/api/simple-options.js`:
 *
 * ```text
 * CONTEXT_SAFETY_TOKENS = 4096                                    // line 2
 * MIN_MAX_TOKENS        = 1                                       // line 3
 * MIN_ANSWER_TOKENS     = 1024                                    // line 37
 * DEFAULT_THINKING_BUDGETS = { minimal: 1024, low: 2048,
 *                              medium: 8192, high: 16384 }         // lines 38-43
 *
 * clampReasoning(effort)                                          // lines 44-46
 *   = (effort === 'xhigh' || effort === 'max') ? 'high' : effort
 *
 * thinkingBudgetForLevel(level, customBudgets)                    // lines 47-51
 *   = { ...DEFAULT_THINKING_BUDGETS, ...customBudgets }[clampReasoning(level)]
 *
 * clampThinkingBudgetToAnswerRoom(budget, ceiling)                // lines 52-55
 *   = Math.min(budget, Math.max(0, ceiling - MIN_ANSWER_TOKENS))
 *
 * adjustMaxTokensForThinking(baseMaxTokens, modelMaxTokens,
 *                            reasoningLevel, customBudgets)       // lines 56-65
 *   let thinkingBudget = thinkingBudgetForLevel(reasoningLevel, customBudgets)
 *   const maxTokens = baseMaxTokens === undefined
 *     ? modelMaxTokens
 *     : Math.min(baseMaxTokens + thinkingBudget, modelMaxTokens)
 *   if (maxTokens <= thinkingBudget)
 *     thinkingBudget = clampThinkingBudgetToAnswerRoom(thinkingBudget, maxTokens)
 *   return { maxTokens, thinkingBudget }
 *
 * clampMaxTokensToContext(model, context, maxTokens)               // lines 4-9
 *   = model.contextWindow <= 0
 *       ? Math.max(MIN_MAX_TOKENS, maxTokens)
 *       : Math.min(maxTokens, Math.max(MIN_MAX_TOKENS,
 *           model.contextWindow - estimateContextTokens(context).tokens
 *             - CONTEXT_SAFETY_TOKENS))
 * ```
 *
 * The caller side (`dist/api/anthropic-messages.js` lines 676-685) then sends
 *
 * ```text
 * const adjusted = adjustMaxTokensForThinking(base.maxTokens, model.maxTokens,
 *     options.reasoning, options.thinkingBudgets);
 * const maxTokens = clampMaxTokensToContext(model, context, adjusted.maxTokens);
 * ... thinkingBudgetTokens: Math.min(adjusted.thinkingBudget,
 *                                    Math.max(0, maxTokens - 1024))
 * ```
 *
 * Two traps the mapper must not walk into:
 *
 * 1. `base.maxTokens` is already resolved — `buildBaseOptions`
 *    (`simple-options.js` line 17) does
 *    `clampMaxTokensToContext(model, context, options?.maxTokens ?? model.maxTokens)`.
 *    Feeding an unresolved `options.maxTokens` into the helper changes which
 *    argument is `undefined` and therefore which cap wins.
 * 2. An undefined output cap must NOT be coerced to 0 first. The reference
 *    comments this on `simple-options.js` line 57 — "Undefined means no explicit
 *    caller cap. Use the model cap and fit thinking inside it." — and on
 *    `anthropic-messages.js` lines 676-677 — "Do not coerce to 0 here, or the
 *    thinking budget would become the entire max_tokens value." Under the
 *    helper's own branch, a 0 base cap yields `Math.min(0 + budget, modelMax)`,
 *    i.e. the thinking budget becomes the whole response ceiling and no room is
 *    left for an answer.
 *
 * ---------------------------------------------------------------------------
 * 本地保留项与字段例外（pi-ai 1.12.0）
 *
 * Sonnet 4.5 的别名和日期版不在快照内，均保留原 200K 标准窗口。
 * 支持逐轮调整档位不等于默认使用 high。Fable 5.2、Haiku 5.5、Opus 5.5
 * 和两款 5.6 使用 adaptive 和前缀绑定，只有显式选择档位才发送 effort。
 * Fable 5.2 不发送温度，尽管快照省略该标记时默认允许温度
 */

/** One model's shipped capability entry. */
export interface ClaudeModelEntry {
  /** Exact model id to put on the wire. */
  id: string
  /** Display name. Transcribed from the reference, including its "(latest)" suffix. */
  name: string
  /** Context window DSH assumes before the server's own listing contradicts it. */
  contextWindow: number
  /** Output cap requested when the caller omits one. */
  maxTokens: number
  /** Whether the model accepts image input. */
  supportsImage: boolean
  /** Whether a `temperature` may be sent at all. */
  supportsTemperature: boolean
  /**
   * Which thinking form this model needs.
   *
   * - `mid-convo` — the model is managed under mid-conversation effort. The
   *   request MUST send `{ type: 'adaptive', block_binding: { prefix_mismatch_behavior:
   *   'drop_block' } }` plus `output_config.effort`; the reference's own comment
   *   says why: "Managed effort models always use adaptive thinking so prefix
   *   mismatches can be dropped instead of surfacing as persistent 400
   *   responses." This is the strictest case and it is checked FIRST.
   * - `adaptive` — the model decides when and how much to think; the request
   *   sends `{ type: 'adaptive' }` and names an effort separately. The
   *   budget form is rejected.
   * - `budget` — the older form: `{ type: 'enabled', budget_tokens }`.
   * - `none` — the model does not reason, so no thinking field is sent.
   */
  thinkingMode: 'mid-convo' | 'adaptive' | 'budget' | 'none'
  /**
   * Thinking levels this model exposes, in escalating order.
   *
   * These are the *wire* effort values, already collapsed by the reference's own
   * mapper, so a caller picks one of these and it is sent unchanged. Empty means
   * the model exposes no selectable level.
   */
  reasoningEfforts: readonly string[]
  /**
   * Whether thinking can be turned off.
   *
   * False means the model states `off: null` (or has no map and no reasoning
   * at all): sending `{ type: 'disabled' }` is not a supported request.
   */
  canDisableThinking: boolean
  /**
   * Lowest reported client version upstream serves this model to, when known.
   *
   * ABSENT MEANS "NO KNOWN FLOOR", WHICH IS NOT THE SAME AS "NO FLOOR". Upstream
   * enforces a minimum reported client version per model and answers a claim
   * below it with HTTP 400 / `claude_code_version_too_old`
   * ({@link ERROR_CODE_CLIENT_VERSION_TOO_OLD} in types.ts, whose doc comment
   * states the invariant that ties this field to `CLAUDE_CLI_VERSION`). Most
   * rows here predate any reason to record a number, and a floor that is guessed
   * is worse than one that is absent in both directions: too low and the request
   * still reaches the server and is refused there, too high and this line
   * refuses a model the user could actually call. So the field is set ONLY where
   * a floor has been observed, and a reader must never read its absence as
   * evidence that a model accepts any client version.
   *
   * The value is a dotted numeric version compared by
   * `compareDottedVersions` / `meetsDottedVersionFloor` in types.ts.
   */
  minCliVersion?: string
  /**
   * 压缩、工具列表变更和图片卸载都可能改变前缀。为避免重放旧思考块时被拒绝，
   * 指定此项的 adaptive 模型与所有 mid-convo 模型都发送 drop_block
   */
  bindsThinkingToPrefix?: boolean
  /** Subscription fast-mode support; absent falls back to the captured capability map. */
  fastMode?: 'ga' | 'beta' | null
  /** Official context_management clear_thinking support. Adaptive rows default true. */
  contextEditing?: boolean
  /** Runtime or binary override for in-place system messages. */
  midConversationSystem?: boolean
}

/**
 * 快照内的模型按原顺序排列，两条额外的 Sonnet 4.5 仍放在 Sonnet 4.6 之前
 *
 * `claude-haiku-4-5` and `claude-sonnet-4-5` are the dated aliases that
 * track the newest build; each has a pinned sibling below it. Offering both is
 * intentional: the alias follows an upstream upgrade without a config change,
 * while the pinned id is what a caller repeats when it must not move.
 *
 * `claude-fable-5` carries an `allowedFallbackModels` list in the reference
 * (Opus 4.8 and Opus 5). That is a server-side routing hint for the
 * `server-side-fallback` beta, outside this table's scope, and no later chunk
 * in this line may read it from here — it is not transcribed.
 */
export const CLAUDE_MODELS: readonly ClaudeModelEntry[] = Object.freeze([
  {
    id: 'claude-fable-5',
    name: 'Claude Fable 5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: false,
  },
  {
    id: 'claude-fable-5-1',
    name: 'Claude Fable 5.1',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'mid-convo',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: false,
  },
  {
    id: 'claude-fable-5-2',
    name: 'Claude Fable 5.2',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: false,
    bindsThinkingToPrefix: true,
  },
  {
    id: 'claude-haiku-4-5',
    name: 'Claude Haiku 4.5 (latest)',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-haiku-4-5-20251001',
    name: 'Claude Haiku 4.5',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    // Documented as unsupported, and not merely "incompatible with thinking" as
    // on the opus rows: the migration guide states the request must OMIT
    // temperature, top_p and top_k. A temperature has to be 1 and a top_p has to
    // be 0.99; anything else, a top_p of 1 included, is a 400.
    supportsTemperature: false,
    // 'adaptive' for two independent reasons, and NEITHER of them is 'budget':
    // the manual budget form { type: 'enabled', budget_tokens: N } is a 400 on
    // this model, so the row that inherited 'budget' from claude-haiku-4-5 would
    // send a request the model refuses outright.
    //
    // And NOT 'mid-convo', which is the subtle one. This model's documented
    // default effort is MEDIUM, and 'mid-convo' sends
    // output_config = { effort: <named> ?? 'high' } — it forces high whenever the
    // caller names nothing, so the row would think — and bill — a rung harder
    // than the vendor's own default. Same reasoning, and same deliberate
    // divergence, as claude-opus-5-5 below.
    thinkingMode: 'adaptive',
    // All five documented levels. 'minimal' is not among them: this is the first
    // Haiku model with effort levels at all, and the ladder starts at 'low'.
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    // 关闭思考时不发送档位，沿用服务端的 medium，避开 xhigh 和 max 的限制
    canDisableThinking: true,
    // No floor recorded: none has been OBSERVED for this model (see the interface
    // doc comment), exactly as for claude-sonnet-5-5. The model first shipped in
    // Claude Code 2.1.293, and CLAUDE_CLI_VERSION is kept at or above that
    // release instead — claiming below it is how the request would be refused.
    // Documented as a prefix-check model ("Changing earlier turns invalidates
    // thinking blocks"), so the adaptive form sends block_binding WITHOUT
    // mid-convo's forced effort — which is the whole reason the row is not
    // mid-convo.
    bindsThinkingToPrefix: true,
  },
  {
    id: 'claude-opus-4-5',
    name: 'Claude Opus 4.5 (latest)',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-opus-4-5-20251101',
    name: 'Claude Opus 4.5',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-opus-4-6',
    name: 'Claude Opus 4.6',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
    canDisableThinking: true,
  },
  {
    id: 'claude-opus-4-7',
    name: 'Claude Opus 4.7',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: true,
  },
  {
    id: 'claude-opus-4-8',
    name: 'Claude Opus 4.8',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: true,
  },
  {
    id: 'claude-opus-5',
    name: 'Claude Opus 5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'mid-convo',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    // Accepted at high or below; the disabled path leaves effort unset.
    canDisableThinking: true,
  },
  // TRANSCRIBED row that keeps ONE field from the vendor's documentation. The
  // reference snapshot (pi-ai >= 0.87.1) DOES carry this model, and the
  // fidelity lock checks every field below against it — except `thinkingMode`,
  // the declared exception recorded in SNAPSHOT_AGREES_BUT_CURATED_WINS in the
  // fidelity test. Transcribing that field would force effort=high when the
  // caller names none, outranking this model's documented MEDIUM default. The
  // field's own comment below carries the reasoning.
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    // Documented as unsupported: temperature is incompatible with extended
    // thinking on this model, which is always on (same generation as the
    // opus-4-7 / opus-4-8 / opus-5 rows above, which also refuse it).
    supportsTemperature: false,
    // 'adaptive', NOT 'mid-convo' — and the difference is not cosmetic.
    // 'mid-convo' sends output_config = { effort: <named effort> ?? 'high' },
    // i.e. it FORCES high when the caller names nothing. That is right for the
    // two mid-convo rows above because the vendor documents high as their
    // default effort. This model's documented default effort is MEDIUM, so
    // 'mid-convo' here would silently outrank the model's own default and make
    // every request think — and bill — harder than the user asked for.
    // 'adaptive' sends { type: 'adaptive' }, which is the form the vendor names
    // as equivalent to omitting the field entirely.
    thinkingMode: 'adaptive',
    // All five documented effort levels, which is the full ladder this table
    // stores for any model that offers them.
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    // Thinking is ALWAYS ON for this model: the vendor documents that a request
    // sending thinking: { type: 'disabled' } — or the manual budget form
    // thinking: { type: 'enabled', budget_tokens: N } — is a 400
    // invalid_request_error, and that the only accepted forms are an omitted
    // thinking field or thinking: { type: 'adaptive' }. So "can this model be
    // told to stop thinking" is documented NO, not unknown.
    canDisableThinking: false,
    // OBSERVED, not inferred: this model is refused with
    // claude_code_version_too_old whose text names "version 2.1.280 or newer"
    // as the requirement, so the floor is a number upstream stated rather than a
    // guess about how new a model is. It is the reason CLAUDE_CLI_VERSION had to
    // move off 2.1.251, and the reason the field exists at all: with the floor
    // recorded here, a version that is too low is refused LOCALLY, before the
    // request is sent, instead of as an opaque upstream 400 that names neither
    // the model nor the number the user has to reach.
    //
    // This is the ONLY row in the table carrying a floor. Do not spread the
    // value to its neighbours and do not invent floors for them: see the
    // interface doc comment for why an absent floor is the honest value.
    minCliVersion: '2.1.280',
    // Documented as running the preserved-thinking prefix check. This is what
    // lets it stay 'adaptive' (no forced effort) and still send block_binding.
    bindsThinkingToPrefix: true,
  },
  {
    id: 'claude-opus-5-6',
    name: 'Claude Opus 5.6',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: false,
    bindsThinkingToPrefix: true,
  },
  // Sonnet 4.5 has a 200k standard window; this adapter does not request the 1M beta.
  {
    id: 'claude-sonnet-4-5',
    name: 'Claude Sonnet 4.5 (latest)',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-sonnet-4-5-20250929',
    name: 'Claude Sonnet 4.5',
    contextWindow: 200000,
    maxTokens: 64000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'budget',
    reasoningEfforts: ['low', 'medium', 'high'],
    canDisableThinking: true,
  },
  {
    id: 'claude-sonnet-4-6',
    name: 'Claude Sonnet 4.6',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: true,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
    canDisableThinking: true,
  },
  {
    id: 'claude-sonnet-5',
    name: 'Claude Sonnet 5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: true,
  },
  // TRANSCRIBED row (carried in the reference snapshot from pi-ai >= 1.1.0),
  // whose snapshot fields agree with the vendor's documentation on every
  // transcribed column.
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    // Documented: a non-default temperature, top_p or top_k is a 400.
    supportsTemperature: false,
    // 'mid-convo', and here — unlike Opus 5.5 above — that is the documented
    // choice, for two reasons that both come from the vendor's pages:
    // 1. its documented default effort is HIGH, so the form's forced
    //    `effort: 'high'` when the caller names none IS the model's own default;
    // 2. its thinking blocks are bound to the conversation prefix, and for
    //    accounts created on or after 2026-08-31 a replay after any prefix edit
    //    (system, tools, an earlier message) is a 400 unless the request sets
    //    block_binding.prefix_mismatch_behavior = 'drop_block' — the field this
    //    form sends. DSH folds later system messages into the system prompt, so
    //    that edit is not hypothetical here.
    // The newer reference (pi-ai >= 0.99.1) flags this model supportsMidConvoEffort,
    // which is the same verdict.
    thinkingMode: 'mid-convo',
    // All five documented effort levels; 'minimal' maps to null in the newer
    // reference, so the ladder starts at 'low'.
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    // Documented: thinking: { type: 'disabled' } is a 400 that points to
    // 'between_tools', and the manual budget form is a 400 too. 'between_tools'
    // is not a form this line sends, so thinking cannot be turned off here.
    canDisableThinking: false,
    // No floor recorded: none has been OBSERVED for this model (see the
    // interface doc comment). It first shipped in Claude Code 2.1.284, and
    // CLAUDE_CLI_VERSION is kept at or above that release instead.
    // Documented prefix-check model; 'mid-convo' already sends the binding.
    bindsThinkingToPrefix: true,
  },
  {
    id: 'claude-sonnet-5-6',
    name: 'Claude Sonnet 5.6',
    contextWindow: 1000000,
    maxTokens: 128000,
    supportsImage: true,
    supportsTemperature: false,
    thinkingMode: 'adaptive',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    canDisableThinking: false,
    bindsThinkingToPrefix: true,
  },
] as const) as readonly ClaudeModelEntry[]

/** Every id the fallback table knows, in declaration order. */
export const CLAUDE_MODEL_IDS: readonly string[] = CLAUDE_MODELS.map((model) => model.id)

/**
 * The shipped table in the shape the adapter reads before a live listing answers.
 *
 * Identical to {@link CLAUDE_MODELS}: the table is already the full snapshot, and
 * hiding an entry from the fallback would leave the user no way to reach a model
 * the account may well be entitled to. The live `GET /v1/models` narrows it.
 */
export const FALLBACK_MODELS: readonly ClaudeModelEntry[] = CLAUDE_MODELS

/**
 * 未编辑过的默认列表按集合识别，命中后会显示当前目录全部可用模型。
 * 增加目录条目时不要改动这组标识或默认首选的 Opus 5.5
 */
export const DEFAULT_VISIBLE_MODEL_IDS: readonly string[] = [
  'claude-opus-5-5',
  'claude-opus-4-6',
  'claude-sonnet-4-6',
  'claude-haiku-5-5',
  'claude-opus-4-5',
]

const BY_ID = new Map(CLAUDE_MODELS.map((model) => [model.id, model]))

/**
 * The capability shape an id this line has never heard of inherits.
 *
 * WHY A TEMPLATE AND NOT A STUB. The id arrives from somewhere this table
 * cannot check: the server's own `GET /v1/models` lists whatever the account
 * may call, and a release that postdates this table lists an id that is simply
 * not here yet. A stub that claims NOTHING is the wrong answer for such an id:
 * it says "no images, no thinking, 200K window", which is a set of claims about
 * a model nobody has described — and every one of them is a claim that makes
 * the request WORSE rather than safer. No images means a picture the model
 * could have read is replaced by a placeholder; no thinking form means the
 * request sends no `thinking` field at all; a 200K window means a conversation
 * is compacted roughly five times earlier than it has to be.
 *
 * So an unknown id inherits the shape of the CURRENT generation instead, which
 * is what the vendor documents for the models shipping now:
 *
 * - `adaptive` thinking — the form every current-generation row uses, and the
 *   form the vendor documents as equivalent to omitting the field;
 * - the FULL effort ladder `low`/`medium`/`high`/`xhigh`/`max`, which is
 *   the ladder the current models expose (see the effort documentation's level
 *   table: every current model offers all five);
 * - image support — every current model reads images;
 * - a 1M context window and a 128K output cap — the shape of the current
 *   generation's rows.
 *
 * TWO FIELDS ARE NOT IN THE ENUMERATION ABOVE and are set the SAFE way, because
 * "safe" here means the failure a user would rather see:
 *
 * - `supportsTemperature: false`. Every current-generation row refuses a
 *   temperature, and omitting a parameter is never an error while sending an
 *   unsupported one is. A user who asks for a temperature on a model this table
 *   has never heard of gets the model's own default instead of a 400.
 * - `canDisableThinking: false`, with `bindsThinkingToPrefix: true`. The
 *   current generation's flagship documents that adaptive thinking is always on
 *   and cannot be turned off, and the prefix binding is what the
 *   preserved-thinking prefix check needs — a request that replays a thinking
 *   block after the prefix changed is a 400 on every retry without it.
 *
 * The id and name are echoed back unchanged so nothing is hidden from the user,
 * and a KNOWN id never reaches this template: it resolves to its own row.
 */
export const CLAUDE_CURRENT_MODEL_CAPABILITIES: Omit<ClaudeModelEntry, 'id' | 'name'> = {
  contextWindow: 1_000_000,
  maxTokens: 128_000,
  supportsImage: true,
  supportsTemperature: false,
  thinkingMode: 'adaptive',
  reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  canDisableThinking: false,
  bindsThinkingToPrefix: true,
  fastMode: null,
  contextEditing: true,
  midConversationSystem: true,
}

/** Captured fast-mode capabilities; GA vs beta is an upstream entitlement distinction. */
const CLAUDE_FAST_MODE_CAPABILITIES: Readonly<Record<string, 'ga' | 'beta'>> = Object.freeze({
  'claude-fable-5-2': 'ga',
  'claude-mythos-5-2': 'ga',
  'claude-opus-5-5': 'ga',
  'claude-opus-5': 'beta',
  'claude-opus-4-8': 'beta',
})

/**
 * Look one model up, or receive the current-model template.
 *
 * A known id resolves to its own row. An unknown one resolves to
 * {@link CLAUDE_CURRENT_MODEL_CAPABILITIES} rather than to a claim-nothing
 * stub — see that constant's doc comment for why "claims nothing" is the
 * worse answer for an id the server named but this table has not caught up
 * with.
 */
export function resolveClaudeModel(modelId: string, catalog: readonly ClaudeModelEntry[] = CLAUDE_MODELS): ClaudeModelEntry {
  const known = catalog.find((model) => model.id === modelId)
  const resolved: ClaudeModelEntry = known ?? {
    id: modelId,
    name: modelId,
    ...CLAUDE_CURRENT_MODEL_CAPABILITIES,
    // A copy, so a caller that mutates the ladder cannot reach the template
    // itself (the same reason {@link claudeReasoningEfforts} copies).
    reasoningEfforts: [...CLAUDE_CURRENT_MODEL_CAPABILITIES.reasoningEfforts],
  }
  if (modelId === 'claude-mythos-5') {
    // Binary catalog 2.1.330: no adaptive_thinking, effort, context_management or
    // mid-conversation tool-change capability. Live availability remains unverified.
    return {
      ...resolved,
      thinkingMode: 'budget',
      reasoningEfforts: [],
      canDisableThinking: true,
      bindsThinkingToPrefix: false,
      fastMode: null,
      contextEditing: false,
      midConversationSystem: false,
    }
  }
  return resolved
}

/**
 * 支持在对话中途保留 system 消息的模型，不按系列名推断。
 * 两款 5.6 在 pi-ai 1.12.0 中标记为 supportsMidConvoSystemMessages，
 * 保持它们作为未知模型时保留中途系统消息位置的行为
 *
 * TWO ABSENCES ARE LOAD-BEARING and are the reason this is a list rather than
 * a family rule:
 *
 * - Claude Sonnet 5 is NOT on it. The vendor says so in as many words: "This
 *   feature is not available on Claude Sonnet 5. Use the top-level `system`
 *   field there instead."
 * - The 4.x rows are not on it either, and neither are the Haiku 4.5 rows.
 *
 * A model that is not on this list keeps the FOLDED behaviour: its historical
 * system messages are concatenated into the top-level `system` field, exactly
 * as before.
 */
export const CLAUDE_MID_CONVERSATION_SYSTEM_MESSAGE_MODEL_IDS: readonly string[] = Object.freeze([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-mythos-5-1',
  'claude-fable-5',
  'claude-mythos-preview',
  'claude-opus-5-5',
  'claude-opus-4-8',
  'claude-opus-5',
  'claude-opus-5-6',
  'claude-sonnet-5-5',
  'claude-sonnet-5-6',
  'claude-haiku-5-5',
])

/**
 * Whether one model keeps a historical `role: "system"` message IN PLACE
 * inside `messages` rather than folding it into the top-level `system`
 * field.
 *
 * The rule has two branches and the SECOND one is the surprising one:
 *
 * 1. A model the vendor documents as supporting mid-conversation system
 *    messages keeps them in place. Folding one into the top-level `system`
 *    field moves it to the HEAD of the request, which changes the cached
 *    prefix from its first byte and invalidates the cache for the system prompt
 *    and every message after it — the exact cost the feature exists to avoid.
 *
 * 2. A model this table has NEVER HEARD OF also keeps them in place, because
 *    an unknown id inherits the current-generation template
 *    ({@link CLAUDE_CURRENT_MODEL_CAPABILITIES}), and every current-generation
 *    model is on the list above. The check is against the SHIPPED table rather
 *    than against a caller's catalog on purpose: the live listing names ids
 *    this table predates, and those ids are exactly the "unknown" case.
 *
 * A model that IS known and is NOT on the list keeps the folded behaviour: the
 * top-level `system` field is the only place its instructions can live.
 */
export function claudeSupportsMidConversationSystemMessages(modelId: string, catalog?: readonly ClaudeModelEntry[]): boolean {
  const entry = resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS)
  if (entry.midConversationSystem !== undefined) return entry.midConversationSystem
  return CLAUDE_MID_CONVERSATION_SYSTEM_MESSAGE_MODEL_IDS.includes(modelId)
}

/** Context window this route assumes for one model, before any override. */
export function defaultContextWindowFor(modelId: string, catalog?: readonly ClaudeModelEntry[]): number {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).contextWindow
}

/** Output cap one request asks for when the caller omits one. */
export function maxOutputTokensFor(modelId: string, catalog?: readonly ClaudeModelEntry[]): number {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).maxTokens
}

/**
 * Thinking levels one model exposes, as a COPY.
 *
 * A copy rather than the table's own array: callers converge a configured effort
 * onto the ladder and a few of them sort or mutate what they are handed, and a
 * mutation that escaped into the frozen table would silently change every later
 * request in the process.
 */
export function claudeReasoningEfforts(modelId: string, catalog?: readonly ClaudeModelEntry[]): string[] {
  return [...resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).reasoningEfforts]
}

/** Every selectable Claude model advertises image input; the upstream decides acceptance. */
export function claudeModelSupportsImage(_modelId: string, _catalog?: readonly ClaudeModelEntry[]): boolean {
  return true
}

/** Which thinking form one model needs. */
export function claudeThinkingMode(modelId: string, catalog?: readonly ClaudeModelEntry[]): ClaudeModelEntry['thinkingMode'] {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).thinkingMode
}

export function claudeFastModeFor(modelId: string, catalog?: readonly ClaudeModelEntry[]): 'ga' | 'beta' | null {
  const entry = resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS)
  return entry.fastMode ?? CLAUDE_FAST_MODE_CAPABILITIES[modelId] ?? null
}

export function claudeSupportsContextEditing(modelId: string, catalog?: readonly ClaudeModelEntry[]): boolean {
  const entry = resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS)
  return entry.contextEditing ?? (entry.thinkingMode === 'adaptive' || entry.thinkingMode === 'mid-convo')
}

/** Whether one model accepts a temperature. */
export function claudeModelSupportsTemperature(modelId: string, catalog?: readonly ClaudeModelEntry[]): boolean {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).supportsTemperature
}

/** Whether one model runs the documented preserved-thinking prefix check. */
export function claudeModelBindsThinkingToPrefix(modelId: string, catalog?: readonly ClaudeModelEntry[]): boolean {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).bindsThinkingToPrefix === true
}

/** Whether thinking can be turned off for one model. */
export function claudeModelCanDisableThinking(modelId: string, catalog?: readonly ClaudeModelEntry[]): boolean {
  return resolveClaudeModel(modelId, catalog ?? CLAUDE_MODELS).canDisableThinking
}

/**
 * Lowest reported client version upstream serves one model to, when known.
 *
 * `undefined` means "no known floor" — NOT "no floor" — so a caller must treat it
 * as "nothing to check" rather than as "any version is fine". The distinction
 * matters because the caller is a pre-flight refusal: an absent floor must let
 * the request through (refusing it would invent a restriction nobody recorded),
 * while a present floor must block a claim below it.
 *
 * Unlike the other per-model lookups this one does NOT resolve through the
 * conservative stub for an unknown id. The stub describes capabilities this line
 * assumes; a version floor is a fact about the server that this line either has
 * or has not observed, and manufacturing one for an unknown id would refuse a
 * model nobody has evidence against.
 */
export function claudeMinCliVersionFor(modelId: string, catalog?: readonly ClaudeModelEntry[]): string | undefined {
  const rows = catalog ?? CLAUDE_MODELS
  return rows.find((model) => model.id === modelId)?.minCliVersion
}
