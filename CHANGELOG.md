# Changelog

All notable changes to this package are recorded here.

## Unreleased

### Changed

- **模型上下文窗口设置改为 DSH 原生编辑卡。** 共享 `ContextWindowEditor` 改为 `--dsw-alias-bg-module-platform` 的 20px 圆角编辑面：整组标题与 16px 圆形 `?` 帮助钮收在同一条，每个模型压缩为一行（模型与状态、行内标签、32px 输入框、恢复默认同排），并置于可键盘聚焦的横向滚动容器；底部以「未修改 / 有 n 项未保存的修改」提示统一「撤销」「保存更改」。原先独占段落的 `contextWindowHint` 收进 `?` 气泡；Codex 的独立上下文窗口区接入同一共享编辑卡。模型选择卡片拓宽为与上下文编辑卡等宽，刷新模型目录移至卡片右下角；WorkBuddy 移除账号模型规则入口，上下文分组不再带上方分割线。
- **WorkBuddy 设置页按截图精简。** 账号区不再显示「账号管理（已登录 n 个账号）」标题和调度策略选择器，号池固定为粘性会话；「重新扫描」移到账号区标题行并改为刷新图标。除出站身份外，本地额度护栏、「优先消耗今日到期积分」开关和桌面凭据解密控件全部移除；出站身份说明收进 `?` 气泡，下拉框对齐 DSH 原生设置 select。登录凭证迁移改为导出、导入两张卡片，说明文字分别收进标题旁的 `?`；导入只保留口令输入和「导入」按钮，点击即选文件，选完自动解析并展示预览结果。两个口令输入框补独立底色与边框，提升辨识度。 导入解析结果改为居中弹窗展示账号清单和覆盖选项，用户点「确认导入」才写入；「已选择…」文件小字移除。 导出成功后不再显示成功提示，卡片保持原样。
- **模型选择列表改为 DSH 原生样式并换用参考项目的模型 logo。** 共享 `ModelChecklist` 从厂商侧栏分栏改为单列菜单卡片：顶部搜索框、厂家分组标题、34px 选项行与 14px 尾部对勾，保留多选、全选/全不选和按厂商批量切换。模型品牌表改用 `dsh-claude-style` 的 41 条品牌规则与 combine 资产，补充 Hunyuan、Step 等原先缺图标的模型，并为深色主题补上单色 logo 层；小米模型使用小米公司的纯黑单色 `mi` 公司标记。模型列表的整段说明文字收进与设置行同款的 12px info-outline 图标：紧贴模型标题同行显示，悬停或键盘聚焦时以气泡显示全文。
- **WorkBuddy 设置页移除无意义的号池存储信息。** 健康状态下不再显示「号池状态」及「号池存储」技术细节卡片，仅保留号池暂停、账号受限等需要用户处理的告警。
- **代理配置页迁入主导航。** 新增名为「代理」的全局栏目及专属图标，点击后以主列页面承载原有的概览、线路详情与返回导航；旧 `plugins.bundle.config` 入口移除，原页面内容与交互不变。
- **供应商概览图标改用官方 logo 图片。** 全部线路统一展示各官网原始 logo 图片，移除单色字形与逐线缩放，改回 60% 居中 `contain` 图稿盒并去掉灰色底砖，图标完整不裁切；OpenDesign、GitHub Copilot、阿里云百炼的深色原图加 `darkFilter`，WorkBuddy 改用完整 App Store 图标，千问恢复标准大小，小米改用公司官方橙底圆角 `mi` 标志。

### Fixed

- **WorkBuddy 登录凭证导入中断。** 统一托管凭据写入和回读时的可选字段处理，避免缺少企业 ID 等字段时误报校验失败。预览和导入错误改在表单内显示；导入失败后需重新预览并确认是否覆盖已有账号。

## 2.1.0 - 2026-12-22

### Added

- **WorkBuddy 登录凭证加密迁移。** 设置卡新增与 DSH 原生样式一致的「登录凭证迁移」区，仅导出插件浏览器登录的 `managed` 账号；导出包以用户口令经 scrypt 派生密钥并使用 AES-256-GCM 认证加密，导入由宿主解密预览后确认写入，同账号默认跳过、显式覆盖才替换。新增 `POST /accounts/export`、`POST /accounts/import/preview`、`POST /accounts/import`，不迁移桌面端采纳账号、设置、冷却或额度状态；同一登录态不能双机同时续期。

### Fixed

- **本地构建入口启动失败。** 修复 `credential-transfer.ts` 的模板字符串八进制转义在构建产物中触发的 ESM `SyntaxError`，并在 `npm run build` 后加入 `node --check` 产物语法门禁。

## 2.0.1 - 2026-12-22

