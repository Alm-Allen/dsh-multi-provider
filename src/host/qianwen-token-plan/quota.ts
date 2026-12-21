/**
 * Qianwen Token Plan quota reader.
 *
 * The caller names exactly one source: the official Qwen CLI, or the console
 * Cookie gateway. A failed read is final and never probes the other source.
 * The Cookie is a console session credential and never appears in a result or error.
 */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isRecord, safeJsonParse } from '../common/json-utils.ts'
import type {
  QianwenQuotaDto,
  QianwenQuotaFailureCode,
  QianwenQuotaSource,
} from '../../shared/qianwen-token-plan-contracts.ts'
import type { QianwenCredentialStore } from './token-store.ts'

export interface QianwenCliRunResult {
  stdout: string
  stderr?: string
}

export interface QianwenCliRunOptions {
  timeoutMs?: number
}

export type QianwenCliRunner = (args: readonly string[], runOptions?: QianwenCliRunOptions) => Promise<QianwenCliRunResult>

export interface QianwenQuotaOptions {
  fetchFn?: typeof fetch
  runCli?: QianwenCliRunner
  now?: () => number
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
}

export interface QianwenQuotaValue {
  planName: string | null
  status: string | null
  totalCredits: string | null
  remainingCredits: string | null
  usedPercent: number | null
  resetsAt: number | null
}

type ProbeResult =
  | { ok: true; value: QianwenQuotaValue }
  | { ok: false; code: QianwenQuotaFailureCode }

const CLI_QUOTA_STATUS_ARGS: readonly string[] = ['subscription', 'tokenplan', 'status', '--format', 'json']
const CLI_QUOTA_PLAN_LIST_ARGS: readonly string[] = ['subscription', 'tokenplan', 'list', '--format', 'json']
const CLI_TIMEOUT_MS = 15_000
const CLI_MAX_BUFFER = 1024 * 1024
const CONSOLE_TIMEOUT_MS = 20_000

const CONSOLE_ORIGIN = 'https://platform-home.qianwenai.com'
const CONSOLE_GATEWAY = 'https://cs-data.qianwenai.com/data/api.json'
const CONSOLE_DASHBOARD = CONSOLE_ORIGIN + '/analytics/token-plan/individual'
const CONSOLE_API_PREFIX = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2'
const CONSOLE_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const TIER_NAMES: Record<string, string> = {
  lite: 'Lite', essential: 'Essential', standard: 'Standard', pro: 'Pro',
}

function record(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

function searchRecord(value: unknown, test: (candidate: Record<string, unknown>) => boolean): Record<string, unknown> | undefined {
  const queue: unknown[] = [value]
  const seen = new Set<unknown>()
  while (queue.length > 0) {
    const current = queue.shift()
    if (!isRecord(current) || seen.has(current)) continue
    seen.add(current)
    if (test(current)) return current
    for (const child of Object.values(current)) {
      if (isRecord(child) && !seen.has(child)) queue.push(child)
    }
  }
  return undefined
}

/** Decimal text is kept as text: never pass Credits through a lossy rounding step. */
export function qianwenCreditText(value: unknown): string | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? String(value) : null
  if (typeof value !== 'string') return null
  const text = value.trim().replace(/,/g, '')
  return /^\d+(?:\.\d+)?$/.test(text) ? text : null
}

function qianwenPercent(value: unknown): number | null {
  let numeric: number
  if (typeof value === 'number') numeric = value
  else if (typeof value === 'string' && value.trim() !== '') {
    const text = value.trim().endsWith('%') ? value.trim().slice(0, -1) : value.trim()
    numeric = Number(text)
  } else return null
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) return null
  return numeric
}

function qianwenTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.trunc(value)
  if (typeof value !== 'string' || value.trim() === '') return null
  if (/^\d+$/.test(value.trim())) {
    const numeric = Number(value.trim())
    return Number.isFinite(numeric) && numeric > 0 ? numeric : null
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function derivedUsedPercent(total: string | null, remaining: string | null): number | null {
  if (total === null || remaining === null) return null
  const totalNumber = Number(total)
  const remainingNumber = Number(remaining)
  if (!Number.isFinite(totalNumber) || totalNumber <= 0 || !Number.isFinite(remainingNumber) || remainingNumber < 0) return null
  return Math.max(0, Math.min(100, (1 - remainingNumber / totalNumber) * 100))
}

function computedCreditText(value: number): string | null {
  if (!Number.isFinite(value) || value < 0) return null
  return String(Number(value.toPrecision(15)))
}

export type QianwenCliParse = { kind: 'quota'; value: QianwenQuotaValue } | { kind: 'no-quota' } | { kind: 'invalid' }

/** Parse the qianwen subscription tokenplan status JSON for the individual subscription. */
export function parseQianwenTokenPlanStatus(stdout: string): QianwenCliParse {
  const text = stdout.trim()
  if (text === '') return { kind: 'invalid' }
  const parsed = safeJsonParse(text)
  if (!isRecord(parsed)) return { kind: 'invalid' }
  const individual = record(parsed.individual)
  if (individual === undefined) return { kind: 'invalid' }
  const status = typeof individual.status === 'string' && individual.status.trim() !== '' ? individual.status.trim() : null
  if (status === 'not_subscribed') return { kind: 'no-quota' }
  const tiers = Array.isArray(individual.tiers) ? individual.tiers : []
  const monthly = record(individual.monthlyCredits)
  const monthlyTier = tiers.map(record).find(row => row?.windowType === 'monthly') ?? record(tiers[0])
  const totalCredits = qianwenCreditText(monthlyTier?.totalCredits)
  const reportedRemaining = qianwenCreditText(monthlyTier?.remainingCredits)
  const remainingPct = qianwenPercent(monthlyTier?.remainingPct) ?? qianwenPercent(monthly?.remainingPct)
  const usedPercent = qianwenPercent(monthlyTier?.usedPct) ?? qianwenPercent(monthly?.usedPct)
    ?? (remainingPct === null ? null : 100 - remainingPct) ?? derivedUsedPercent(totalCredits, reportedRemaining)
  const remainingCredits = reportedRemaining ?? (totalCredits !== null && remainingPct !== null ? computedCreditText(Number(totalCredits) * remainingPct / 100) : null)
  if (totalCredits === null && remainingCredits === null && usedPercent === null) return { kind: 'no-quota' }
  const rawName = typeof individual.name === 'string' && individual.name.trim() !== '' ? individual.name.trim() : null
  const specCode = typeof individual.specCode === 'string' && individual.specCode.trim() !== '' ? individual.specCode.trim().toLowerCase() : null
  const planName = rawName ?? (specCode === null ? null : TIER_NAMES[specCode] ?? specCode.toUpperCase())
  return {
    kind: 'quota',
    value: {
      planName,
      status,
      totalCredits,
      remainingCredits,
      usedPercent,
      resetsAt: qianwenTime(monthlyTier?.resetAt ?? monthly?.resetTime),
    },
  }
}

/** Read the current individual plan's absolute total from subscription tokenplan list JSON. */
export function parseQianwenCliPlanTotal(stdout: string, planCode: string, windowType = 'monthly'): string | null {
  const parsed = safeJsonParse(stdout)
  if (!isRecord(parsed) || !Array.isArray(parsed.sections)) return null
  const section = parsed.sections.map(record).find(row => row?.edition === 'individual' && row.currentPlan === planCode)
  if (section === undefined || !Array.isArray(section.plans)) return null
  const plan = section.plans.map(record).find(row => row?.tier === planCode && Array.isArray(row.quotaWindows))
  if (plan === undefined) return null
  const window = (plan.quotaWindows as unknown[]).map(record).find(row => row?.windowType === windowType)
  return qianwenCreditText(window?.totalCredits)
}

/** @deprecated Use parseQianwenTokenPlanStatus: usage summary is a consumption report, not a balance. */
export const parseQianwenCliSummary = parseQianwenTokenPlanStatus

function classifyCliFailure(error: unknown): QianwenQuotaFailureCode {
  if (!isRecord(error)) return 'cli-failed'
  const code = error.code
  if (code === 'ENOENT' || code === 'EACCES' || code === 'ENOTFOUND') return 'cli-missing'
  if (code === 'ETIMEDOUT' || code === 'ABORT_ERR' || error.killed === true || error.name === 'TimeoutError') return 'cli-timeout'
  if (code === 2 || code === '2') return 'cli-unauthenticated'
  const stderr = typeof error.stderr === 'string' ? error.stderr : ''
  const message = typeof error.message === 'string' ? error.message : ''
  if (/AUTH_REQUIRED|not\s+logged\s+in|not\s+authenticated|未登录|请先登录|auth\s+login/i.test(stderr + ' ' + message)) return 'cli-unauthenticated'
  return 'cli-failed'
}

function windowsQianwenEntry(env: NodeJS.ProcessEnv): { command: string; args: string[] } | null {
  const rawPath = env.PATH ?? env.Path ?? ''
  for (const directory of rawPath.split(path.delimiter)) {
    if (!path.isAbsolute(directory)) continue
    const packageDirectory = path.join(directory, 'node_modules', '@qianwenai', 'qianwen-cli')
    try {
      const manifest = JSON.parse(readFileSync(path.join(packageDirectory, 'package.json'), 'utf8')) as unknown
      if (!isRecord(manifest)) continue
      const bin = manifest.bin
      const relative = typeof bin === 'string' ? bin : isRecord(bin) && typeof bin.qianwen === 'string' ? bin.qianwen : null
      if (relative === null) continue
      const entry = path.resolve(packageDirectory, relative)
      if (existsSync(entry)) return { command: process.execPath, args: [entry] }
    } catch { /* try the next absolute PATH directory */ }
  }
  return null
}

/**
 * Default runner. Never invokes a shell: POSIX uses the qianwen shebang
 * directly; Windows resolves npm's package entry and starts it with Node,
 * because a .cmd wrapper cannot be executed without a shell.
 */
export function createQianwenCliRunner(options: Pick<QianwenQuotaOptions, 'env' | 'platform'> = {}): QianwenCliRunner {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  return (args, runOptions = {}) => new Promise((resolve, reject) => {
    const windowsEntry = platform === 'win32' ? windowsQianwenEntry(env) : null
    if (platform === 'win32' && windowsEntry === null) {
      reject(Object.assign(new Error('qianwen CLI not found'), { code: 'ENOENT' }))
      return
    }
    const command = windowsEntry?.command ?? 'qianwen'
    const commandArgs = [...(windowsEntry?.args ?? []), ...args]
    execFile(command, commandArgs, {
      encoding: 'utf8', env, maxBuffer: CLI_MAX_BUFFER, timeout: runOptions.timeoutMs ?? CLI_TIMEOUT_MS, windowsHide: true, shell: false,
    }, (error, stdout, stderr) => {
      if (error !== null) {
        reject(Object.assign(new Error('qianwen CLI failed'), {
          code: (error as NodeJS.ErrnoException).code,
          killed: error.killed,
          signal: error.signal,
          stderr: typeof stderr === 'string' ? stderr : '',
        }))
        return
      }
      resolve({ stdout: typeof stdout === 'string' ? stdout : String(stdout), stderr: typeof stderr === 'string' ? stderr : '' })
    })
  })
}

export async function readQianwenCliQuota(options: QianwenQuotaOptions = {}): Promise<ProbeResult> {
  let result: QianwenCliRunResult
  try {
    result = await (options.runCli ?? createQianwenCliRunner(options))(CLI_QUOTA_STATUS_ARGS)
  } catch (error) {
    return { ok: false, code: classifyCliFailure(error) }
  }
  const parsed = parseQianwenTokenPlanStatus(result.stdout)
  if (parsed.kind === 'quota') {
    if (parsed.value.totalCredits === null) {
      try {
        const root = safeJsonParse(result.stdout)
        const individual = isRecord(root) && isRecord(root.individual) ? root.individual : undefined
        const planCode = typeof individual?.specCode === 'string' ? individual.specCode : ''
        const windowType = Array.isArray(individual?.tiers) && isRecord(individual.tiers[0]) && typeof individual.tiers[0].windowType === 'string'
          ? individual.tiers[0].windowType : 'monthly'
        const list = await (options.runCli ?? createQianwenCliRunner(options))(CLI_QUOTA_PLAN_LIST_ARGS)
        const totalCredits = parseQianwenCliPlanTotal(list.stdout, planCode, windowType)
        if (totalCredits !== null) {
          const remainingPct = qianwenPercent(record(Array.isArray(individual?.tiers) ? individual.tiers[0] : undefined)?.remainingPct)
            ?? qianwenPercent(record(individual?.monthlyCredits)?.remainingPct)
          return {
            ok: true,
            value: {
              ...parsed.value,
              totalCredits,
              remainingCredits: remainingPct === null ? parsed.value.remainingCredits : computedCreditText(Number(totalCredits) * remainingPct / 100),
            },
          }
        }
      } catch { /* an absolute total is optional; the reported percentage is still usable */ }
    }
    return { ok: true, value: parsed.value }
  }
  return { ok: false, code: parsed.kind === 'no-quota' ? 'cli-no-quota' : 'cli-failed' }
}

function consoleHeaders(cookie: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept: 'application/json', cookie, origin: CONSOLE_ORIGIN, referer: CONSOLE_DASHBOARD, 'user-agent': CONSOLE_USER_AGENT, ...extra,
  }
}

