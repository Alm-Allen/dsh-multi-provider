/**
 * Qoder 的 SOTA 专属积分：Sonus / Cantus 这两个模型只认它，不认普通 Credits。
 *
 * 上游把 SOTA 积分放在额度的 `dedicatedResourcePackages` 里，每一笔带自己的到期日与
 * 可用状态；普通 Credits 充足**不代表**能用 SOTA 模型。所以判定必须逐笔看，
 * 而不是看账号总额度还剩多少。
 *
 * 识别一律按**上游自己给的字段**：模型用公开 id 或上游 key，积分包用
 * `displayLabels` 里的内部 title。本地化文案里的 "Sonus" 之类字样不参与判定——
 * 那是展示，不是协议身份。
 */

import type { QoderModelEntry } from './model-catalog.ts'
import type { QoderQuotaBucketDto, QoderQuotaSnapshotDto } from '../../shared/qoder-contracts.ts'

/** 实时目录里 SOTA 模型的公开 id；精确匹配，不做大小写、前缀或后缀推断。 */
export const QODER_SOTA_MODEL_IDS: readonly string[] = ['Sonus', 'Cantus']
/** 同一批模型在上游目录里的 key；请求面可能拿 key，所以两者都要精确识别。 */
export const QODER_SOTA_UPSTREAM_KEYS: readonly string[] = ['smodel', 'cmodel']
/** 上游专属积分包内部标题；只有它能证明一笔额度是 SOTA 积分。 */
export const QODER_SOTA_PACKAGE_TITLE = 'sota model series'
const QODER_SOTA_PACKAGE_STATUS_ACTIVE = 'QUOTA_DETAIL_STATUS_ACTIVE'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isQoderSotaModel(model: string): boolean {
  return QODER_SOTA_MODEL_IDS.includes(model) || QODER_SOTA_UPSTREAM_KEYS.includes(model)
}

export function isQoderSotaModelEntry(entry: Pick<QoderModelEntry, 'id' | 'upstreamKey'>): boolean {
  return isQoderSotaModel(entry.id) || isQoderSotaModel(entry.upstreamKey)
}

/** 一笔原始额度包是否就是 SOTA 专属积分；只认上游内部 title。 */
export function isQoderSotaPackage(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value.displayLabels)) return false
  return value.displayLabels.some((label) => isRecord(label)
    && label.dimension === 'title'
    && typeof label.value === 'string'
    && label.value === QODER_SOTA_PACKAGE_TITLE)
}

/**
 * 上游是否明确报告这笔积分当前可用。
 *
 * 两个字段都要认：只有 `available: true` 而状态不是 ACTIVE 的包，可能已经结算或冻结；
 * 缺字段一律当作「不可用」，因为用它去发请求的代价是用户看不到的一次扣费。
 */
export function isQoderSotaPackageActive(value: unknown): boolean {
  return isRecord(value)
    && value.available === true
    && value.status === QODER_SOTA_PACKAGE_STATUS_ACTIVE
}

/** 一笔 SOTA 桶此刻能否承担请求；缺失、不可用、过期或读不到余额都拒绝。 */
export function isQoderSotaBucketUsable(bucket: QoderQuotaBucketDto, now: number): boolean {
  return bucket.kind === 'sota'
    && bucket.available === true
    && bucket.expiresAt !== undefined
    && bucket.expiresAt !== null
    && bucket.expiresAt > now
    && bucket.remaining !== null
    && bucket.remaining > 0
}

/** 快照里此刻仍可用的 SOTA 积分总额；一笔都没有时是 0。 */
export function qoderSotaRemaining(snapshot: QoderQuotaSnapshotDto, now: number = Date.now()): number {
  return snapshot.buckets.reduce((total, bucket) => total + (isQoderSotaBucketUsable(bucket, now)
    ? bucket.remaining ?? 0
    : 0), 0)
}
