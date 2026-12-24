/**
 * Image resolution, byte budgeting and data-URL handling for one request.
 *
 * Shared by the provider lines that send inline images, because the budget is a
 * property of the deployment rather than of any one endpoint, and because two
 * lines that budget differently send different request bytes for the same picture.
 *
 * The notable decision is SCALE, not drop: see {@link resolveRequestImages}.
 *
 * @module dsh-multi-provider/request-images
 */

import { createHash } from 'node:crypto'
import type { ContentBlock, GenerateOptions } from "./llm-compat.ts"
import type { AttachmentStore, ImageAttachmentRef } from "@deepseek-ai/dsh-attachment"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

/**
 * Whether one failure is a cancellation rather than a real read failure.
 *
 * Structural rather than instanceof: DSH's own LlmError is not an Error subclass, so an
 * instanceof test fails on precisely the errors the harness throws when a caller
 * cancels.
 */
function isAbort(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) return true
  if (typeof error !== "object" || error === null) return false
  const name = (error as { name?: unknown }).name
  return name === "AbortError"
}
/**
 * Attachment seam this route needs: verified bytes for one durable image, and a
 * downscaled request version of one that does not fit the image budget.
 *
 * The current harness declares readImageRequest; a backend that cannot derive
 * request versions rejects the call, and that rejection is handled like any
 * other unreadable image.
 */
export type AttachmentImageReader = Pick<AttachmentStore, 'readImage' | 'readImageRequest'>

/** Older harness generations can omit request-version projection; resolution then falls back to stored bytes. */
export type AttachmentImageSource = Pick<AttachmentStore, 'readImage'> & Partial<Pick<AttachmentStore, 'readImageRequest'>>

/** One durable user image resolved for an in-flight request, or proven unreadable. */
export type ResolvedRequestImage =
  | { readonly kind: 'inline'; readonly mediaType: string; readonly data: string }
  | { readonly kind: 'unavailable' }

/** Resolved images keyed by durable attachment id; consumed by one request build. */
export type ResolvedRequestImages = ReadonlyMap<string, ResolvedRequestImage>

export const NO_RESOLVED_IMAGES: ResolvedRequestImages = new Map()

/**
 * Base64 image payload one request may carry.
 *
 * Kimi rejects a request whose total message size exceeds 2 MB with a 400, and
 * the image bytes share that budget with the conversation text, tool schemas,
 * and system prompt — so the bound is deliberately the smaller of the two
 * documented limits rather than the largest body the transport would accept.
 */
export const MAX_REQUEST_IMAGE_BYTES = 1_500_000

/** Message-body ceiling the service documents for one request. */
export const MAX_MESSAGE_BODY_BYTES = 2_097_152

/**
 * Body ceiling once a request carries video.
 *
 * The 2 MB figure above is the documented limit for text and images, and it is
 * far too small for video: a single frame-sequence clip dwarfs it. Kimi's own
 * video guidance carries a separate, much larger request budget, so the ceiling
 * is raised only for a request that actually attaches video. A text-only or
 * image-only request keeps the tighter guard, because catching that 400 locally
 * is the whole reason it exists.
 */
export const MAX_VIDEO_MESSAGE_BODY_BYTES = 64 * 1024 * 1024

/**
 * Base64 video budget for one request.
 *
 * Deliberately below {@link MAX_VIDEO_MESSAGE_BODY_BYTES} so the surrounding
 * JSON envelope, tool schemas and text still fit; the oldest clips are dropped
 * first once the total would exceed it.
 */
export const MAX_REQUEST_VIDEO_BYTES = 48 * 1024 * 1024

const OMITTED_IMAGE_TEXT =
  '[image omitted to keep the request within its size limit; older images are omitted first. '
  + 'If this image is still needed, read its file again when a path is available; otherwise ask the user to attach it again.]'

const STICKY_OMITTED_IMAGE_TEXT =
  '[image omitted to keep the request within its size limit. '
  + 'The same image will stay omitted in this conversation. If it is needed, use a smaller or cropped copy.]'

/** Media types both upstream wires accept as inline base64. */
export const SUPPORTED_IMAGE_MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

function attachmentOf(block: Record<string, unknown>): ImageAttachmentRef | undefined {
  const attachment = block.attachment
  if (!isRecord(attachment)) return undefined
  return typeof attachment.attachmentId === 'string' ? attachment as unknown as ImageAttachmentRef : undefined
}

export function attachmentLabel(block: Record<string, unknown>): string | undefined {
  const attachment = isRecord(block.attachment) ? block.attachment : undefined
  return asString(attachment?.name) || asString(attachment?.attachmentId)
}

