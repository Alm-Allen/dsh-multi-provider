/**
 * Qoder 签到的自动领取调度。
 *
 * 默认关闭，且必须与「签到」开关同时开启才生效：领取会真的以用户账号调上游并改变
 * 账号余额，升级插件不能替用户做这个决定。
 *
 * 自动领取只提交**上游明确可领、且奖励确实是 Credits** 的活动。结果不明的活动
 * 不重试：一次提交写进 `attempted` 之后，只有上游明确结算（已领取 / 不可领）或进入
 * 新的领取窗口才解除。进程内状态无法跨重启保证「只发一次」，这一点不从内存里假装做到。
 *
 * 手动领取与自动领取共用同一条串行队列：用户点一下和定时任务同时提交同一个活动，
 * 上游会收到两次领取。
 */

import {
  claimQoderCampaign,
  listQoderCampaigns,
  qoderCheckinCampaignDto,
  type QoderCampaign,
  type QoderClaimResult,
} from './checkin.ts'
import type { QoderRegion } from '../../shared/qoder-contracts.ts'

/** 自动领取的补检间隔；上游活动可能稍后开放，所以不能只在启动时查一次。 */
export const QODER_CHECKIN_AUTO_CLAIM_INTERVAL_MS = 10 * 60 * 1000

export interface QoderCheckinTarget {
  accountId: string
  credentials: { accessToken: string; region: QoderRegion }
}

export interface QoderCheckinAutoClaimSettings {
  checkinEnabled: boolean
  checkinAutoClaim: boolean
}

export interface QoderCheckinAutoClaimOptions {
  fetchFn: typeof fetch
  env?: NodeJS.ProcessEnv
  intervalMs?: number
  now?: () => number
  /** 设置存储的预热；旧调用方没有这个接缝时按已就绪处理。 */
  ready?: () => Promise<void>
  settings: () => QoderCheckinAutoClaimSettings | Promise<QoderCheckinAutoClaimSettings>
  /** 手动领取仍使用当前账号。 */
  target: () => Promise<QoderCheckinTarget>
  /** 自动领取覆盖整个号池；缺省时退回单个 target，兼容只有主账号的调用方。 */
  targets?: () => Promise<readonly QoderCheckinTarget[]>
  logger?: {
    info(message: string): void
    warn(message: string): void
  }
}

/** 上游签到窗口按 UTC+8 每天 10:00 翻页。 */
const QODER_CHECKIN_UTC8_OFFSET_MS = 8 * 60 * 60 * 1000
const QODER_CHECKIN_WINDOW_START_MS = 10 * 60 * 60 * 1000

/**
 * 一次领取所属的窗口键。
 *
 * 优先用上游活动自己的 `endAt`，它才是这一轮真正结束的时刻；没有 `endAt` 时才按
 * UTC+8 的 10:00 翻页日回退。不能拿本机日期当键：用户不在 UTC+8 时，本机零点会让同一轮
 * 活动被重复领取，或把新窗口误挡到第二天。
 */
export function qoderCheckinWindowKey(
  campaign: Pick<QoderCampaign, 'endAt'> | undefined,
  now: number,
): string {
  const endAt = campaign?.endAt
  if (endAt !== undefined) {
    const text = endAt.trim()
    // 上游窗口以 UTC+8 为准；endAt 没带时区时不能交给 Date.parse 按本机时区解释。
    const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
    const candidate = !hasZone && /\d{2}:\d{2}/.test(text) ? text + '+08:00' : text
    const parsed = Date.parse(candidate)
    if (Number.isFinite(parsed)) return 'end:' + new Date(parsed).toISOString()
  }
  const shifted = new Date(now + QODER_CHECKIN_UTC8_OFFSET_MS - QODER_CHECKIN_WINDOW_START_MS)
  return 'utc8-window:' + shifted.getUTCFullYear()
    + '-' + String(shifted.getUTCMonth() + 1).padStart(2, '0')
    + '-' + String(shifted.getUTCDate()).padStart(2, '0')
}

/** 本进程已经提交过这个活动；再提交可能重复领取。 */
export class QoderCheckinAlreadyAttemptedError extends Error {}

export class QoderCheckinAutoClaimService {
  private readonly controller = new AbortController()
  private readonly attempted = new Map<string, Map<string, string>>()
  private tail: Promise<void> = Promise.resolve()
  private autoRun: Promise<void> | null = null
  private timer: ReturnType<typeof setInterval> | undefined
  private disposed = false

  constructor(private readonly options: QoderCheckinAutoClaimOptions) {}

  /** 启动后台补检；首次执行先等设置存储完成预热，否则会把「还没读出来」当成关闭。 */
  start(): void {
    if (this.disposed || this.timer !== undefined) return
    const intervalMs = this.options.intervalMs !== undefined && Number.isFinite(this.options.intervalMs)
      && this.options.intervalMs > 0
      ? this.options.intervalMs
      : QODER_CHECKIN_AUTO_CLAIM_INTERVAL_MS
    const timer = setInterval(() => {
      void this.runAuto().catch((error: unknown) => { this.warn(error) })
    }, intervalMs)
    const unref = (timer as { unref?: () => void }).unref
    unref?.call(timer)
    this.timer = timer
    void this.options.ready?.().catch(() => undefined)
      .then(() => this.runAuto())
      .catch((error: unknown) => { this.warn(error) })
  }

  /** 停止定时器并中止在途请求；已经提交到上游的领取无法撤回。 */
  dispose(): void {
    this.disposed = true
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    this.controller.abort()
  }

