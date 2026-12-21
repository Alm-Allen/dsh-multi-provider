/**
 * 只读成长任务进度扫描，供 WorkBuddy 设置卡按需读取。
 *
 * 任务快照按账号持久化，读取失败时保留上一次成功的数据并标记 stale。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { dshHomeDir } from '../common/home.ts'
import { isRecord } from '../common/json-utils.ts'
import { serializePathOperation, writeAtomicPrivateFile } from '../platform-token-store.ts'
import { refreshCredentials } from './client.ts'
import {
  envelopeError,
  envelopeOk,
  workBuddyEnvelopeCall,
  workBuddyGrowthBase,
  type WorkBuddyEnvelope,
} from './growth.ts'
import {
  workBuddyAccountId,
  type FileCredentialStore,
  type WorkBuddyCredentials,
} from './token-store.ts'
import type {
  WorkBuddyAutomationAccountTasksDto,
  WorkBuddyAutomationTaskSnapshot,
  WorkBuddyGrowthTaskDto,
  WorkBuddyTaskClaimState,
} from '../../shared/workbuddy-contracts.ts'

export const WORKBUDDY_TASK_SNAPSHOT_TTL_MS = 60_000
const TASKS_PATH = '/v2/activity/growth/tasks'
const TASK_TIMEOUT_MS = 20_000

export interface GrowthTask {
  code: string
  name: string | null
  current: number | null
  target: number | null
  acceptStatus: string
  claimable: boolean
  claimState?: WorkBuddyTaskClaimState
  claimError?: string
}

function readNumber(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Parse `data.tasks`; progress may be flat or nested under `progress`. */
export function parseGrowthTasks(data: unknown): GrowthTask[] {
  const tasks = isRecord(data) && Array.isArray(data.tasks) ? data.tasks : []
  const out: GrowthTask[] = []
  for (const raw of tasks) {
    if (!isRecord(raw)) continue
    const code = typeof raw.task_code === 'string' && raw.task_code !== ''
      ? raw.task_code
      : (typeof raw.code === 'string' ? raw.code : '')
    if (code === '') continue
    const progress = isRecord(raw.progress) ? raw.progress : raw
    const current = readNumber(progress.current)
    const target = readNumber(progress.target)
    const acceptStatus = typeof raw.accept_status === 'string'
      ? raw.accept_status
      : (typeof raw.acceptStatus === 'string' ? raw.acceptStatus : '')
    // Claimable only on reported progress: a task that names no progress is never guessed complete.
    const claimable = acceptStatus !== 'claimed' && raw.locked !== true
      && current !== undefined && target !== undefined && target > 0 && current >= target
    const name = [raw.task_name, raw.taskName, raw.name, raw.title]
      .find((value): value is string => typeof value === 'string' && value.trim() !== '') ?? null
    out.push({ code, name, current: current ?? null, target: target ?? null, acceptStatus, claimable })
  }
  return out
}

