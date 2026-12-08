/**
 * The hub's one bundle-wide switch, drawn above the provider cards.
 *
 * It is not a line's setting: it governs DeepSeek V4.1 Flash wherever that model
 * is served, so it belongs to the page rather than to any card. The value lives
 * in this plugin's own Config entry, which the Plugins page hands the browser as
 * a shared form (`configForms`) keyed by the loader entry id — the row id from
 * `cordis.patch.yml`, not the package name.
 *
 * The switch writes and then reads the value back from the Host: a field the
 * accepted document does not echo never happened, and the card says so instead
 * of leaving a switch flipped that no request will honour.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

/** The row id from `cordis.patch.yml` — the settings namespace of this plugin. */
export const SETTINGS_ENTRY_ID = 'dsh-multi-provider'

/** Field name shared with the Host schema in `src/index.ts`. */
export const REASONING_SEED_FIELD = 'deepseekV41FlashReasoningSeed'

/** The slice of the plugin's config this card reads. */
export interface HubSettingsSection {
  deepseekV41FlashReasoningSeed?: boolean
}

/** The shared form the settings service hands out, narrowed to what this card uses. */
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

export interface HubGlobalSettingsProps {
  /** Absent on a host whose settings service never arrived; the card then renders nothing. */
  readonly configForms: ConfigFormsLike | undefined
  readonly t: (key: 'seedTitle' | 'seedHint' | 'seedFailed' | 'seedUnavailable') => string
}

/**
 * Subscribe to one shared form as a React value.
 *
 * Written here rather than shared because it is the only place in this bundle
 * that reads a form: the lines' own settings are HTTP routes, not Config fields.
 */
function useFormSnapshot<T>(form: ConfigFormLike<T>): ConfigFormSnapshotLike<T> {
  const snapshot = useCallback(() => form.getSnapshot(), [form])
  const [value, setValue] = useState<ConfigFormSnapshotLike<T>>(snapshot)
  useEffect(() => {
    setValue(snapshot())
    return form.subscribe(() => setValue(snapshot()))
  }, [form, snapshot])
  return value
}

export function HubGlobalSettings({ configForms, t }: HubGlobalSettingsProps): React.JSX.Element | null {
  // One form per service instance: the service itself caches by entry id, and
  // deriving it keeps the subscription and the write queue shared with every
  // other reader of this entry instead of opening a second one per render.
  const form = useMemo(
    () => configForms?.get<HubSettingsSection>(SETTINGS_ENTRY_ID),
    [configForms],
  )
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  // A host whose settings service never arrived shows no switch at all: a control
  // that cannot write is worse than no control.
  if (form === undefined) return null
  return <HubGlobalSettingsBody form={form} t={t} saving={saving} setSaving={setSaving} failed={failed} setFailed={setFailed} />
}

function HubGlobalSettingsBody({ form, t, saving, setSaving, failed, setFailed }: {
  readonly form: ConfigFormLike<HubSettingsSection>
  readonly t: HubGlobalSettingsProps['t']
  readonly saving: boolean
  readonly setSaving: (value: boolean) => void
  readonly failed: boolean
  readonly setFailed: (value: boolean) => void
}): React.JSX.Element {
  const snapshot = useFormSnapshot(form)
  const enabled = snapshot.value?.deepseekV41FlashReasoningSeed === true
  const unavailable = snapshot.status === 'unavailable'
  const disabled = saving || unavailable || snapshot.writable === false

  const toggle = async (next: boolean): Promise<void> => {
    setSaving(true)
    setFailed(false)
    const accepted = await form.set(REASONING_SEED_FIELD, next)
    // The accepted value has to come back from the Host: a write the document did
    // not absorb leaves the switch where the reader last saw it and says so.
    setFailed(!accepted || form.getSnapshot().value?.deepseekV41FlashReasoningSeed === !next)
    setSaving(false)
  }

  return <div className="dsh-hub-global" data-unavailable={unavailable}>
    <span className="dsh-hub-global-copy">
      <span className="dsh-hub-global-name">{t('seedTitle')}</span>
      <span className="dsh-hub-global-hint">{unavailable ? t('seedUnavailable') : failed ? t('seedFailed') : t('seedHint')}</span>
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={t('seedTitle')}
      className="dsh-hub-switch"
      disabled={disabled}
      onClick={() => { void toggle(!enabled) }}
    />
  </div>
}