async function consoleText(fetchFn: typeof fetch, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response
  try {
    response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(CONSOLE_TIMEOUT_MS) })
  } catch { throw new Error('console request failed') }
  if (!response.ok) throw new Error('console HTTP ' + response.status)
  const text = await response.text()
  const parsed = safeJsonParse(text)
  if (!isRecord(parsed)) throw new Error('console response is not JSON')
  return parsed
}

async function consoleSecToken(fetchFn: typeof fetch, cookie: string): Promise<string> {
  const parsed = await consoleText(fetchFn, CONSOLE_ORIGIN + '/tool/user/info.json', { headers: consoleHeaders(cookie) })
  const data = record(parsed.data)
  const token = data?.secToken
  if (typeof token !== 'string' || token === '') throw new Error('console Cookie expired or has no secToken')
  return token
}

function consoleEnvelope(raw: unknown): unknown {
  const data = record(raw)?.data
  const envelope = record(data)?.DataV2
  const value = record(envelope)?.data
  if (value === undefined || value === null) throw new Error('console gateway returned no payload')
  if (isRecord(value) && value.success === false) throw new Error('console gateway rejected the request')
  if (isRecord(value) && 'data' in value) {
    const inner = value.data
    if (isRecord(inner) && inner.success === false) throw new Error('console gateway rejected the request')
    return inner ?? value
  }
  return value
}

