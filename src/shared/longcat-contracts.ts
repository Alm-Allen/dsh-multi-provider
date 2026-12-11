/**
 * LongCat（美团开放平台）线路的宿主与客户端公共契约。
 *
 * 穿过这条边界的只有非机密事实：API key 永远留在宿主。单 Key 线路共用的 DTO 与
 * 值守卫在 ./single-key-contracts.ts，这里只补 LongCat 自己的两个模型事实。
 */
import {
  isSingleKeyImageDetail,
  isSwitchReasoningEffort,
  SINGLE_KEY_IMAGE_DETAILS,
  SWITCH_REASONING_EFFORTS,
  type SingleKeyCacheStatsDto,
  type SingleKeyConnectionDto,
  type SingleKeyImageDetail,
  type SingleKeyModelOptionBase,
  type SingleKeySettingsUpdateBase,
  type SingleKeyStatusBase,
  type SwitchReasoningEffort,
} from './single-key-contracts.ts'

export const LONGCAT_PROVIDER_ID = 'longcat'
export const LONGCAT_PROVIDER_NAME = 'LongCat'
export const LONGCAT_ROUTE_PREFIX = '/longcat/api'

/**
 * LongCat 的 OpenAI 兼容端点收的是思考「开关」（thinking.type），不是分档梯子。
 *
 * 该字段名没有对这个厂商公开过（见线路计划文档里未核实的清单），所以只在用户显式
 * 选定状态时才发；默认一个字段都不发，交给上游默认值。
 */
export type LongcatReasoningEffort = SwitchReasoningEffort
export const LONGCAT_REASONING_EFFORTS: readonly LongcatReasoningEffort[] = SWITCH_REASONING_EFFORTS
export const isLongcatReasoningEffort = isSwitchReasoningEffort

export type LongcatImageDetail = SingleKeyImageDetail
export const LONGCAT_IMAGE_DETAILS: readonly LongcatImageDetail[] = SINGLE_KEY_IMAGE_DETAILS
export const isLongcatImageDetail = isSingleKeyImageDetail

/** 一个模型行的能力是从哪来的：实时清单，还是随包兜底表。 */
export type LongcatCatalogSource = 'live' | 'bundled'

export interface LongcatModelOption extends SingleKeyModelOptionBase<LongcatReasoningEffort> {
  supportsTools: boolean
  /** 随包表没有描述这个模型时为 false。 */
  described: boolean
}

export interface LongcatSettingsUpdateDto extends SingleKeySettingsUpdateBase<LongcatReasoningEffort> {}
export interface LongcatCacheStatsDto extends SingleKeyCacheStatsDto {}

export interface LongcatCatalogDto {
  source: LongcatCatalogSource
  /** 最近一次实时清单的毫秒时间戳；第一次之前是 null。 */
  fetchedAt: number | null
  count: number
}

export interface LongcatStatusDto extends SingleKeyStatusBase<
  typeof LONGCAT_PROVIDER_ID,
  LongcatModelOption,
  LongcatReasoningEffort,
  LongcatCacheStatsDto
> {
  catalog: LongcatCatalogDto
  /** LongCat 的套餐没有可读的用量接口：照实说「不支持」，不画一根编出来的 0%。 */
  quotaSupported: false
}

export interface LongcatConnectionDto extends SingleKeyConnectionDto {}

export interface LongcatCatalogRefreshDto {
  catalog: LongcatCatalogDto
  /** 实时清单是否改变了选择器看到的模型 id。 */
  changed: boolean
}
