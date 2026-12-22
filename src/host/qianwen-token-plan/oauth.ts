/**
 * Qwen's official device-login protocol and the data gateways the CLI uses.
 *
 * Ported from @qianwenai/qianwen-cli 1.13.0 (Apache-2.0): device code with
 * PKCE, then the CLI access-token exchange and Token Plan cs-data read. The
 * plugin owns this host-side flow; no external executable or CLI credential
 * file is used.
 */
import { createHash, randomBytes } from 'node:crypto'
import { isRecord } from '../common/json-utils.ts'

export const QIANWEN_OAUTH_AUTH_ENDPOINT = 'https://t.qianwenai.com'
export const QIANWEN_OAUTH_API_ENDPOINT = 'https://cli.qianwenai.com'
export const QIANWEN_OAUTH_CS_DATA_ENDPOINT = 'https://cs-data.qianwenai.com'
export const QIANWEN_OAUTH_USER_AGENT = 'qianwen-cli/1.13.0'
export const QIANWEN_TOKEN_PLAN_COMMODITY_CODE = 'sfm_tokenplansolo_public_cn'

export const QIANWEN_PLAN_SUBSCRIPTION_API = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/subscription'
export const QIANWEN_PLAN_QUOTA_CONFIG_API = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/quota-config'
export const QIANWEN_PLAN_USAGE_API = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage'

const REQUEST_TIMEOUT_MS = 30_000

export interface QianwenOAuthCredential {
  accessToken: string
  /** Epoch milliseconds from the device-token response's ExpireTime. */
  expiresAt: number
  /** Public account hint shown nowhere; kept only to name the signed-in account locally. */
  account?: string
}

export interface QianwenDeviceAuthorization {
  token: string
  verificationUrl: string
  expiresIn: number
  interval: number
}

export type QianwenDeviceTokenResult =
  | { status: 'authorization_pending' | 'slow_down' | 'access_denied' | 'expired_token' }
  | { status: 'complete'; credentials: QianwenOAuthCredential }

export class QianwenOAuthError extends Error {
  constructor(message: string, readonly kind: 'unauthorized' | 'timeout' | 'failed' = 'failed') {
    super(message)
    this.name = 'QianwenOAuthError'
  }
}

function requestSignal(signal?: AbortSignal): AbortSignal {
  return signal === undefined
    ? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    : AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined
}

export function createQianwenPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

/** POST the device authorization request used by qianwen auth login. */
export async function requestQianwenDeviceAuthorization(input: {
  clientId: string
  codeChallenge: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
}): Promise<QianwenDeviceAuthorization> {
  const url = new URL('/cli/device/code', QIANWEN_OAUTH_AUTH_ENDPOINT)
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('code_challenge', input.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  const fetchFn = input.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'User-Agent': QIANWEN_OAUTH_USER_AGENT },
      signal: requestSignal(input.signal),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new QianwenOAuthError('device authorization timed out', 'timeout')
    }
    throw new QianwenOAuthError('device authorization request failed')
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) {
    throw new QianwenOAuthError(response.status === 401 || response.status === 403 ? 'device authorization rejected' : 'device authorization failed', response.status === 401 || response.status === 403 ? 'unauthorized' : 'failed')
  }
  let parsed: unknown
  try { parsed = JSON.parse(text) as unknown } catch { throw new QianwenOAuthError('device authorization response is not JSON') }
  const root = objectValue(parsed)
  const data = objectValue(root?.Data)
  if (root?.Success !== true || data === undefined) throw new QianwenOAuthError('device authorization was rejected')
  const token = stringValue(data.Token)
  const verificationUrl = stringValue(data.VerificationUrl)
  const expiresIn = numberValue(data.ExpiresIn)
  const interval = numberValue(data.Interval)
  if (token === undefined || verificationUrl === undefined || expiresIn === undefined || interval === undefined) {
    throw new QianwenOAuthError('device authorization response is malformed')
  }
  let parsedUrl: URL
  try { parsedUrl = new URL(verificationUrl) } catch { throw new QianwenOAuthError('device authorization URL is invalid') }
  if (parsedUrl.protocol !== 'https:') throw new QianwenOAuthError('device authorization URL is not HTTPS')
  return { token, verificationUrl: parsedUrl.href, expiresIn, interval }
}