/**
 * Flatten every image block in user content and nested tool results (bounded depth).
 * Protocol mappers use the same view as the byte budget so tool-produced pixels can
 * never be measured as payload yet silently disappear from the wire body.
 */
export function collectRequestImageBlocks(content: unknown, depth = 0): Array<Record<string, unknown>> {
  if (!Array.isArray(content) || depth >= 8) return []
  const out: Array<Record<string, unknown>> = []
  for (const block of content) {
    if (!isRecord(block)) continue
    if (block.type === 'image') out.push(block)
    else if (block.type === 'tool-result') out.push(...collectRequestImageBlocks(block.content, depth + 1))
  }
  return out
}

function collectImageRefs(content: unknown, refs: Map<string, ImageAttachmentRef>): void {
  if (!Array.isArray(content)) return
  for (const block of content) {
    if (!isRecord(block)) continue
    if (block.type === 'image') {
      const attachment = attachmentOf(block)
      if (attachment) refs.set(attachment.attachmentId, attachment)
      continue
    }
    // Tool results nest their own content, and a screenshot or a read_image
    // result carries its pixels there. Stopping at the top level made every
    // tool-produced image unresolvable before it could reach the wire.
    if (block.type === 'tool-result') collectImageRefs(block.content, refs)
  }
}

function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4
}

/**
 * Base64 payload one image block contributes to the wire, or undefined when it
 * contributes none.
 *
 * This is the length of what is SENT, which is not the length of what is
 * STORED. Kimi's own client downsamples and re-encodes an oversized image before
 * delivery "to avoid the supplier erroring on an oversized image", and this route
 * does the same through `requestImageTarget`: a 5 MB screenshot reaches the
 * wire as a ~256 KiB request version. Measuring `attachment.bytes` therefore
 * over-counts every image that was scaled, and an image that fits comfortably
 * after scaling was reported as several megabytes over budget and dropped.
 *
 * With `images` supplied the measurement is exact. Without it the stored size is
 * the only estimate available, so it stays the fallback and every call site that
 * has no resolved map behaves exactly as before.
 */
function inlinePayloadOf(block: Record<string, unknown>): string | undefined {
  let data = asString(block.data) || asString(block.base64)
  const source = isRecord(block.source) ? block.source : undefined
  if (!data && source) data = asString(source.data) || asString(source.base64)
  // Mirrors the data-URL stripping in imageBlockToInline: the prefix is not sent.
  if (data?.startsWith('data:')) {
    const matched = data.match(/^data:([^;,]+);base64,(.*)$/s)
    if (matched) data = matched[2] ?? ''
  }
  // An empty payload carries no bytes, so it is no payload at all: the block
  // then describes an image the wire will not carry.
  return data === undefined || data === '' ? undefined : data
}

function requestImagePayloadLength(
  block: Record<string, unknown>,
  images?: ResolvedRequestImages,
): number | undefined {
  const data = inlinePayloadOf(block)
  if (data !== undefined) return data.length

  const attachment = attachmentOf(block)
  if (!attachment) return undefined
  if (images === undefined) return base64Length(attachment.bytes)
  const resolved = images.get(attachment.attachmentId)
  // An image that resolved to `unavailable` is serialized as a short text
  // placeholder by the mapper, so it carries no image payload and must not be
  // counted as one.
  return resolved?.kind === 'inline' ? resolved.data.length : undefined
}

/**
 * Collect every image occurrence in model request order, recursing into tool
 * results the way `collectImageRefs` does.
 *
 * RECURSION IS NOT OPTIONAL. A `read_image` result or a screenshot inside a tool
 * result carries its pixels to the wire — `toolResultBlocks` sends them — so an
 * earlier version that only looked at top-level blocks under-counted exactly the
 * images a tool-using session produces most of. The budget has to describe the
 * body that is actually built.
 */
function collectRequestImagePayloads(
  content: unknown,
  images: ResolvedRequestImages | undefined,
  lengths: number[],
): void {
  if (!Array.isArray(content)) return
  for (const block of content) {
    if (!isRecord(block)) continue
    if (block.type === 'image') {
      const bytes = requestImagePayloadLength(block, images)
      if (bytes !== undefined) lengths.push(bytes)
      continue
    }
    if (block.type === 'tool-result') collectRequestImagePayloads(block.content, images, lengths)
  }
}

/**
 * Wire-level base64 payload of each image occurrence one request carries, in the
 * order the request sends them, so index N is the Nth oldest image.
 */
