/**
 * Qoder 额度快照的归一化（issue #74）。
 *
 * 钉的是上游另外报的那两个**账号层面**的事实：额度用尽（isQuotaExceeded）与
 * 升级页（upgradeUrl）。此前这两个字段在产物里一次都没出现，于是三只桶全是 0 时
 * 卡片显示「还有额度」，而上游其实已经把请求拒了——用户于是去重建令牌，
 * 而令牌一直是好的。
 */
import { describe, expect, it } from 'vitest'
import { normalizeQoderQuotaSnapshot } from '../src/host/qoder/client.ts'

/** 一笔 SOTA 专属积分包的原始载荷（字段名逐字上游）。 */
function sotaPackage(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    total: 10_000,
    used: 0,
    remaining: 10_000,
    unit: 'credits',
    expiresAt: 1_796_659_139_000,
    available: true,
    status: 'QUOTA_DETAIL_STATUS_ACTIVE',
    displayLabels: [
      { dimension: 'description', value: 'sota model series description' },
      { dimension: 'title', value: 'sota model series' },
    ],
    ...overrides,
  }
}

describe('normalizeQoderQuotaSnapshot', () => {
  it('上游报的 isQuotaExceeded / upgradeUrl 被带进快照', () => {
    const snapshot = normalizeQoderQuotaSnapshot({
      isQuotaExceeded: true,
      upgradeUrl: 'https://qoder.com/pricing?client=qoder',
      userQuota: { total: 0, remaining: 0 },
    }, 'global', 1)
    expect(snapshot?.quotaExceeded).toBe(true)
    expect(snapshot?.upgradeUrl).toBe('https://qoder.com/pricing?client=qoder')
    // 桶照旧：上游没报的数字保持缺失，绝不发明。
    expect(snapshot?.buckets).toEqual([
      { kind: 'personal', total: 0, used: null, remaining: 0, unit: null },
    ])
  })

  it('上游没报这两个字段时：false / null（不是「用尽了」）', () => {
    const snapshot = normalizeQoderQuotaSnapshot({
      userQuota: { total: 100, used: 10, remaining: 90, unit: 'Credits' },
    }, 'global', 1)
    expect(snapshot?.quotaExceeded).toBe(false)
    expect(snapshot?.upgradeUrl).toBeNull()
  })

  it('上游明说用尽、却没给任何桶时，快照仍然下发（那句话不能被丢掉）', () => {
    const snapshot = normalizeQoderQuotaSnapshot({ isQuotaExceeded: true }, 'global', 1)
    expect(snapshot?.quotaExceeded).toBe(true)
    expect(snapshot?.buckets).toEqual([])
  })

  it('一只桶都不认识、也没说用尽时：快照不下发（卡片显示「读不出来」）', () => {
    expect(normalizeQoderQuotaSnapshot({ somethingElse: 1 }, 'global', 1)).toBeUndefined()
  })

  it('SOTA 专属积分逐包解析，QBot 等其它专属包不会被冒充', () => {
    const snapshot = normalizeQoderQuotaSnapshot({
      userQuota: { total: 20_000, used: 6_391, remaining: 13_609, unit: 'credits' },
      dedicatedResourcePackages: [
        sotaPackage(),
        sotaPackage({ expiresAt: 1_796_831_939_000 }),
        {
          total: 1_000,
          used: 0,
          remaining: 1_000,
          unit: 'credits',
          expiresAt: 1_797_523_139_000,
          available: true,
          status: 'QUOTA_DETAIL_STATUS_ACTIVE',
          displayLabels: [{ dimension: 'title', value: 'qbot model series' }],
        },
      ],
    }, 'global', 1)

    // 逐包保留：每笔额度一个到期日，汇总会把不同有效期揉成一个假事实。
    expect(snapshot?.buckets).toEqual([
      { kind: 'personal', total: 20_000, used: 6_391, remaining: 13_609, unit: 'credits' },
      {
        kind: 'sota', total: 10_000, used: 0, remaining: 10_000, unit: 'credits',
        expiresAt: 1_796_659_139_000, available: true,
      },
      {
        kind: 'sota', total: 10_000, used: 0, remaining: 10_000, unit: 'credits',
        expiresAt: 1_796_831_939_000, available: true,
      },
    ])
  })

  it('缺 SOTA 字段、未知状态或字段残缺时都不伪造可用积分', () => {
    const missingPackages = normalizeQoderQuotaSnapshot({ userQuota: { remaining: 1 } }, 'global', 1)
    expect(missingPackages?.buckets.some((bucket) => bucket.kind === 'sota')).toBe(false)

    const unknownStatus = normalizeQoderQuotaSnapshot({
      dedicatedResourcePackages: [sotaPackage({ status: 'QUOTA_DETAIL_STATUS_UNKNOWN' })],
    }, 'global', 1)
    expect(unknownStatus?.buckets).toEqual([expect.objectContaining({ kind: 'sota', available: false })])

    const missingNumbers = normalizeQoderQuotaSnapshot({
      dedicatedResourcePackages: [sotaPackage({ total: undefined, used: undefined, remaining: undefined })],
    }, 'global', 1)
    expect(missingNumbers).toBeUndefined()
  })
})
