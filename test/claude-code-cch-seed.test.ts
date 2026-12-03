/**
 * The cch seed reproduces a Claude Code request byte for byte.
 *
 * Ported from the upstream `claude-code-cch-seed` test, trimmed to the surface
 * this repository ships.
 *
 * Dropped, because the seed finder is a capture/verify script and this
 * repository has no `scripts/` directory at all: "extracts uint64 immediates
 * from REX.W movabs instructions" (`x64MovabsSeedCandidates`), the
 * capture-metadata half of "rejects a wrong seed and mismatched capture
 * metadata" (`sampleFromCapture`), and "does not accept a single request as
 * sufficient evidence" (`selectCchSeed`'s two-capture guard).
 *
 * The two properties those cases protected are asserted here directly against
 * `src/host/common/claude-code-cch.ts`: one seed reproduces distinct bodies byte
 * for byte, a wrong seed does not, and signing rewrites the `system[0]` billing
 * block only.
 */
import { describe, expect, it } from 'vitest'
import {
  CLAUDE_CODE_CCH_PATTERN,
  claudeCodeCchToken,
  signClaudeCodeCch,
  signClaudeCodeRequest,
} from '../src/host/common/claude-code-cch.ts'

/** The capture-backed seed, and one candidate a finder has to reject. */
const seed = 0x4d659218e32a3268n
const wrongSeed = 0x6e52736ac806831en

const BILLING = 'x-anthropic-billing-hdr: cch=00000;'

function payload(text: string): Record<string, unknown> {
  return {
    system: [{ type: 'text', text: BILLING }],
    model: 'claude-test',
    max_tokens: 128,
    messages: [{ role: 'user', content: text }],
  }
}

/** The token a capture of `payload(text)` signed with `candidate` carries. */
function capturedToken(text: string, candidate: bigint): string {
  return claudeCodeCchToken(JSON.stringify(payload(text)), candidate)
}

function tokenOf(body: string): string {
  const match = CLAUDE_CODE_CCH_PATTERN.exec(body)
  if (match === null) throw new Error('no cch token in ' + body)
  return match[1]!
}

describe('Claude Code cch seed', () => {
  it('reproduces two distinct bodies byte for byte with one seed', () => {
    const roundTrips = ['first', 'second'].map((text) => {
      const body = JSON.stringify(payload(text))
      return signClaudeCodeRequest(payload(text), seed) === body.replace('cch=00000', 'cch=' + capturedToken(text, seed))
    })
    expect(roundTrips).toEqual([true, true])
    // Both entry points put the same five characters in the same place.
    for (const text of ['first', 'second']) {
      expect(signClaudeCodeCch(JSON.stringify(payload(text)), seed)).toBe(signClaudeCodeRequest(payload(text), seed))
    }
  })

  it('rejects a seed that does not reproduce the capture', () => {
    const captured = signClaudeCodeRequest(payload('first'), seed)
    expect(tokenOf(captured)).toBe(capturedToken('first', seed))
    expect(capturedToken('first', wrongSeed)).not.toBe(tokenOf(captured))
    expect(capturedToken('first', 1n)).not.toBe(tokenOf(captured))
    // A wrong seed rewrites the body differently, so a candidate never round-trips.
    expect(signClaudeCodeRequest(payload('first'), wrongSeed)).not.toBe(captured)
  })

  it('rewrites the system[0] billing block and nothing else', () => {
    const withHistory = {
      system: [
        { type: 'text', text: BILLING },
        { type: 'text', text: 'x-anthropic-billing-hdr: cc_version=2.1.330; cc_entrypoint=cli;' },
      ],
      model: 'claude-test',
      max_tokens: 128,
      messages: [
        { role: 'user', content: 'read this back' },
        { role: 'user', content: [{ type: 'tool_result', content: 'x-anthropic-billing-hdr: ' + BILLING }] },
      ],
    }
    const signed = signClaudeCodeRequest(withHistory, seed)
    const token = claudeCodeCchToken(JSON.stringify(withHistory), seed)
    const parsed = JSON.parse(signed) as {
      system: Array<{ text: string }>
      messages: Array<{ content: unknown }>
    }
    expect(parsed.system[0]!.text).toBe(BILLING.replace('cch=00000', 'cch=' + token))
    // The same characters outside the block reach the wire unchanged.
    expect(parsed.system[1]!.text).toBe('x-anthropic-billing-hdr: cc_version=2.1.330; cc_entrypoint=cli;')
    expect(parsed.messages[1]!.content).toEqual([{ type: 'tool_result', content: 'x-anthropic-billing-hdr: ' + BILLING }])
    // Only five characters moved: the serialized request keeps its length.
    expect(signed).toHaveLength(JSON.stringify(withHistory).length)
    // A body whose billing block carries no placeholder is not signed at all,
    // even when a history message quotes one.
    const noBlock = JSON.stringify({
      system: [{ type: 'text', text: 'plain instructions' }],
      model: 'claude-test',
      max_tokens: 128,
      messages: [{ role: 'user', content: 'x-anthropic-billing-hdr: cch=00000;' }],
    })
    expect(signClaudeCodeCch(noBlock, seed)).toBe(noBlock)
  })
})
