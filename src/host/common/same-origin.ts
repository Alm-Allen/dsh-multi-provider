import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

/**
 * Whether one mutation request comes from this application's own document.
 *
 * Two shapes reach these routes:
 *
 * 1. A browser page served by this Host. The browser states its origin, and it
 *    must name the same authority the request was addressed to. A cross-site
 *    POST always states the foreign origin, so this comparison is what rejects
 *    it.
 *
 * 2. The DSH Desktop shell. Electron's `forwardWebRequest` admits only requests
 *    whose origin is the `dsh-app://app` document, then *removes* the `origin`
 *    header before forwarding to the Host — that application scheme is not an
 *    HTTP origin the Host could compare against. A forwarded request therefore
 *    arrives with no `origin` at all, addressed to the loopback Host.
 *
 * A missing `origin` is consequently accepted only when the request was
 * addressed to a loopback authority, and a stated `origin` must still match
 * exactly. This is not a CSRF opening: a browser cannot issue a cross-site POST
 * without stating the foreign origin, so every cross-site request still fails
 * the comparison — the loopback clause admits only the desktop shell's already
 * validated forward, and a request that never reached loopback keeps the strict
 * requirement.
 *
 * @param request - Incoming mutation request.
 * @returns whether the request may be treated as same-origin.
 */
export function isSameOriginMutation(request: IncomingMessage): boolean {
  const host = request.headers.host
  if (typeof host !== 'string' || host === '') return false
  const origin = request.headers.origin
  if (origin === undefined || origin === '') return isLoopbackAuthority(host)
  try {
    const parsed = new URL(origin)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && parsed.host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}

/**
 * Whether one RFC 6454 serialized origin names an explicit loopback authority.
 *
 * Token 认证的 OAuth 回调路由用它做第二道判据：桌面壳转发的请求可能没有 origin，
 * 但"没有 origin 且指向 loopback"与"有 origin 但说的是别家"必须分开处理。
 */
export function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (parsed.username !== '' || parsed.password !== '') return false
    return isLoopbackAuthority(parsed.host)
  } catch {
    return false
  }
}

/**
 * Constant-time check for an exact `Bearer <token>` Authorization header.
 *
 * 时间恒定不是形式主义：回调路由的 token 是短随机串，逐字符比较会把
 * 匹配长度泄露给能反复请求的一方。
 */
export function bearerTokenMatches(authorization: unknown, expectedToken: string): boolean {
  if (expectedToken.length === 0 || typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    return false
  }
  const actual = Buffer.from(authorization.slice(7), 'utf8')
  const expected = Buffer.from(expectedToken, 'utf8')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/**
 * Whether one `Host` header names the loopback interface.
 *
 * The desktop shell forwards to whatever URL the Host was started with, which
 * is a loopback authority in every supported posture (`127.0.0.1`, `localhost`,
 * or the IPv6 literal).
 */
export function isLoopbackAuthority(host: string): boolean {
  let hostname: string
  try {
    hostname = new URL(`http://${host}`).hostname.toLowerCase()
  } catch {
    return false
  }
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]' || hostname === '::1'
}