- **插件管理页概览改版。** 已启用线路置顶为两列大卡，其余进入三列目录；条目只保留官方品牌图标与名称，移除账号/模型/未配置等注释和每行代理下拉；搜索框改为居中加宽并使用 200ms 防抖的内存模糊匹配，管理排序入口已移除。补全 11 条线路的官方品牌图标，Ollama 改用仓库已有官方 mark，所有 30 条线路不再显示单字占位。品牌图标统一进 60% 居中的图稿盒并逐线缩放校准可见边界；GLM（ZCode 账号）、Step Code、Cline Pass 三个原本白字压浅底不可见的图标改为深色字形。
- **供应商详情页双栏外壳（第一批）。** `ProviderHubSection` 改为双栏设置中心：左侧品牌、摘要、顶部返回与按线路实际内容生成的「账号 / 模型 / 设置」分类导航，右侧标题、启用开关和对应设置分组；共享账号卡新增 DSH 同款启用开关，模型清单与详情内原生 checkbox 统一为 DSH Checkbox 规格，`role="switch"` 的 checkbox 改 DSH 同款 36×20 开关，设置行小字解释收进 DSH 式 info 图标悬停提示，详情内的 select 与主按钮统一 DSH 原生样式。
- **Hub 小文案修正。** 概览包简介的「29 条」改为与实际 HUB_PROVIDERS 一致的 30 条，返回条名称「订阅服务」统一为「第三方代理」。

## 2.0.0 - 2026-12-22

- **Composio account pool and credential imports.** Added an encrypted multi-account pool with automatic failover on invalid credentials or rate limits, copied request-header import, and JSON batch import; switching accounts starts a fresh remote conversation with full local context. Legacy single-key sessions migrate automatically.
- **OpenDesign DeepSeek V4.1 Flash Eco 1214.** Added the dated model with its 1,000,000-token context, 384,000 output ceiling, text/image input and reasoning ladder; a gateway listing that labels it text-only no longer removes the verified image capability.

- **Qwen Token Plan built-in balance login.** The plan-balance source now runs Qwen's official OAuth Device Flow and Token Plan API calls in the host instead of spawning `@qianwenai/qianwen-cli`; the OAuth grant is encrypted in its own host-only store, the settings card shows whether it is configured, and no external command or CLI credential file is used.
- **WorkBuddy remaining-credit parsing.** The balance now reads `CycleCapacityRemainPrecise` (and its precise cycle-used companions) from the billing response instead of treating `CapacityRemain` as available credit. A metered package whose `CapacityRemain` stays at its original grant no longer makes the composer balance freeze.
- **Qwen Token Plan two-decimal balance display.** The settings card and composer dock now format Credits to exactly two decimal places (rounding on the third digit and padding with zeroes) while leaving the raw quota DTO unchanged.
- **WorkBuddy two-decimal credit display.** WorkBuddy's composer balance, settings-card balance and cycle counters, and credit-expiry batches now round to exactly two decimal places with zero padding; the quota DTO still keeps the unrounded numbers.

## 1.59.0 - 2026-12-21

### Added

- **Composio Arena provider line (experimental).** Added the `composio` provider line: a Dashboard Arena bridge over a host-encrypted Dashboard session (`orgSlug` + `wos-session`), with 13 per-model context windows, reasoning ladders, image-input declarations and per-model output budgets. An existing DSH conversation reuses its remote conversation and sends only new messages and images; the local-tool text bridge lets a model request DSH tools without native tool support. This is an experimental, non-public web interface rather than a stable public model API.
- **Composio image input.** Twelve of the thirteen Dashboard Arena models accept conversation images and multiple images (PNG, JPEG, GIF, WebP); DeepSeek V4 Pro stays text-only. Images ride the new message and are not re-sent on continuation; a rebuilt remote conversation resends the full context with its images.
- **Composio local tool calls.** Models can request DSH-provided local tools through a controlled text protocol. DSH applies its normal permission and approval flow; results and failures go back as text. Undeclared or malformed replies are never executed; the adapter asks the same remote conversation to correct them up to twice and folds rejected-turn usage into the report.
- **Composio conversation reuse.** The host keeps a private `sessionId` → remote conversation mapping, sends only messages and images not yet in the cloud, and rebuilds the remote conversation on 404. Other failures keep the mapping so a retry does not create extra conversations.
- **Qwen Token Plan plan balance source and page login.** The settings page now stores a user-selected source (`cli` or `cookie`) and `GET /quota` reads only that source; a failed source never falls back to the other. The official Qwen CLI source reads `subscription tokenplan status` and fills the absolute total from `subscription tokenplan list`; it also adds an in-page official Device Flow login (`POST /login`, `GET /login/status`); the console Cookie source stays manual and encrypted. Errors are coded; no zero balance or estimate is fabricated. The composer dock also shows the remaining Credits as a Lucide Coins capsule, rounded to one decimal for display only; an already-authenticated retry returns an already state and offers an explicit Switch Qwen account action that logs out first.
- **WorkBuddy account routing and credit details.** Per-account model allow/deny rules and the optional "prefer credits expiring today" preference now participate in account selection and retry with the same hard-constraint boundaries; quota snapshots expose earliest-expiring and per-batch credit details, and the settings UI can edit both controls.
- **WorkBuddy growth task progress.** A read-only task scanner caches snapshots for 60 seconds, coalesces concurrent reads and keeps the last successful snapshot with a stale marker when a refresh fails; routes and a collapsible settings card expose the progress.
- **WorkBuddy composer credit balance.** When a WorkBuddy model is selected, the centred status-bar dock shows a Lucide Coins icon and the currently used account's `remainingCredits` as a bare integer without a currency symbol. Hover shows the account and read time via DSH's native Tooltip; click forces a quota refresh, the status poll stays on the cached `/status` path, and a quotaRefreshing answer gets a bounded follow-up.

