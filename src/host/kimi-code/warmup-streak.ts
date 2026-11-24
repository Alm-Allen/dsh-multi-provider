/**
 * Kimi Code 的缓存命中连击：这次请求算不算「读回了几乎完整的前缀缓存」，
 * 以及连续算了几次。
 *
 * 这个数字只用于诊断展示，不参与任何请求决策，也不改变发出去的字节。
 *
 * 判据是双轨的，因为比例轨在短会话上会被分母效应误判：
 *
 * 1. **比例轨**：命中占本次提示的比例不低于 0.97；
 * 2. **前缀完整延续轨**：本轮命中至少 1024 token（已经形成实质缓存前缀）、存在
 *    紧邻的上一次观测、那一轮没有真实漂移、本轮命中不比上轮缩水，且本轮新增
 *    未命中不超过 256 token（一个缓存块的正常尾巴）。
 *
 * 漂移只在 `stable` / `first-request` 之外才算真实的：Kimi 对每个请求都会报告
 * 生命周期状态，那两种是正常的。
 *
 * @module dsh-multi-provider/host/kimi-code/warmup-streak
 */

/** 视为命中的最低命中率。 */
const HIT_RATIO_THRESHOLD = 0.97
/** 前缀完整延续轨要求的缓存下限（token）。 */
const RETAINED_PREFIX_MIN_CACHED_TOKENS = 1024
/** 前缀完整延续轨允许的单轮新增未命中上限（token），与 Kimi 256-token 缓存块对齐。 */
const RETAINED_PREFIX_MAX_FRESH_TOKENS = 256
/** Kimi 对每个请求都会报告的生命周期状态；只有其余值才表示真实前缀漂移。 */
const BENIGN_LIFECYCLE_CAUSES: ReadonlySet<string> = new Set(['stable', 'first-request'])

/** 非负有限数；其他一律 0。 */
function finiteCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** 一次观测里判据用到的部分。 */
export interface WarmupObservation {
  /** 本次真正送去计算的未命中 token 数。 */
  readonly inputTokens: number
  /** 其中命中缓存、没有重算的 token 数。 */
  readonly cacheReadTokens: number
  /** 非空表示这次观测到前缀漂移。 */
  readonly driftCause?: string
}

/**
 * 缓存命中率 = 命中 / (未命中 + 命中)。
 *
 * 两个字段是互斥的两半，不是整体与部分：`inputTokens` 是这次真正送去计算的
 * 未命中部分，`cacheReadTokens` 是命中缓存、没有重算的部分。所以分母必须是
 * 两者之和；用 `cached / inputTokens` 在命中接近未命中时会算出大于 1 的数。
 *
 * @param observation - 至少含两个 token 数的观测。
 * @returns 0-1 的命中率；两个数都为 0 时为 0。
 */
export function cacheWarmupHitRatio(observation: WarmupObservation): number {
  const input = finiteCount(observation.inputTokens)
  const cached = finiteCount(observation.cacheReadTokens)
  if (cached <= 0) return 0
  const total = input + cached
  if (total <= 0) return 0
  return Math.min(1, cached / total)
}

/** 一个漂移原因是不是良性的（生命周期状态或没有原因）。 */
function isBenignDrift(cause: string | undefined): boolean {
  return cause === undefined || cause.trim() === '' || BENIGN_LIFECYCLE_CAUSES.has(cause)
}

/**
 * 一条观测是否算作一次有效命中。
 *
 * @param observation - 本条观测。
 * @param previous - 紧邻的上一条观测，可选。
 * @returns 算作命中时为 true。
 */
export function isWarmupHit(observation: WarmupObservation, previous?: WarmupObservation): boolean {
  if (cacheWarmupHitRatio(observation) >= HIT_RATIO_THRESHOLD) return true
  if (!isBenignDrift(observation.driftCause)) return false
  if (previous === undefined) return false
  if (!isBenignDrift(previous.driftCause)) return false
  const cached = finiteCount(observation.cacheReadTokens)
  const previousCached = finiteCount(previous.cacheReadTokens)
  const fresh = finiteCount(observation.inputTokens)
  if (cached < RETAINED_PREFIX_MIN_CACHED_TOKENS) return false
  if (previousCached < RETAINED_PREFIX_MIN_CACHED_TOKENS) return false
  if (cached < previousCached) return false
  if (fresh <= RETAINED_PREFIX_MAX_FRESH_TOKENS) return true
  // 长会话稳态延续：上一轮全部输入（prevCached + prevFresh）的 256-token 完整块在本轮
  // 100% 命中且缓存块数实际增长，只因本轮追加了大工具输出而分母变大，不算缓存失效。
  const previousFresh = finiteCount(previous.inputTokens)
  const previousAlignedTotal = Math.floor((previousCached + previousFresh) / 256) * 256
  if (previousCached >= 4096 && cached > previousCached && cached >= previousAlignedTotal) {
    return true
  }
  return false
}

/**
 * 这次请求之后的连击数。
 *
 * 命中就接着上一轮的连击加一，没命中就归零。这个递推与「从最新一条往回数连续
 * 命中条数」等价：中间任何一次未命中都会把计数截断，而良性与真实的漂移判定都
 * 落在单次观测上。
 *
 * @param input - 本轮数字与上一轮的对照值。
 * @returns 新的连击数；未命中时为 0。
 */
export function nextWarmupStreak(input: {
  readonly cacheReadTokens: number
  readonly inputTokens: number
  readonly driftCause?: string
  readonly previousCachedTokens?: number
  readonly previousFreshTokens?: number
  readonly previousDriftCause?: string
  readonly priorStreak?: number
}): number {
  const observation: WarmupObservation = {
    inputTokens: input.inputTokens,
    cacheReadTokens: input.cacheReadTokens,
    ...(input.driftCause === undefined ? {} : { driftCause: input.driftCause }),
  }
  const previous: WarmupObservation | undefined = input.previousCachedTokens === undefined
    ? undefined
    : {
        inputTokens: input.previousFreshTokens ?? 0,
        cacheReadTokens: input.previousCachedTokens,
        ...(input.previousDriftCause === undefined ? {} : { driftCause: input.previousDriftCause }),
      }
  if (!isWarmupHit(observation, previous)) return 0
  return (input.priorStreak ?? 0) + 1
}
