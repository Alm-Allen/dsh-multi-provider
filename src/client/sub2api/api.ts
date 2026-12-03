import { SUB2API_PROVIDER_NAME, SUB2API_ROUTE_PREFIX } from '../../shared/sub2api-contracts.ts'
import { createLineApi } from '../common/line-api.ts'

/** Client half of the route table; the host keeps the mirror. */
export const SUB2API_CLIENT_ROUTES = {
  status: '/status',
  settings: '/settings',
  accounts: '/accounts',
  test: '/test',
  catalogRefresh: '/catalog/refresh',
  cacheReset: '/cache/reset',
} as const

const api = createLineApi(SUB2API_ROUTE_PREFIX, SUB2API_PROVIDER_NAME)
export const get = api.get
export const post = api.post
export const request = api.request
export const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)
