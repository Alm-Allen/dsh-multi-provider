/**
 * The compaction directive the Claude API line restates server-side.
 *
 * This file is what survived of the former `host/compaction-prompt.ts`: the thin
 * build keeps only the constants the Claude API adapter needs to recognise the
 * directive DSH ships and to send its own, not the `llm/stream` splice that used
 * to rewrite the final message for every other line.
 *
 * @module dsh-multi-provider/host/claude-api/compaction-instruction
 */

/**
 * First line of the directive DSH ships.
 *
 * Matched as a prefix rather than the whole text: the harness owns that
 * constant and may reword its later sections without warning, and a matcher
 * pinned to the full string would silently stop replacing anything.
 */
export const SHIPPED_INSTRUCTION_OPENING =
  'You are now acting as a compaction engine for this AI coding assistant.'

/** Marker the harness wraps a prior checkpoint in; the replacement must keep folding it. */
export const PRIOR_CHECKPOINT_OPEN_TAG = '<compacted-summary>'

/** The replacement directive. */
export const COMPACTION_INSTRUCTION = [
  'You are about to run out of context. Create a handoff summary for the model that will resume this work after the earlier conversation is cleared.',
  '',
  '--- This message is a direct task, not part of the conversation above ---',
  '',
  'Do not impose rigid section headings; let the shape follow the task. Write it in the same language the conversation has been using — do not switch to English just because these instructions happen to be in English.',
  '',
  'Make the summary self-sufficient: the next turn will see only this summary, so every assistant message, tool call, and tool result above will be gone. Preserve what you genuinely need to continue:',
  '',
  '- What the latest request is actually asking for, and any ambiguity you have already resolved. Do not re-transcribe it: whatever fits is kept verbatim in the messages that survive, though those are size-capped.',
  '- The instructions and constraints currently in force: user preferences, project rules, environment and tooling limits. Keep decisions you have already settled (what you chose and why) separate from questions still open, so the next turn neither reopens a closed choice nor treats an undecided point as decided.',
  '- What has actually been done, at high fidelity: the exact commands run, the exact file paths touched, and whether each succeeded or failed — and the RESULTS themselves, not just the commands. Keep the concrete values returned, the key lines or error text, the schema or signature a lookup revealed: re-running to recover them may be slow or impossible, and the file may have changed since. Keep only the final working version of any code; drop intermediate attempts and already-resolved errors.',
  '- What you still do not know: context the next step depends on that this conversation never established — files or paths referenced but not yet read, schemas or APIs assumed but unseen, questions the user has not answered. Name these gaps so the next turn goes and checks them instead of assuming.',
  '- The forward plan. Right now you hold more context on this task than you ever will again; the next turn resumes with less, so the plan you commit here is the one it will follow. Give the exact next command or tool call, but do not stop at the next step: set out the remaining sequence, the decisions you have already made for those steps, the obstacles you can already foresee and how you mean to handle them, and any work you can commit to now.',
  '',
  'Rules:',
  '- Preserve exact file paths, commands, error strings, identifiers, numeric values, function signatures, and syntax fragments verbatim, even when the surrounding prose is translated.',
  '- Capture user feedback and explicit instructions faithfully, especially corrections: a correction that is lost comes back as the same mistake.',
  '- Do NOT mention this summarization request or that the context was compacted.',
  '- Output only the checkpoint text: do not call any tool or take any other action.',
  `- If the conversation already contains a ${PRIOR_CHECKPOINT_OPEN_TAG} block, it is a PRIOR checkpoint. Do not copy it forward verbatim: preserve still-true facts, drop stale ones, and merge newer information into a single consolidated summary.`,
].join('\n')