### Changed

- **WorkBuddy credential renewal.** Desktop CodeBuddy credentials are read-only to the plugin (no refresh or write-back); plugin-managed accounts share a per-account, per-generation single-flight renewal that only commits the current token generation. Account pool, check-in and adapter retries follow the shared flow.
- **Composer balance tooltips.** WorkBuddy and MOSBRIDGE now use the DSH native Tooltip for their status-bar balance hints instead of the browser's default title bubble.

### Fixed

- **Composio local-tool prompt duplication and retry conversations.** The full local-tool protocol is injected only once per remote conversation; later tool-catalog changes update that conversation instead of repeating the whole protocol. Transient request failures keep the continuation mapping so a retry does not start a new remote conversation.
- **Composio hidden-tool calls.** When a model tries an undeclared top-level tool such as `apply_patch`, no call is executed: the same remote conversation is asked to retry with an allowed tool, up to two corrections; if it still cannot recover the turn fails, with usage from rejected turns included.
- **WorkBuddy balance after account switch.** The composer balance snapshot now invalidates and re-reads when the effective account changes instead of keeping the old account's number until the next poll; the settings card also reloads the new account immediately after `set-primary`.
- **WorkBuddy balance follows the active account.** Every status and quota refresh reads only the account pool's `activeAccountId`; a lingering `selectedAccountId` is ignored and no other account's snapshot is shown. The previous snapshot is invalidated when the account changes.
- **Qwen Token Plan CLI balance parsing.** The CLI source now reads the real `qianwen subscription tokenplan status --format json` shape (`individual.tiers[].usedPct/remainingPct/resetAt`) and fills `totalCredits` from `qianwen subscription tokenplan list` for the current plan; `usage summary` is a consumption report and is no longer misread as a balance.

## 1.54.0 - 2026-12-20

### Added

- **Vercel Token Pass provider line.** Added `vercel-token-pass` for Vercel AI Gateway's Token Pass: one host-stored API Key, OpenAI Chat Completions, an eight-model featured catalog with live listing, local snapshots and bundled fallback, configurable reasoning effort, image detail, context-window overrides, automatic cache markers and a composer cache-hit badge. It shows no quota because Vercel has no API-Key-readable Token Pass quota endpoint.

### Changed

- **Provider catalog updates.** Ported the refreshed Alibaba Cloud Bailian Token Plan catalog (24 models, team-only and deprecated metadata, per-model reasoning ladders and budgets) and its `none` → `enable_thinking: false` mapping. Added Gemini Helium (`google/gemini-helium`) with `xhigh` support and updated its display name and capability tier.
- **Sub2API DeepSeek prompt-cache fix.** Sub2API now sends `prompt_cache_key` only for OpenAI-family models on the Responses wire and stops sending the Chat `x-session-affinity` alias for DeepSeek, avoiding the gateway copying either into an unsupported DeepSeek `prompt_cache_key` field and returning HTTP 400.
- **MOSBRIDGE balance display.** The MOSBRIDGE balance sits immediately to the right of the context-occupancy meter in the centred bottom status bar, with an equal-size hidden spacer keeping the other stats in their original positions. It uses a plain Lucide Coins icon plus currency symbol and balance amount, with no glass blur, gradient or shadow. Per-digit rolling is restored in the status bar and kept on the settings page: digit slots, currency symbols and punctuation share one line box, so the reading stays aligned while the digits turn and after they settle.

## 1.53.2 - 2026-12-18

### Changed

- **MOSBRIDGE balance.** The composer capsule and settings page now roll digits into view on first display. Subsequent refreshes animate only new or changed digits. Currency symbols and decimal points stay still, and the animation respects the system’s reduced-motion setting.
- **Model names.** The model picker and settings now use consistent capitalization across all 28 provider lines, including `GPT-6.3-Astra`, `DeepSeek-V4.1-Flash 1214` and `Qwen`. Hover over a model in the settings checklist to see its original ID.
- **Reasoning effort.** English effort labels now start with a capital letter, such as `Low`, `Medium`, `High` and `Xhigh`. Model IDs, effort values and saved selections are unchanged. No configuration changes are required.

## 1.53.1 - 2026-12-18

### Added

