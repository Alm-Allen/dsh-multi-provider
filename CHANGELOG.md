# Changelog

All notable changes to this package are recorded here.

## Unreleased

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
