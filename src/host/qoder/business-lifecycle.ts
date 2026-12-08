/**
 * Qoder 业务回合（business）的开合。
 *
 * 上游把一次「用户提问 → 若干工具轮次 → 最终回答」记成一个 business：`agent_chat_generation`
 * 的 `business.id` 是它的 id，`begin_at` 是它的开始时刻。同一次提问下的每一步工具轮次
 * 必须复用**同一个** id 与 begin_at，否则上游按每一步各记一个回合——客户端上看到的
 * 是耗时、轮次与计费都被放大。
 *
 * 回合的闭合走单独一个端点（`/algo/api/v2/service/business/finish`），而且**只发一次**：
 * 最终回答（stop / max-tokens）算 complete，中止或截断算 abort。标题、压缩这类辅助请求
 * 不参与——它们不是用户提问，闭合它们会把正在跑的主对话结束掉。
 */

import { randomUUID } from 'node:crypto'
import { buildQoderCosyHeaders, encodeQoderBody } from './cosy.ts'
import { qoderCosyIdentityOf, type QoderUpstreamCredential } from './client.ts'
import { inferenceBaseForRegion } from './types.ts'

export interface QoderBusinessBegin {
  id: string
  sessionId: string
  modelKey: string
  name: string
  product: 'cli'
  version: string
  /** 辅助请求（标题 / 压缩等）不建业务回合，也不闭合别人建的那个。 */
  auxiliary: boolean
  now?: () => number
}

interface BusinessRecord {
  id: string
  sessionId: string
  modelKey: string
  name: string
  product: 'cli'
  version: string
  beginAt: number
}

/** 记账表上限：一个进程里长期跑下去不能只增不减，超了丢最早的一条。 */
const BUSINESS_RECORD_LIMIT = 512

export class QoderBusinessLifecycle {
  private readonly active = new Map<string, BusinessRecord>()
  private readonly closed = new Set<string>()

  /**
   * 登记一步请求所属的业务回合，返回这一步要发的 `business.begin_at`。
   *
   * 已有同一个 id 的记录时**原样返回它开始的时刻**：begin_at 变一次，上游就认为这是
   * 另一个回合，工具轮次的耗时与计费会各自重算。
   */
  begin(input: QoderBusinessBegin): { beginAt: number } {
    const now = (input.now ?? Date.now)()
    const existing = this.active.get(input.id)
    if (existing !== undefined) return { beginAt: existing.beginAt }
    if (!input.auxiliary && input.id !== '') {
      if (this.active.size >= BUSINESS_RECORD_LIMIT) {
        const oldest = this.active.keys().next().value
        if (oldest !== undefined) this.active.delete(oldest)
      }
      this.active.set(input.id, {
        id: input.id,
        sessionId: input.sessionId,
        modelKey: input.modelKey,
        name: input.name,
        product: input.product,
        version: input.version,
        beginAt: now,
      })
    }
    return { beginAt: now }
  }

  /**
   * 闭合一个业务回合。
   *
   * `closed` 是幂等的第二道闸：同一个 id 只发一次 finish，中途重试、换账号、流被读两遍
   * 都不会让上游把同一个回合闭合两次。
   */
  async finish(
    id: string,
    credentials: QoderUpstreamCredential,
    fetchFn: typeof fetch,
    stage: 'complete' | 'abort',
    now: () => number = Date.now,
  ): Promise<void> {
    if (this.closed.has(id)) return
    const record = this.active.get(id)
    if (record === undefined) return
    this.active.delete(id)
    this.closed.add(id)
    if (this.closed.size > BUSINESS_RECORD_LIMIT) {
      const oldest = this.closed.values().next().value
      if (oldest !== undefined) this.closed.delete(oldest)
    }
    const endAt = now()
    const url = inferenceBaseForRegion(credentials.region) + '/algo/api/v2/service/business/finish?Encode=1'
    const body = JSON.stringify({
      payload: JSON.stringify({
        event_time: endAt,
        event_type: 'BUSINESS_FINISH',
        aid: '',
        rid: randomUUID(),
        oid: '',
        yid: '',
        uid: '',
        event_data: {
          session_id: record.sessionId,
          business: {
            product: record.product,
            version: record.version,
            type: 'agent',
            id: record.id,
            model_key: record.modelKey,
            begin_at: record.beginAt,
            end_at: endAt,
            stage,
            name: record.name,
          },
        },
      }),
      encodeVersion: '1',
    })
    const encodedBody = encodeQoderBody(body)
    const headers = buildQoderCosyHeaders(qoderCosyIdentityOf(credentials), {
      encodedBody,
      url,
      accept: 'application/json',
      withContentType: true,
      modelKey: record.modelKey,
    })
    try {
      await fetchFn(url, {
        method: 'POST',
        headers,
        body: encodedBody,
        signal: AbortSignal.timeout(3_000),
      })
    } catch {
      // 答案已经交付；闭合失败由服务端 TTL 兜底，不能反过来失败用户这一轮。
    }
  }
}
