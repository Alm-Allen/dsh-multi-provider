/**
 * 实时清单就是目录，随包表只补清单没说的能力。
 *
 * LongCat-2.5 声明了视频输入，但这条线路只映射图像，所以先只报 text+image，
 * 视频走通之后再改；其余窗口一律保守并可被设置卡覆盖。
 */
import { isRecord } from '../common/json-utils.ts'
import { convergeModelSelection } from '../common/model-selection.ts'
import { catalogSnapshotName, rehydrateCatalogCache, writeCatalogSnapshot } from '../common/catalog-snapshot.ts'
import {
  LONGCAT_REASONING_EFFORTS,
  type LongcatCatalogSource,
  type LongcatModelOption,
  type LongcatReasoningEffort,
} from '../../shared/longcat-contracts.ts'
import { longcatModelsUrl, longcatHeaders } from './types.ts'
import type { LongcatSettings } from './token-store.ts'

export interface LongcatModelEntry {
  id: string
  name: string
  contextWindow: number
  maxOutputTokens: number
  reasoningEfforts: readonly LongcatReasoningEffort[]
  supportsImages: boolean
  supportsTools: boolean
  described: boolean
  description: string | null
}

type Input = Pick<LongcatModelEntry, 'id' | 'name'> & Partial<LongcatModelEntry>
function entry(input: Input): LongcatModelEntry {
  return {
    contextWindow: 128_000,
    maxOutputTokens: 32_768,
    reasoningEfforts: [],
    supportsImages: false,
    supportsTools: true,
    described: false,
    description: null,
    ...input,
  }
}

const LONG_BUDGET = { contextWindow: 1_048_576 } as const

/** 随包兜底表：永远不按实时清单的白名单过滤（见 §5.10）。 */
export const LONGCAT_MODEL_CATALOG: readonly LongcatModelEntry[] = [
  entry({ id: 'LongCat-2.5', name: 'LongCat-2.5', ...LONG_BUDGET, maxOutputTokens: 262_144, reasoningEfforts: LONGCAT_REASONING_EFFORTS, supportsImages: true, described: true }),
  entry({ id: 'LongCat-2.0', name: 'LongCat-2.0', ...LONG_BUDGET, maxOutputTokens: 131_072, reasoningEfforts: LONGCAT_REASONING_EFFORTS, described: true }),
]

export const DEFAULT_VISIBLE_MODEL_IDS: readonly string[] = LONGCAT_MODEL_CATALOG.map(item => item.id)

export function resolveLongcatModel(entries: readonly LongcatModelEntry[], id: string): LongcatModelEntry {
  const wanted = id.trim()
  return entries.find(item => item.id === wanted)
    ?? LONGCAT_MODEL_CATALOG.find(item => item.id === wanted)
    ?? entry({ id: wanted, name: wanted || '未声明模型', description: '不在实时目录与随包表中：能力按最保守的纯文本预算处理。' })
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

/** 实时清单的信封，按 id 与随包能力合并。 */
export function parseLongcatModelList(value: unknown): LongcatModelEntry[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.data)) return undefined
  const bundled = new Map(LONGCAT_MODEL_CATALOG.map(item => [item.id, item]))
  const seen = new Set<string>()
  const entries: LongcatModelEntry[] = []
  for (const raw of value.data) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.trim() === '') continue
    const id = raw.id.trim()
    if (seen.has(id)) continue
    seen.add(id)
    const known = bundled.get(id)
    entries.push(known === undefined ? entry({ id, name: id }) : { ...known })
  }
  return entries
}

/* Catalog snapshot: written and read by the pair below, never by hand (§5.9).   */

export function persistedLongcatModelEntries(entries: readonly LongcatModelEntry[]): LongcatModelEntry[] {
  return entries.map(item => ({ ...item, reasoningEfforts: [...item.reasoningEfforts] }))
}

/** 读取半边：它只接受 `persistedLongcatModelEntries` 写出来的东西。 */
export function parsePersistedLongcatModelEntries(value: unknown): LongcatModelEntry[] | undefined {
  if (!Array.isArray(value)) return undefined
  const entries: LongcatModelEntry[] = []
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.trim() === '') continue
    const efforts = Array.isArray(raw.reasoningEfforts)
      ? raw.reasoningEfforts.filter((effort): effort is LongcatReasoningEffort => (LONGCAT_REASONING_EFFORTS as readonly string[]).includes(String(effort)))
      : []
    entries.push({
      id: raw.id.trim(),
      name: typeof raw.name === 'string' && raw.name !== '' ? raw.name : raw.id,
      contextWindow: positiveInt(raw.contextWindow, 128_000),
      maxOutputTokens: positiveInt(raw.maxOutputTokens, 32_768),
      reasoningEfforts: [...new Set(efforts)],
      supportsImages: raw.supportsImages === true,
      supportsTools: raw.supportsTools !== false,
      described: raw.described === true,
      description: typeof raw.description === 'string' && raw.description !== '' ? raw.description : null,
    })
  }
  return entries.length === 0 ? undefined : entries
}