- **MOSBRIDGE composer balance capsule.** A liquid-glass capsule to the left of the model selector shows the remaining MOSBRIDGE balance when that line is selected. It displays the balance reading as text without a refresh icon, exposes granted/used/stale details, refreshes only quota every five visible seconds without overlapping requests, and supports click-to-refresh.
- **Provider protocol selection.** Sub2API, OpenCode Go, OpenCode Zen, MOSBRIDGE and WorkBuddy now offer line-level and per-account API protocol choices. Automatic routing remains the default; a manual choice is strict and does not fall back.
- **Codex Responses WebSocket and CLI version sync.** Codex main-turn requests use the official Responses WebSocket incremental transport with connection-lifecycle recovery, and the CLI version follows verified npm releases (0.177.4 audited default).
- **WorkBuddy multi-protocol and quota updates.** The international deployment adds OpenAI Responses and Gemini Generate Content, prefers international accounts in mixed pools, shows CN credit expiry, and retries a bare 401 after renewal on another account before cooling the original one.
- **Request compression for supported providers.** Large JSON requests to official endpoints on Codex, Claude, Claude API, ChatGPT API, OpenCode Go/Zen and Sub2API use gzip or zstd and retry as plain text when rejected.
- **Linux Secret Service recovery.** Credential lookups retry transient timeouts and signal-killed helpers with bounded concurrency instead of treating the keyring as absent.

### Changed

- **Provider model identity.** Capability and cache matching use exact registered runtime model IDs; RelayOne price suffixes and provider-scoped aliases no longer confuse model classification.

## 1.44.0 - 2026-12-15

### Added

- **DeepSeek V4.1 Flash 1214 rollout.** Added the 1214 snapshot and its image/reasoning metadata to Alibaba Token Plan, Qianfan Token Plan, Qianwen Token Plan, OpenDesign and the shared model facts. OpenCode Zen keeps the upstream `max` effort and adds the Fast and Ultra Fast cold-start rows; Command Code adds the `deepseek/deepseek-v4.1-flash-ultrafast` overlay and default migration; Tencent TokenHub adds the direct `deepseek/deepseek-flash` alias; RelayOne and Sub2API complete their 1214 metadata. Qoder and WorkBuddy reasoning replay now share the exact DeepSeek V4.1 Flash family matcher, so dated snapshots and declared variants replay while unknown versions remain excluded.
- **MiniMax Code DeepSeek-Flash.** Added the sixth shipped model with its 1M context, 393,216 output ceiling, text/image input and low/high/max effort ladder. Untouched five-model defaults migrate to the six-model default, while explicit selections are preserved; model facts record the provider alias to DeepSeek V4.1 Flash 1214.
- **Codex image budgets and context accounting.** Per-request image limits are configurable from the Codex settings card, sticky omissions protect the prompt cache, large images are resized or byte-projected before sending, and native compaction uses the effective context window and server token counts.
- **Shared request image budgeting.** Multi-provider request-image targets now support a byte-bounded fallback for an oversized single image, preserve the newest image during sticky trimming, and count nested tool-result images by their actual wire payload.

### Changed

- **Provider metadata corrections.** RelayOne's DeepSeek family is text-only; model facts and capability tables reflect the current catalogs; context-window and remote-compaction accounting follow user overrides and server usage across the affected lines.

## 1.39.1 - 2026-12-14

### Changed

- **DSH 0.3.0-rc.2 compatibility.** Removed the DSH version compatibility gate (no `engines.dsh`; DSH package peer dependencies are `*`) so future harness releases no longer require editing a version whitelist or are rejected by one, and dropped legacy harness version ranges. Updated development dependencies to the tested DSH 0.3.0-rc.2 baseline, Cordis 4.2.0, loader 1.2.0, Schemastery 3.20.0, React 19.3.1 and the React 19 type packages.
- **Removed obsolete harness-version shims.** Deleted the unused tool-environment and Web server compatibility modules, simplified tool-call id branding to the current `@deepseek-ai/dsh-llm` export, dropped the `settingsNamespace` probe, and narrowed request-image targets to the current `maxImageBytes` / `imageTargetBytes` fields.

## 1.39.0 - 2026-12-14

### Changed

- **Plugin display name.** The Plugins page now shows `第三方代理` / `Third-party proxy` from bundle locale metadata. The package id, profile row id and stored data paths are unchanged.

### Removed

- **Condensed reasoning seed.** Removed the `reasoningSeed` config, the per-Session model-menu switch and its `/api/dsh-multi-provider/reasoning-seed` route, the stored Session overrides, the fixed demonstration messages, and the Sub2API Chat-only injection. Replaying a conversation's own historical reasoning on the chat wire remains unchanged.

## 1.38.1 - 2026-12-13

### Changed

- **MOSBRIDGE display brand.** The existing `relayone` line now presents as
  MOSBRIDGE in the hub, settings cards, provider names and errors. Its provider
  id, `/relayone/api` route, configuration keys, credential pool and storage
  names are unchanged; this is not a new provider line.