export function requestImagePayloadLengths(
  options: GenerateOptions,
  images?: ResolvedRequestImages,
): number[] {
  const lengths: number[] = []
  for (const message of options.messages) collectRequestImagePayloads(message.content, images, lengths)
  return lengths
}

/** How many of the oldest occurrences must go to bring the total under `maxBytes`. */
export function imagesToOffloadCount(lengths: readonly number[], maxBytes: number): number {
  const excess = lengths.reduce((sum, bytes) => sum + bytes, 0) - maxBytes
  if (excess <= 0) return 0
  let freed = 0
  let omitted = 0
  for (const bytes of lengths) {
    if (freed >= excess) break
    freed += bytes
    omitted += 1
  }
  return omitted
}

/**
 * Replace the first `count` image occurrences with a visible placeholder,
 * recursing into tool results. Durable history is untouched; only the request
 * about to be sent changes.
 *
 * `images` must be the same resolution {@link requestImagePayloadLengths} was
 * measured with. An image that resolved to `unavailable` is already serialized
 * as a short text placeholder, so dropping it frees no bytes — counting it as
 * replaceable here would shift every later occurrence by one against the
 * measured lengths, and the caller would under-drop for as long as such an
 * image is in the conversation.
 */
export function replaceOldestRequestImages(
  options: GenerateOptions,
  count: number,
  images?: ResolvedRequestImages,
): GenerateOptions {
  if (count <= 0) return options
  const remaining = { count }
  const replaceIn = (content: unknown): { content: unknown; replaced: boolean } => {
    if (!Array.isArray(content) || remaining.count === 0) return { content, replaced: false }
    let replaced = false
    const next = content.map((block) => {
      if (remaining.count === 0 || !isRecord(block)) return block
      if (block.type === 'image') {
        if (requestImagePayloadLength(block, images) === undefined) return block
        remaining.count -= 1
        replaced = true
        return { type: 'text', text: OMITTED_IMAGE_TEXT } as ContentBlock
      }
      if (block.type === 'tool-result' && Array.isArray(block.content)) {
        const inner = replaceIn(block.content)
        if (!inner.replaced) return block
        replaced = true
        return { ...block, content: inner.content }
      }
      return block
    })
    return { content: next, replaced }
  }

  let changed = false
  const messages = options.messages.map((message) => {
    const result = replaceIn(message.content)
    if (!result.replaced) return message
    changed = true
    return { ...message, content: result.content } as typeof message
  })
  return changed ? { ...options, messages } : options
}

/**
 * Longest edge any image of this request may keep.
 *
 * Kimi's own client compresses an oversized image down to roughly 2 MB of raw
 * bytes before it sends it, and this route has to fit every image of one request
 * inside a far smaller shared budget. Screening on the long edge rather than on
 * the encoded size is what makes the decision stable: it reads only the
 * attachment's own dimensions, so the same image yields the same target in every
 * later turn and the cached prefix survives.
 */
export const REQUEST_IMAGE_MAX_EDGE = 1024

/**
 * Encoded-byte target for one downscaled request version.
 *
 * CHOICE: 256 KiB of raw bytes is about 350 KiB of base64, so four images fit
 * the 1.5 MB budget with room left for the conversation text, tool schemas and
 * system prompt that share the 2 MB body. Four is the point where a UI review
 * still reads the shots it needs, and the target is a per-image ceiling rather
 * than a per-request one so the same image is transformed identically in every
 * later turn. When no quality level meets the target the harness keeps its
 * smallest output.
 */
const REQUEST_IMAGE_VERSION_MAX_BYTES = 256 * 1024

/**
 * Cross-generation request-image target accepted by every harness in the peer
 * range:
 * - DSH `0.2.3-alpha.1+` reads `width`, `height`, `maxImageBytes`, and `imageTargetBytes`
 * - DSH `0.1.3`..`0.2.2-rc.5` reads `width`, `height`, and `maxBytes`
 * - DSH `0.1.2-alpha.5` reads `maxPixels` and `maxBytes`
 */
export interface CompatImageRequestTarget {
  width: number
  height: number
  maxImageBytes: number
  imageTargetBytes: number
  maxBytes: number
  maxPixels?: number
}

/** Optional model-side caps applied on top of the long-edge target. */
export interface ImageTargetLimit {
  /** Maximum pixel area (width * height) of the derived request version. */
  readonly maxPixels?: number
  /** Square patch size used with `maxPatches`; both are ignored unless both are positive integers. */
  readonly patchSize?: number
  readonly maxPatches?: number
}

