/**
 * Tests for the delegated-session lookup the Claude line hands its adapter.
 *
 * The property: a verdict about "is this Session a subagent's" must come from
 * DURABLE Session data (`origin`/`delegationDepth` recorded when the child
 * Session is created), and anything unreadable must count as a main conversation.
 * The direction of the fallback is the point: demoting a main turn to the shorter
 * cache tier costs real cache hits, while leaving a subagent on the longer tier
 * only costs a little.
 */

import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { delegatedSessionLookup } from '../src/index.ts'

/** A context whose only service is the one named, or a throwing lookup. */
function ctxWith(agents: unknown, throws = false): Context {
  return {
    get: (name: string) => {
      if (throws) throw new Error('ctx disposed')
      return name === 'agents' ? agents : undefined
    },
  } as unknown as Context
}

/** The agents service double: `get` answers with whatever the map holds. */
function agentsService(sessions: Map<string, unknown>): unknown {
  return { get: (sessionId: string) => sessions.get(sessionId) }
}

function agentWith(header: Record<string, unknown> | undefined): unknown {
  return { session: { header } }
}

describe('Claude delegated session lookup', () => {
  it('reads the durable header: a subagent origin or a non-zero depth is delegated', () => {
    const lookup = delegatedSessionLookup(ctxWith(agentsService(new Map<string, unknown>([
      ['child-origin', agentWith({ origin: 'subagent', delegationDepth: 1 })],
      ['child-depth', agentWith({ delegationDepth: 2 })],
      ['main', agentWith({ delegationDepth: 0 })],
      ['main-no-header-fields', agentWith({ isSeeded: false })],
    ]))))
    expect(lookup('child-origin')).toBe(true)
    expect(lookup('child-depth')).toBe(true)
    expect(lookup('main')).toBe(false)
    expect(lookup('main-no-header-fields')).toBe(false)
  })

  it('treats everything it cannot read as a main conversation', () => {
    const lookup = delegatedSessionLookup(ctxWith(agentsService(new Map<string, unknown>([['main', agentWith({})]]))))
    // An id the registry does not hold — a finished subagent, or another host's
    expect(lookup('not-live-here')).toBe(false)
    // An agents service whose entries expose no Session header
    const headerless = delegatedSessionLookup(ctxWith({ get: () => ({}) }))
    expect(headerless('anything')).toBe(false)
  })

  it('answers "main" when the host has no agents service at all', () => {
    expect(delegatedSessionLookup(ctxWith(undefined))('session')).toBe(false)
    expect(delegatedSessionLookup(ctxWith({ get: 'not a function' }))('session')).toBe(false)
  })

  it('answers "main" instead of throwing when the service cannot be read', () => {
    expect(delegatedSessionLookup(ctxWith(undefined, true))('session')).toBe(false)
    const throwingGet = delegatedSessionLookup(ctxWith({ get: () => { throw new Error('disposed') } }))
    expect(throwingGet('session')).toBe(false)
  })
})
