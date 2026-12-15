import { describe, expect, it } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { GenerateOptions } from '../src/host/common/llm-compat.ts'
import {
  MAX_REQUEST_IMAGE_BYTES,
  collectRemainingImageKeys,
  offloadOldestRequestImages,
  offloadRequestImagesWithStickyBudget,
  requestImagePayloadLengths,
  requestImageTargetWithinBudget,
  resolveRequestImages,
} from '../src/host/common/request-images.ts'
import { oversizedAttachment } from './support/request-image-fixtures.ts'

function imageRequest(ref: ImageAttachmentRef): GenerateOptions {
  return {
    provider: 'workbuddy-subscription', model: 'glm-5.3',
    messages: [{ role: 'user', content: [{ type: 'image', attachment: ref }] }],
  }
}

describe('单张图片的请求版本', () => {
  it('按 base64 补齐后的长度判断是否超限，正好到上限时保留原图', () => {
    const { ref } = oversizedAttachment()
    expect(requestImageTargetWithinBudget({ ...ref, bytes: 1_125_000 }, MAX_REQUEST_IMAGE_BYTES)).toBeUndefined()
    expect(requestImageTargetWithinBudget(ref, MAX_REQUEST_IMAGE_BYTES)).toEqual({
      width: 800, height: 600, maxPixels: 480_000,
      maxBytes: 562_500, maxImageBytes: 562_500, imageTargetBytes: 562_500,
    })
    expect(requestImageTargetWithinBudget({ ...ref, width: 0 }, MAX_REQUEST_IMAGE_BYTES)).toBeUndefined()
  })

  it('尺寸和字节同时超限时沿用长边限制和 256 KiB 目标', () => {
    const { ref } = oversizedAttachment()
    expect(requestImageTargetWithinBudget({ ...ref, width: 1500, height: 2000 }, MAX_REQUEST_IMAGE_BYTES)).toEqual({
      width: 768, height: 1024, maxPixels: 786_432,
      maxBytes: 262_144, maxImageBytes: 262_144, imageTargetBytes: 262_144,
    })
  })

  it('未指定字节预算的线路继续读取长边合规的原图', async () => {
    const { ref, attachments } = oversizedAttachment()
    const images = await resolveRequestImages(imageRequest(ref), attachments)
    expect(attachments.readImageRequest).not.toHaveBeenCalled()
    expect(attachments.readImage).toHaveBeenCalledOnce()
    expect(requestImagePayloadLengths(imageRequest(ref), images)).toEqual([1_500_004])
  })

  it.each(['派生失败', '附件库缺少派生接口', '派生版本超过目标长边'])('%s 时读取原图，再按实际大小显示省略提示', async reason => {
    const { ref, attachments } = oversizedAttachment()
    const options = imageRequest(ref)
    const signal = new AbortController().signal
    if (reason === '派生失败') attachments.readImageRequest.mockRejectedValueOnce(new Error('encoder unavailable'))
    if (reason === '派生版本超过目标长边') {
      const project = attachments.readImageRequest.getMockImplementation()!
      attachments.readImageRequest.mockImplementationOnce(async (ref, target) => ({ ...await project(ref, target), width: 801 }))
    }
    const store = reason === '附件库缺少派生接口' ? { readImage: attachments.readImage } : attachments
    const images = await resolveRequestImages(options, store, signal, undefined, MAX_REQUEST_IMAGE_BYTES)

    expect(attachments.readImage).toHaveBeenCalledWith(ref, signal)
    expect(requestImagePayloadLengths(options, images)).toEqual([1_500_004])
    const trimmed = offloadOldestRequestImages(options, MAX_REQUEST_IMAGE_BYTES, images)
    expect(trimmed.messages[0]?.content).toEqual([{ type: 'text', text: expect.stringContaining('image omitted') }])
    expect(options).toEqual(imageRequest(ref))
  })

  it('尺寸超限时派生失败不回读不合规的原图', async () => {
    const { ref, attachments } = oversizedAttachment()
    attachments.readImageRequest.mockRejectedValueOnce(new Error('encoder unavailable'))
    const options = imageRequest({ ...ref, width: 1600 })
    const images = await resolveRequestImages(options, attachments, undefined, undefined, MAX_REQUEST_IMAGE_BYTES)
    expect(images.get(ref.attachmentId)).toEqual({ kind: 'unavailable' })
    expect(attachments.readImage).not.toHaveBeenCalled()
    expect(requestImagePayloadLengths(options, images)).toEqual([])
  })

  it.each(['AbortError', 'signal'])('按字节派生期间因 %s 中止时原样抛出，不重读原图', async reason => {
    const { ref, attachments } = oversizedAttachment()
    const controller = new AbortController()
    const cancellation = reason === 'AbortError' ? { name: 'AbortError' } : new Error('cancelled')
    attachments.readImageRequest.mockImplementationOnce(async () => {
      if (reason === 'signal') controller.abort(cancellation)
      throw cancellation
    })
    await expect(resolveRequestImages(imageRequest(ref), attachments, controller.signal, undefined, MAX_REQUEST_IMAGE_BYTES))
      .rejects.toBe(cancellation)
    expect(attachments.readImage).not.toHaveBeenCalled()
  })

  it('嵌套工具中重复使用同一附件时只派生一次，每处分别计入预算并按身份裁剪', async () => {
    const { ref, attachments } = oversizedAttachment()
    const options = imageRequest(ref)
    const other = { ...ref, attachmentId: 'sha256:other' } as ImageAttachmentRef
    options.messages.push({ role: 'user', content: [{
      type: 'tool-result', toolCallId: 'outer', content: [
        { type: 'image', attachment: other },
        { type: 'tool-result', toolCallId: 'inner', content: [{ type: 'image', attachment: ref }] },
      ],
    }] })
    const original = structuredClone(options)
    const images = await resolveRequestImages(options, attachments, undefined, undefined, MAX_REQUEST_IMAGE_BYTES)
    expect(attachments.readImageRequest).toHaveBeenCalledTimes(2)
    expect(attachments.readImage).not.toHaveBeenCalled()
    expect(images.get(ref.attachmentId)).toEqual({ kind: 'inline', mediaType: 'image/webp', data: 'AQID' })
    expect(requestImagePayloadLengths(options, images)).toEqual([4, 4, 4])

    const sticky = offloadRequestImagesWithStickyBudget(options, 8, 4, images)
    expect(sticky.newlyDroppedKeys).toEqual([`attachment:${other.attachmentId}`])
    expect(sticky.remainingBytes).toBe(8)
    expect(collectRemainingImageKeys(sticky.options, images)).toEqual([`attachment:${ref.attachmentId}`])
    expect(requestImagePayloadLengths(sticky.options, images)).toEqual([4, 4])
    const ordinary = offloadOldestRequestImages(options, 4, images)
    expect(requestImagePayloadLengths(ordinary, images)).toEqual([4])
    expect(collectRemainingImageKeys(ordinary, images)).toEqual([`attachment:${ref.attachmentId}`])
    expect(options).toEqual(original)
  })
})
