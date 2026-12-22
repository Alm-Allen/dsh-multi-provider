import { DetailHint } from '../common/DetailHint.tsx'

type Props = {
  title: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

export function QoderSwitchRow({ title, hint, checked, disabled = false, onChange }: Props): React.JSX.Element {
  return (
    <label className="dsha-pref-row dshq-switch-row" data-disabled={disabled || undefined}>
      <span className="dshq-switch-text">
        <strong>{title}</strong>
        {hint !== undefined && hint !== '' && <DetailHint>{hint}</DetailHint>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="dsha-switch"
        aria-label={title}
        checked={checked}
        disabled={disabled}
        onChange={(event) => { onChange(event.target.checked) }}
      />
    </label>
  )
}