- **Responses summaries and interrupted-stream recovery.** GPT routes that
  support reasoning summaries now request `summary: 'auto'` by default, merge
  delta, part, item and terminal copies once per part, and cap visible summary
  text at 12,000 characters. A gateway that explicitly refuses the field is
  retried once without it and the refusal is remembered per URL, key and model.
  Bare `response.failed` frames, interrupted reads and Sub2API/Grok/OpenCode
  stream errors are classified as retryable `SERVER_ERROR`; the parser also
  stops reading once a terminal frame arrives and reports usage through the
  terminal frame without teeing the SSE body. Saved explicit `null` summary
  choices remain untouched; an untouched profile now defaults to `auto`.
- **Codex-scale GPT windows and planning reservations.** GPT-6.2 and 6.3 use
  500 K, other known GPT-5/6 models keep their catalog value or the 272 K
  watermark, and GPT routes reserve at most 32,768 output tokens when planning
  compaction. The ChatGPT API's former 1.05 M display window follows the same
  policy.
- **Codex image token budget.** Inline `input_image` data URLs are counted as
  256 tokens at `detail: 'low'` and 2,048 otherwise, instead of counting the
  whole base64 string as text. This only affects compaction scheduling; the
  wire payload is unchanged.

## 1.36.1 - 2026-12-13

### Changed

- **Condensed reasoning is now per-Session and on by default.** The model-menu
  switch reads and writes the current Session's override through
  `GET/POST /api/dsh-multi-provider/reasoning-seed`; overrides live in
  `$DSH_HOME/storages/dsh-multi-provider-reasoning-seed.json`, while the plugin
  Config field remains the default for Sessions that never chose a value. The
  seed still applies to every line and every model, with no allowlist or
  blocklist. Sub2API injects it in the adapter only after the wire protocol is
  known to be Chat.
- **Provider port from upstream `v1.30.0..v1.36.1`.** Added GPT-6.3 Astra to the
  Codex / ChatGPT API / Command Code / Sub2API catalogs, moved Codex to
  `0.177.3`, aligned GPT-6.1 Sol at 500 K, and brought Sub2API to per-model
  protocol selection with metadata filling, default reasoning effort,
  cross-model-group keys, DeepSeek-on-Chat routing and `STREAM_CLOSED` retry.
  Qoder continuation failures now rotate/cool accounts correctly, tool-result
  images reach OpenCode/Codex, tool additions and removals stay in-history, and
  Codex remote compaction keeps Lite `additional_tools`. The persistent/Ultra
  behavior prompts and the media-input runtime hooks remain out of this fork
  under the same agent-behavior rule.

## 1.30.0 - 2026-12-11

The version number matches upstream `@eddyskywalker/dsh-chatgpt-subscription`
1.30.0 for the provider side: everything upstream changed between `v1.23.0`
and `v1.30.0` on the wire, in model catalogs, credential pools, quota handling
and protocol tests is in here. The runtime-intervention layer, presets, advisor,
reverse/automation, Dots tools and media-generation tools stay outside this fork
by design, as do the `antigravity-acp` and `aws-quick` process lines.

### Added

- **Shared provider foundations.** Regional subscriptions, OpenAI Chat, Claude
  Messages, key pools, route HTTP/SSE, model facts and capability tiers now sit
  on shared bases under `src/host/common/`; the seven single-key Token Plan
  contracts share `src/shared/single-key-contracts.ts`. The line count stays 28.
- **Codex prepaid credits.** A pool with no included allowance left keeps
  serving from prepaid credits. Selection prefers included, then unknown, then
  prepaid; the credential's own model quota feeds the picker.
- **WorkBuddy own-reasoning replay.** For 13 live-verified models the line
  writes the same line/model's historical reasoning back as
  `assistant.reasoning`, marks replayable blocks with `finish.replayState`, and
  promotes `<think:...>` leakage from content back into reasoning. Region-only
  models are routed to accounts of a serving region. The condensed-reasoning
  seed is still not carried on this line.
- **Qoder output budgets and continuation.** Qoder follows the gateway's
  `model_max_output_tokens` budget, continues a truncated reply up to twice,
  stabilizes continuation state, honors config-service overrides, and waits up
  to 90 s for a queue slot (180 s default total budget,
  `DSH_QODER_QUEUE_BUDGET_MS`).
- **Catalog sync.** OpenDesign and RelayOne catalogs, plus the Qoder and
  WorkBuddy entries, were brought up to the upstream registry.
- **Protocol coverage.** Mapper and adapter suites gained cases for pools,
  reasoning replay, cache guards, queue waits and output budgets.

### Changed

- **The condensed reasoning seed now applies to every line and every model.**
  The per-line carriage whitelist, the blocked-model list (Claude / GPT / Gemini /
  Codex, Qwen4-Max, DeepSeek V4 Pro, Step-5, Kimi K3.1) and the V4.1-Flash-only
  restriction on the official DeepSeek routes are all gone. What remains is one
  question only: whether the line's mapper replays historical reasoning. Lines
  whose `reasoning` block is replayed deliver the seed to the model; lines that
  drop unsigned thinking blocks drop the seed with it, and there the seed has no
  effect — a carriage fact, not a switch in this module.