function expiryNumber(value: unknown): number | undefined {
  const numeric = numberValue(value)
  if (numeric !== undefined) return numeric > 0 ? numeric : undefined
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function accountHint(user: unknown): string | undefined {
  const record = objectValue(user)
  if (record === undefined) return undefined
  return stringValue(record.Email) ?? stringValue(record.email) ?? stringValue(record.AliyunId) ?? stringValue(record.aliyunId)
}

/** Poll one device-token request. Callers own the interval until complete. */
export async function pollQianwenDeviceToken(input: {
  clientId: string
  deviceToken: string
  codeVerifier: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
}): Promise<QianwenDeviceTokenResult> {
  const url = new URL('/cli/device/token', QIANWEN_OAUTH_AUTH_ENDPOINT)
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('token', input.deviceToken)
  url.searchParams.set('code_verifier', input.codeVerifier)
  const fetchFn = input.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'User-Agent': QIANWEN_OAUTH_USER_AGENT },
      signal: requestSignal(input.signal),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new QianwenOAuthError('device token poll timed out', 'timeout')
    }
    throw new QianwenOAuthError('device token poll failed')
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) {
    if (/expired/i.test(text)) return { status: 'expired_token' }
    if (/access_denied/i.test(text)) return { status: 'access_denied' }
    if (/slow_down/i.test(text)) return { status: 'slow_down' }
    throw new QianwenOAuthError('device token poll was rejected', response.status === 401 || response.status === 403 ? 'unauthorized' : 'failed')
  }
  let parsed: unknown
  try { parsed = JSON.parse(text) as unknown } catch { throw new QianwenOAuthError('device token response is not JSON') }
  const root = objectValue(parsed)
  const data = objectValue(root?.Data ?? root)
  const rawStatus = typeof data?.Status === 'string' ? data.Status : typeof (root as Record<string, unknown> | undefined)?.status === 'string' ? (root as Record<string, unknown>).status as string : 'authorization_pending'
  const status = rawStatus.toLowerCase()
  if (status === 'authorization_pending' || status === 'slow_down' || status === 'access_denied' || status === 'expired_token') return { status }
  if (status !== 'complete') return { status: 'authorization_pending' }
  const credentials = objectValue(objectValue(data?.Credentials) ?? objectValue((root as Record<string, unknown> | undefined)?.credentials))
  const accessToken = stringValue(credentials?.AccessToken) ?? stringValue(credentials?.access_token)
  const expiresAt = expiryNumber(credentials?.ExpireTime ?? credentials?.expire_time)
  if (accessToken === undefined || expiresAt === undefined) throw new QianwenOAuthError('device token response is missing credentials')
  const account = accountHint(credentials?.User) ?? accountHint((root as Record<string, unknown> | undefined)?.user)
  return { status: 'complete', credentials: { accessToken, expiresAt, ...(account === undefined ? {} : { account }) } }
}

/**
 * Exchange the user OAuth access token for the derived CLI access token the
 * cs-data Token Plan APIs accept. The original token is only ever in this
 * outbound Authorization header, never in a result or error.
 */
export async function exchangeQianwenCliAccessToken(
  accessToken: string,
  options: { fetchFn?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string> {
  const fetchFn = options.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(QIANWEN_OAUTH_API_ENDPOINT + '/data/v2/api.json', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': QIANWEN_OAUTH_USER_AGENT,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        product: 'ModelStudioRegional',
        action: 'GenerateCLIAccessToken',
        region: 'cn-beijing',
        params: {},
        version: '2026-02-10',
      }),
      signal: requestSignal(options.signal),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new QianwenOAuthError('CLI access token exchange timed out', 'timeout')
    }
    throw new QianwenOAuthError('CLI access token exchange failed')
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) throw new QianwenOAuthError('CLI access token exchange rejected', response.status === 401 || response.status === 403 ? 'unauthorized' : 'failed')
  let parsed: unknown
  try { parsed = JSON.parse(text) as unknown } catch { throw new QianwenOAuthError('CLI access token response is not JSON') }
  const root = objectValue(parsed)
  if (root === undefined || String(root.code) !== '200' || root.successResponse !== true) {
    throw new QianwenOAuthError('CLI access token exchange was rejected', root !== undefined && (root.errorCode === 'BailianGateway.Login.NotLogined' || root.errorCode === 'NotAuthorized') ? 'unauthorized' : 'failed')
  }
  const data = objectValue(root.data)
  const token = stringValue(data?.cliAccessToken)
  if (token === undefined || token === accessToken) throw new QianwenOAuthError('CLI access token response is invalid')
  return token
}

