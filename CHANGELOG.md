# Changelog

All notable changes to this package are recorded here.

## Unreleased

### Changed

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
