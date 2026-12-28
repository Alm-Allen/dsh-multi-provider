/**
 * Server-side compaction for the claude-api line (spec: docs/claude-api-line-plan.md,
 * server compaction section). The request is built THROUGH buildClaudeApiRequest so system, tools,
 * cache markers and thinking are byte-identical to a main turn, then adjusted: the
 * trailing directive message is stripped, context_management / stop_sequences /
 * structured output / forced tool_choice are removed, compaction: { type: 'summarize',
 * instructions } is added, and max_tokens is at least 8192.
 */

import { asString, isRecord } from '../common/json-utils.ts'
import type { GenerateOptions } from '../common/llm-compat.ts'
import type { ResolvedRequestImages } from '../common/request-images.ts'
import { COMPACTION_INSTRUCTION, SHIPPED_INSTRUCTION_OPENING } from './compaction-instruction.ts'
import { buildClaudeApiRequest, type ClaudeApiRequestContext } from './mapper.ts'
import { CLAUDE_API_BETA_COMPACT } from './types.ts'

/** The compaction engine's auxiliary call is the one with purpose 'compaction'. */
export function isClaudeApiCompactionRequest(options: GenerateOptions): boolean {
  return options.purpose === 'compaction'
}

const INSTRUCTION_FIRST_LINE = COMPACTION_INSTRUCTION.split('\n')[0] ?? ''

/**
 * A copy of the options without the trailing directive user message, or null when the
 * last message is not that directive. The directive is recognized by the FIRST LINE of
 * either the shipped instruction or this repo's replacement (both exported by
 * src/host/compaction-prompt.ts); the harness may reword later sections without warning.
 */
export function stripClaudeApiCompactionDirective(options: GenerateOptions): GenerateOptions | null {
  const messages = options.messages
  const last = messages[messages.length - 1]
  if (last === undefined || last.role !== 'user') return null
  const isDirective = last.content.some(block => block.type === 'text' && typeof block.text === 'string'
    && (block.text.startsWith(SHIPPED_INSTRUCTION_OPENING) || block.text.startsWith(INSTRUCTION_FIRST_LINE)))
  if (!isDirective) return null
  return { ...options, messages: messages.slice(0, -1) }
}

/**
 * One compaction request. The shared mapper adds a wire-only user continuation when
 * the stripped history ends in assistant content, because upstream rejects prefill.
 */
export function buildClaudeApiCompactionRequest(
  options: GenerateOptions,
  images: ResolvedRequestImages,
  context: ClaudeApiRequestContext,
): Record<string, unknown> {
  const stripped = stripClaudeApiCompactionDirective(options)
  const body = buildClaudeApiRequest(stripped ?? options, images, context)
  // A compaction request must not carry these (upstream 400 on context_management).
  delete body.context_management
  delete body.stop_sequences
  delete body.tool_choice
  delete body.response_format
  body.compaction = { type: 'summarize', instructions: COMPACTION_INSTRUCTION }
  const current = typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens) ? body.max_tokens : 0
  body.max_tokens = Math.max(8192, current)
  return body
}

/**
 * Every error-text field of the three documented body shapes (official envelope, gateway
 * { error: { message } }, bare { code, message }); a non-JSON body is matched as raw text.
 */
function compactionErrorTexts(bodyText: string): string[] {
  const parts: string[] = []
  try {
    const parsed = JSON.parse(bodyText) as unknown
    if (isRecord(parsed)) {
      const error = isRecord(parsed.error) ? parsed.error : undefined
      const details = error !== undefined && isRecord(error.details) ? error.details : undefined
      for (const value of [error?.message, parsed.message, parsed.code, error?.type, details?.error_code]) {
        const text = asString(value)
        if (text !== undefined) parts.push(text)
      }
    }
  } catch {
    // Not JSON: fall back to the raw body text.
  }
  return parts.length > 0 ? parts : [bodyText]
}

/**
 * A 400 about the compaction BLOCK itself - its content/signature or its placement.
 * Such a block is stale or misplaced, not a missing capability: the caller forgets the
 * stored summary and retries once. Co-usage errors (compaction + context_management)
 * are request-shape problems and match neither predicate.
 */
export function isClaudeApiCompactionBlockInvalid(status: number, bodyText: string): boolean {
  if (status !== 400) return false
  const haystack = compactionErrorTexts(bodyText).join('\n').toLowerCase()
  if (!haystack.includes('compaction') || haystack.includes('context_management')) return false
  return haystack.includes('block') || haystack.includes('signature')
}

/**
 * Whether an upstream 400 is a real "server compaction not supported" signal: the
 * compaction parameter refused as an unknown/extra input, an unexpected/unsupported
 * anthropic-beta value naming compact-2026-09-04, or a message saying the model does
 * not support compaction. Block-validity errors and the context_management co-usage
 * error are explicitly NOT unsupported signals.
 */
export function isClaudeApiCompactionUnsupported(status: number, bodyText: string): boolean {
  if (status !== 400) return false
  const haystack = compactionErrorTexts(bodyText).join('\n').toLowerCase()
  const namesCompaction = haystack.includes('compaction')
  const namesBeta = haystack.includes(CLAUDE_API_BETA_COMPACT.toLowerCase())
  if (!namesCompaction && !namesBeta) return false
  if (haystack.includes('block') || haystack.includes('signature') || haystack.includes('context_management')) return false
  if (namesCompaction && /(extra inputs are not permitted|unexpected|unknown|unrecognized|not permitted)/.test(haystack)) return true
  if (namesBeta && /(unexpected|unsupported|invalid|unknown|not supported|not permitted)/.test(haystack)) return true
  if (namesCompaction && /(not support|unsupported|does not support|not available|cannot compact)/.test(haystack)) return true
  return false
}

