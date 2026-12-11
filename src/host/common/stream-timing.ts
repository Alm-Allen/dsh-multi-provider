/**
 * 流式请求的三段耗时分开记：准备阶段、到响应头、响应头到首个内容块。
 *
 * 为什么不合计成一个总时长：用户报"慢"的时候，三段对应的是完全不同的三类故障
 * （本地排队/限流、上游迟迟不给头、上游给了头却不吐内容），
 * 合成一个数字就再也分不出来了，而这三段的复现成本最高。
 */
export type StreamTimingOutcome = 'completed' | 'error' | 'aborted'

export interface StreamTimingRecord {
  provider: string
  model: string
  attempt?: number
  /** Stream start to immediately before fetch. */
  preFetchMs: number
  /** Fetch start to response headers; null when no response arrived. */
  headersMs: number | null
  /** Headers to first content chunk; null when none arrived. */
  firstContentMs: number | null
  totalMs: number
  outcome: StreamTimingOutcome
}
