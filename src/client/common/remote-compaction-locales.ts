export const NS_REMOTE_COMPACTION = 'dsh-multi-provider-compaction'

export const zh = {
  compactionRowTitle: '上下文已压缩',
  compactionRowSummary: '{provider} · {model}',
  thresholdLabel: '云端压缩阈值',
  thresholdHint: 'GPT 和 Codex 模型的 Responses 请求达到有效上下文窗口的指定比例时触发压缩。默认 80%。',
  thresholdCodexHint: '自动模式采用模型目录阈值，最高为有效窗口的 80%。保存百分比后，按指定比例触发云端压缩。',
  thresholdApiHint: '按各模型的有效上下文窗口计算服务端压缩阈值。默认 80%，最低 1,000 tokens。',
  thresholdDisabled: '请先开启「服务端压缩」。',
  thresholdAutomatic: '自动',
  thresholdInvalid: '请输入 1 到 100 之间的整数。',
  thresholdSave: '保存',
  thresholdReset: '恢复默认',
} as const

export type RemoteCompactionLocaleKey = keyof typeof zh

export const en: Record<RemoteCompactionLocaleKey, string> = {
  compactionRowTitle: 'Context compacted',
  compactionRowSummary: '{provider} · {model}',
  thresholdLabel: 'Cloud compaction threshold',
  thresholdHint: 'GPT and Codex Responses requests trigger compaction at this percentage of the effective context window. The default is 80%.',
  thresholdCodexHint: 'Auto uses the model catalog threshold, capped at 80% of the effective window. Saving a percentage overrides the catalog threshold.',
  thresholdApiHint: 'Server-side compaction uses this percentage of each model’s effective context window. The default is 80%, with a minimum of 1,000 tokens.',
  thresholdDisabled: 'Enable server-side compaction first.',
  thresholdAutomatic: 'Auto',
  thresholdInvalid: 'Enter a whole number from 1 to 100.',
  thresholdSave: 'Save',
  thresholdReset: 'Reset',
}

export const dictionaries = { zh, en }