function positiveInteger(value: number | undefined): number | undefined {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

function targetFitsLimit(width: number, height: number, limit: ImageTargetLimit): boolean {
  const maxPixels = positiveInteger(limit.maxPixels)
  if (maxPixels !== undefined && width * height > maxPixels) return false
  const patchSize = positiveInteger(limit.patchSize)
  const maxPatches = positiveInteger(limit.maxPatches)
  if (patchSize !== undefined && maxPatches !== undefined) {
    if (Math.ceil(width / patchSize) * Math.ceil(height / patchSize) > maxPatches) return false
  }
  return true
}

/** Largest aspect-preserving integer size inside the edge and the optional model-side caps. */
function limitedTargetSize(width: number, height: number, edge: number, limit: ImageTargetLimit): { width: number; height: number } {
  const safeEdge = Math.max(1, Math.floor(edge))
  const at = (scale: number): { width: number; height: number } => ({
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  })
  const fits = (scale: number): boolean => {
    const size = at(scale)
    return Math.max(size.width, size.height) <= safeEdge && targetFitsLimit(size.width, size.height, limit)
  }
  if (fits(1)) return { width, height }
  let low = 0
  let high = 1
  for (let step = 0; step < 48; step += 1) {
    const mid = (low + high) / 2
    if (fits(mid)) low = mid
    else high = mid
  }
  return at(low)
}

/**
 * Request-version target for one stored image whose long edge is over the
 * ceiling, or undefined when it fits and is sent as stored.
 *
 * A reference without usable dimensions is sent as stored: there is no basis
 * for choosing a target, and the budget fallback still applies to it.
 */
export function requestImageTarget(
  ref: ImageAttachmentRef,
  edge: number = REQUEST_IMAGE_MAX_EDGE,
  limit?: ImageTargetLimit,
): (CompatImageRequestTarget & { maxPixels: number }) | undefined {
  const { width, height } = ref
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) return undefined
  if (!Number.isFinite(edge) || edge < 1) return undefined
  const safeEdge = Math.floor(edge)
  const byteLimits = {
    maxBytes: REQUEST_IMAGE_VERSION_MAX_BYTES,
    maxImageBytes: REQUEST_IMAGE_VERSION_MAX_BYTES,
    imageTargetBytes: REQUEST_IMAGE_VERSION_MAX_BYTES,
  }
  if (limit !== undefined) {
    const size = limitedTargetSize(width, height, safeEdge, limit)
    if (size.width >= width && size.height >= height) return undefined
    return { width: size.width, height: size.height, maxPixels: size.width * size.height, ...byteLimits }
  }
  if (Math.max(width, height) <= safeEdge) return undefined
  const maxPixels = Math.max(1, Math.floor(safeEdge * safeEdge * (Math.min(width, height) / Math.max(width, height))))
  return width >= height
    ? { width: safeEdge, height: Math.max(1, Math.round(safeEdge * height / width)), maxPixels, ...byteLimits }
    : { width: Math.max(1, Math.round(safeEdge * width / height)), height: safeEdge, maxPixels, ...byteLimits }
}

/** Byte-bounded target for one image that cannot fit the request by itself. */
export function requestImageByteTarget(
  ref: ImageAttachmentRef,
  budgetBytes: number,
  edge: number = REQUEST_IMAGE_MAX_EDGE,
  limit?: ImageTargetLimit,
): (CompatImageRequestTarget & { maxPixels: number }) | undefined {
  const { width, height } = ref
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) return undefined
  if (!Number.isFinite(edge) || edge < 1 || !Number.isFinite(budgetBytes) || budgetBytes <= 0) return undefined
  const safeEdge = Math.floor(edge)
  const size = limit === undefined
    ? (() => {
        const scale = Math.min(1, safeEdge / Math.max(width, height))
        return {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        }
      })()
    : limitedTargetSize(width, height, safeEdge, limit)
  // Raw bytes whose base64 payload takes about half the request budget.
  const bytes = Math.max(1, Math.floor(budgetBytes * 3 / 8))
  if (!Number.isSafeInteger(bytes)) return undefined
  return {
    width: size.width,
    height: size.height,
    maxPixels: size.width * size.height,
    maxBytes: bytes,
    maxImageBytes: bytes,
    imageTargetBytes: bytes,
  }
}

/** Preserve the dimension policy; add byte reduction only when one stored image cannot fit alone. */
export function requestImageTargetWithinBudget(
  ref: ImageAttachmentRef,
  budgetBytes: number,
  edge: number = REQUEST_IMAGE_MAX_EDGE,
  limit?: ImageTargetLimit,
): CompatImageRequestTarget | undefined {
  const dimensions = requestImageTarget(ref, edge, limit)
  if (dimensions !== undefined) return dimensions
  return base64Length(ref.bytes) <= budgetBytes ? undefined : requestImageByteTarget(ref, budgetBytes, edge, limit)
}

