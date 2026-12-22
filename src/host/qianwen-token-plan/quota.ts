import type { QianwenQuotaDto } from '../../shared/qianwen-token-plan-contracts.ts'
import { QianwenOAuthCredentialStore } from './token-store.ts'
import { readQianwenOAuthQuota } from './quota-oauth.ts'

export interface QianwenQuotaOptions {
  fetchFn?: typeof fetch
  now?: () => number
  signal?: AbortSignal
  /** Host-encrypted official OAuth grant for the built-in quota reader. */
  oauthStore?: QianwenOAuthCredentialStore
}

export interface QianwenQuotaValue {
  planName: string | null
  status: string | null
  totalCredits: string | null
  remainingCredits: string | null
  usedPercent: number | null
  resetsAt: number | null
}

/** Plan balance is independent of the API key and uses only the official Qwen login. */
export async function readQianwenQuota(options: QianwenQuotaOptions = {}): Promise<QianwenQuotaDto> {
  const checkedAt = (options.now ?? Date.now)()
  const oauthStore = options.oauthStore ?? new QianwenOAuthCredentialStore()
  const result = await readQianwenOAuthQuota(oauthStore, options)
  if (result.ok) return { ok: true, source: 'cli', checkedAt, ...result.value }
  return { ok: false, source: 'cli', checkedAt, code: result.code }
}
