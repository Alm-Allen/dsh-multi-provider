/**
 * The condensed-reasoning-seed switch, drawn inside the composer's model menu.
 *
 * Which menu: the platform appends this slot below the model and reasoning rows
 * (`conversation.input.model.options`, a session-scoped list owned by
 * `ui-model-selection`). It is the same seat the Agent Team toggle uses.
 *
 * What it governs: one Session's value. The slot supplies `sessionId`, and the
 * Host stores the override keyed by that id; a Session that never chose a value
 * follows the plugin Config default. The seed is still decided per request, so a
 * change affects later requests, not one already in flight.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ROUTE_PREFIX } from '../../compat.ts'

/** One row's localized copy. */
export interface SeedSwitchCopy {
  readonly title: string
  /** The tooltip behind the row's info mark: what the switch does and does not do. */
  readonly description: string
  /** Shown only after a write the Host did not absorb. */
  readonly failed: string
  /** Shown only when this host cannot read the Session setting at all. */
  readonly unavailable: string
}

/** Running state of one Session's switch, as React values. */
export interface SeedFormState {
  readonly enabled: boolean
  readonly disabled: boolean
  /** A state message, or `undefined` for the normal one-line row. */
  readonly message: string | undefined
  readonly toggle: () => void
  readonly saving: boolean
  readonly failed: boolean
  readonly unavailable: boolean
}

interface SeedStatus {
  readonly enabled: boolean
  readonly defaultEnabled: boolean
}

interface ApiEnvelope<T> {
  readonly ok: boolean
  readonly value?: T
  readonly error?: { readonly message?: string }
}

async function requestSeed(sessionId: string, init?: RequestInit): Promise<SeedStatus> {
  const response = await fetch(`${ROUTE_PREFIX}/reasoning-seed?sessionId=${encodeURIComponent(sessionId)}`, {
    ...init,
    credentials: 'same-origin',
  })
  const envelope = await response.json() as ApiEnvelope<SeedStatus>
  if (!response.ok || !envelope.ok || envelope.value === undefined) {
    throw new Error(envelope.error?.message ?? `Request failed (${response.status})`)
  }
  return envelope.value
}

/**
 * Read and write one Session's seed switch.
 *
 * The Host route is the source of truth: a write is only accepted after the
 * response echoes the value, so the row never shows a switch the Store refused.
 * @param sessionId - the Session whose override this row edits.
 * @param copy - localized state messages.
 * @returns the switch state, or `undefined` while the Session id is unavailable.
 */
export function useSeedSwitch(sessionId: string | undefined, copy: SeedSwitchCopy): SeedFormState | undefined {
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (sessionId === undefined || sessionId === '') {
      setLoading(false)
      setUnavailable(true)
      return
    }
    let cancelled = false
    setLoading(true)
    setUnavailable(false)
    setFailed(false)
    void requestSeed(sessionId).then((status) => {
      if (cancelled) return
      setEnabled(status.enabled)
      setLoading(false)
    }, () => {
      if (cancelled) return
      setUnavailable(true)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [sessionId])

  const toggle = useCallback((): void => {
    if (sessionId === undefined || sessionId === '' || saving) return
    const next = !enabled
    setSaving(true)
    setFailed(false)
    void requestSeed(sessionId, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, enabled: next }),
    }).then((status) => {
      if (!mounted.current) return
      setEnabled(status.enabled)
      setFailed(status.enabled !== next)
    }, () => {
      if (!mounted.current) return
      setFailed(true)
    }).finally(() => {
      if (mounted.current) setSaving(false)
    })
  }, [enabled, saving, sessionId])

  if (sessionId === undefined || sessionId === '') return undefined
  return {
    enabled,
    disabled: loading || saving || unavailable,
    message: unavailable ? copy.unavailable : failed ? copy.failed : undefined,
    toggle,
    saving,
    failed,
    unavailable,
  }
}