export function requestImageTargetOrOriginal(
  ref: ImageAttachmentRef,
  edge: number = REQUEST_IMAGE_MAX_EDGE,
  budgetBytes?: number,
  limit?: ImageTargetLimit,
): CompatImageRequestTarget {
  const target = budgetBytes === undefined
    ? requestImageTarget(ref, edge, limit)
    : requestImageTargetWithinBudget(ref, budgetBytes, edge, limit)
  return target ?? {
    width: ref.width,
    height: ref.height,
    maxBytes: ref.bytes,
    maxImageBytes: ref.bytes,
    imageTargetBytes: ref.bytes,
  }
}

/**
 * Replace the oldest inline images with a text placeholder once one request
 * would carry more than `maxBytes` of base64 image data.
 *
 * The MECHANISM is shared because it is generic: measure the retained
 * occurrences' encoded length, drop oldest-first, leave durable history alone.
 * The BUDGET is not, and it is a parameter for exactly that reason — an
 * image budget is a property of the upstream gateway, and importing one route's
 * number into another refuses that other route's own legal images. The default
 * is Kimi's, so every existing call site is byte-for-byte unchanged; a route
 * with a different ceiling passes its own.
 *
 * Durable history is untouched; only the request about to be sent changes.
 */
export function offloadOldestRequestImages(
  options: GenerateOptions,
  maxBytes: number = MAX_REQUEST_IMAGE_BYTES,
  images?: ResolvedRequestImages,
): GenerateOptions {
  const lengths = requestImagePayloadLengths(options, images)
  // The same resolution has to reach the replacement, or index N stops naming
  // the Nth measured occurrence.
  return replaceOldestRequestImages(options, imagesToOffloadCount(lengths, maxBytes), images)
}

/**
 * A stable identity for one image occurrence.
 *
 * Two occurrences of the SAME picture have to share one identity, and that
 * identity has to survive the turn: a durable attachment keeps its id, and an
 * inline payload keeps its bytes, so hashing the payload names the same
 * picture the same way on every later request.
 *
 * `undefined` for a block that carries no sendable payload: an image that
 * resolved to `unavailable` is serialized as a short text placeholder, so it
 * is not an image on the wire and has nothing to remember.
 */
export function requestImageKey(
  block: Record<string, unknown>,
  images?: ResolvedRequestImages,
): string | undefined {
  if (requestImagePayloadLength(block, images) === undefined) return undefined
  const attachment = attachmentOf(block)
  if (attachment !== undefined) return `attachment:${attachment.attachmentId}`
  const data = inlinePayloadOf(block)
  if (data === undefined) return undefined
  return `inline:${createHash('sha256').update(data).digest('hex')}`
}

/** One sendable image occurrence, with the identity it is remembered by. */
interface ImageOccurrence {
  readonly key: string
  readonly bytes: number
}

/**
 * Every sendable image occurrence one request carries, in request order.
 *
 * The traversal is the one `collectRequestImagePayloads` uses, tool results
 * included: a screenshot inside a tool result reaches the wire, so an
 * occurrence the budget cannot see is an occurrence it cannot budget for.
 */
function collectImageOccurrences(
  options: GenerateOptions,
  images?: ResolvedRequestImages,
  maxImageBytes = Number.POSITIVE_INFINITY,
): ImageOccurrence[] {
  const occurrences: ImageOccurrence[] = []
  const walk = (content: unknown): void => {
    if (!Array.isArray(content)) return
    for (const block of content) {
      if (!isRecord(block)) continue
      if (block.type === 'image') {
        const bytes = requestImagePayloadLength(block, images)
        if (bytes === undefined || bytes > maxImageBytes) continue
        const key = requestImageKey(block, images)
        if (key !== undefined) occurrences.push({ key, bytes })
        continue
      }
      if (block.type === 'tool-result') walk(block.content)
    }
  }
  for (const message of options.messages) walk(message.content)
  return occurrences
}

/**
 * Inline base64 bytes one request actually carries.
 *
 * `inlineExcludedKeys` names occurrences serialized as hosted references on
 * this build. Their original resolution still supplies the identity, but the
 * reference—not the base64 payload—is what goes on the wire, so those bytes
 * must not be reported as request image usage.
 */
