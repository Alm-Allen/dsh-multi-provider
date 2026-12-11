/**
 * Xiaomi MiMo Token Plan（小米）线路的宿主与客户端公共契约。
 *
 * 穿过这条边界的没有 API key，也没有请求体。每个上游事实都在线路计划文档里记着出处；
 * 那里没核实的东西是留白，不是猜一个值填进来。
 */
import {
  FULL_REASONING_EFFORTS,
  isFullReasoningEffort,
  isSingleKeyCacheTtl,
  isSingleKeyImageDetail,
  SINGLE_KEY_CACHE_TTLS,
  SINGLE_KEY_IMAGE_DETAILS,
  type ExtendedCacheStatsDto,
  type FullReasoningEffort,
  type RichCacheSettingsUpdateBase,
  type RichCacheStatusBase,
  type RichTokenPlanModelOption,
  type SingleKeyCacheTtl,
  type SingleKeyConnectionDto,
  type SingleKeyImageDetail,
} from './single-key-contracts.ts'

export const XIAOMI_MIMO_PROVIDER_ID = 'xiaomi-mimo'
export const XIAOMI_MIMO_PROVIDER_NAME = 'Xiaomi MiMo Token Plan（小米）'
export const XIAOMI_MIMO_ROUTE_PREFIX = '/xiaomi-mimo/api'

/**
 * 套餐按区域售卖，每个区域有自己的主机（token-plan-<region>.xiaomimimo.com）；
 * 一把 key 只在它自己区域的主机上有效，所以区域是一个存下来的设置，而不是从 key 猜。
 */
export type XiaomiMimoRegion = 'cn' | 'sgp' | 'ams'
export const XIAOMI_MIMO_REGIONS: readonly XiaomiMimoRegion[] = ['cn', 'sgp', 'ams']
export function isXiaomiMimoRegion(value: unknown): value is XiaomiMimoRegion {
  return value === 'cn' || value === 'sgp' || value === 'ams'
}

export type XiaomiMimoReasoningEffort = FullReasoningEffort
export const XIAOMI_MIMO_REASONING_EFFORTS: readonly XiaomiMimoReasoningEffort[] = FULL_REASONING_EFFORTS
export const isXiaomiMimoReasoningEffort = isFullReasoningEffort

export type XiaomiMimoCacheTtl = SingleKeyCacheTtl
export const XIAOMI_MIMO_CACHE_TTLS: readonly XiaomiMimoCacheTtl[] = SINGLE_KEY_CACHE_TTLS
export const isXiaomiMimoCacheTtl = isSingleKeyCacheTtl

export type XiaomiMimoImageDetail = SingleKeyImageDetail
export const XIAOMI_MIMO_IMAGE_DETAILS: readonly XiaomiMimoImageDetail[] = SINGLE_KEY_IMAGE_DETAILS
export const isXiaomiMimoImageDetail = isSingleKeyImageDetail

export interface XiaomiMimoModelOption extends RichTokenPlanModelOption<XiaomiMimoReasoningEffort> {}

export interface XiaomiMimoSettingsUpdateDto extends RichCacheSettingsUpdateBase<XiaomiMimoReasoningEffort> {
  region?: XiaomiMimoRegion
}

export interface XiaomiMimoCacheStatsDto extends ExtendedCacheStatsDto {}

export interface XiaomiMimoStatusDto extends RichCacheStatusBase<
  typeof XIAOMI_MIMO_PROVIDER_ID,
  XiaomiMimoModelOption,
  XiaomiMimoReasoningEffort
> {
  region: XiaomiMimoRegion
  baseUrl: string
  /** 恒为 false：上游没有为这个套餐公布可读的用量接口。 */
  quotaSupported: false
}

export interface XiaomiMimoConnectionDto extends SingleKeyConnectionDto {}
