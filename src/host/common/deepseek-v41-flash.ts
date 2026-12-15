/**
 * DeepSeek V4.1 Flash 的模型识别。
 *
 * 这是本包唯一的 V4.1 Flash 准入门：只有真正在跑 V4.1 Flash（含 1017、1214、eco/fast/ultrafast
 * 变体，以及 Qoder 显示为 `DeepSeek-Flash` 的同一份 V4.1 Flash）的请求才会返回 `true`。
 * 任何其它模型（`deepseek-v4-pro`、`deepseek-v4-flash`、Qoder 的其它模型、Claude、
 * GPT、Kimi、MiniMax、GLM、Qwen 等）一律返回 `false`。
 *
 * 从上游 `host/deepseek-v41-flash/match.ts` 取来的判定部分；上游同文件里的会话与
 * scope 读取（`readSessionRoute` / `readScopeRoute`）属于运行时干预层的接缝，
 * 本包不需要。
 *
 * @module dsh-multi-provider/common/deepseek-v41-flash
 */

/**
 * 官方第一方线路 id。
 *
 * 本包目前不代理官方 DeepSeek 线路，这份集合因此不会命中；保留它是为了让判定与
 * 上游逐字一致——裸别名 `deepseek-flash` 只在官方线路上才算 V4.1 Flash，少了这
 * 一层，第三方线路上的同名别名会被误认。
 */
export const DEEPSEEK_OFFICIAL_PROVIDERS: ReadonlySet<string> = new Set([
  'deepseek-official',
  'deepseek-account',
  'deepseek',
])

/**
 * 匹配任意命名空间下显式标明 V4.1 Flash 的裸模型名：
 * - `deepseek-v4.1-flash` / `deepseek-v4.1-flash-1017` / `deepseek-v4.1-flash-eco` / `deepseek-v4.1-flash-fast`
 * - `deepseek-v4p1-flash-1017`（部分网关的私有路由写法）
 * - `deepseek_v4_1_flash` / `public_model_deepseek_v4_1_flash`
 *
 * 刻意不匹配：`deepseek-v4-flash`（旧一代 V4 Flash）、`deepseek-v4-pro`、
 * `deepseek-chat`、`deepseek-reasoner`。
 */
const EXPLICIT_V41_FLASH_PATTERN = /^(?:public[-_.]model[-_.])?deepseek[-_.]?v4(?:[._p]|[-_])1[-_.]?flash(.*)$/i
const EXPLICIT_V41_FLASH_SUFFIXES: ReadonlySet<string> = new Set([
  '', '-1017', '_1017', '-1214', '_1214', '-eco', '_eco', '-economy', '_economy', '-fast', '_fast',
  '-ultrafast', '_ultrafast', '-ultra-fast', '_ultra_fast', '-free', '_free', '-sg', '_sg',
])

/** 官方第一方线路上代表 DeepSeek-V4.1-Flash 的标准别名。 */
const OFFICIAL_FLASH_ALIAS_PATTERN = /^deepseek[-_.]?flash(?:[-_.](?:1017|1214))?$/i

/**
 * Qoder 把 DeepSeek-V4.1-Flash-1017 显示为 `DeepSeek-Flash`，上行 key 为 `dfmodel`。
 *
 * 这两个名字都只属于 Qoder；不能把它当成官方线路的裸别名放行。
 */
const QODER_V41_FLASH_ALIAS_PATTERN = /^(?:deepseek[-_.]?flash|deepseek[-_.]?v4[-_.]?flash|dfmodel)$/i

const RELAYONE_V41_FLASH_ALIAS_PATTERN = /^deepseek-(?:flash|v4-flash(?:-vision-exp)?)$/i

const TENCENT_TOKENHUB_V41_FLASH_ALIAS_PATTERN = /^deepseek[-_.]?flash$/i

/**
 * 从可能带命名空间前缀的模型 id 中取出最后一段裸名。
 * @param model - 模型 id。
 * @returns 去掉命名空间与首尾空白后的裸名。
 */
export function bareModelId(model: string): string {
  const trimmed = model.trim()
  const slash = trimmed.lastIndexOf('/')
  return slash >= 0 ? trimmed.slice(slash + 1) : trimmed
}

/**
 * 判断一次请求是否运行在 DeepSeek V4.1 Flash 上。
 *
 * - 任意线路下，显式 V4.1 Flash 模型 id 均命中；
 * - Qoder 的 `DeepSeek-Flash` / `dfmodel` 是同一份 V4.1-1017；
 * - 裸别名 `deepseek-flash` 仅在官方第一方线路上命中，避免误伤第三方线路里指向
 *   其它模型的同名别名。
 *
 * @param model - 模型 id。
 * @param provider - 可选的线路 id。
 * @returns 确认为 V4.1 Flash 时返回 `true`。
 */
export function isDeepSeekV41Flash(model: unknown, provider?: unknown): boolean {
  if (typeof model !== 'string') return false
  const bare = bareModelId(model)
  if (bare.length === 0) return false
  const explicit = EXPLICIT_V41_FLASH_PATTERN.exec(bare)
  if (explicit !== null && EXPLICIT_V41_FLASH_SUFFIXES.has((explicit[1] ?? '').toLowerCase())) return true
  const providerId = typeof provider === 'string' ? provider.trim().toLowerCase() : undefined
  if (providerId === 'qoder' && QODER_V41_FLASH_ALIAS_PATTERN.test(bare)) return true
  if (providerId === 'relayone' && RELAYONE_V41_FLASH_ALIAS_PATTERN.test(bare)) return true
  if (providerId === 'tencent-tokenhub' && TENCENT_TOKENHUB_V41_FLASH_ALIAS_PATTERN.test(bare)) return true
  if (providerId !== undefined && DEEPSEEK_OFFICIAL_PROVIDERS.has(providerId)) {
    return OFFICIAL_FLASH_ALIAS_PATTERN.test(bare)
  }
  return false
}