export function requestInlineImageBytes(
  options: GenerateOptions,
  images?: ResolvedRequestImages,
  inlineExcludedKeys?: ReadonlySet<string>,
): number {
  let total = 0
  for (const occurrence of collectImageOccurrences(options, images)) {
    if (inlineExcludedKeys?.has(occurrence.key)) continue
    total += occurrence.bytes
  }
  return total
}

/**
 * The identities of the images one request still carries, each once.
 *
 * The caller compares two of these to learn what a later build gave back: the
 * difference names the images a body-fit pass dropped after the budget pass
 * had already run.
 */
export function collectRemainingImageKeys(
  options: GenerateOptions,
  images?: ResolvedRequestImages,
): string[] {
  const keys: string[] = []
  const seen = new Set<string>()
  for (const occurrence of collectImageOccurrences(options, images)) {
    if (seen.has(occurrence.key)) continue
    seen.add(occurrence.key)
    keys.push(occurrence.key)
  }
  return keys
}

/**
 * Replace every occurrence of a dropped image with the placeholder.
 *
 * Unlike {@link replaceOldestRequestImages} this replaces by IDENTITY rather
 * than by position: a sticky budget drops a picture, and the picture has to
 * stay dropped for the rest of the session wherever it appears.
 */
function replaceDroppedRequestImages(
  options: GenerateOptions,
  droppedKeys: ReadonlySet<string>,
  images?: ResolvedRequestImages,
): { options: GenerateOptions; count: number } {
  if (droppedKeys.size === 0) return { options, count: 0 }
  let count = 0
  const replaceIn = (content: unknown): { content: unknown; replaced: boolean } => {
    if (!Array.isArray(content)) return { content, replaced: false }
    let replaced = false
    const next = content.map((block) => {
      if (!isRecord(block)) return block
      if (block.type === 'image') {
        const key = requestImageKey(block, images)
        if (key === undefined || !droppedKeys.has(key)) return block
        replaced = true
        count += 1
        return { type: 'text', text: STICKY_OMITTED_IMAGE_TEXT } as ContentBlock
      }
      if (block.type === 'tool-result' && Array.isArray(block.content)) {
        const inner = replaceIn(block.content)
        if (!inner.replaced) return block
        replaced = true
        return { ...block, content: inner.content }
      }
      return block
    })
    return { content: next, replaced }
  }

  let changed = false
  const messages = options.messages.map((message) => {
    const result = replaceIn(message.content)
    if (!result.replaced) return message
    changed = true
    return { ...message, content: result.content } as typeof message
  })
  return { options: changed ? { ...options, messages } : options, count }
}

/**
 * What one sticky image-budget pass did.
 *
 * The identities travel out because they are the whole point: a picture the
 * budget gave back has to stay gone for the rest of the session, and only the
 * caller can remember that across requests.
 */
export interface StickyImageOffloadResult {
  /** The request to send, with every dropped image replaced. */
  readonly options: GenerateOptions
  /** Base64 image bytes the request still carries. */
  readonly remainingBytes: number
  /** How many image occurrences were replaced in this request. */
  readonly droppedCount: number
  /** Identities this pass dropped, which were not dropped before. */
  readonly newlyDroppedKeys: string[]
  /** Every identity dropped so far, this pass included. */
  readonly allDroppedKeys: Set<string>
}

/**
 * Offload images against a budget that RECOVERS instead of a budget that resets.
 *
 * WHY THE TWO WATERMARKS. A single ceiling makes the retained prefix depend
 * on the request: two conversations carrying the same images drop a different
 * number of them as one more image arrives, so the prefix the service cached
 * is rewritten on the next turn and the cache is cold again. Native `kimi-cli`
 * therefore keeps a HIGH mark (20 MiB) and a LOW mark (10 MiB): the request
 * is allowed to grow to the high mark, and once it passes it, the oldest
 * images are given back until the request is back under the LOW mark. The gap
 * between the two is the slack that keeps the number of retained images — and
 * therefore the cached prefix — stable across turns.
 *
 * WHY THE DROPS ARE STICKY. The images a request gives back are replaced for
 * the REST of the session: `priorDroppedKeys` carries the identities a
 * previous turn already dropped, and they are replaced again here. A picture
 * that was omitted stays omitted, so the request the service caches stops
 * changing once the session has settled under its low mark.
 *
 * @param options - the request to budget.
 * @param maxBytes - high-water mark; images are untouched below it.
 * @param lowBytes - low-water mark; the trimming stops once the request is back under it.
 * @param images - the resolution the request will be sent with.
 * @param priorDroppedKeys - identities dropped by earlier turns.
 * @param inlineExcludedKeys - identities whose actual wire form is a hosted
 * reference rather than inline bytes. They stay in request order with a zero
 * byte weight; only genuinely inline images consume this budget.
 * @param maxImageBytes - per-image limit when the mapper independently replaces
 * larger images with placeholders. Those images do not consume the total budget.
 */
