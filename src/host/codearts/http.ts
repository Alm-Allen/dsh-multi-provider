import { createHash } from 'node:crypto'
import type { CodeartsCredentials } from './token-store.ts'
import { signCodeartsRequest } from './signer.ts'
import { CODEARTS_USER_AGENT } from './types.ts'

export interface CodeartsRequestOptions {
  method?: string
  headers?: Record<string, string>
  body?: string | Uint8Array
  signal?: AbortSignal
  fetchFn?: typeof fetch
  now?: Date
}

/**
 * 一份 CodeArts 凭据对应的稳定上游会话 id。
 *
 * 上游按 x-ot-session-id 逐账号统计并发会话，上限 3 个。若把它从对话派生，
 * 每次聊天都会新开一个会话名额，第一条对话就用满额度。
 */
export function codeartsUpstreamSessionId(credentials: CodeartsCredentials): string {
  const who = [
    credentials.domainId.trim(),
    credentials.userId.trim() || credentials.userName.trim() || credentials.dpopPrivateKey.x,
  ].filter(value => value !== '').join('|')
  const digest = createHash('sha256').update('codearts-session:' + (who || credentials.accessKeyId)).digest('hex').slice(0, 16)
  return 'ses_' + digest
}

/** 同一账号每个签名请求都带上的会话标识。 */
export function codeartsSessionHeaders(credentials: CodeartsCredentials): Record<string, string> {
  const session = codeartsUpstreamSessionId(credentials)
  return { 'x-ot-session-id': session, 'user-session-id': session }
}

export async function fetchSignedCodearts(
  credentials: CodeartsCredentials,
  url: string,
  options: CodeartsRequestOptions = {},
): Promise<Response> {
  const bodyBytes = options.body === undefined ? Buffer.alloc(0)
    : typeof options.body === 'string' ? Buffer.from(options.body) : Buffer.from(options.body)
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
    'x-auth-token': credentials.securityToken,
    'x-language': 'zh-cn',
    'app-id': 'CodeAgent3.0',
    is_confidential: 'false',
    'user-agent': CODEARTS_USER_AGENT,
    ...codeartsSessionHeaders(credentials),
    ...options.headers,
  }
  const request = new Request(url, {
    method: options.method ?? 'GET',
    headers,
    ...(bodyBytes.length === 0 ? {} : { body: bodyBytes }),
  })
  signCodeartsRequest(request, bodyBytes, {
    accessKeyId: credentials.accessKeyId,
    secretAccessKey: credentials.secretAccessKey,
    securityToken: credentials.securityToken,
  }, options.now ?? new Date())
  // DSH 的 fetch 包装器只认 URL 字符串；传 Request 对象会被它字符串化成
  // "[object Request]"，URL 解析随即失败。签名后的头与 body 照留，交给包装器的
  // 是它期望的 (url, init) 两段式。
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers: Object.fromEntries(request.headers.entries()),
    ...(bodyBytes.length === 0 ? {} : { body: bodyBytes }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  }
  return (options.fetchFn ?? fetch)(url, init)
}

export async function fetchSignedCodeartsJson(
  credentials: CodeartsCredentials,
  url: string,
  options: CodeartsRequestOptions = {},
): Promise<unknown> {
  const response = await fetchSignedCodearts(credentials, url, options)
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error('CodeArts HTTP ' + response.status + ': ' + detail.slice(0, 300))
  }
  return response.json() as Promise<unknown>
}
