import {
  XIAOMI_MIMO_PROVIDER_ID,
  XIAOMI_MIMO_PROVIDER_NAME,
  type XiaomiMimoRegion,
} from '../../shared/xiaomi-mimo-contracts.ts'

export const PROVIDER_ID = XIAOMI_MIMO_PROVIDER_ID
export const PROVIDER_NAME = XIAOMI_MIMO_PROVIDER_NAME

/**
 * 一把 Token Plan key 只由它自己区域的主机服务，所以区域是一个存下来的设置。
 * 按量计费（api.xiaomimimo.com）是另一个产品、另一套计费，刻意不作为这条线路的一个部署。
 */
const REGION_HOSTS: Readonly<Record<XiaomiMimoRegion, string>> = {
  cn: 'https://token-plan-cn.xiaomimimo.com',
  sgp: 'https://token-plan-sgp.xiaomimimo.com',
  ams: 'https://token-plan-ams.xiaomimimo.com',
}

export const XIAOMI_MIMO_DEFAULT_REGION: XiaomiMimoRegion = 'cn'

export interface XiaomiMimoEndpoints {
  /** 主机根，不带协议路径。 */
  origin: string
  /** OpenAI 兼容根；chat、responses 与 models 都挂在它下面。 */
  baseUrl: string
  chatUrl: string
  responsesUrl: string
  modelsUrl: string
  anthropicUrl: string
}

export function xiaomiMimoEndpoints(region: XiaomiMimoRegion): XiaomiMimoEndpoints {
  const origin = REGION_HOSTS[region] ?? REGION_HOSTS[XIAOMI_MIMO_DEFAULT_REGION]
  const baseUrl = origin + '/v1'
  return {
    origin,
    baseUrl,
    chatUrl: baseUrl + '/chat/completions',
    responsesUrl: baseUrl + '/responses',
    modelsUrl: baseUrl + '/models',
    anthropicUrl: origin + '/anthropic',
  }
}

export function regionLabel(region: XiaomiMimoRegion): string {
  return region === 'cn' ? '中国站' : region === 'sgp' ? '新加坡站' : '欧洲站'
}

export const XIAOMI_MIMO_USER_AGENT = 'dsh-multi-provider (+https://github.com/alm-allen/dsh-multi-provider)'

/**
 * 图像预算的上下界是这条线路自己的保守本地策略，不是上游公布的限额：
 * 小米没有任何文档写过这个数字（见线路计划文档里未核实的清单）。它们只约束单次请求内联多少。
 */
export const XIAOMI_MIMO_MIN_PIXELS = 65_536
export const XIAOMI_MIMO_MAX_PIXELS = 16_777_216
export const XIAOMI_MIMO_DEFAULT_MAX_PIXELS = 2_621_440

export function xiaomiMimoHeaders(apiKey: string): Record<string, string> {
  return {
    authorization: 'Bearer ' + apiKey,
    'content-type': 'application/json',
    'user-agent': XIAOMI_MIMO_USER_AGENT,
  }
}