async function consoleGateway(fetchFn: typeof fetch, cookie: string, secToken: string, apiName: string, data: Record<string, unknown> = {}): Promise<unknown> {
  const cornerstone: Record<string, unknown> = {
    feTraceId: randomUUID(), feURL: CONSOLE_DASHBOARD, protocol: 'V2', console: 'ONE_CONSOLE', productCode: 'p_efm',
    switchUserType: 3, domain: 'platform-home.qianwenai.com', consoleSite: 'QIANWENAI', userNickName: '', userPrincipalName: '', xsp_lang: 'zh-CN',
  }
  const anonymous = /(?:^|;\s*)cna=([^;]+)/.exec(cookie)
  if (anonymous !== null) cornerstone['X-Anonymous-Id'] = anonymous[1]!.trim()
  const params = { Api: apiName, V: '1.0', Data: { cornerstoneParam: cornerstone, ...data } }
  const query = new URLSearchParams({ action: 'BroadScopeAspnGateway', product: 'sfm_bailian', api: apiName, _v: 'undefined' }).toString()
  const body = new URLSearchParams({
    product: 'sfm_bailian', action: 'BroadScopeAspnGateway', region: 'cn-beijing', language: 'zh-CN',
    params: JSON.stringify(params), sec_token: secToken,
  }).toString()
  const parsed = await consoleText(fetchFn, CONSOLE_GATEWAY + '?' + query, {
    method: 'POST', headers: consoleHeaders(cookie, { 'content-type': 'application/x-www-form-urlencoded' }), body,
  })
  return consoleEnvelope(parsed)
}

function computedAdd(left: number, right: number): string | null {
  return computedCreditText(left + right)
}

function addonCredits(payload: unknown): number {
  const board = searchRecord(payload, candidate => Array.isArray(candidate.items)) ?? record(payload)
  const items = board !== undefined && Array.isArray(board.items) ? board.items : []
  let total = 0
  for (const item of items) {
    if (!isRecord(item)) continue
    const raw = item.quota ?? item.credits ?? item.amount ?? item.totalQuota
    const text = qianwenCreditText(raw)
    if (text !== null) total += Number(text)
  }
  return total
}

