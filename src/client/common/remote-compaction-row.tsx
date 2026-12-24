/** Read-only UI rows for provider-side context compaction. Never writes session events or calls host compaction. */
import { memo } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ConversationLocation, ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { CHATGPT_API_PROVIDER_ID } from '../../shared/chatgpt-api-contracts.ts'
import { RELAYONE_PROVIDER_ID } from '../../shared/relayone-contracts.ts'
import { SUB2API_PROVIDER_ID } from '../../shared/sub2api-contracts.ts'
import { NS_REMOTE_COMPACTION, type RemoteCompactionLocaleKey } from './remote-compaction-locales.ts'

export const REMOTE_COMPACTION_ROW_KIND = 'dsh-multi-provider-compaction'

const CODEX_CHATGPT_PROVIDER_ID = 'codex-chatgpt'

export type RemoteCompactionProvider = typeof RELAYONE_PROVIDER_ID | typeof SUB2API_PROVIDER_ID | typeof CHATGPT_API_PROVIDER_ID | typeof CODEX_CHATGPT_PROVIDER_ID

const COMPACTION_PROVIDERS: readonly string[] = [
  RELAYONE_PROVIDER_ID, SUB2API_PROVIDER_ID, CHATGPT_API_PROVIDER_ID, CODEX_CHATGPT_PROVIDER_ID,
]

const PROVIDER_LABELS: Record<RemoteCompactionProvider, string> = {
  [RELAYONE_PROVIDER_ID]: 'MOSSBRIDGE',
  [SUB2API_PROVIDER_ID]: 'Sub2API',
  [CHATGPT_API_PROVIDER_ID]: 'ChatGPT API',
  [CODEX_CHATGPT_PROVIDER_ID]: 'Codex',
}

/** Only scalar facts are copied into the view; the encrypted checkpoint stays in the transcript. */
export interface RemoteCompactionRowData {
  readonly seq: number
  readonly time: number
  readonly model: string
  readonly provider: RemoteCompactionProvider
}

type RowProps = PropsLocale<typeof NS_REMOTE_COMPACTION> & {
  readonly node: { readonly data: RemoteCompactionRowData }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function isCompactionItem(value: unknown): boolean {
  const item = asRecord(value)
  return item?.type === 'compaction' && typeof item.encrypted_content === 'string' && item.encrypted_content.trim() !== ''
}

function isCompactionProvider(value: unknown): value is RemoteCompactionProvider {
  return typeof value === 'string' && COMPACTION_PROVIDERS.includes(value)
}

function readCompaction(event: Parameters<ConversationNodeDefinition<RemoteCompactionRowData>['match']>[0]): RemoteCompactionRowData | null {
  if (event.type !== 'assistant/message' || (event.surfaceOp !== undefined && event.surfaceOp !== 'append')) return null
  const message = asRecord(asRecord(event.data)?.message)
  const source = asRecord(message?.source)
  if (source?.kind !== 'model' || !isCompactionProvider(source.provider)) return null
  const replay = asRecord(source.replayState)
  const response = asRecord(replay?.response)
  let model: string | null
  if (source.provider === CHATGPT_API_PROVIDER_ID) {
    // OpenAI API server compaction is replayed as a typed item from response.outputItems.
    const items = Array.isArray(response?.outputItems) ? response.outputItems
      : Array.isArray(replay?.outputItems) ? replay.outputItems : null
    if (items === null || !items.some(isCompactionItem)) return null
    model = nonEmptyString(response?.model) ?? nonEmptyString(source.model)
  } else {
    // Codex, Sub2API and MOSSBRIDGE store one opaque checkpoint on response.nativeCompaction.
    const native = asRecord(response?.nativeCompaction)
    if (!isCompactionItem(native?.item)) return null
    model = nonEmptyString(native?.model)
  }
  if (model === null) return null
  return { seq: event.seq, time: event.time, model, provider: source.provider }
}

export const remoteCompactionDefinition: ConversationNodeDefinition<RemoteCompactionRowData> = {
  kind: REMOTE_COMPACTION_ROW_KIND,
  target: 'chat',
  match: event => {
    const row = readCompaction(event)
    return row === null ? null : { id: String(row.seq), role: 'start' }
  },
  start: (_context, match) => {
    const row = readCompaction(match.event)
    if (row === null) throw new Error('remote compaction row requires an assistant message with compaction metadata')
    return row
  },
  update: context => context.state,
  buildViewNode: context => {
    const data = context.state
    if (data === undefined) return null
    return {
      key: context.key, kind: REMOTE_COMPACTION_ROW_KIND, id: context.id, target: 'chat',
      anchorSeq: data.seq, location: context.start?.location ?? { kind: 'unresolved' } as ConversationLocation,
      visibility: 'visible', data,
    }
  },
}

export const RemoteCompactionRow = memo(function RemoteCompactionRow({ node, t }: RowProps) {
  return <div className="dshmc-compaction-row" data-remote-compaction-seq={node.data.seq} data-remote-compaction-provider={node.data.provider}>
    <span className="dshmc-compaction-icon" aria-hidden="true"/>
    <span className="dshmc-compaction-title">{t('compactionRowTitle')}</span>
    <span className="dshmc-compaction-sep" aria-hidden="true"/>
    <span className="dshmc-compaction-summary">{t('compactionRowSummary', { provider: PROVIDER_LABELS[node.data.provider], model: node.data.model })}</span>
  </div>
})

export type { RemoteCompactionLocaleKey }

interface ChatNodeSlotRegistry {
  inject(name: string, callback: () => () => void): void
  register(options: { readonly name: string; readonly key: string; readonly locale: string }, component: typeof RemoteCompactionRow): () => void
}

/** Register only browser views. Host compaction sees neither this node kind nor any new session event. */
export function registerRemoteCompactionRow(ctx: ClientContext): void {
  ctx.inject(['uiConversation'], scope => {
    scope.effect(() => scope.uiConversation.events.register(remoteCompactionDefinition), 'dsh-multi-provider: compaction row definition')
    const slots = scope.slots as unknown as ChatNodeSlotRegistry
    slots.inject('conversation.chat.node', () => slots.register({
      name: 'conversation.chat.node', key: REMOTE_COMPACTION_ROW_KIND, locale: NS_REMOTE_COMPACTION,
    }, RemoteCompactionRow))
  })
}
