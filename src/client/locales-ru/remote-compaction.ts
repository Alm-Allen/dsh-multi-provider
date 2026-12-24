import type { RemoteCompactionLocaleKey } from '../common/remote-compaction-locales.ts'

export const dictionary: Record<RemoteCompactionLocaleKey, string> = {
  compactionRowTitle: 'Контекст сжат',
  compactionRowSummary: '{provider} · {model}',
  thresholdLabel: 'Порог сжатия на сервере',
  thresholdHint: 'Для запросов Responses к моделям GPT и Codex сжатие запускается при заполнении указанного процента окна контекста. По умолчанию 80%.',
  thresholdCodexHint: 'В автоматическом режиме используется порог из каталога модели, но не более 80% окна контекста. Сохранённый процент заменяет этот порог.',
  thresholdApiHint: 'Порог задаётся в процентах от окна контекста каждой модели. По умолчанию 80%, но не менее 1 000 токенов.',
  thresholdDisabled: 'Сначала включите сжатие на сервере.',
  thresholdAutomatic: 'Авто',
  thresholdInvalid: 'Введите целое число от 1 до 100.',
  thresholdSave: 'Сохранить',
  thresholdReset: 'Сбросить',
}
