import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { WorkBuddyTaskService, parseGrowthTasks } from '../src/host/workbuddy/task-service.ts'
import { createWorkBuddyStore } from './support/workbuddy-fixtures.ts'

const temporaryDirs: string[] = []

afterEach(async () => {
  for (const dir of temporaryDirs.splice(0)) await fs.rm(dir, { recursive: true, force: true })
})

async function makeAuthDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-task-service-'))
  temporaryDirs.push(dir)
  await fs.writeFile(path.join(dir, 'workbuddy-desktop.info'), JSON.stringify({
    account: { uid: 'uid-1', nickname: 'tester', uin: '100000000001', type: 'personal' },
    auth: { accessToken: 'token-abc', refreshToken: 'refresh-abc', expiresAt: Date.now() + 3_600_000, domain: 'copilot.tencent.com' },
  }), 'utf8')
  return dir
}

function envelope(data: unknown, code = 0, status = 200): Response {
  return new Response(JSON.stringify({ code, msg: code === 0 ? 'ok' : 'refused', data }), { status })
}

describe('WorkBuddy task service', () => {
  it('parses both task spellings and only reports measured progress', () => {
    expect(parseGrowthTasks({ tasks: [
      { code: 'intl', accept_status: 'accepted', current: 2, target: 2 },
      { task_code: 'cn', accept_status: 'accepted', progress: { current: 1, target: 2 } },
      { task_code: 'unknown', accept_status: 'accepted' },
    ] })).toEqual([
      { code: 'intl', name: null, current: 2, target: 2, acceptStatus: 'accepted', claimable: true },
      { code: 'cn', name: null, current: 1, target: 2, acceptStatus: 'accepted', claimable: false },
      { code: 'unknown', name: null, current: null, target: null, acceptStatus: 'accepted', claimable: false },
    ])
  })

  it('reads task progress on demand, caches briefly and keeps stale data after a failure', async () => {
    const dir = await makeAuthDir()
    const store = createWorkBuddyStore(dir)
    let calls = 0
    let fail = false
    const fetchFn = (async () => {
      calls += 1
      return fail
        ? envelope(null, 50001, 500)
        : envelope({ tasks: [{ task_code: 'one', task_name: 'One', accept_status: 'accepted', progress: { current: 1, target: 2 } }] })
    }) as unknown as typeof fetch
    let clock = 1_000
    const snapshotPath = path.join(dir, 'task-snapshots.json')
    const service = new WorkBuddyTaskService(store, { fetchFn, now: () => clock, taskSnapshotPath: snapshotPath })

    const scanned = await service.tasks(true)
    expect(scanned.accounts[0]?.tasks[0]).toMatchObject({ code: 'one', name: 'One', current: 1, target: 2 })
    expect(calls).toBe(1)
    clock += 30_000
    await service.tasks(false)
    expect(calls).toBe(1)

    const restored = new WorkBuddyTaskService(store, { fetchFn, now: () => clock, taskSnapshotPath: snapshotPath })
    expect((await restored.tasks(false)).accounts[0]?.tasks[0]?.code).toBe('one')
    fail = true
    const stale = await restored.tasks(true)
    expect(stale.accounts[0]).toMatchObject({ stale: true })
    expect(stale.accounts[0]?.tasks).toHaveLength(1)
  })
})
