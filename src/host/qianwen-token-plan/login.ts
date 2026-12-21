import { isRecord, safeJsonParse } from '../common/json-utils.ts'
import { t } from '../common/i18n/index.ts'
import { createQianwenCliRunner, type QianwenCliRunner } from './quota.ts'
import type { QianwenLoginStateDto } from '../../shared/qianwen-token-plan-contracts.ts'

let currentFlow: QianwenLoginStateDto = { status: 'idle' }
let generation = 0

export function getQianwenLoginState(): QianwenLoginStateDto {
  return { ...currentFlow }
}

export function resetQianwenLoginState(): void {
  generation += 1
  currentFlow = { status: 'idle' }
}

/** Read the verification URL from qianwen auth login --init-only --format json. */
export function parseQianwenLoginInit(stdout: string): string | null {
  const parsed = safeJsonParse(stdout)
  if (!isRecord(parsed) || !Array.isArray(parsed.events)) return null
  const event = parsed.events.find(item => isRecord(item) && item.event === 'device_code')
  if (!isRecord(event) || typeof event.verification_url !== 'string' || event.verification_url === '') return null
  try {
    const url = new URL(event.verification_url)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** qianwen auth login --init-only reports this instead of a device code when a session exists. */
export function isQianwenAlreadyAuthenticated(stdout: string): boolean {
  const parsed = safeJsonParse(stdout)
  if (!isRecord(parsed) || !Array.isArray(parsed.events)) return false
  return parsed.events.some(item => isRecord(item) && item.event === 'already_authenticated' && item.authenticated === true)
}

export interface QianwenLoginOptions {
  /** Explicitly replace the existing CLI login: log out first, then start a new Device Flow. */
  relogin?: boolean
}

/**
 * Start Qwen's official OAuth Device Flow (the same flow as qianwen auth login)
 * from the plugin page. The browser only sees the verification URL; the
 * credential stays in the CLI's own credential store after --complete succeeds.
 */
export async function beginQianwenLogin(
  runner: QianwenCliRunner = createQianwenCliRunner(),
  options: QianwenLoginOptions = {},
): Promise<QianwenLoginStateDto> {
  if (currentFlow.status === 'pending') return getQianwenLoginState()
  const activeGeneration = ++generation
  const startedAt = Date.now()
  currentFlow = { status: 'pending', startedAt }
  let init: string
  try {
    init = (await runner(['auth', 'login', '--init-only', '--format', 'json'])).stdout
  } catch {
    if (activeGeneration === generation) currentFlow = { status: 'error', startedAt, completedAt: Date.now(), error: t('qwen.loginStartFailed') }
    return getQianwenLoginState()
  }
  if (isQianwenAlreadyAuthenticated(init)) {
    if (options.relogin !== true) {
      if (activeGeneration === generation) currentFlow = { status: 'already', startedAt, completedAt: Date.now() }
      return getQianwenLoginState()
    }
    try {
      await runner(['auth', 'logout', '--format', 'json'])
      init = (await runner(['auth', 'login', '--init-only', '--format', 'json'])).stdout
    } catch {
      if (activeGeneration === generation) currentFlow = { status: 'error', startedAt, completedAt: Date.now(), error: t('qwen.loginStartFailed') }
      return getQianwenLoginState()
    }
  }
  const authUrl = parseQianwenLoginInit(init)
  if (authUrl === null) {
    if (activeGeneration === generation) currentFlow = { status: 'error', startedAt, completedAt: Date.now(), error: t('qwen.loginStartFailed') }
    return getQianwenLoginState()
  }
  currentFlow = { status: 'pending', authUrl, startedAt }

  void (async () => {
    try {
      await runner(['auth', 'login', '--complete', '--format', 'json'], { timeoutMs: 310_000 })
      if (activeGeneration !== generation) return
      currentFlow = { status: 'complete', startedAt, completedAt: Date.now() }
    } catch {
      if (activeGeneration !== generation) return
      currentFlow = { status: 'error', startedAt, completedAt: Date.now(), error: t('qwen.loginFailed') }
    }
  })()
  return getQianwenLoginState()
}