/**
 * One cs-data Token Plan call. The gateway nests its business response as
 * top-level successResponse > data.DataV2.data; this returns that data field.
 */
export async function queryQianwenPlanApi(
  cliAccessToken: string,
  api: string,
  data: Record<string, unknown> = {},
  options: { fetchFn?: typeof fetch; signal?: AbortSignal } = {},
): Promise<unknown> {
  const url = new URL('/cli/api.json', QIANWEN_OAUTH_CS_DATA_ENDPOINT)
  url.search = new URLSearchParams({ action: 'BroadScopeAspnGateway', product: 'sfm_bailian', api }).toString()
  const params = {
    Api: api,
    V: '1.0',
    Data: {
      ...data,
      cornerstoneParam: {
        protocol: 'V2', console: 'ONE_CONSOLE', productCode: 'p_efm',
        switchUserType: 3, consoleSite: 'QIANWENAI',
      },
    },
  }
  const body = new URLSearchParams({ params: JSON.stringify(params), region: 'cn-beijing' }).toString()
  const fetchFn = options.fetchFn ?? fetch
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': QIANWEN_OAUTH_USER_AGENT,
        Authorization: `Bearer ${cliAccessToken}`,
      },
      body,
      signal: requestSignal(options.signal),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new QianwenOAuthError('Token Plan request timed out', 'timeout')
    }
    throw new QianwenOAuthError('Token Plan request failed')
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) throw new QianwenOAuthError('Token Plan request rejected', response.status === 401 || response.status === 403 ? 'unauthorized' : 'failed')
  let parsed: unknown
  try { parsed = JSON.parse(text) as unknown } catch { throw new QianwenOAuthError('Token Plan response is not JSON') }
  return unwrapQianwenCsData(parsed)
}

/** Decode the success envelope shape the official CLI's cs-data client accepts. */
export function unwrapQianwenCsData(payload: unknown): unknown {
  const root = objectValue(payload)
  if (root === undefined || String(root.code) !== '200' || root.successResponse !== true) {
    throw new QianwenOAuthError('Token Plan response was rejected')
  }
  const gateway = objectValue(root.data)
  if (gateway === undefined) throw new QianwenOAuthError('Token Plan response is missing the gateway envelope')
  if (gateway.success === false) {
    if (gateway.errorCode === 'BailianGateway.Login.NotLogined') throw new QianwenOAuthError('Token Plan login is required', 'unauthorized')
    throw new QianwenOAuthError('Token Plan gateway rejected the request')
  }
  if (gateway.success !== true || (typeof gateway.errorCode === 'string' && gateway.errorCode !== '')) {
    throw new QianwenOAuthError('Token Plan gateway did not confirm success')
  }
  let rawDataV2: unknown = gateway.DataV2
  if (typeof rawDataV2 === 'string') {
    try { rawDataV2 = JSON.parse(rawDataV2) as unknown } catch { throw new QianwenOAuthError('Token Plan response is malformed') }
  }
  const dataV2 = objectValue(rawDataV2)
  if (dataV2 === undefined || !Array.isArray(dataV2.ret) || typeof dataV2.ret[0] !== 'string' || !dataV2.ret[0].startsWith('SUCCESS::')) {
    throw new QianwenOAuthError('Token Plan response did not confirm gateway success')
  }
  const business = objectValue(dataV2.data)
  if (business === undefined || String(business.code) !== 'SUCCESS' || business.success !== true) {
    throw new QianwenOAuthError('Token Plan business response was rejected')
  }
  return business.data
}
