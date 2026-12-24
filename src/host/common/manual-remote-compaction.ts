import { createHash } from 'node:crypto'
import path from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { GenerateOptions as HostOptions } from '@deepseek-ai/dsh-llm'
import { isCompactionItem } from '../codex-remote-compaction.ts'
import { dshHomeDir } from './home.ts'
import { isRecord } from './json-utils.ts'
import { HOST_LOCALES, t, translate } from './i18n/t.ts'
import { LlmError, normalizeMessages, type GenerateOptions, type Message, type StreamChunk } from './llm-compat.ts'
import { CommonSessionCacheStateStore } from './session-cache-state.ts'

type HostMessage = HostOptions['messages'][number]
type RequestMessage = Message | HostMessage
const completed = HOST_LOCALES.map(locale => translate(locale, 'compaction.completed'))

function statusId(message: RequestMessage): string | undefined {
  const source = message.source
  if (message.role !== 'user' || source?.kind !== 'compact-checkpoint'
    || !('compactionId' in source) || typeof source.compactionId !== 'string') return
  if (message.content.some(block => block.type === 'text' && completed.includes(block.text))) {
    return source.compactionId
  }
}

interface Route {
  provider: string
  model: string
}

interface MainRequest extends Route {
  maxTokens?: number
  reasoningEffort?: string
}

interface ManualTransaction {
  id: string
  selected?: Route
  main?: MainRequest
  pending?: { key: string; item: Record<string, unknown>; owner?: string; output?: Record<string, unknown>[] }
}

interface SavedCheckpoint {
  owner?: string
  updatedAt: number
  item: Record<string, unknown>
}

// 只持久化回放所需的字段，丢弃兼容网关附带的摘要、用量或原始请求。
function encryptedItem(item: Record<string, unknown>): Record<string, unknown> {
  return { type: 'compaction', ...(typeof item.id === 'string' ? { id: item.id } : {}), encrypted_content: item.encrypted_content }
}

function checkpointKey(options: GenerateOptions, id: string, scope: string, endpoint: string): string {
  return createHash('sha256').update(JSON.stringify([options.sessionId, id, options.provider, options.model, scope, endpoint])).digest('hex')
}

// DSH 的面板和 /compact 都会开启 turn 为 null 的事务，压力压缩也使用 purpose=compaction
export class ManualRemoteCompaction {
  private readonly rejected = new Set<string>()
  private readonly mixed = new Map<string, Record<string, unknown>[]>()
  private readonly recent = new Map<string, MainRequest>()
  private readonly active = new Map<string, ManualTransaction>()
  private readonly checkpoints: CommonSessionCacheStateStore<SavedCheckpoint>

  constructor(
    filePath = path.join(dshHomeDir(), 'storages', 'dsh-multi-provider-manual-compaction.json'),
    private readonly getSession?: Context['sessions']['get'],
  ) {
    this.checkpoints = new CommonSessionCacheStateStore({
      filePath,
      maxEntries: 32,
      normalizeRecord(value) {
        if (!isRecord(value) || typeof value.updatedAt !== 'number' || !isCompactionItem(value.item)) return undefined
        return { updatedAt: value.updatedAt, item: encryptedItem(value.item), owner: typeof value.owner === 'string' ? value.owner : undefined }
      },
    })
  }

  observe(
    sessionId: string,
    event: { type: string; data: unknown },
    selected?: () => Route | undefined,
    header?: () => MainRequest | undefined,
  ): void {
    if (event.type === 'compaction/start') {
      if (!isRecord(event.data) || event.data.turn !== null || typeof event.data.compactionId !== 'string') return
      const route = selected?.()
      const config = header?.()
      const recent = this.recent.get(sessionId)
      const main = recent && (!config || (recent.provider === config.provider && recent.model === config.model))
        ? recent : config
      this.active.set(sessionId, { id: event.data.compactionId, selected: route ?? config, main })
      return
    }
    if (event.type !== 'compaction/end' && event.type !== 'user/message') return
    const transaction = this.active.get(sessionId)
    if (!transaction || !isRecord(event.data)) return
    if (event.type === 'compaction/end') {
      if (event.data.compactionId === transaction.id) this.active.delete(sessionId)
      return
    }
    // 只有宿主校验通过并实际替换历史后，下一轮才能使用这个检查点
    const source = event.data.source
    if (!isRecord(source) || source.kind !== 'compact-checkpoint' || source.compactionId !== transaction.id) return
    const pending = transaction.pending
    if (!pending) return
    // /compact 可能要求一并回放用户项，这些明文只能留在内存中。
    if (pending.output) {
      this.mixed.set(pending.key, pending.output)
      if (this.mixed.size > 32) this.mixed.delete(this.mixed.keys().next().value!)
    } else {
      this.checkpoints.write(pending.key, { updatedAt: Date.now(), item: pending.item, owner: pending.owner })
      this.checkpoints.flush()
    }
    transaction.pending = undefined
  }

