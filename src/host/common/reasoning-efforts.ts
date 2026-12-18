import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { formatEffortName } from '../../shared/effort-display-name.ts'

export const toReasoningEffort = (effort: string | { id: string; name: string }) => {
  const id = typeof effort === 'string' ? effort : effort.id
  const name = typeof effort === 'string' ? effort : effort.name
  return { id: ReasoningEffortId(id), name: formatEffortName(name) }
}

export function orderReasoningEfforts(efforts: readonly string[], strengthOrder: readonly string[]): string[] {
  const rank = new Map(strengthOrder.map((effort, index) => [effort, index]))
  if (efforts.some((effort) => !rank.has(effort))) return [...efforts]
  return [...efforts].sort((left, right) => rank.get(left)! - rank.get(right)!)
}
