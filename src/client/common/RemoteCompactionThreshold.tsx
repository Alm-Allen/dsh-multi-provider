import { useEffect, useId, useState } from 'react'
import { DEFAULT_COMPACTION_THRESHOLD_PERCENT, isCompactionThresholdPercent } from '../../shared/compaction-threshold.ts'
import { DetailHint } from './DetailHint.tsx'
import { useLineDict } from './line-locale.ts'
import { NS_REMOTE_COMPACTION, zh } from './remote-compaction-locales.ts'

interface RemoteCompactionThresholdProps {
  percent?: number | null
  disabled: boolean
  codex?: boolean
  serverCompaction?: boolean
  onSave(percent: number | null): void
}

export function RemoteCompactionThreshold({ percent, disabled, codex, serverCompaction, onSave }: RemoteCompactionThresholdProps) {
  const t = useLineDict(NS_REMOTE_COMPACTION, zh)
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  // 只在宿主确认新值后清空草稿，保存失败时保留输入
  useEffect(() => setDraft(null), [percent])

  const saved = percent ?? (codex ? null : DEFAULT_COMPACTION_THRESHOLD_PERCENT)
  const input = draft ?? String(saved ?? '')
  const parsed = Number(input)
  const invalid = draft !== null && (!/^\d+$/.test(input) || !isCompactionThresholdPercent(parsed))
  const inactive = disabled || serverCompaction === false
  const canSave = !inactive && !invalid && draft !== null && parsed !== saved
  let hint: string = t.thresholdHint
  if (codex) hint = t.thresholdCodexHint
  if (serverCompaction !== undefined) hint = t.thresholdApiHint

  return <div className="dsha-pref-row">
    <div>
      <strong><label htmlFor={id}>{t.thresholdLabel}</label></strong>
      <DetailHint>{hint}</DetailHint>
      {serverCompaction === false && <span className="dsha-muted">{t.thresholdDisabled}</span>}
    </div>
    <div>
      <div className="dsha-capacity-control">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          step={1}
          value={input}
          placeholder={codex ? t.thresholdAutomatic : undefined}
          disabled={inactive}
          aria-label={`${t.thresholdLabel} (%)`}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onChange={event => setDraft(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (canSave) onSave(parsed)
          }}
        />
        <small>%</small>
        <button type="button" className="dsha-context-save" disabled={!canSave} onClick={() => onSave(parsed)}>{t.thresholdSave}</button>
        <button
          type="button"
          className="dsha-context-save dsha-context-reset"
          disabled={inactive || (percent == null && draft === null)}
          onClick={() => {
            if (percent == null) setDraft(null)
            else onSave(null)
          }}
        >{t.thresholdReset}</button>
      </div>
      {invalid && <p className="dsha-error" id={`${id}-error`} role="alert">{t.thresholdInvalid}</p>}
    </div>
  </div>
}
