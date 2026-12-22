import { randomBytes } from 'node:crypto'
import { t } from '../common/i18n/index.ts'
import type { QianwenLoginStateDto } from '../../shared/qianwen-token-plan-contracts.ts'
import {
  createQianwenPkce,
  pollQianwenDeviceToken,
  QianwenOAuthError,
  requestQianwenDeviceAuthorization,
} from './oauth.ts'
import type { QianwenOAuthCredentialStore } from './token-store.ts'

let currentFlow: QianwenLoginStateDto = { status: 'idle' }
let generation = 0
let activeAbort: AbortController | null = null

export function getQianwenLoginState(): QianwenLoginStateDto {
  return { ...currentFlow }
}

export function resetQianwenLoginState(): void {
  generation += 1
  activeAbort?.abort()
  activeAbort = null
  currentFlow = { status: 'idle' }
}

export interface QianwenLoginOptions {
  /** Explicitly replace an existing login: start a fresh device flow. */
  relogin?: boolean
  fetchFn?: typeof fetch
  now?: () => number
  /** Test seam only: shorten the server-provided polling interval. */
  pollIntervalMs?: number
}

function waitForPoll(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason ?? new Error('aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function waitQianwenDeviceLogin(input: {
  clientId: string
  deviceToken: string
  codeVerifier: string
  expiresIn: number
  interval: number
  fetchFn?: typeof fetch
  signal: AbortSignal
  now: () => number
  pollIntervalMs?: number
}): Promise<{ accessToken: string; expiresAt: number; account?: string }> {
  const deadline = Date.now() + Math.max(1, input.expiresIn) * 1000
  let interval = input.interval > 0 ? input.interval : 5
  let failures = 0
  while (Date.now() < deadline) {
    const baseMs = input.pollIntervalMs ?? interval * 1000
    await waitForPoll(Math.max(1, baseMs), input.signal)
    if (input.signal.aborted) throw new Error('login cancelled')
    let result
    try {
      result = await pollQianwenDeviceToken({
        clientId: input.clientId,
        deviceToken: input.deviceToken,
        codeVerifier: input.codeVerifier,
        ...(input.fetchFn === undefined ? {} : { fetchFn: input.fetchFn }),
        signal: input.signal,
      })
    } catch (error) {
      if (error instanceof QianwenOAuthError && error.kind === 'unauthorized') throw error
      failures += 1
      if (failures >= 3) throw error
      continue
    }
    failures = 0
    if (result.status === 'complete') return result.credentials
    if (result.status === 'slow_down') {
      interval += 5
      continue
    }
    if (result.status === 'access_denied') throw new QianwenOAuthError('login was denied', 'unauthorized')
    if (result.status === 'expired_token') throw new QianwenOAuthError('device code expired', 'unauthorized')
  }
  throw new QianwenOAuthError('device code expired', 'timeout')
}

/**
 * Start Qwen's official OAuth Device Flow in the host process and save the
 * resulting access token in the plugin's encrypted OAuth credential store.
 * The browser only receives the public verification URL and login state.
 */
export async function beginQianwenLogin(
  oauthStore: QianwenOAuthCredentialStore,
  options: QianwenLoginOptions = {},
): Promise<QianwenLoginStateDto> {
  if (currentFlow.status === 'pending') return getQianwenLoginState()
  const activeGeneration = ++generation
  activeAbort?.abort()
  const now = options.now ?? Date.now
  const startedAt = now()
  let existing = null
  try { existing = await oauthStore.read() } catch { existing = null }
  if (existing !== null && existing.expiresAt > now() && options.relogin !== true) {
    currentFlow = { status: 'already', startedAt, completedAt: now() }
    return getQianwenLoginState()
  }
  currentFlow = { status: 'pending', startedAt }
  const controller = new AbortController()
  activeAbort = controller
  try {
    const pkce = createQianwenPkce()
    const clientId = randomBytes(32).toString('base64url')
    const authorization = await requestQianwenDeviceAuthorization({
      clientId,
      codeChallenge: pkce.challenge,
      ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
      signal: controller.signal,
    })
    if (activeGeneration !== generation) return getQianwenLoginState()
    currentFlow = { status: 'pending', authUrl: authorization.verificationUrl, startedAt }
    void (async () => {
      try {
        const credentials = await waitQianwenDeviceLogin({
          clientId,
          deviceToken: authorization.token,
          codeVerifier: pkce.verifier,
          expiresIn: authorization.expiresIn,
          interval: authorization.interval,
          ...(options.fetchFn === undefined ? {} : { fetchFn: options.fetchFn }),
          signal: controller.signal,
          now,
          ...(options.pollIntervalMs === undefined ? {} : { pollIntervalMs: options.pollIntervalMs }),
        })
        if (activeGeneration !== generation) return
        await oauthStore.write(credentials)
        if (activeGeneration !== generation) return
        currentFlow = { status: 'complete', startedAt, completedAt: now() }
      } catch {
        if (activeGeneration !== generation) return
        currentFlow = { status: 'error', startedAt, completedAt: now(), error: t('qwen.loginFailed') }
      }
    })()
    return getQianwenLoginState()
  } catch {
    if (activeGeneration === generation) {
      currentFlow = { status: 'error', startedAt, completedAt: now(), error: t('qwen.loginStartFailed') }
    }
    return getQianwenLoginState()
  }
}
