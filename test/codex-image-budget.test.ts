import { AttachmentId, ImageVariantId, type ImageAttachmentRef, type ImageRequestTarget, type RequestImageAttachment } from '@deepseek-ai/dsh-attachment'
import { createAssistantMessage, createToolResultMessage, createUserMessage, ToolCallId, type GenerateOptions, type ImageBlock } from '@deepseek-ai/dsh-llm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CodexChatGptAdapter } from '../src/host/adapter.ts'
import { normalizeGenerateOptions } from '../src/host/common/llm-compat.ts'
import { OAuthService } from '../src/host/oauth-service.ts'
import { registerPreferenceStore } from '../src/host/preferences.ts'
import { ResponsesClient } from '../src/host/responses-client.ts'
import { buildResponsesPayload, DEFAULT_MAX_REQUEST_IMAGE_BYTES, maxRequestImageBytes } from '../src/host/responses-mapper.ts'
import { MemoryTokenStore } from '../src/host/token-store.ts'

const route = { provider: 'codex-chatgpt', model: 'gpt-6-sol' }
const omitted = { type: 'input_text', text: expect.stringMatching(/^\[image omitted/) }
const projected = { type: 'input_image', image_url: 'data:image/webp;base64,AQID' }

beforeEach(() => { vi.stubEnv('DSH_CODEX_MAX_IMAGE_BYTES', undefined) })
afterEach(() => { vi.unstubAllEnvs() })

function image(id: string, bytes = 300, width = 100, height = 100): ImageBlock {
  return { type: 'image', attachment: { attachmentId: AttachmentId(id), mediaType: 'image/png', bytes, width, height } }
}

async function readImage(ref: ImageAttachmentRef) {
  return { ref, data: new Uint8Array(ref.bytes).fill(ref.attachmentId.charCodeAt(0)) }
}

async function readImageRequest(attachment: ImageAttachmentRef, target: ImageRequestTarget): Promise<RequestImageAttachment> {
  return {
    variantId: ImageVariantId('webp'), attachment, mediaType: 'image/webp', data: new Uint8Array([1, 2, 3]),
    width: target.width, height: target.height, bytes: 3, depth: 'uchar', space: 'srgb', hasAlpha: false,
  }
}

function imageRequest(...content: ImageBlock[]) {
  return normalizeGenerateOptions({ ...route, messages: [createUserMessage({ source: { kind: 'user' }, content })] })
}

describe('Codex 请求图片预算', () => {
  it('默认 2 MiB，部署覆盖优先于线路偏好，其他线路的预算互不影响', () => {
    const configured = 8 * 1024 * 1024
    expect(DEFAULT_MAX_REQUEST_IMAGE_BYTES).toBe(2 * 1024 * 1024)
    expect(maxRequestImageBytes({ DSH_KIMI_CODE_MAX_IMAGE_BYTES: '1000' })).toBe(2 * 1024 * 1024)
    expect(maxRequestImageBytes({}, configured)).toBe(configured)
    expect(maxRequestImageBytes({ DSH_CODEX_MAX_IMAGE_BYTES: ' 3000000 ' }, configured)).toBe(3_000_000)
    for (const invalid of [null, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(maxRequestImageBytes({}, invalid)).toBe(DEFAULT_MAX_REQUEST_IMAGE_BYTES)
    }
  })

  it('无效部署值不能把图片上限降为零或覆盖已保存的预算', () => {
    const configured = 8 * 1024 * 1024
    for (const raw of ['', 'abc', '0', '-1', 'NaN', 'Infinity', '9007199254740992', '0.5']) {
      expect(maxRequestImageBytes({ DSH_CODEX_MAX_IMAGE_BYTES: raw }, configured), raw).toBe(configured)
    }
  })

  it('图片刚好达到上限时原样发送，再少一个字节则保留超过半数预算的最新图', async () => {
    const options = imageRequest(image('a'), image('b'))
    const derive = vi.fn(readImageRequest)
    const attachments = { readImage, readImageRequest: derive }
    // 每张图含 400 字节 base64 和 22 字节 data URL 前缀
    const first = { type: 'input_image', image_url: `data:image/png;base64,${'YWFh'.repeat(100)}` }
    const last = { type: 'input_image', image_url: `data:image/png;base64,${'YmJi'.repeat(100)}` }
    const fits = await buildResponsesPayload(options, attachments, {}, null, false, null, undefined, { imageBudget: 844 })
    expect(fits.input).toContainEqual({ role: 'user', content: [first, last] })
    const trimmed = await buildResponsesPayload(options, attachments, {}, null, false, null, undefined, { imageBudget: 843 })
    expect(trimmed.input).toContainEqual({ role: 'user', content: [omitted, last] })
    expect(derive).not.toHaveBeenCalled()
  })

  it('40 张图片超出默认 2 MiB 时从最早一张开始省略，直到不超过 1 MiB', async () => {
    const messages = Array.from({ length: 40 }, (_, index) => createUserMessage({
      source: { kind: 'user' }, content: [image(`picture-${index}`, 150_000)],
    }))
    const options = normalizeGenerateOptions({ ...route, messages })
    const onImageKeysDropped = vi.fn()
    const payload = await buildResponsesPayload(options, { readImage }, {}, null, false, null, undefined, { onImageKeysDropped })
    const userList = payload.input.filter(entry => entry.role === 'user')
    expect(userList).toHaveLength(40)
    // 5 × 200022 字节在 1 MiB 以内，第 6 张超限
    expect(onImageKeysDropped).toHaveBeenCalledWith(new Set(Array.from({ length: 35 }, (_, i) => `attachment:picture-${i}`)))
    for (const entry of userList.slice(0, 35)) expect(entry.content).toEqual([omitted])
    for (const entry of userList.slice(35)) {
      expect(entry.content).toEqual([{ type: 'input_image', image_url: expect.stringMatching(/^data:image\/png;base64,.{200000}$/) }])
    }
  })

  it('重复引用按每次发送计量，同一附件最后一次出现时仍按最新图保护', async () => {
    const options = imageRequest(image('a'), image('b'), image('a'))
    const onImageKeysDropped = vi.fn()
    const payload = await buildResponsesPayload(options, { readImage }, {}, null, false, null, undefined, {
      imageBudget: 900, onImageKeysDropped,
    })
    const newest = { type: 'input_image', image_url: `data:image/png;base64,${'YWFh'.repeat(100)}` }
    expect(payload.input).toContainEqual({ role: 'user', content: [newest, omitted, newest] })
    expect(onImageKeysDropped).toHaveBeenCalledWith(new Set(['attachment:b']))
  })

  it('粘贴图片、本地 Markdown 图片和工具返回图片共享预算，省略时保留周围文字与工具调用', async () => {
    const raw = `/describe-image/raw/sha256:${'c'.repeat(64)}`
    const fetchFn = vi.fn(async () => new Response(new Uint8Array(300), { headers: { 'content-type': 'image/png' } }))
    const local = { baseUrl: 'http://127.0.0.1:3080', fetchFn }
    const callId = ToolCallId('call_1')
    const options = normalizeGenerateOptions({ ...route, messages: [
      createUserMessage({ source: { kind: 'user' }, content: [image('a'), { type: 'text', text: `前![截图](${raw})后` }] }),
      createAssistantMessage({ source: route, content: [{ type: 'tool-call', id: callId, name: 'read_image', arguments: '{}' }] }),
      createToolResultMessage({ callId, isError: false, content: [image('b')] }),
    ] })
    const onImageKeysDropped = vi.fn()
    const payload = await buildResponsesPayload(options, { readImage }, local, null, false, null, undefined, {
      imageBudget: 900, onImageKeysDropped,
    })
    expect(fetchFn).toHaveBeenCalledWith(local.baseUrl + raw, expect.objectContaining({ redirect: 'error' }))
    expect(onImageKeysDropped).toHaveBeenCalledWith(new Set(['attachment:a', `attachment:raw:${raw}`]))
    expect(payload.input.slice(-4)).toEqual([
      { role: 'user', content: [omitted, { type: 'input_text', text: '前' }, omitted, { type: 'input_text', text: '后' }] },
      { type: 'function_call', name: 'read_image', call_id: callId, arguments: '{}' },
      { type: 'function_call_output', call_id: callId, output: '[image: b]' },
      { role: 'user', content: [{ type: 'input_image', image_url: `data:image/png;base64,${'YmJi'.repeat(100)}` }] },
    ])
    const shorter = { ...options, messages: options.messages.slice(0, 1) }
    const next = await buildResponsesPayload(shorter, { readImage }, local, null, false, null, undefined, {
      imageBudget: 900, priorDroppedImageKeys: onImageKeysDropped.mock.calls[0]![0], onImageKeysDropped,
    })
    expect(next.input.at(-1)).toEqual(payload.input.at(-4))
    expect(onImageKeysDropped).toHaveBeenCalledTimes(1)
  })

  it('本地图片单独超过请求预算时省略，未能读取的链接仍保留原文', async () => {
    const raw = `/describe-image/raw/sha256:${'a'.repeat(64)}`
    const missing = `/describe-image/raw/sha256:${'b'.repeat(64)}`
    const options = normalizeGenerateOptions({ ...route, messages: [{
      role: 'user', content: [{ type: 'text', text: `![原图](${raw})![丢失](${missing})` }],
    }] })
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(300), { headers: { 'content-type': 'image/png' } }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    const onImageKeysDropped = vi.fn()
    const payload = await buildResponsesPayload(options, { readImage }, { baseUrl: 'http://localhost:3080', fetchFn }, null, false, null, undefined, {
      imageBudget: 400, onImageKeysDropped,
    })
    expect(onImageKeysDropped).toHaveBeenCalledWith(new Set([`attachment:raw:${raw}`]))
    expect(payload.input.at(-1)).toEqual({ role: 'user', content: [omitted, { type: 'input_text', text: `![丢失](${missing})` }] })
  })

  it.each([
    [1992, 778, 1_800_000, 1992, 778, 786_432],
    [4096, 1024, 1000, 2048, 512, 262_144],
    [1024, 4096, 1000, 512, 2048, 262_144],
    [4096, 4096, 1000, 1600, 1600, 262_144],
    [1800, 1800, 1000, 1600, 1600, 262_144],
  ])('按字节、长边和 2500 个 32 px 图块限制 %i × %i 的请求版本', async (width, height, bytes, targetWidth, targetHeight, targetBytes) => {
    const derive = vi.fn(readImageRequest)
    const original = image('large', bytes, width, height)
    const payload = await buildResponsesPayload(imageRequest(original), { readImage, readImageRequest: derive })
    expect(derive).toHaveBeenCalledTimes(1)
    expect(derive).toHaveBeenCalledWith(original.attachment, expect.objectContaining({
      width: targetWidth, height: targetHeight, maxPixels: targetWidth * targetHeight,
      maxBytes: targetBytes, maxImageBytes: targetBytes, imageTargetBytes: targetBytes,
    }), undefined)
    expect(payload.input).toContainEqual({ role: 'user', content: [projected] })
  })

  it('工具返回的超大图片按当前预算派生，按派生后的实际载荷计量', async () => {
    const callId = ToolCallId('call_image')
    const options = normalizeGenerateOptions({ ...route, messages: [
      createAssistantMessage({ source: route, content: [{ type: 'tool-call', id: callId, name: 'read_image', arguments: '{}' }] }),
      createToolResultMessage({ callId, isError: false, content: [image('large', 8192)] }),
    ] })
    const derive = vi.fn(readImageRequest)
    const payload = await buildResponsesPayload(options, { readImage, readImageRequest: derive }, {}, null, false, null, undefined, {
      imageBudget: 1024,
    })
    expect(derive.mock.calls[0]?.[1]).toMatchObject({ maxBytes: 384, maxImageBytes: 384, imageTargetBytes: 384 })
    expect(payload.input.at(-1)).toEqual({ role: 'user', content: [projected] })
  })

  it('单图超限且无法派生时保留省略提示，即使它是最新图', async () => {
    const options = imageRequest(image('large', 8192))
    const unsupported = vi.fn(async () => { throw new Error('ATTACHMENT_PROJECTION_UNSUPPORTED') })
    for (const attachments of [{ readImage }, { readImage, readImageRequest: unsupported }]) {
      const payload = await buildResponsesPayload(options, attachments, {}, null, false, null, undefined, { imageBudget: 1024 })
      expect(payload.input).toContainEqual({ role: 'user', content: [omitted] })
    }
    expect(unsupported).toHaveBeenCalledTimes(1)
  })

  it('同一客户端跨轮记住省略的图片，按会话和实际预算隔离，调高或恢复预算时重新选图', async () => {
    const preferences = registerPreferenceStore()
    await preferences.hydrate()
    const tokenStore = new MemoryTokenStore()
    await tokenStore.save({ accessToken: 'test', refreshToken: 'test', expiresAt: Date.now() + 3_600_000 })
    const oauth = new OAuthService(tokenStore)
    const sentContentList: unknown[] = []
    const client = new ResponsesClient(oauth, { readImage }, {
      maxImageBytes: () => preferences.status().maxImageBytes ?? null,
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body))
        sentContentList.push(body.input.at(-1).content)
        return new Response('data: {"type":"response.completed","response":{}}\n\n', {
          headers: { 'content-type': 'text/event-stream' },
        })
      },
    })
    const adapter = new CodexChatGptAdapter(client, preferences)
    const send = async (sessionId: string, ...idList: string[]) => {
      const options: GenerateOptions = {
        ...route, sessionId: sessionId as GenerateOptions['sessionId'],
        messages: [{ role: 'user', content: idList.map(id => image(id)) }],
      }
      for await (const _chunk of adapter.stream(options)) { /* 消费完整响应流 */ }
      expect(sentContentList).toHaveLength(1)
      return sentContentList.pop()
    }
    const first = { type: 'input_image', image_url: `data:image/png;base64,${'YWFh'.repeat(100)}` }
    const last = { type: 'input_image', image_url: `data:image/png;base64,${'Y2Nj'.repeat(100)}` }
    try {
      await preferences.update({ maxImageBytes: 900 })
      expect(await send('one', 'a', 'b', 'c')).toEqual([omitted, omitted, last])
      expect(await send('one', 'a', 'c')).toEqual([omitted, last])
      expect(await send('two', 'a', 'c')).toEqual([first, last])

      await preferences.update({ maxImageBytes: 2000 })
      expect(await send('one', 'a', 'c')).toEqual([first, last])
      vi.stubEnv('DSH_CODEX_MAX_IMAGE_BYTES', '900')
      expect(await send('one', 'a', 'c')).toEqual([omitted, last])
      vi.stubEnv('DSH_CODEX_MAX_IMAGE_BYTES', undefined)
      await preferences.update({ maxImageBytes: null })
      expect(await send('one', 'a', 'c')).toEqual([first, last])
    } finally {
      oauth.dispose()
    }
  })
})