- The WorkBuddy seed carriage is removed. `chat-reasoning` and `visible` were never
  wired into `src/host/workbuddy/mapper.ts`, and the line still has no seed branch:
  its mapper now replays the model's own historical reasoning (see Added), but a
  seed block is still dropped there. The two carriage modes only claimed coverage
  that did not exist.
- `ReasoningSeedCarriage` is now just the envelope shape (`native` /
  `envelope` / `marker`). Unknown lines fall back to `native` instead of being
  rejected.
- **The switch moved from the Plugins page to the composer's model menu.** It now
  registers into `conversation.input.model.options` — the platform's own list slot
  below the model and reasoning rows, the same seat the Agent Team toggle uses —
  as `src/client/hub/SeedMenuSwitch.tsx` (id `dsh-multi-provider:seed`,
  `order: 100`). The value is still one package-wide Config field, not a Session
  selection, but the row keeps the menu's one-line shape: no standing
  description, and a second line only when there is something to report (a
  refused write, a host with no settings service). `HubGlobalSettings` keeps only
  the shared form plumbing (`useSeedSwitch`, the entry id and the field name) and
  no longer renders anything on the Plugins page. The title drops both the
  `(experimental)` suffix and the word "seed" in all three languages — it reads
  精简思考 / Condensed reasoning / Сжатые рассуждения now — and `seedHint` /
  `seedMenuHint` are gone.
- **The config field is renamed `deepseekV41FlashReasoningSeed` → `reasoningSeed`**,
  along with `installDeepSeekV41FlashReasoningSeed` → `installReasoningSeed` and
  `resolveDeepSeekV41FlashReasoningSeedEnabled` → `resolveReasoningSeedEnabled`.
  No back-compat read of the old name: a stored `true` under the old field is not
  carried over, so an install that had the experiment on must flip the switch again.
- WorkBuddy's gateway alignment (identity fingerprints, system relocation,
  conversation headers, model routing and cache/messages behavior) follows the
  current upstream shape. The daily-activity feature is not imported.
- Pool selection reuses one pool read for hint-based selection, cache prefix
  group identity is preserved across complete groups, and the cache guards and
  pool failover were tightened.
- Claude reasoning signatures are isolated per line and model, the cache
  breakpoint cap stays at four, and the `cch` signature is recomputed when a
  context-budget retry rewrites the body.
- ChatGPT API gets cache affinity and per-line prompt-cache overrides; Copilot
  gets the same prompt-cache override seam.

### Removed

- `reasoningSeedSupport`, `reasoningSeedProviderSupported`, `reasoningSeedFamilyOf`,
  `isMinimaxM4SeedModel` and `isGlm54SeedModel`. They existed only to answer
  "may this model receive the seed", which is no longer a question.

## 1.23.0 - 2026-12-08

Twenty-eight lines. The version number matches upstream
`@eddyskywalker/dsh-chatgpt-subscription` 1.23.0 for the provider side: everything
it changed on the wire, in the model catalogs, in the credential pools and in the
quotas between `v1.3.1` and `v1.23.0` is in here. The runtime-intervention layer
under `src/host/runtime/` stays outside this fork by design, as does the
`antigravity-acp` and `aws-quick` process lines.

### Added

- Experimental **condensed reasoning seed**, off by default. When on, tool-carrying
  requests to a model that can carry it (DeepSeek V4.1 Flash, MiniMax M4, GLM-5.4,
  and most concrete WorkBuddy models) get ten fixed note-style reasoning examples
  prepended, so the model continues in that short form. The examples live only in
  that one request's message copy: nothing is appended to the session log, nothing
  reaches the system prompt, and the compression path never sees them. Insertion
  depends only on original message indices, so history growth never moves an
  already-inserted example and the prefix cache keeps hitting. Gated per line by
  how it carries historical reasoning, and skipped for auxiliary requests, tool-less
  requests and disabled thinking. The switch is the one setting on the plugin page
  that belongs to no single line.
- Huawei Cloud CodeArts (`:codearts`): a twenty-eighth line. OAuth2 PKCE + DPoP
  exchanges a temporary STS AK/SK, every chat request is signed with
  `SDK-HMAC-SHA256`, and one fixed `x-ot-session-id` per account keeps an upstream
  session so the per-account three-session cap is not hit. The catalog merges the
  builtin listing with the agent-center and benefit gateways and falls back to a
  shipped conservative table (a bare `deepseek-v4.1-flash` stays at 131K text /
  65K output / no images). Credits come from the plugin statistics endpoint and
  read `unknown` rather than 0 when absent.
- MiniMax M4 in the shipped catalog (1M native window, 512K default, 262,144
  output ceiling with a 131,072 request default, forced thinking over five
  effort levels, text and image input), a matching `minimax-m4` entry on
  WorkBuddy and Tencent TokenHub, plus OpenDesign's own M4 row.
