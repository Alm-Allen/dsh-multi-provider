import { vi } from 'vitest'
import type { ImageAttachmentRef, RequestImageAttachment } from '@deepseek-ai/dsh-attachment'
import { createAssistantMessage, createToolResultMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import type { AttachmentImageReader } from '../../src/host/common/request-images.ts'

// 默认比能编码为 1,500,000 字节 base64 的原图多一个字节，长边仍在限制内
export function oversizedAttachment(bytes = 1_125_001) {
  const ref = {
    attachmentId: 'sha256:byte-heavy', mediaType: 'image/png', bytes, width: 800, height: 600,
  } as ImageAttachmentRef
  const readImage = vi.fn<AttachmentImageReader['readImage']>(async attachment => ({
    ref: attachment, data: new Uint8Array(attachment.bytes),
  }))
  const readImageRequest = vi.fn<AttachmentImageReader['readImageRequest']>(async (attachment, target) => ({
    attachment, variantId: 'scaled' as RequestImageAttachment['variantId'],
    data: new Uint8Array([1, 2, 3]), bytes: 3, mediaType: 'image/webp',
    width: target.width, height: target.height, depth: 'uchar', space: 'srgb', hasAlpha: false,
  }))
  return { ref, attachments: { readImage, readImageRequest } }
}

export function screenshotMessages(provider: string, model: string, attachment: ImageAttachmentRef) {
  const callId = ToolCallId('call_1')
  return [
    createAssistantMessage({
      source: { provider, model },
      content: [{ type: 'tool-call', id: callId, name: 'read_image', arguments: '{}' }],
    }),
    createToolResultMessage({
      callId, isError: false, content: [{ type: 'text', text: 'screenshot' }, { type: 'image', attachment }],
    }),
  ]
}
