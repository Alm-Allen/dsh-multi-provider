import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ReasoningSeedSessionStore } from '../src/host/common/reasoning-seed-session-store.ts'

const roots: string[] = []

async function storeWith(contents?: string): Promise<{ store: ReasoningSeedSessionStore, file: string, root: string }> {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-seed-sessions-'))
  roots.push(root)
  const file = path.join(root, 'seed.json')
  if (contents !== undefined) await writeFile(file, contents, 'utf8')
  return { store: new ReasoningSeedSessionStore(file), file, root }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('per-Session reasoning seed store', () => {
  it('defaults every Session to the plugin default, including after a restart', async () => {
    const { store, file } = await storeWith()
    expect(await store.enabledAsync('s-1', true)).toBe(true)
    expect(await store.enabledAsync('s-2', true)).toBe(true)
    await store.setEnabled('s-1', false, true)
    expect(await store.enabledAsync('s-1', true)).toBe(false)
    expect(await store.enabledAsync('s-2', true)).toBe(true)
    const restarted = new ReasoningSeedSessionStore(file)
    expect(await restarted.enabledAsync('s-1', true)).toBe(false)
    expect(await restarted.enabledAsync('s-2', true)).toBe(true)
  })

  it('stores an explicit on override when the default is off', async () => {
    const { store } = await storeWith()
    await store.setEnabled('s-on', true, false)
    expect(await store.enabledAsync('s-on', false)).toBe(true)
    expect(await store.enabledAsync('s-other', false)).toBe(false)
  })

  it('removes the override when the Session returns to the default', async () => {
    const { store, file } = await storeWith()
    await store.setEnabled('s-1', false, true)
    await store.setEnabled('s-1', true, true)
    const document = JSON.parse(await readFile(file, 'utf8')) as { overrides: Record<string, boolean> }
    expect(document.overrides).toEqual({})
    expect(await store.enabledAsync('s-1', true)).toBe(true)
  })

  it('keeps concurrent writes for different Sessions', async () => {
    const { store, file } = await storeWith()
    await Promise.all([
      store.setEnabled('s-a', false, true),
      store.setEnabled('s-b', false, true),
    ])
    expect(await store.enabledAsync('s-a', true)).toBe(false)
    expect(await store.enabledAsync('s-b', true)).toBe(false)
    const document = JSON.parse(await readFile(file, 'utf8')) as { overrides: Record<string, boolean> }
    expect(document.overrides).toEqual({ 's-a': false, 's-b': false })
  })

  it('ignores malformed or hostile documents instead of trusting them', async () => {
    const { store } = await storeWith(JSON.stringify({ version: 1, overrides: { 's-1': false, '': true, 's-2': 'no', 's-3': true } }))
    await store.hydrate()
    expect(store.enabled('s-1', true)).toBe(false)
    expect(store.enabled('', true)).toBe(true)
    expect(store.enabled('s-2', true)).toBe(true)
    expect(store.enabled('s-3', true)).toBe(true)
  })

  it('rejects an invalid Session id on write', async () => {
    const { store } = await storeWith()
    await expect(store.setEnabled('', false, true)).rejects.toThrow('valid Session id')
    await expect(store.setEnabled('x'.repeat(257), false, true)).rejects.toThrow('valid Session id')
  })
})