- Step Code credit campaigns: auto-claim is off by default, queries every five
  minutes, submits only when exactly one campaign is claimable, persists
  `submitting` before it does (no write, no claim), parks an unknown answer as
  `uncertain` and never resends it, and only ever reads reset-card counts —
  it never uses a card.
- Grok 4.7 and the `xhigh` effort level.
- GLM-5.1 in the catalog: 202,752 window, pure text, no advertised effort ladder.
- Qoder credit check-in and auto-claim: the auto switch is off by default and only
  runs when check-in is also on; it submits only campaigns the upstream marks
  claimable with a Credits reward, keys its window on the upstream `endAt` (else
  UTC+8 10:00), parks an unknown answer as `uncertain` and never resends it, and
  shares one serial queue with the manual claim.
- Qoder SOTA credit gate (off by default): Sonus and Cantus are offered only to
  accounts holding unexpired SOTA-only credits with a positive balance; without
  one the models disappear from the picker and a request fails with `QUOTA`
  instead of silently charging ordinary Credits.

### Changed

- MiniMax M3 / M3.1 Flash / M4 rely on server-side prefix caching now: no
  explicit `cache_control` breakpoints are sent, the policy is `automatic`, and
  M4's measured ~30-minute lifetime is recorded for diagnostics only — no
  wait-time keepalive.
- Kimi drops a message-level tool declaration whose name the request already
  declares at the top level (upstream answers a duplicate name with 400), and
  stops replaying reasoning another model produced: the OpenAI face writes an
  empty `reasoning_content`, the Anthropic face a single placeholder block.
- Claude Sonnet 5 no longer sends a temperature.
- GLM model ids are matched case-insensitively for enablement and context-window
  overrides, so ids saved in a different case keep working.
- Remote compaction keeps the GPT context on Codex, RelayOne and Sub2API: only
  the system/developer head survives the checkpoint, and a repeated origin
  metadata no longer truncates history past the boundary.
- RelayOne strips only known gateway decorations (`(0.1x)`, `[1m]`) from a model
  id, retries an Anthropic request at most once when upstream names adaptive
  thinking, and falls back to the output reservation's default `max_tokens` so
  DeepSeek does not apply its own small default.
- WorkBuddy no longer hands an empty tool-call id to the host: a call without a
  usable id is announced once one arrives, or with a synthesized `call_<n>` at
  the end.
- Qoder compresses a generation body into a zstd envelope after signing, falling
  back to the plain body for small requests, VPC endpoints, a disabled switch or
  an endpoint that refused it (30-minute per-endpoint cooldown). The default
  context budget tightens to 500K on the 1M tiers only.
- Qoder's Auto / Ultimate / Performance / Fast / Efficient rows are routing tiers,
  not models: the bundled table stops claiming thinking or image capability for
  them, and a live catalog row stays authoritative. `Fast` joins as the current
  name of `Performance`.
- Qoder treats a paid-continuation prompt (146 / `MODEL_PAID_CONFIRM_REQUIRED`) as
  a confirmation to send once per account, and only backs off if the retry is
  refused as well.
- Qoder keeps one business turn per question: tool steps share the request-set id,
  the terminal answer closes it once, auxiliary requests never register or close
  it, and a queue comment is polled every five seconds until the slot is released.
- Condensed reasoning seed covers more than DeepSeek V4.1 Flash: MiniMax M4 and
  GLM-5.4 are registered families, WorkBuddy carries it per model (thinking fields
  for most concrete Chat models, visible assistant content for its DeepSeek rows,
  nothing for the signed families or its dynamic routes), and CodeArts joins the
  marker-carried lines. Injection now survives resume and compaction too: a
  compaction checkpoint counts as conversation evidence, so a follow-up "继续" is
  seeded again, and a leading `developer` block no longer blocks insertion.
- The hub now registers on `plugins.bundle.config` instead of
  `plugins.row.config`. On the package's own page it sits above the component rows,
  so the settings are one click from the package card instead of two.

## 1.3.1 - 2026-12-03

Twenty-seven lines. The version number now matches upstream
`@eddyskywalker/dsh-chatgpt-subscription` 1.3.1: everything it changed on the
provider side between `v0.88.0` and `v1.3.1` is in here, on top of the eleven
lines and the corrections this fork carries on its own.

### Added

- Eleven more subscription lines, each with its own adapter, credential store,
  model catalog, host routes and settings card: `copilot`, `grok`, `sub2api`,
  `chatgpt-api`, `opencode-zen`, `longcat`, `qianfan-token-plan`,
  `xiaomi-mimo`, `tencent-tokenhub`, `alibaba-token-plan` and
  `volcengine-ark`. One line's sign-in failure, quota exhaustion or upstream
  outage does not touch the other twenty-six.