  prepare(options: GenerateOptions, body: Record<string, unknown>, scope = '', endpoint = '') {
    if (!options.sessionId) return
    if (options.purpose === undefined) {
      // 记住适配器实际发出的上限，DSH 可能按剩余窗口调低配置值。
      this.recent.delete(options.sessionId)
      this.recent.set(options.sessionId, {
        provider: options.provider, model: options.model,
        maxTokens: typeof body.max_output_tokens === 'number' ? body.max_output_tokens : undefined,
        reasoningEffort: isRecord(body.reasoning) && typeof body.reasoning.effort === 'string' ? body.reasoning.effort : undefined,
      })
      if (this.recent.size > 512) this.recent.delete(this.recent.keys().next().value!)
      return
    }
    if (options.purpose !== 'compaction') return
    const transaction = this.active.get(options.sessionId)
    if (!transaction) return
    transaction.pending = undefined
    const selected = transaction.selected
    if (selected && (selected.provider !== options.provider || selected.model !== options.model)) return

    // 只从远程压缩副本移除 DSH 指令，保留原请求供失败时回退。
    const last = options.messages.at(-1)
    if (last?.role !== 'user' || last.content.length !== 1 || last.content[0]?.type !== 'text') return
    const text = last.content[0].text
    if (!text.startsWith('You are performing a CONTEXT CHECKPOINT COMPACTION.')
      && !text.startsWith('You are now acting as a compaction engine for this AI coding assistant.')) return
    if (!Array.isArray(body.input) || body.input.length < 2) return
    const directive = body.input.at(-1)
    if (!isRecord(directive) || directive.role !== 'user' || !Array.isArray(directive.content)
      || directive.content.length !== 1 || directive.content[0]?.text !== text) return
    const payload: Record<string, unknown> = { ...body, input: body.input.slice(0, -1) }
    const main = transaction.main
    if (main?.provider === options.provider && main.model === options.model) {
      // DSH 0.4 会按剩余窗口下调本次上限，恢复主请求配置时不能把它抬高。
      if (typeof body.max_output_tokens === 'number' && main.maxTokens !== undefined) {
        payload.max_output_tokens = Math.min(body.max_output_tokens, main.maxTokens)
      }
      if (main.reasoningEffort) {
        const reasoning = isRecord(body.reasoning) ? body.reasoning : {}
        payload.reasoning = { ...reasoning, effort: main.reasoningEffort }
      }
    }
    let usage: Extract<StreamChunk, { type: 'usage' }> | undefined
    return {
      payload,
      recordUsage(chunk: Extract<StreamChunk, { type: 'usage' }>) { usage = chunk },
      complete(item: Record<string, unknown>, owner?: string, output?: Record<string, unknown>[]): StreamChunk[] {
        const text = t('compaction.completed')
        transaction.pending = {
          key: checkpointKey(options, transaction.id, scope, endpoint), item: encryptedItem(item), owner,
          output: output && output.length > 1 ? output : undefined,
        }
        // 宿主通过文本块提交手动事务。只返回本次压缩的用量，不再请求模型。
        return [
          { type: 'block-start', index: 0, blockType: 'text' },
          { type: 'text-delta', index: 0, text },
          { type: 'block-end', index: 0, block: { type: 'text', text } },
          ...(usage ? [usage] : []),
          { type: 'finish', reason: { kind: 'stop' } },
        ]
      },
    }
  }