const capacity = (value: number): string => value >= 1_000_000 ? (value / 1_000_000) + 'M' : Math.round(value / 1000) + 'K'
export function describeLongcatModel(item: LongcatModelEntry): string {
  const reasoning = item.reasoningEfforts.length === 0 ? '上游默认思考' : '思考开关'
  const modality = item.supportsImages ? '图像' : '文本'
  return [reasoning, modality, capacity(item.contextWindow)].join('｜')
}

/**
 * 白名单是对着实时目录记下来的，所以只在有实时目录时才生效：
 * 冷启动拿随包表作答，不能被筛成空的（§5.10）。
 */
export function longcatModelOptions(
  entries: readonly LongcatModelEntry[],
  settings: Pick<LongcatSettings, 'enabledModelIds' | 'contextWindowOverrides'>,
  source: LongcatCatalogSource,
): LongcatModelOption[] {
  const allowed = convergeModelSelection(settings.enabledModelIds, entries.map(item => item.id), source === 'live')
  const allowedIdSet = allowed === null ? null : new Set(allowed)
  return entries.map(item => ({
    id: item.id,
    name: item.name,
    hint: describeLongcatModel(item),
    enabled: allowedIdSet === null || allowedIdSet.has(item.id),
    defaultContextWindow: item.contextWindow,
    contextWindow: settings.contextWindowOverrides[item.id] ?? item.contextWindow,
    defaultMaxTokens: item.maxOutputTokens,
    maxOutputTokens: item.maxOutputTokens,
    reasoningEfforts: item.reasoningEfforts,
    supportsImages: item.supportsImages,
    supportsTools: item.supportsTools,
    described: item.described,
    description: item.description,
  }))
}

export interface LongcatCatalogSnapshotState {
  entries: readonly LongcatModelEntry[]
  fetchedAt: number
  source: LongcatCatalogSource
}

const SNAPSHOT_SCOPE = 'api'
export const LONG_CATALOG_TTL_MS = 5 * 60_000

/**
 * 把实时清单握在内存里，启动时从落盘快照回填（一次本地读），
 * 并在调用方渲染的同时背后刷新。
 */
export class LongcatCatalogManager {
  private entries: LongcatModelEntry[] = []
  private fetchedAt = 0
  private rehydrated = false
  private inFlight: Promise<LongcatModelEntry[]> | null = null

  snapshot(): LongcatCatalogSnapshotState {
    return this.entries.length === 0
      ? { entries: LONGCAT_MODEL_CATALOG, fetchedAt: 0, source: 'bundled' }
      : { entries: this.entries, fetchedAt: this.fetchedAt, source: 'live' }
  }
  fingerprint(): string {
    return this.snapshot().entries.map(item => item.id).join('\0')
  }

  /** 从落盘快照回填；不涉及网络。 */
  async restore(): Promise<void> {
    if (this.rehydrated) return
    this.rehydrated = true
    await rehydrateCatalogCache(catalogSnapshotName('longcat', SNAPSHOT_SCOPE), parsePersistedLongcatModelEntries, (fetchedAt, models) => {
      this.entries = models
      this.fetchedAt = fetchedAt
    }, this.fetchedAt)
  }

  /** 尽力而为的预热：冷读时从不被 await，也从不允许抛错。 */
  async warm(apiKey: string, fetchFn: typeof fetch = fetch, force = false): Promise<void> {
    await this.restore()
    if (!force && this.entries.length > 0 && Date.now() - this.fetchedAt < LONG_CATALOG_TTL_MS) return
    await this.refresh(apiKey, fetchFn)
  }

  async refresh(apiKey: string, fetchFn: typeof fetch = fetch): Promise<LongcatModelEntry[]> {
    if (this.inFlight !== null) return this.inFlight
    this.inFlight = (async () => {
      const response = await fetchFn(longcatModelsUrl(), { headers: longcatHeaders(apiKey) })
      if (!response.ok) throw new Error('LongCat 模型列表返回 HTTP ' + response.status)
      const entries = parseLongcatModelList(await response.json() as unknown) ?? []
      if (entries.length === 0) throw new Error('LongCat 没有返回可用的聊天模型')
      const fetchedAt = Date.now()
      void writeCatalogSnapshot(catalogSnapshotName('longcat', SNAPSHOT_SCOPE), persistedLongcatModelEntries(entries), fetchedAt)
      this.rehydrated = true
      this.entries = entries
      this.fetchedAt = fetchedAt
      return entries
    })()
    return this.inFlight.finally(() => { this.inFlight = null })
  }
}