- OpenCode Go (`opencode-go`): sixteen lines now. A key pool over one live
  catalog, per-model protocol selection (Chat Completions, Responses, Anthropic
  Messages, Gemini `generateContent`), rotation by projected allowance pressure,
  the three allowance windows on the account card, and a settings page of its own.
- RelayOne keys became a pool: several `sk-` keys stored at rest, switched by
  hand, with the pre-pool single-key file projected as the primary account. No
  automatic rotation — a RelayOne token is billed per key — and a new key is
  verified against `/v1/models` before it is stored.
- Codex (`codex-chatgpt`): batch import of CPA ZIP and sub2api JSON account
  backups. Valid accounts join the existing pool and refresh, rotate and delete
  like any other; expired or disabled entries are skipped and counted.
- Claude (`claude-subscription`): a per-model output ceiling on the settings card
  — a smaller final `max_tokens`, thinking included, like the official
  `CLAUDE_CODE_MAX_OUTPUT_TOKENS` — and a separate prompt-cache tier for
  everything outside the main conversation.
- Claude API (`claude-api`): the single key became an encrypted account pool.
  Primary, round-robin and sticky rotation, 429 cooldown, endpoints carried per
  account, and the pre-pool credential projected as the primary row so existing
  installs keep working.
- Qoder (`qoder`): daily check-in, off by default — while it is off not one
  upstream request is sent — with the claimable campaigns listed in the settings
  card; in-place queue waiting instead of a rotation, per-account serialization,
  session-to-account affinity by `uid + model`, client-type neutralization,
  per-request cache diagnostics and a traffic guard.
- Shared kernel: `SessionEffortMemory` keeps auxiliary requests (compaction,
  Timeline reports, auto-review) on the reasoning effort the session's main turn
  used, and `reasoning-seed-replay` decides which historical
  `reasoning_content` may be replayed — the same line and the same model only,
  never another model's thinking.

### Fixed

- A pool store that resolved as unusable (a locked keyring at host start) is
  re-probed after a five-second cooldown instead of hiding every account until
  the storage setting changed; WorkBuddy reports `store-unreadable` rather than
  dropping its slice on a failed read.
- OpenCode Go claims the static-prefix ordering in `prompt-cache-policy`, so the
  bootstrap reminder sorts ahead of the user task like every other line.
- A Claude request is signed in the billing block only: the same characters
  quoted in history (a tool result, a pasted header) reach the wire unchanged,
  so the message stops being rewritten on every later request and the prefix
  cache matches again.
- A global-scoped system cache block no longer leaves an ephemeral marker on the
  last tool declaration, which upstream refused as "a global block was found
  after content with a narrower cache scope".
- Auxiliary requests (compaction, Timeline reports, auto-review) reuse the
  session's main-turn reasoning effort instead of falling back to a settings
  default, so their body matches the prefix the main turns cached; Kimi Code no
  longer answers a long-context compaction with 429.
- OpenCode Go keeps a tool's declared name across argument-only stream deltas
  that carry an empty name.
- OpenDesign adds the object root to all-object `oneOf` tool schemas on the wire
  copy, which the gateway requires even though every branch states it.
- Kimi Code drops a tool result no declared call answers instead of forwarding
  it, which the gateway rejects with "tool_call_id is not found".
- Qoder no longer answers its own identity sentence with a fabricated queue:
  upstream classifies third-party clients and the line now neutralizes the
  sentence at the wire, and the output ceiling it reports is clamped to 32K.
- A 429 is classified as an overload or as a rate limit before any rotation
  happens, so an account is only cooled when the upstream really is saturated.

### Changed

- The settings pages ride the platform's design system: radii come from
  `--dsw-radius-*`, the shared button is a rounded rect instead of a pill, the
  overview switch is the platform's 36×20 capsule (`--dsw-alias-switch-thumb`,
  `--dsw-alias-brand-primary`), focus rings use `--dsw-focus-ring-*`, code spans
  use `--ds-font-family-code`, and shadows use `--dsw-elevation-*`.
- Trimmed the package down to its provider-plugin core: twenty-seven subscription
  lines, the shared account pool, per-line proxies, quota cards and the Web
  settings hub. Everything that only rewrote harness behaviour was removed:
  progress updates, agent presets, plan mode, Code Mode, the dispatch ledger,
  the widget board, cache warmup, compaction routing, subagent authorization,
  the update check, Mermaid rendering, the tool-runaway guard and the media
  tools.
- Dropped the `aws-quick` and `antigravity-acp` lines, both of which depended on
  an external executable rather than a plain HTTP upstream.
- Package exports collapsed to `.` and `./client`; the probe scripts, their
  vitest config and the archived design documents are gone.
- Model catalogs followed upstream: Step Code reached its five-model plan, GLM
  Coding Plan picked up GLM-5.4, and every line's reasoning-effort ladder was
  re-checked against its own wire shape.
- The guides describe all twenty-seven lines (`docs/providers.md` has a section
  each), the protocol test matrix names a test file for every new line, and the
  offline suite covers them: 404 files, 5862 cases, no network and no live
  credential.