export function offloadRequestImagesWithStickyBudget(
  options: GenerateOptions,
  maxBytes: number = MAX_REQUEST_IMAGE_BYTES,
  lowBytes: number = Math.max(1, Math.floor(maxBytes / 2)),
  images?: ResolvedRequestImages,
  priorDroppedKeys?: ReadonlySet<string>,
  inlineExcludedKeys?: ReadonlySet<string>,
  maxImageBytes = Number.POSITIVE_INFINITY,
): StickyImageOffloadResult {
  const allDroppedKeys = new Set<string>(priorDroppedKeys ?? [])
  // Only the images that are still candidates are budgeted: a picture dropped
  // by an earlier turn is replaced below and never carries bytes again. A
  // hosted reference also carries no inline bytes, but retaining its zero-byte
  // entry preserves the request order of the inline images around it.
  const pending = new Map<string, number>()
  let newestInlineKey: string | undefined
  for (const occurrence of collectImageOccurrences(options, images, maxImageBytes)) {
    if (allDroppedKeys.has(occurrence.key)) continue
    const bytes = inlineExcludedKeys?.has(occurrence.key) ? 0 : occurrence.bytes
    pending.set(occurrence.key, (pending.get(occurrence.key) ?? 0) + bytes)
    // Occurrence order, not map order: a reused identity first seen early can
    // still be the newest picture on the wire.
    if (bytes > 0) newestInlineKey = occurrence.key
  }
  let total = 0
  for (const bytes of pending.values()) total += bytes

  const newlyDroppedKeys: string[] = []
  if (total > maxBytes) {
    const newestInlineBytes = newestInlineKey === undefined ? 0 : pending.get(newestInlineKey) ?? 0
    const keepNewest = newestInlineKey !== undefined && newestInlineBytes <= maxBytes
    // Oldest first, and only as many as the low mark asks for: the slack
    // between the two marks is what keeps the retained count stable.
    for (const [key, bytes] of pending) {
      if (total <= lowBytes) break
      if (bytes === 0) continue
      // The low mark is a trim target, not licence to erase the newest picture: one
      // image can exceed the low mark yet fit the high one. A reused identity can
      // also be both old and newest, so protect its key and drop older keys first.
      if (keepNewest && key === newestInlineKey) continue
      allDroppedKeys.add(key)
      newlyDroppedKeys.push(key)
      total -= bytes
    }
  }

  const replaced = replaceDroppedRequestImages(options, allDroppedKeys, images)
  return {
    options: replaced.options,
    remainingBytes: total,
    droppedCount: replaced.count,
    newlyDroppedKeys,
    allDroppedKeys,
  }
}

/**
 * Whether a request still carries at least one image the mapper can send.
 *
 * A request whose images have all been replaced by placeholders can no longer
 * shrink, which is what separates "drop more images" from "this body is too
 * large for a reason no image budget can fix".
 *
 * DEFINED AS the counter, not as a traversal of its own. The two have to agree
 * by construction: when they did not, {@link collectRequestImagePayloads} saw
 * the images inside a `tool-result` — which is where a `read_image` result
 * or a screenshot lands — while this answer reported that nothing was left to
 * give back, so the body-fit loop refused a request that dropping one image
 * would have fitted. A fifth hand-written recursion would have fixed that one
 * instance; deriving one from the other makes the next drift impossible rather
 * than merely unlikely.
 *
 * `images` must be the same resolution the builder will use. An image that
 * resolved to `unavailable` is serialized as text and therefore is not a
 * sendable image; reporting it as one only spins the loop until it gives up.
 */
export function requestHasSendableImage(options: GenerateOptions, images?: ResolvedRequestImages): boolean {
  return requestImagePayloadLengths(options, images).length > 0
}

