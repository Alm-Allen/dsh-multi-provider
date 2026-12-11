/**
 * The condensed-reasoning-seed switch, drawn inside the composer's model menu.
 *
 * Which menu: the platform appends this slot below the model and reasoning rows
 * (`conversation.input.model.options`, a session-scoped list owned by
 * `ui-model-selection`). It is the same seat the Agent Team toggle uses, so the
 * new row inherits the menu's keyboard navigation and its open/close plumbing.
 *
 * What it governs: one plugin-wide value, not a per-session choice. Everything
 * else in that menu belongs to the Session (the model, the effort, the Team
 * mode), so the row says so in its own hint rather than pretending otherwise.
 * DSH exposes no session-scoped settings seam, and the seed is decided per
 * request anyway.
 *
 * Where the value lives: this plugin's own Config entry, handed to the browser
 * as a shared form (`configForms`) keyed by the loader entry id — the row id
 * from `cordis.patch.yml`, not the package name.
 *
 * The switch writes and then reads the value back from the Host: a field the
 * accepted document does not echo never happened, and the row says so instead
 * of leaving a switch flipped that no request will honour.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

/** The row id from `cordis.patch.yml` — the settings namespace of this plugin. */
export const SETTINGS_ENTRY_ID = 'dsh-multi-provider'

/** Field name shared with the Host schema in `src/index.ts`. */
export const REASONING_SEED_FIELD = 'reasoningSeed'

/** The slice of the plugin's config this control reads. */
export interface SeedSettingsSection {
  reasoningSeed?: boolean
}

/** The shared form the settings service hands out, narrowed to what this control uses. */
export interface ConfigFormSnapshotLike<T> {
  status: 'loading' | 'ready' | 'unavailable'
  value: T | undefined
  writable: boolean
}

export interface ConfigFormLike<T> {
  getSnapshot(): ConfigFormSnapshotLike<T>
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<boolean>
}

export interface ConfigFormsLike {
  get<T>(entryId: string): ConfigFormLike<T>
}

/** What the settings service looks like through `ctx.reflect.get`: possibly absent. */
export type ConfigFormsGetter = () => ConfigFormsLike | undefined

/** Copy this control needs; supplied by the registration, which resolves the namespace. */
export interface SeedSwitchCopy {
  readonly title: string
  /** The tooltip behind the row's info mark: what the switch does and does not do. */
  readonly description: string
  /** Shown only after a write the Host did not absorb. */
  readonly failed: string
  /** Shown only when this host cannot read the plugin's configuration at all. */
  readonly unavailable: string
}

/** Running state of one shared form, as React values. */
export interface SeedFormState {
  readonly enabled: boolean
  readonly disabled: boolean
  /**
   * Status message to draw under the title, or `undefined` for the normal state.
   *
   * The row carries no standing description: it sits among the model and effort
   * rows, which are one line each, and a sentence under a switch there reads as
   * clutter. Only something that needs saying — a refused write, a host with no
   * settings service — gets a line of its own.
   */
  readonly message: string | undefined
  readonly toggle: () => void
  readonly saving: boolean
  readonly failed: boolean
  readonly unavailable: boolean
}

/**
 * Subscribe to one shared form and expose the seed switch's state.
 *
 * Written here rather than shared because it is the only place in this bundle
 * that reads a form: the lines' own settings are HTTP routes, not Config fields.
 * @param configForms - Read the settings service; absent on a host without one.
 * @param copy - Localized text for the hint line.
 * @returns the switch state, or `undefined` when the host has no settings service.
 */
export function useSeedSwitch(configForms: ConfigFormsGetter, copy: SeedSwitchCopy): SeedFormState | undefined {
  // One form per service instance: the service itself caches by entry id, and
  // deriving it keeps the subscription and the write queue shared with every
  // other reader of this entry instead of opening a second one per render.
  const form = useMemo(
    () => configForms()?.get<SeedSettingsSection>(SETTINGS_ENTRY_ID),
    [configForms],
  )
  const [snapshot, setSnapshot] = useState<ConfigFormSnapshotLike<SeedSettingsSection> | undefined>(() => form?.getSnapshot())
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (form === undefined) {
      setSnapshot(undefined)
      return
    }
    setSnapshot(form.getSnapshot())
    return form.subscribe(() => setSnapshot(form.getSnapshot()))
  }, [form])

  const enabled = snapshot?.value?.reasoningSeed === true
  const unavailable = snapshot?.status === 'unavailable'
  const toggle = useCallback((): void => {
    if (form === undefined) return
    setSaving(true)
    setFailed(false)
    const next = !enabled
    void form.set(REASONING_SEED_FIELD, next).then((accepted) => {
      // The accepted value has to come back from the Host: a write the document
      // did not absorb leaves the switch where the reader last saw it and says so.
      setFailed(!accepted || form.getSnapshot().value?.reasoningSeed !== next)
    }, (error: unknown) => {
      setFailed(true)
      if (error !== undefined) return
    }).finally(() => { setSaving(false) })
  }, [form, enabled])

  if (form === undefined) return undefined
  return {
    enabled,
    disabled: saving || unavailable || snapshot?.writable === false,
    message: unavailable ? copy.unavailable : failed ? copy.failed : undefined,
    toggle,
    saving,
    failed,
    unavailable,
  }
}
