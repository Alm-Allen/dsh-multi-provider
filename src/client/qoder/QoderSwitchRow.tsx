/**
 * 设置开关行：标题与说明在左、开关在右，整行是一个 label，点文字也能切换。
 *
 * 开关样式住在本线路的 styles.ts（.dshq-switch）而不是共享样式表：本包没有共享的
 * switch 样式，为一个开关去动别的线路的样式表只会让样式归属变糊。
 */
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
        {hint !== undefined && hint !== '' && <span className="dsha-muted">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="dshq-switch"
        aria-label={title}
        checked={checked}
        disabled={disabled}
        onChange={(event) => { onChange(event.target.checked) }}
      />
    </label>
  )
}