/**
 * Read every durable `{ type: 'image', attachment }` block one request carries.
 * An unreadable image resolves to `unavailable` rather than disappearing, so
 * the model is told the picture is missing instead of answering about a blank.
 *
 * An image whose long edge is over the ceiling is sent as the harness's
 * downscaled request version (see {@link requestImageTarget}). The stored image
 * and durable history do not change, and an image that already fits is sent
 * byte-for-byte as stored.
 *
 * The ceiling is a PARAMETER because it belongs to the upstream route, exactly
 * like the image budget: `edge` defaults to the shared
 * {@link REQUEST_IMAGE_MAX_EDGE}, so every caller that does not name one keeps
 * the ceiling it always had. A route whose own CLI downscales to a different
 * long edge passes its value here and gets the same number in both places that
 * matter — the target it asks the attachment store for AND the check that the
 * version handed back really is that target. Deriving the target from one
 * constant and validating it against another is how a 2000 px request gets
 * discarded as if the store had ignored it.
 *
 * WHY scale instead of drop. `offloadOldestRequestImages` has to drop an image
 * once the request exceeds `MAX_REQUEST_IMAGE_BYTES`, and the number it drops
 * grows with every later image. Each change rewrites the retained prefix, so the
 * prompt cache is invalidated again on the very next turn. Scaling keeps the
 * image COUNT stable, which is what preserves that prefix: a conversation that
 * outgrew the budget once stays inside it instead of breaking the cache every
 * time an image is added.
 */
export async function resolveRequestImages(
  options: GenerateOptions,
  attachments: AttachmentImageSource | undefined,
  signal?: AbortSignal,
  edge: number = REQUEST_IMAGE_MAX_EDGE,
  budgetBytes?: number,
  limit?: ImageTargetLimit,
): Promise<ResolvedRequestImages> {
  const refs = new Map<string, ImageAttachmentRef>()
  for (const message of options.messages) collectImageRefs(message.content, refs)
  if (refs.size === 0) return NO_RESOLVED_IMAGES

  const resolved = new Map<string, ResolvedRequestImage>()
  await Promise.all([...refs].map(async ([attachmentId, ref]) => {
    if (!attachments) {
      resolved.set(attachmentId, { kind: 'unavailable' })
      return
    }
    try {
      const dimensions = requestImageTarget(ref, edge, limit)
      const target = budgetBytes === undefined
        ? dimensions
        : requestImageTargetWithinBudget(ref, budgetBytes, edge, limit)
      if (target !== undefined && attachments.readImageRequest !== undefined) {
        try {
          const version = await attachments.readImageRequest(ref, target, signal)
          // Validate against the same effective ceiling used for the target; over it means
          // the store ignored the request.
          if (Math.max(version.width, version.height) <= Math.max(target.width, target.height)) {
            resolved.set(attachmentId, { kind: 'inline', mediaType: version.mediaType, data: Buffer.from(version.data).toString('base64') })
            return
          }
          if (dimensions !== undefined || budgetBytes === undefined) {
            resolved.set(attachmentId, { kind: 'unavailable' })
            return
          }
        } catch (error) {
          if (dimensions !== undefined || budgetBytes === undefined || isAbort(error, signal)) throw error
          // A byte-only projection is an optimisation. Fall back to the original so the
          // ordinary budget pass can still omit it visibly instead of calling it unreadable.
        }
      }
      const stored = await attachments.readImage(ref, signal)
      resolved.set(attachmentId, {
        kind: 'inline',
        mediaType: stored.ref.mediaType,
        data: Buffer.from(stored.data).toString('base64'),
      })
    } catch (error) {
      if (isAbort(error, signal)) throw error
      resolved.set(attachmentId, { kind: 'unavailable' })
    }
  }))
  return resolved
}

export function unavailableImageText(block: Record<string, unknown>): string {
  const label = attachmentLabel(block)
  const subject = label ? `${label} could not be read` : 'the image could not be read'
  return `[image unavailable: ${subject}; ask the user to attach it again if the image is needed]`
}

export interface InlineImage {
  mediaType: string
  data: string
}

export function imageBlockToInline(block: Record<string, unknown>, images: ResolvedRequestImages): InlineImage | undefined {
  let data = asString(block.data) || asString(block.base64)
  const source = isRecord(block.source) ? block.source : undefined
  if (!data && source) data = asString(source.data) || asString(source.base64)
  let mediaType =
    asString(block.mimeType)
    || asString(block.mediaType)
    || (source ? asString(source.mimeType) || asString(source.mediaType) : undefined)
    || 'image/png'

  if (data?.startsWith('data:')) {
    const matched = data.match(/^data:([^;,]+);base64,(.*)$/s)
    if (matched) {
      mediaType = matched[1] || mediaType
      data = matched[2] || ''
    }
  }
  if (data) return { mediaType, data }

  const attachment = attachmentOf(block)
  const resolved = attachment ? images.get(attachment.attachmentId) : undefined
  // The media type comes from the verified reference, not from the block.
  return resolved?.kind === 'inline' ? { mediaType: resolved.mediaType, data: resolved.data } : undefined
}
