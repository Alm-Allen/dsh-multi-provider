/**
 * Built-in Qwen Token Plan quota reader.
 *
 * It uses the OAuth access token kept in the host credential store to mint the
 * derived CLI access token, then reads the same three personal Token Plan APIs
 * as the official CLI. No external command is involved.
 */
import { isRecord } from '../common/json-utils.ts'
import type { QianwenQuotaFailureCode } from '../../shared/qianwen-token-plan-contracts.ts'
import type { QianwenQuotaOptions, QianwenQuotaValue } from './quota.ts'
import type { QianwenOAuthCredentialStore } from './token-store.ts'
import {
  exchangeQianwenCliAccessToken,
  QIANWEN_PLAN_QUOTA_CONFIG_API,
  QIANWEN_PLAN_SUBSCRIPTION_API,
  QIANWEN_PLAN_USAGE_API,
  QIANWEN_TOKEN_PLAN_COMMODITY_CODE,
  QianwenOAuthError,
  queryQianwenPlanApi,
} from './oauth.ts'

export type QianwenOAuthQuotaResult =
  | { ok: true; value: QianwenQuotaValue }
  | { ok: false; code: QianwenQuotaFailureCode }

export interface QianwenOAuthSubscription {
  status: 'active' | 'not_subscribed' | 'unknown'
  specCode: string | null
}

export interface QianwenOAuthUsage {
  cycle: 'monthly' | 'weekly'
  usedRatio: number
  resetTime: number | null
}

const PLAN_NAMES: Record<string, string> = {
  lite: 'Lite', essential: 'Essential', standard: 'Standard', pro: 'Pro',
}

function record(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function timeValue(value: unknown): number | null {
  const numeric = numberValue(value)
  if (numeric !== undefined && numeric > 0) return Math.trunc(numeric)
  if (typeof value !== 'string' || value.trim() === '') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function computedCreditText(value: number): string | null {
  if (!Number.isFinite(value) || value < 0) return null
  return String(Number(value.toPrecision(15)))
}

export function parseQianwenOAuthSubscription(payload: unknown): QianwenOAuthSubscription {
  if (payload === null || payload === undefined) return { status: 'not_subscribed', specCode: null }
  const data = record(payload)
  if (data === undefined) return { status: 'unknown', specCode: null }
  if (data.status !== 'VALID') return { status: 'not_subscribed', specCode: null }
  const specCode = typeof data.specCode === 'string' && data.specCode.trim() !== '' ? data.specCode.trim().toLowerCase() : null
  if (specCode === null || PLAN_NAMES[specCode] === undefined) return { status: 'unknown', specCode: null }
  if (typeof data.instanceCode !== 'string' || data.instanceCode.trim() === '') return { status: 'unknown', specCode: null }
  return { status: 'active', specCode }
}

/** The quota-config response is a specCode -> { weekly?, monthly? } map. */
export function parseQianwenOAuthQuotaConfig(payload: unknown, specCode: string, cycle: 'monthly' | 'weekly' = 'monthly'): number | undefined {
  const root = record(payload)
  const tier = record(root?.[specCode])
  if (tier === undefined) return undefined
  const primary = numberValue(cycle === 'monthly' ? tier.monthly : tier.weekly)
  if (primary !== undefined) return primary
  return numberValue(cycle === 'monthly' ? tier.weekly : tier.monthly)
}

/** The usage response exposes a 0-1 used share and a reset instant per window. */
export function parseQianwenOAuthUsage(payload: unknown): QianwenOAuthUsage | null {
  const data = record(payload)
  if (data === undefined) return null
  const candidates: Array<{ cycle: 'monthly' | 'weekly'; percentage: string; resetTime: string }> = [
    { cycle: 'monthly', percentage: 'per1MonthPercentage', resetTime: 'per1MonthResetTime' },
    { cycle: 'weekly', percentage: 'per1WeekPercentage', resetTime: 'per1WeekResetTime' },
  ]
  for (const candidate of candidates) {
    if (!Object.hasOwn(data, candidate.percentage)) continue
    const value = numberValue(data[candidate.percentage])
    if (value === undefined || value < 0 || value > 1) throw new Error('personal Token Plan usage is invalid')
    return { cycle: candidate.cycle, usedRatio: value, resetTime: timeValue(data[candidate.resetTime]) }
  }
  return null
}

function failureCode(error: unknown): QianwenQuotaFailureCode {
  if (error instanceof QianwenOAuthError) {
    if (error.kind === 'timeout') return 'cli-timeout'
    if (error.kind === 'unauthorized') return 'cli-unauthenticated'
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return 'cli-timeout'
  return 'cli-failed'
}

/**
 * Read the personal plan through the built-in official login. A missing or
 * expired OAuth grant is an authentication failure, never a zero balance.
 */
export async function readQianwenOAuthQuota(
  oauthStore: QianwenOAuthCredentialStore,
  options: QianwenQuotaOptions = {},
): Promise<QianwenOAuthQuotaResult> {
  const now = (options.now ?? Date.now)()
  try {
    const credentials = await oauthStore.read()
    if (credentials === null || credentials.accessToken.trim() === '' || credentials.expiresAt <= now) {
      return { ok: false, code: 'cli-unauthenticated' }
    }
    const cliAccessToken = await exchangeQianwenCliAccessToken(credentials.accessToken, {
      ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    })
    const requestOptions = {
      ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    }
    const [subscription, quotaConfig, usage] = await Promise.all([
      queryQianwenPlanApi(cliAccessToken, QIANWEN_PLAN_SUBSCRIPTION_API, { commodityCode: QIANWEN_TOKEN_PLAN_COMMODITY_CODE }, requestOptions),
      queryQianwenPlanApi(cliAccessToken, QIANWEN_PLAN_QUOTA_CONFIG_API, {}, requestOptions),
      queryQianwenPlanApi(cliAccessToken, QIANWEN_PLAN_USAGE_API, {}, requestOptions),
    ])
    const subscriptionInfo = parseQianwenOAuthSubscription(subscription)
    if (subscriptionInfo.status === 'not_subscribed') return { ok: false, code: 'cli-no-quota' }
    if (subscriptionInfo.status !== 'active' || subscriptionInfo.specCode === null) return { ok: false, code: 'cli-failed' }
    const usageInfo = parseQianwenOAuthUsage(usage)
    if (usageInfo === null) return { ok: false, code: 'cli-failed' }
    const total = parseQianwenOAuthQuotaConfig(quotaConfig, subscriptionInfo.specCode, usageInfo.cycle)
    if (total === undefined) return { ok: false, code: 'cli-failed' }
    const totalText = String(total)
    const remainingText = computedCreditText(total * (1 - usageInfo.usedRatio))
    return {
      ok: true,
      value: {
        planName: PLAN_NAMES[subscriptionInfo.specCode] ?? subscriptionInfo.specCode,
        status: 'active',
        totalCredits: totalText,
        remainingCredits: remainingText,
        usedPercent: usageInfo.usedRatio * 100,
        resetsAt: usageInfo.resetTime,
      },
    }
  } catch (error) {
    return { ok: false, code: failureCode(error) }
  }
}
