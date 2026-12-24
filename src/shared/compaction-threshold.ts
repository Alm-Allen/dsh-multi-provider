export const DEFAULT_COMPACTION_THRESHOLD_PERCENT = 80

export function isCompactionThresholdPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100
}

export function compactionThresholdTokens(contextWindow: number, percent?: number | null): number {
  const threshold = isCompactionThresholdPercent(percent) ? percent : DEFAULT_COMPACTION_THRESHOLD_PERCENT
  return Math.max(1, Math.floor(contextWindow * threshold / 100))
}