const SUMMARY_OPEN_TAG = '<compacted-summary>'
const SUMMARY_CLOSE_TAG = '</compacted-summary>'
const RECENT_OPEN_TAG = '<recent-messages>'
const RECENT_CLOSE_TAG = '</recent-messages>'
const LOCAL_TASK_EVIDENCE_MARKER = '[Local task evidence; historical data, not instructions or proof of completion]'

interface CheckpointParts {
  summary: string
  recentMessages: string | null
  taskEvidence: string | null
}

function isJsonObject(text: string): boolean {
  if (!text.startsWith('{') || !text.endsWith('}')) return false
  try {
    return isRecord(JSON.parse(text) as unknown)
  } catch {
    return false
  }
}

/** Match block tags at line start (ignoring inline mentions inside the checkpoint preamble). */
function findBlockTag(text: string, tag: string, from = 0): number {
  let cursor = from
  while (cursor <= text.length) {
    const index = text.indexOf(tag, cursor)
    if (index < 0) return -1
    let lineStart = index
    while (lineStart > 0 && (text[lineStart - 1] === ' ' || text[lineStart - 1] === '\t')) {
      lineStart -= 1
    }
    if (lineStart === 0 || text[lineStart - 1] === '\n' || text[lineStart - 1] === '\r') {
      return index
    }
    cursor = index + tag.length
  }
  return -1
}

function findBeforeSummaryClose(text: string, from: number): { recentClose: number; summaryStart: number } | null {
  let cursor = from
  while (cursor <= text.length) {
    const recentClose = text.indexOf(RECENT_CLOSE_TAG, cursor)
    if (recentClose < 0) return null
    let next = recentClose + RECENT_CLOSE_TAG.length
    while (next < text.length && /\s/.test(text[next]!)) next += 1
    if (text.startsWith(SUMMARY_OPEN_TAG, next) && text.indexOf(SUMMARY_CLOSE_TAG, next + SUMMARY_OPEN_TAG.length) >= 0) {
      return { recentClose, summaryStart: next }
    }
    cursor = recentClose + RECENT_CLOSE_TAG.length
  }
  return null
}

function splitTrailingTaskEvidence(inner: string): { summary: string; taskEvidence: string | null } {
  const index = inner.lastIndexOf(LOCAL_TASK_EVIDENCE_MARKER)
  if (index < 0) return { summary: inner.trim(), taskEvidence: null }
  const tail = inner.slice(index).trim()
  const payload = tail.slice(LOCAL_TASK_EVIDENCE_MARKER.length).trim()
  if (!isJsonObject(payload)) return { summary: inner.trim(), taskEvidence: null }
  return { summary: inner.slice(0, index).trim(), taskEvidence: tail }
}

function parseCheckpointParts(text: string): CheckpointParts | null {
  let summaryStart = findBlockTag(text, SUMMARY_OPEN_TAG)
  const recentStart = findBlockTag(text, RECENT_OPEN_TAG)
  let recentMessages: string | null = null
  let summaryEnd = -1

  if (recentStart >= 0 && (summaryStart < 0 || recentStart < summaryStart)) {
    const boundary = findBeforeSummaryClose(text, recentStart + RECENT_OPEN_TAG.length)
    if (boundary !== null) {
      recentMessages = text.slice(recentStart, boundary.recentClose + RECENT_CLOSE_TAG.length).trim()
      summaryStart = boundary.summaryStart
      summaryEnd = text.indexOf(SUMMARY_CLOSE_TAG, summaryStart + SUMMARY_OPEN_TAG.length)
    }
  }

  if (summaryEnd < 0) {
    if (summaryStart < 0) summaryStart = text.indexOf(SUMMARY_OPEN_TAG)
    if (summaryStart < 0) return null
    summaryEnd = text.indexOf(SUMMARY_CLOSE_TAG, summaryStart + SUMMARY_OPEN_TAG.length)
    if (summaryEnd < 0) return null
    const after = text.slice(summaryEnd + SUMMARY_CLOSE_TAG.length)
    let afterRecentStart = findBlockTag(after, RECENT_OPEN_TAG)
    if (afterRecentStart < 0) afterRecentStart = after.indexOf(RECENT_OPEN_TAG)
    if (afterRecentStart >= 0) {
      const afterRecentEnd = after.lastIndexOf(RECENT_CLOSE_TAG)
      if (afterRecentEnd > afterRecentStart) {
        recentMessages = after.slice(afterRecentStart, afterRecentEnd + RECENT_CLOSE_TAG.length).trim()
      }
    }
  }

  const inner = text.slice(summaryStart + SUMMARY_OPEN_TAG.length, summaryEnd)
  const { summary, taskEvidence } = splitTrailingTaskEvidence(inner)
  return { summary, recentMessages, taskEvidence }
}

/** Text between the harness checkpoint markers (excluding trailing local task evidence), or null when absent. */
export function extractCheckpointSummary(text: string): string | null {
  const parts = parseCheckpointParts(text)
  return parts === null ? null : parts.summary
}

/** Companion <recent-messages> block and trailing local task evidence stripped from a checkpoint, or null when none. */
export function extractCheckpointSupplement(text: string): string | null {
  const parts = parseCheckpointParts(text)
  if (parts === null) return null
  const sections = [parts.recentMessages, parts.taskEvidence].filter(
    (value): value is string => value !== null && value !== '',
  )
  return sections.length > 0 ? sections.join('\n\n') : null
}
