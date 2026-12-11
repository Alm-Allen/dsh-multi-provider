/**
 * Web `ReadableStream<Uint8Array>` 上的 SSE 按行读取器。
 *
 * 为什么不用 `TextDecoderStream` + 逐行拼接：多字节 UTF-8 字符会被切在两个 chunk 之间，
 * 逐块 decode 会把它拆成替换符；这里的做法是流式 decode 后只按 `\n` 切，
 * 已经切出来的整行立即产出，缓冲区只保留未完成的尾巴，分配量与累积读取量成正比而不是平方。
 * reader 锁一律在 `finally` 里释放：调用方中途 return 时如果不释放，
 * 这条连接的 body 就再也读不了了。
 */
import type { StreamActivity } from './idle-watchdog.ts'

export interface ReadStreamLinesOptions {
  readonly activity?: StreamActivity
  readonly cancelOnEarlyReturn?: boolean
  readonly trimCr?: boolean
}

export async function* readStreamLines(
  body: ReadableStream<Uint8Array>,
  options: ReadStreamLinesOptions = {},
): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const trimCr = options.trimCr ?? true
  let buffer = ''
  let completed = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        completed = true
        break
      }
      if (value !== undefined && value.byteLength > 0) {
        options.activity?.pulse()
        buffer += decoder.decode(value, { stream: true })
        let start = 0
        for (let nl = buffer.indexOf('\n', start); nl !== -1; nl = buffer.indexOf('\n', start)) {
          const end = trimCr && nl > start && buffer.charCodeAt(nl - 1) === 13 ? nl - 1 : nl
          options.activity?.pulse()
          yield buffer.slice(start, end)
          start = nl + 1
        }
        if (start > 0) buffer = start === buffer.length ? '' : buffer.slice(start)
      }
    }
    const tail = buffer + decoder.decode()
    if (tail.length > 0) {
      let start = 0
      for (let nl = tail.indexOf('\n', start); nl !== -1; nl = tail.indexOf('\n', start)) {
        const end = trimCr && nl > start && tail.charCodeAt(nl - 1) === 13 ? nl - 1 : nl
        yield tail.slice(start, end)
        start = nl + 1
      }
      if (start < tail.length) {
        const end = trimCr && tail.charCodeAt(tail.length - 1) === 13 ? tail.length - 1 : tail.length
        yield tail.slice(start, end)
      }
    }
  } finally {
    if (options.cancelOnEarlyReturn && !completed) {
      void reader.cancel().catch(() => undefined)
    } else {
      reader.releaseLock()
    }
  }
}