  // 密文不可用时，只对本插件的状态行还原 DSH 替换前的消息。普通摘要保留原样。
  private async originals(options: HostOptions | GenerateOptions) {
    if (!options.sessionId || !options.messages.some(statusId)) return
    const unavailable = () => new LlmError(t('compaction.historyUnavailable'), 'PROVIDER_ERROR')
    const session = this.getSession?.(options.sessionId)
    if (!session) throw unavailable()
    const events = await session.readEvents()
    const ranges = new Map<string, number[]>()
    for (const event of events) {
      if (String(event.type) !== 'compaction/summary') continue
      const data: unknown = event.data
      if (!isRecord(data) || typeof data.compactionId !== 'string' || !Array.isArray(data.shadowedSeqs)
        || !Array.isArray(data.summary) || data.summary.length !== 1
        || data.summary[0]?.type !== 'text' || !completed.includes(data.summary[0].text)) continue
      if (data.shadowedSeqs.every(seq => Number.isInteger(seq) && seq >= 0 && seq < event.seq)) {
        ranges.set(data.compactionId, data.shadowedSeqs)
      }
    }

    // 连续压缩时，按原顺序只展开本次请求实际引用的区间。
    const expand = (id: string): HostMessage[] => {
      const messages: HostMessage[] = []
      const pending: (string | number)[] = [id]
      const visited = new Set<string>()
      while (pending.length) {
        const current: string | number = pending.pop()!
        if (typeof current === 'string') {
          const seqs = ranges.get(current)
          if (!seqs?.length || visited.has(current)) throw unavailable()
          visited.add(current)
          for (let i = seqs.length - 1; i >= 0; i--) pending.push(seqs[i]!)
          continue
        }
        const event = events[current]
        if (!event) throw unavailable()
        const message = session.deriveEventMessage(event)
        if (!message) continue
        const nested = statusId(message)
        if (nested) pending.push(nested)
        else if (message.role === 'assistant' && message.source?.kind === 'model') {
          // 旧账号绑定的回放项不能跟随明文迁移。
          messages.push({ ...message, source: { ...message.source, replayState: undefined } })
        } else messages.push(message)
      }
      if (!messages.length) throw unavailable()
      return messages
    }
    return expand
  }

  async fallback<T extends GenerateOptions>(options: T): Promise<T> {
    const expand = await this.originals(options)
    if (!expand) return options
    const messages = options.messages.flatMap(message => {
      const id = statusId(message)
      return id ? normalizeMessages(expand(id)) : [message]
    })
    return { ...options, messages }
  }

  needsFallback(options: HostOptions): boolean {
    return !!options.sessionId && options.messages.some(statusId)
  }

  async *otherProvider(
    options: HostOptions,
    next: () => AsyncIterable<StreamChunk>,
    stream: (options: HostOptions) => AsyncIterable<StreamChunk>,
  ): AsyncIterable<StreamChunk> {
    const expand = await this.originals(options)
    if (!expand) return yield* next()
    const messages = options.messages.flatMap(message => {
      const id = statusId(message)
      return id ? expand(id) : [message]
    })
    yield* stream({ ...options, messages })
  }

  // 仅在本次请求的副本中回放，与 DSH 保存的会话记录隔离。
  restore<T extends GenerateOptions>(options: T, scope = '', endpoint = '') {
    if (!options.sessionId) return undefined
    const index = options.messages.findLastIndex(message => message.role === 'user' && message.source?.kind === 'compact-checkpoint')
    if (index < 0) return undefined
    const source = options.messages[index]?.source
    if (!source || !('compactionId' in source) || typeof source.compactionId !== 'string') return undefined
    const key = checkpointKey(options, source.compactionId, scope, endpoint)
    if (this.rejected.has(key)) return
    const output = this.mixed.get(key)
    const saved = output ? undefined : this.checkpoints.read(key)
    const item = saved?.item ?? output?.find(isCompactionItem)
    if (!item) return undefined
    const { provider, model } = options
    const response = { provider, model, nativeCompaction: { model, scope, item }, outputItems: output ?? [item] }
    const replay: Message = { role: 'assistant', content: [], source: { kind: 'model', provider, replayState: { response } } }
    const messages = options.messages.slice()
    messages[index] = replay
    const reject = () => {
      this.mixed.delete(key)
      this.rejected.add(key)
      if (this.rejected.size > 32) this.rejected.delete(this.rejected.values().next().value!)
    }
    return { options: { ...options, messages }, owner: saved?.owner, reject }
  }
}
