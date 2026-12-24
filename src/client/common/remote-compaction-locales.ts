export const NS_REMOTE_COMPACTION = 'dsh-multi-provider-compaction'

export const zh = {
  compactionRowTitle: '上下文已压缩',
  compactionRowSummary: '{provider} 已自动压缩此前的上下文 · {model}',
} as const

export type RemoteCompactionLocaleKey = keyof typeof zh

export const en: Record<RemoteCompactionLocaleKey, string> = {
  compactionRowTitle: 'Context compacted',
  compactionRowSummary: '{provider} automatically compacted earlier context · {model}',
}

export const dictionaries = { zh, en }
