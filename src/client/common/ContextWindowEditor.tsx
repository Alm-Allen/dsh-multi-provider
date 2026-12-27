/**
 * The shared "model context windows" block every provider settings card renders.
 *
 * This is the C design from ui-demo/context-window-dsh.html: one DSH editing
 * surface per section — 20px radius, --dsw-alias-bg-module-platform fill, field
 * labels above 32px inputs, and one editor footer for the whole group.
 *
 * Everything the rows and callbacks need is the whole interface: the editor
 * parses, seeds and stores nothing. The per-line hooks own drafts and network.
 */
import { BrandMark } from '../hub/brand-icons.tsx'
import { modelRowMark } from './model-vendors.ts'
import { DetailHint } from './DetailHint.tsx'
import { useState } from 'react'
import { formatModelDisplayName } from '../../shared/model-display-name.ts'
import { formatCapacity } from './format.ts'

export interface ContextWindowRow {
  /** Model id: the row key, the name's tooltip, and what the callbacks receive. */
  id: string
  name: string
  /** The free-text draft the card owns. The editor never parses it or falls back. */
  draft: string
  /** Effective saved window (catalog default or stored override); the baseline for dirty detection. */
  contextWindow: number
  /** Catalog window, shown as the per-row 目录默认 caption. */
  defaultContextWindow: number
  /** Optional legacy figure shown beside the name; kept for cards that classify it. */
  meta?: string
  /** `aria-label` of this row's input; the one card that labels it with nothing omits it. */
  inputLabel?: string
  /** Whether the host stores an override for this model. */
  hasOverride: boolean
  /** True while this row's save or restore request is in flight. */
  saving: boolean
}

export interface ContextWindowLabels {
  fieldLabel?: string
  helpLabel?: string
  /** Unit rendered after every capacity input. */
  tokens: string
  save: string
  saving: string
  reset: string
  resetAll: string
  /** Sentence shown while no enabled model has a row. */
  empty: string
}

/** The slice of a line's status payload the draft seeding reads. */
export interface ContextWindowStatus {
  models: readonly { id: string; defaultContextWindow: number }[]
  contextWindowOverrides: Record<string, number>
}

/**
 * Seed one draft per model from a status payload, so the input shows the stored
 * override and falls back to the catalog length.
 *
 * Run after a model toggle too: a model that was just enabled has no draft yet,
 * and only enabled models get a row — without this, its row would render an
 * empty input that a save would then reject as unparsable.
 */
export function contextDraftsFor(status: ContextWindowStatus): Record<string, string> {
  const drafts: Record<string, string> = {}
  for (const model of status.models) {
    drafts[model.id] = formatCapacity(status.contextWindowOverrides[model.id] || model.defaultContextWindow)
  }
  return drafts
}

interface ContextWindowCopy {
  fieldLabel: string
  helpLabel: string
  overridden: string
  resetAction: string
  pending: string
  catalogDefault(value: string): string
  overrideCount(count: number): string
  unchanged: string
  unsaved(count: number): string
  undo: string
  saveChanges: string
}

// The editor has a handful of chrome strings no line dictionary carries. They follow the
// same three shipped languages as the rest of the client, selected from the
// already-localized save label so every card stays in its own language.
const CONTEXT_WINDOW_COPY: Record<'zh' | 'en' | 'ru', ContextWindowCopy> = {
  zh: { fieldLabel: '上下文窗口', helpLabel: '关于上下文窗口', overridden: '已覆盖', resetAction: '重置', pending: '待保存', catalogDefault: (value) => `目录默认 ${value}`, overrideCount: (count) => `${count} 项已覆盖`, unchanged: '未修改', unsaved: (count) => `有 ${count} 项未保存的修改`, undo: '撤销', saveChanges: '保存更改' },
  en: { fieldLabel: 'Context window', helpLabel: 'About context windows', overridden: 'Overridden', resetAction: 'Reset', pending: 'Unsaved', catalogDefault: (value) => `Catalog default ${value}`, overrideCount: (count) => `${count} overridden`, unchanged: 'No changes', unsaved: (count) => `${count} unsaved change${count === 1 ? '' : 's'}`, undo: 'Undo', saveChanges: 'Save changes' },
  ru: { fieldLabel: 'Контекстное окно', helpLabel: 'О контекстном окне', overridden: 'Переопределено', resetAction: 'Сбросить', pending: 'Не сохранено', catalogDefault: (value) => `По умолчанию ${value}`, overrideCount: (count) => `Переопределено: ${count}`, unchanged: 'Нет изменений', unsaved: (count) => `Несохранённых изменений: ${count}`, undo: 'Отменить', saveChanges: 'Сохранить изменения' },
}

function copyFor(labels: ContextWindowLabels): ContextWindowCopy {
  if (/[\u4e00-\u9fff]/.test(labels.save)) return CONTEXT_WINDOW_COPY.zh
  if (/[\u0400-\u04ff]/.test(labels.save)) return CONTEXT_WINDOW_COPY.ru
  return CONTEXT_WINDOW_COPY.en
}