  /** 跑一次自动领取；已有自动任务在排队或在途时复用它。 */
  runAuto(): Promise<void> {
    if (this.autoRun !== null) return this.autoRun
    const run = this.enqueue(() => this.executeAuto()).finally(() => {
      if (this.autoRun === run) this.autoRun = null
    })
    this.autoRun = run
    return run
  }

  /** 手动领取与自动领取串行，避免用户点击和后台任务同时提交。 */
  claimManual(campaignId: string): Promise<QoderClaimResult> {
    return this.enqueue(() => this.executeManual(campaignId))
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task)
    this.tail = run.then(() => undefined, () => undefined)
    return run
  }

  private async enabled(): Promise<boolean> {
    const settings = await this.options.settings()
    return settings.checkinEnabled === true && settings.checkinAutoClaim === true
  }

  private async executeAuto(): Promise<void> {
    await this.options.ready?.()
    if (this.disposed || !(await this.enabled())) return
    const targets = this.options.targets === undefined
      ? [await this.options.target()]
      : await this.options.targets()
    for (const target of targets) {
      if (this.disposed || !(await this.enabled())) return
      try {
        await this.executeTarget(target)
      } catch (error) {
        // 一个账号的令牌刷新、列表或网络故障不能带走其它账号的签到。
        this.options.logger?.warn(
          '[qoder-checkin] account ' + target.accountId + ' failed: ' + this.messageOf(error),
        )
      }
    }
  }

  private async executeTarget(target: QoderCheckinTarget): Promise<void> {
    const campaigns = await listQoderCampaigns(target.credentials, this.requestOptions())
    this.releaseSettled(target.accountId, campaigns)
    for (const campaign of campaigns) {
      if (this.disposed || !(await this.enabled())) return
      const dto = qoderCheckinCampaignDto(campaign)
      // 只提交上游明确可领且奖励是 Credits 的活动；其它权益与未知状态留给用户判断。
      if (dto.claimed || dto.claimable !== true) continue
      if (campaign.rewardCredits === undefined || campaign.rewardCredits <= 0) continue
      const windowKey = qoderCheckinWindowKey(campaign, this.now())
      if (this.wasAttempted(target.accountId, campaign.id, windowKey)) continue
      this.markAttempted(target.accountId, campaign.id, windowKey)
      try {
        const claimed = await claimQoderCampaign(target.credentials, campaign.id, this.requestOptions())
        this.options.logger?.info(
          '[qoder-checkin] auto-claimed ' + target.accountId + '/' + campaign.id
          + (claimed.rewardCredits === undefined ? '' : ' (+' + claimed.rewardCredits + ' Credits)'),
        )
      } catch (error) {
        // 结果不明或被拒绝都不自动重发；上游明确改变状态后才会解除。
        this.options.logger?.warn(
          '[qoder-checkin] auto-claim ' + target.accountId + '/' + campaign.id + ' failed: ' + this.messageOf(error),
        )
      }
    }
  }

  private async executeManual(campaignId: string): Promise<QoderClaimResult> {
    await this.options.ready?.()
    if (this.disposed) throw new Error('Qoder check-in service is disposed.')
    const settings = await this.options.settings()
    if (!settings.checkinEnabled) throw new Error('Check-in is disabled.')
    const target = await this.options.target()
    const campaigns = await listQoderCampaigns(target.credentials, this.requestOptions())
    this.releaseSettled(target.accountId, campaigns)
    const windowKey = qoderCheckinWindowKey(
      campaigns.find((campaign) => campaign.id === campaignId),
      this.now(),
    )
    if (this.wasAttempted(target.accountId, campaignId, windowKey)) {
      throw new QoderCheckinAlreadyAttemptedError(
        'This campaign was already submitted by this process; wait for the upstream status to change.',
      )
    }
    this.markAttempted(target.accountId, campaignId, windowKey)
    return claimQoderCampaign(target.credentials, campaignId, this.requestOptions())
  }

  private requestOptions(): { fetchFn: typeof fetch; signal: AbortSignal; env?: NodeJS.ProcessEnv } {
    return {
      fetchFn: this.options.fetchFn,
      signal: this.controller.signal,
      ...(this.options.env === undefined ? {} : { env: this.options.env }),
    }
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }

  private attemptsOf(accountId: string): Map<string, string> {
    const existing = this.attempted.get(accountId)
    if (existing !== undefined) return existing
    const created = new Map<string, string>()
    this.attempted.set(accountId, created)
    return created
  }

  private wasAttempted(accountId: string, campaignId: string, windowKey: string): boolean {
    return this.attemptsOf(accountId).get(campaignId) === windowKey
  }

  private markAttempted(accountId: string, campaignId: string, windowKey: string): void {
    this.attemptsOf(accountId).set(campaignId, windowKey)
  }

  /** 上游已经把这一轮结算（已领取 / 不可领）或换了窗口：解除「已提交」的记账。 */
  private releaseSettled(accountId: string, campaigns: readonly QoderCampaign[]): void {
    const attempts = this.attemptsOf(accountId)
    const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]))
    const now = this.now()
    for (const [id, windowKey] of attempts) {
      const campaign = byId.get(id)
      if (campaign === undefined) continue
      const dto = qoderCheckinCampaignDto(campaign)
      if (dto.claimed || dto.claimable === false) {
        attempts.delete(id)
      } else if (qoderCheckinWindowKey(campaign, now) !== windowKey) {
        attempts.delete(id)
      }
    }
  }

  private warn(error: unknown): void {
    this.options.logger?.warn('[qoder-checkin] automatic pass failed: ' + this.messageOf(error))
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }
}