function parseTaskSnapshot(value: unknown): WorkBuddyAutomationTaskSnapshot {
  const root = isRecord(value) ? value : {}
  const accounts = Array.isArray(root.accounts) ? root.accounts : []
  const parsedAccounts: WorkBuddyAutomationAccountTasksDto[] = []
  for (const rawAccount of accounts) {
    if (!isRecord(rawAccount) || typeof rawAccount.accountId !== 'string' || rawAccount.accountId === '') continue
    const fetchedAt = readNumber(rawAccount.fetchedAt)
    if (fetchedAt === undefined || fetchedAt < 0) continue
    const tasks = parseGrowthTasks({ tasks: rawAccount.tasks }).map((task): WorkBuddyGrowthTaskDto => {
      const raw = (Array.isArray(rawAccount.tasks) ? rawAccount.tasks : []).find((entry) => (
        isRecord(entry) && (entry.task_code === task.code || entry.code === task.code)
      ))
      const claimState = isRecord(raw) && (raw.claimState === 'confirmed' || raw.claimState === 'failed' || raw.claimState === 'unconfirmed')
        ? raw.claimState
        : undefined
      const claimError = isRecord(raw) && typeof raw.claimError === 'string' ? raw.claimError : undefined
      return {
        ...task,
        ...(claimState === undefined ? {} : { claimState }),
        ...(claimError === undefined ? {} : { claimError }),
      }
    })
    parsedAccounts.push({
      accountId: rawAccount.accountId,
      fetchedAt,
      tasks,
      ...(typeof rawAccount.error === 'string' ? { error: rawAccount.error } : {}),
      ...(rawAccount.stale === true ? { stale: true } : {}),
    })
  }
  const fetchedAt = readNumber(root.fetchedAt) ?? 0
  return { fetchedAt, accounts: parsedAccounts }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export interface WorkBuddyTaskServiceOptions {
  fetchFn?: typeof fetch
  now?: () => number
  taskSnapshotPath?: string
}

export class WorkBuddyTaskService {
  private readonly store: FileCredentialStore
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private readonly taskSnapshotPath: string
  private taskSnapshot: WorkBuddyAutomationTaskSnapshot = { fetchedAt: 0, accounts: [] }
  private readonly taskSnapshotReady: Promise<void>
  private taskSnapshotInFlight: Promise<WorkBuddyAutomationTaskSnapshot> | null = null
  private readonly taskVersions = new Map<string, number>()

  constructor(store: FileCredentialStore, options: WorkBuddyTaskServiceOptions = {}) {
    this.store = store
    this.fetchFn = options.fetchFn ?? fetch
    this.now = options.now ?? (() => Date.now())
    this.taskSnapshotPath = options.taskSnapshotPath ?? path.join(dshHomeDir(), 'storages', 'workbuddy-tasks.json')
    this.taskSnapshotReady = this.restoreTaskSnapshot()
  }

  private async restoreTaskSnapshot(): Promise<void> {
    try {
      this.taskSnapshot = parseTaskSnapshot(JSON.parse(await fs.readFile(this.taskSnapshotPath, 'utf8')))
    } catch {
      this.taskSnapshot = { fetchedAt: 0, accounts: [] }
    }
  }

  private async persistTaskSnapshot(): Promise<void> {
    const document = { version: 1, ...this.taskSnapshot }
    await serializePathOperation(this.taskSnapshotPath, async () => {
      await writeAtomicPrivateFile(this.taskSnapshotPath, JSON.stringify(document, null, 2) + '\n')
    }).catch(() => undefined)
  }

  private beginTaskOperation(accountId: string): number {
    const version = (this.taskVersions.get(accountId) ?? 0) + 1
    this.taskVersions.set(accountId, version)
    return version
  }

  private commitTaskAccount(accountId: string, version: number, value: WorkBuddyAutomationAccountTasksDto): boolean {
    if (this.taskVersions.get(accountId) !== version) return false
    const accounts = this.taskSnapshot.accounts.filter((account) => account.accountId !== accountId)
    accounts.push(value)
    accounts.sort((a, b) => a.accountId.localeCompare(b.accountId))
    this.taskSnapshot = { fetchedAt: this.now(), accounts }
    return true
  }

  private async visibleTaskSnapshot(): Promise<WorkBuddyAutomationTaskSnapshot> {
    await this.taskSnapshotReady
    const accounts = await this.store.list().catch(() => [])
    const visible = new Set(accounts.map((account) => workBuddyAccountId(account)))
    return {
      fetchedAt: this.taskSnapshot.fetchedAt,
      accounts: this.taskSnapshot.accounts.filter((account) => visible.has(account.accountId)),
    }
  }

  /** Read-only task scan, cached briefly and shared by concurrent card views. */
  async tasks(force = false): Promise<WorkBuddyAutomationTaskSnapshot> {
    await this.taskSnapshotReady
    if (!force && this.now() - this.taskSnapshot.fetchedAt < WORKBUDDY_TASK_SNAPSHOT_TTL_MS) {
      return this.visibleTaskSnapshot()
    }
    if (this.taskSnapshotInFlight !== null) return this.taskSnapshotInFlight
    const scanning = this.scanTasks()
    this.taskSnapshotInFlight = scanning
    try {
      return await scanning
    } finally {
      if (this.taskSnapshotInFlight === scanning) this.taskSnapshotInFlight = null
    }
  }

  private async scanTasks(): Promise<WorkBuddyAutomationTaskSnapshot> {
    const accounts = await this.store.list()
    let changed = false
    for (const credentials of accounts) {
      const accountId = workBuddyAccountId(credentials)
      const version = this.beginTaskOperation(accountId)
      try {
        const fresh = await this.store.ensureFresh(credentials, (current) => refreshCredentials(current, { fetchFn: this.fetchFn }))
        const tasks = await this.readGrowthTasks(fresh)
        changed = this.commitTaskAccount(accountId, version, {
          accountId,
          fetchedAt: this.now(),
          tasks,
        }) || changed
      } catch (error) {
        const previous = this.taskSnapshot.accounts.find((account) => account.accountId === accountId)
        changed = this.commitTaskAccount(accountId, version, {
          accountId,
          fetchedAt: previous?.fetchedAt ?? this.now(),
          tasks: previous?.tasks ?? [],
          error: errorMessage(error),
          stale: previous !== undefined,
        }) || changed
      }
    }
    if (changed) await this.persistTaskSnapshot()
    return this.visibleTaskSnapshot()
  }

  private async readGrowthTasks(credentials: WorkBuddyCredentials): Promise<GrowthTask[]> {
    const listed = await workBuddyEnvelopeCall(this.fetchFn, credentials, 'GET', workBuddyGrowthBase(credentials) + TASKS_PATH, {
      signal: AbortSignal.timeout(TASK_TIMEOUT_MS),
    })
    this.failIfServer(listed, credentials)
    if (!envelopeOk(listed)) throw new Error(envelopeError(listed, credentials.accessToken))
    return parseGrowthTasks(listed.data)
  }

  private failIfServer(envelope: WorkBuddyEnvelope, credentials: WorkBuddyCredentials): void {
    if (envelope.status >= 500 || envelope.status === 401) throw new Error(envelopeError(envelope, credentials.accessToken))
  }
}