interface Props {
  /** Section heading rendered inside the editor card. */
  title: string
  /** Sentence kept behind the small ? button instead of occupying a paragraph. */
  hint: string
  rows: ContextWindowRow[]
  labels: ContextWindowLabels
  /** Disables every editor action while any other request is in flight. */
  busy: boolean
  /** Counts every stored override, including keys left by models the picker no longer lists. */
  overrideCount: number
  /** Legacy class for a figure beside the name; each line still draws it. */
  metaClassName?: string
  onDraftChange(id: string, draft: string): void
  /** May be async: the footer awaits each dirty model in catalog order. */
  onCommit(id: string): void | Promise<void>
  onCommitAll?(ids: readonly string[]): Promise<void>
  onReset(id: string): void
  onResetAll(): void
}

export function ContextWindowEditor({
  title,
  hint,
  rows,
  labels,
  busy,
  overrideCount,
  metaClassName,
  onDraftChange,
  onCommit,
  onCommitAll,
  onReset,
  onResetAll,
}: Props): React.JSX.Element {
  const copy = copyFor(labels)
  const [savingAll, setSavingAll] = useState(false)
  const dirtyRows = rows.filter((row) => row.draft.trim() !== formatCapacity(row.contextWindow))
  const dirtyCount = dirtyRows.length
  const blocked = busy || savingAll || rows.some((row) => row.saving)
  const saveAllChanges = async (): Promise<void> => {
    if (blocked || dirtyCount === 0) return
    setSavingAll(true)
    try {
      if (onCommitAll) {
        await onCommitAll(dirtyRows.map(row => row.id))
        return
      }
      for (const row of dirtyRows) await onCommit(row.id)
    } finally {
      setSavingAll(false)
    }
  }
  const undoAllChanges = (): void => {
    for (const row of dirtyRows) onDraftChange(row.id, formatCapacity(row.contextWindow))
  }
  return <div className="dsha-context-editor">
    <div className="dsha-context-editor-head">
      <h3 className="dsha-context-editor-title">{title}</h3>
      <DetailHint className="dsha-context-help" label={labels.helpLabel ?? copy.helpLabel}>{hint}</DetailHint>
      {overrideCount > 0 ? <><span className="dsha-context-editor-spacer" /><span className="dsha-context-editor-count">{copy.overrideCount(overrideCount)}</span><button type="button" className="dsha-context-text-action" disabled={blocked} onClick={() => onResetAll()}>{labels.resetAll}</button></> : null}
    </div>
    {rows.length === 0 ? <p className="dsha-context-editor-empty">{labels.empty}</p> : null}
    {rows.length > 0 ? <div className="dsha-context-scroll" tabIndex={0} role="region" aria-label={title}>
      <div className="dsha-context-table">
        {rows.map((row) => {
          const name = formatModelDisplayName(row.name)
          const mark = modelRowMark(row.id, row.name)
          const inputLabel = row.inputLabel?.startsWith(row.name) ? name + row.inputLabel.slice(row.name.length) : row.inputLabel
          const dirty = row.draft.trim() !== formatCapacity(row.contextWindow)
          const stateText = dirty ? copy.pending : row.hasOverride ? copy.overridden : copy.catalogDefault(formatCapacity(row.defaultContextWindow))
          return <div key={row.id} className={`dsha-context-item${dirty ? ' is-dirty' : ''}`} data-model={row.id}>
            <span className="dsha-context-identity">
              <span className="dsha-context-model" title={row.id}>
                {mark && <BrandMark mark={mark} size={18} />}
                <span>{name}{row.meta !== undefined ? <span className={metaClassName}>{row.meta}</span> : null}</span>
              </span>
              <span className={`dsha-context-state${dirty ? ' is-accent' : row.hasOverride ? ' dsha-badge' : ''}`}>{stateText}</span>
              {row.hasOverride && !dirty ? <button type="button" className="dsha-context-text-action dsha-context-reset" aria-label={`${name} ${copy.resetAction}`} disabled={blocked} onClick={() => onReset(row.id)}>{copy.resetAction}</button> : null}
            </span>
            <label className="dsha-context-field">
              <span className="dsha-context-field-label">{labels.fieldLabel ?? copy.fieldLabel}</span>
              <span className="dsha-context-input-wrap">
                <input className="dsha-context-input" type="text" aria-label={inputLabel} value={row.draft} disabled={savingAll || row.saving} onChange={(event) => onDraftChange(row.id, event.currentTarget.value)} onKeyDown={(event) => {
                  if (event.key === 'Enter' && dirty && !blocked && !event.nativeEvent.isComposing) { event.preventDefault(); void onCommit(row.id) }
                }} />
                <span className="dsha-context-unit">{labels.tokens}</span>
              </span>
            </label>
          </div>
        })}
      </div>
    </div> : null}
    {rows.length > 0 ? <div className="dsha-context-editor-footer">
      <span className={`dsha-context-editor-note${dirtyCount > 0 ? ' is-accent' : ''}`} aria-live="polite">{dirtyCount > 0 ? copy.unsaved(dirtyCount) : copy.unchanged}</span>
      <button type="button" className="dsha-context-footer-button" disabled={blocked || dirtyCount === 0} onClick={undoAllChanges}>{copy.undo}</button>
      <button type="button" className="dsha-context-footer-button is-primary" disabled={blocked || dirtyCount === 0} onClick={() => void saveAllChanges()}>{copy.saveChanges}</button>
    </div> : null}
  </div>
}
