# Changelog

All notable changes to this package are recorded here.

## Unreleased

### Added

- OpenCode Go (`opencode-go`): sixteen lines now. A key pool over one live
  catalog, per-model protocol selection (Chat Completions, Responses, Anthropic
  Messages, Gemini `generateContent`), rotation by projected allowance pressure,
  the three allowance windows on the account card, and a settings page of its own.
- RelayOne keys became a pool: several `sk-` keys stored at rest, switched by
  hand, with the pre-pool single-key file projected as the primary account. No
  automatic rotation — a RelayOne token is billed per key — and a new key is
  verified against `/v1/models` before it is stored.

### Fixed

- A pool store that resolved as unusable (a locked keyring at host start) is
  re-probed after a five-second cooldown instead of hiding every account until
  the storage setting changed; WorkBuddy reports `store-unreadable` rather than
  dropping its slice on a failed read.
- OpenCode Go claims the static-prefix ordering in `prompt-cache-policy`, so the
  bootstrap reminder sorts ahead of the user task like every other line.

### Changed

- The settings pages ride the platform's design system: radii come from
  `--dsw-radius-*`, the shared button is a rounded rect instead of a pill, the
  overview switch is the platform's 36×20 capsule (`--dsw-alias-switch-thumb`,
  `--dsw-alias-brand-primary`), focus rings use `--dsw-focus-ring-*`, code spans
  use `--ds-font-family-code`, and shadows use `--dsw-elevation-*`.
- Trimmed the package down to its provider-plugin core: fifteen subscription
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
