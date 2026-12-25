import { createHash } from 'node:crypto'
import type { StreamActivity } from '../common/idle-watchdog.ts'
import {
  createScopedRemoteCompaction,
  type ScopedRemoteCompactionCheckpoint,
} from '../common/scoped-remote-compaction.ts'

export type RelayOneRemoteCompactionCheckpoint = ScopedRemoteCompactionCheckpoint

const rc = createScopedRemoteCompaction({
  envVar: 'DSH_RELAYONE_REMOTE_COMPACTION',
  statusField: 'relayOneStatus',
})

export const {
  isEnabled: relayOneRemoteCompactionEnabled,
  isCompactionModel: relayOneRemoteCompactionModel,
  owns: relayOneRemoteCompactionOwns,
  noteResult: noteRelayOneRemoteCompactionResult,
  reset: resetRelayOneRemoteCompaction,
  estimatePayloadTokens: estimateRelayOnePayloadTokens,
  shouldCompactPayload: shouldCompactRelayOnePayload,
  shouldCompactTokens: shouldCompactRelayOneTokens,
  withTrigger: withRelayOneCompactionTrigger,
  projectFresh: projectFreshRelayOneCompaction,
  checkpointFromItems: relayOneCheckpointFromOutputItems,
  latestCompaction: latestRelayOneCompaction,
  replayMetadata: relayOneCompactionReplayMetadata,
  withMetadata: withRelayOneCompactionMetadata,
  isDefiniteFailure: isDefiniteRelayOneCompactionFailure,
} = rc

const COMPACTION_RETRY_COOLDOWN_MS = 10_000
const COMPACTION_MAX_RETRIES = 2

// 普通 400 可能只是网关拒绝了本次请求，并不代表端点不支持云端压缩；只有正文明确点名 compaction 的不支持才停用
function relayOneCompactionRefusalText(error: unknown): string {
  if (typeof error !== 'object' || error === null) return ''
  const value = error as { message?: unknown; relayOneDetail?: unknown }
  return [value.relayOneDetail, value.message]
    .filter((part): part is string => typeof part === 'string')
    .join('\n')
    .toLowerCase()
}

function relayOneErrorStatus(error: unknown): number | undefined {
  const value = typeof error === 'object' && error !== null ? error as Record<string, unknown> : undefined
  return typeof value?.status === 'number' ? value.status
    : typeof value?.relayOneStatus === 'number' ? value.relayOneStatus : undefined
}

/** 只有响应正文明确说 remote compaction 不被支持时，400 才能永久停用这个端点模型 */
export function isExplicitRelayOneCompactionRefusal(error: unknown): boolean {
  if (relayOneErrorStatus(error) !== 400) return false
  const text = relayOneCompactionRefusalText(error)
  if (!text.includes('compaction')) return false
  return /(?:unsupported|not\s+support(?:ed)?|does\s+not\s+support|doesn't\s+support|not\s+implemented|not\s+available|not\s+allowed|unknown\s+(?:parameter|field|property|type)|unrecognized|extra\s+inputs?|不支持)/i.test(text)
}

// 覆盖一次主请求空闲超时和随后的退避重试，不把对话正文作为缓存键保存
const CHECKPOINT_REUSE_MS = 180_000
const COMPACTION_COOLDOWN_MS = 30_000
const MAX_RECENT_COMPACTIONS = 16

interface PendingCompaction {
  controller: AbortController
  pulses: Set<() => void>
  result: Promise<RelayOneRemoteCompactionCheckpoint>
}

interface RecentCompaction {
  expiresAt: number
  checkpoint: RelayOneRemoteCompactionCheckpoint | null
}

/** 只合并压缩旁路，主请求的流、工具调用和取消信号仍相互独立 */
export class RelayOneCompactionRequests {
  private readonly pending = new Map<string, PendingCompaction>()
  private readonly recent = new Map<string, RecentCompaction>()
  private readonly failureCounts = new Map<string, number>()
  private readonly exhaustedGroups = new Set<string>()

  async compact(
    group: string,
    body: Record<string, unknown>,
    signal: AbortSignal,
    activity: StreamActivity | undefined,
    start: (signal: AbortSignal, activity: StreamActivity) => Promise<RelayOneRemoteCompactionCheckpoint>,
  ): Promise<RelayOneRemoteCompactionCheckpoint | null> {
    signal.throwIfAborted()
    const key = createHash('sha256').update(group).update(JSON.stringify(body)).digest('hex')
    const now = Date.now()
    for (const [id, entry] of this.recent) {
      if (entry.expiresAt <= now) this.recent.delete(id)
    }
    const cached = this.recent.get(key)
    if (cached) return cached.checkpoint

    let flight = this.pending.get(key)
    if (!flight) {
      // 短期故障可能跨越多个工具回合，但不能阻止其他会话或已在执行的压缩
      if (this.recent.has(group) || this.exhaustedGroups.has(group)) return null
      const controller = new AbortController()
      const pulses = new Set<() => void>()
      const result = start(controller.signal, { pulse: () => { for (const pulse of pulses) pulse() } })
        .then(checkpoint => {
          if (!controller.signal.aborted) {
            this.failureCounts.delete(group)
            this.exhaustedGroups.delete(group)
            this.remember(key, checkpoint)
          }
          return checkpoint
        }, error => {
          if (!controller.signal.aborted) {
            if (isExplicitRelayOneCompactionRefusal(error)) {
              this.failureCounts.delete(group)
            } else if (relayOneErrorStatus(error) === 400) {
              const failures = (this.failureCounts.get(group) ?? 0) + 1
              this.failureCounts.set(group, failures)
              if (failures > COMPACTION_MAX_RETRIES) {
                this.exhaustedGroups.add(group)
                this.remember(group, null)
              } else {
                // 只在失败返回后起算 10 秒，压缩请求本身的耗时不算进冷却
                this.remember(group, null, COMPACTION_RETRY_COOLDOWN_MS)
              }
            } else {
              this.remember(group, null)
            }
          }
          throw error
        }).finally(() => {
          if (this.pending.get(key)?.controller === controller) this.pending.delete(key)
        })
      flight = { controller, pulses, result }
      this.pending.set(key, flight)
    }

    // 每个等待者有自己的空闲看门狗，只有最后一个退出时才能中止共用的上游连接
    const pulse = () => activity?.pulse()
    flight.pulses.add(pulse)
    const cancelled = Promise.withResolvers<never>()
    const onAbort = () => cancelled.reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      return await Promise.race([flight.result, cancelled.promise])
    } finally {
      signal.removeEventListener('abort', onAbort)
      flight.pulses.delete(pulse)
      if (flight.pulses.size === 0 && this.pending.get(key) === flight) {
        this.pending.delete(key)
        flight.controller.abort()
      }
    }
  }

  isRetryExhausted(group: string): boolean {
    return this.exhaustedGroups.has(group)
  }

  private remember(key: string, checkpoint: RelayOneRemoteCompactionCheckpoint | null, ttl = checkpoint === null ? COMPACTION_COOLDOWN_MS : CHECKPOINT_REUSE_MS): void {
    this.recent.delete(key)
    this.recent.set(key, { checkpoint, expiresAt: Date.now() + ttl })
    if (this.recent.size > MAX_RECENT_COMPACTIONS) {
      const oldest = this.recent.keys().next()
      if (!oldest.done) this.recent.delete(oldest.value)
    }
  }
}
