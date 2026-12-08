/**
 * 请求体的 zstd 压缩上传。
 *
 * 官方客户端对大的 encoded body 走 zstd 信封；本线路的请求体（长系统提示 + 工具定义）
 * 动辄上百 KB，不压缩时首字等待里有一大截花在上行。压缩发生在 **COSY 编码与签名之后**：
 * 签名覆盖的仍是 encodedBody，传输层只把同一份 ASCII 字节换个信封。
 *
 * 三条不压缩的情况各有理由：开关关掉（部署回滚）、body 太小（压缩头比省下的字节贵）、
 * VPC 端点（内网链路自己不做 zstd，实测回 415）。端点明确拒绝一次之后进入冷却，
 * 下次直接回到 identity——不能每轮都重试一次注定失败的协商。
 */

import * as zlib from 'node:zlib'

export const QODER_COMPRESSION_MIN_CHARS = 4_096
/** 端点拒绝压缩后的冷却时间。 */
export const QODER_COMPRESSION_DISABLE_MS = 30 * 60_000

const disabledUntil = new Map<string, number>()

export interface QoderWireBody {
  body: string | Uint8Array
  compressed: boolean
  originalBytes: number
  sentBytes: number
}

function endpointKey(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.origin + parsed.pathname
  } catch {
    return url
  }
}

function vpcEndpoint(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/u, '')
    return host === 'vpc.qoder.com.cn' || host.endsWith('.vpc.qoder.com.cn')
  } catch {
    return false
  }
}

function compressionDisabled(key: string, now: number): boolean {
  const until = disabledUntil.get(key)
  if (until === undefined) return false
  if (now >= until) {
    disabledUntil.delete(key)
    return false
  }
  return true
}

/** 让下一次请求回到 identity；由适配器的拒绝路径调用。 */
export function disableQoderCompression(url: string, now: number = Date.now()): void {
  disabledUntil.set(endpointKey(url), now + QODER_COMPRESSION_DISABLE_MS)
}

/** 测试用：清掉端点冷却，避免用例之间互相污染。 */
export function resetQoderCompressionForTests(): void {
  disabledUntil.clear()
}

/** Node 的 zstd 只在较新版本里存在；没有就当作不可用，压缩路径自动回落到 identity。 */
function zstdCompress(input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const fn = (zlib as unknown as {
      zstdCompress?: (buffer: Buffer, options: unknown, callback: (error: Error | null, result: Buffer) => void) => void
    }).zstdCompress
    if (typeof fn !== 'function') {
      reject(new Error('zstd is unavailable'))
      return
    }
    const constants = zlib.constants as unknown as { ZSTD_c_compressionLevel?: number }
    const level = constants.ZSTD_c_compressionLevel
    fn(input, level === undefined ? {} : { params: { [level]: 1 } }, (error, result) => {
      if (error !== null) reject(error)
      else resolve(result)
    })
  })
}

/** 这一步真正要发出去的 body：压缩得了就压缩，任何一步不成立都原样发。 */
export async function qoderWireBody(
  encodedBody: string,
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<QoderWireBody> {
  const originalBytes = Buffer.byteLength(encodedBody, 'utf8')
  const key = endpointKey(url)
  const enabled = env.DSH_QODER_REQUEST_COMPRESSION !== '0'
  if (!enabled || originalBytes < QODER_COMPRESSION_MIN_CHARS || vpcEndpoint(url)
    || compressionDisabled(key, Date.now())) {
    return { body: encodedBody, compressed: false, originalBytes, sentBytes: originalBytes }
  }
  try {
    const compressed = await zstdCompress(Buffer.from(encodedBody, 'utf8'))
    if (compressed.byteLength >= originalBytes) {
      return { body: encodedBody, compressed: false, originalBytes, sentBytes: originalBytes }
    }
    return {
      body: new Uint8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength),
      compressed: true,
      originalBytes,
      sentBytes: compressed.byteLength,
    }
  } catch {
    return { body: encodedBody, compressed: false, originalBytes, sentBytes: originalBytes }
  }
}

/**
 * 上游是否明确拒绝了压缩信封。
 *
 * 只认「编码不认」这一类应答：415 与带 unsupported/zstd 字样的 400。403 只有在同时提到
 * signature 与 101/invalid 时才算——那是压缩改变了签名校验的输入，与账号无关。
 */
export function isQoderCompressionRejection(status: number, text: string): boolean {
  if (status === 415) return /zstd|content[- ]encoding|compressed (?:request|body)/iu.test(text)
  if (status === 400) return /unsupported.*(?:encoding|zstd|content[- ]encoding)/iu.test(text)
  if (status === 403) {
    if (!/signature/iu.test(text)) return false
    return /(?:101|invalid)/iu.test(text)
  }
  return false
}