async function readQianwenCookieQuota(cookie: string, options: QianwenQuotaOptions): Promise<QianwenQuotaValue> {
  const fetchFn = options.fetchFn ?? fetch
  const secToken = await consoleSecToken(fetchFn, cookie)
  const [usageResult, quotaResult, subResult] = await Promise.allSettled([
    consoleGateway(fetchFn, cookie, secToken, CONSOLE_API_PREFIX + '/usage'),
    consoleGateway(fetchFn, cookie, secToken, CONSOLE_API_PREFIX + '/quota-config'),
    consoleGateway(fetchFn, cookie, secToken, CONSOLE_API_PREFIX + '/subscription'),
  ])
  if (usageResult.status === 'rejected') throw new Error('console usage read failed')
  const usage = searchRecord(usageResult.value, candidate => candidate.per1MonthPercentage !== undefined)
  const rawRatio = usage?.per1MonthPercentage
  let ratio = typeof rawRatio === 'number' ? rawRatio : typeof rawRatio === 'string' ? Number(rawRatio) : NaN
  if (!Number.isFinite(ratio) || ratio < 0) throw new Error('console usage has no monthly ratio')
  if (ratio > 1 && ratio <= 100) ratio /= 100
  if (ratio > 1) throw new Error('console usage ratio out of range')

  const subscription = subResult.status === 'fulfilled'
    ? searchRecord(subResult.value, candidate => typeof candidate.specCode === 'string')
    : undefined
  const specCode = typeof subscription?.specCode === 'string' ? subscription.specCode.trim().toLowerCase() : ''
  const quotaBoard = quotaResult.status === 'fulfilled' ? searchRecord(quotaResult.value, candidate => Object.keys(TIER_NAMES).some(key => isRecord(candidate[key]))) : undefined
  const tier = quotaBoard !== undefined && specCode !== '' ? record(quotaBoard[specCode]) : undefined
  const monthlyText = tier !== undefined ? qianwenCreditText(tier.monthly ?? tier.monthlyCredits) : null
  const monthly = monthlyText === null ? null : Number(monthlyText)

  let totalCredits: string | null = null
  if (monthly !== null) {
    let addons = 0
    try {
      const addonPayload = await consoleGateway(fetchFn, cookie, secToken, CONSOLE_API_PREFIX + '/addon/list', { pageNum: 1, pageSize: 100 })
      addons = addonCredits(addonPayload)
    } catch { /* add-on lookup is optional; the base allowance is still valid */ }
    totalCredits = computedAdd(monthly, addons)
  }
  const usedPercent = ratio * 100
  const remainingCredits = totalCredits === null ? null : computedCreditText(Number(totalCredits) * (1 - ratio))
  return {
    planName: TIER_NAMES[specCode] ?? (specCode === '' ? null : specCode.toUpperCase()),
    status: typeof subscription?.status === 'string' ? subscription.status : null,
    totalCredits,
    remainingCredits,
    usedPercent,
    resetsAt: qianwenTime(usage?.per1MonthResetTime),
  }
}

/**
 * Read the plan balance from the one source the user selected. A failure is
 * reported as a stable code, never as raw command/HTTP output, and never
 * triggers a request to the other source.
 */
export async function readQianwenQuota(
  store: QianwenCredentialStore,
  source: QianwenQuotaSource,
  options: QianwenQuotaOptions = {},
): Promise<QianwenQuotaDto> {
  const checkedAt = (options.now ?? Date.now)()
  if (source === 'cli') {
    const cli = await readQianwenCliQuota(options)
    if (cli.ok) return { ok: true, source: 'cli', checkedAt, ...cli.value }
    return { ok: false, source: 'cli', checkedAt, code: cli.code }
  }

  const credentials = await store.read()
  const cookie = typeof credentials?.consoleCookie === 'string' ? credentials.consoleCookie.trim() : ''
  if (cookie === '') return { ok: false, source: 'cookie', checkedAt, code: 'cookie-missing' }
  try {
    const value = await readQianwenCookieQuota(cookie, options)
    return { ok: true, source: 'cookie', checkedAt, ...value }
  } catch {
    return { ok: false, source: 'cookie', checkedAt, code: 'cookie-failed' }
  }
}
