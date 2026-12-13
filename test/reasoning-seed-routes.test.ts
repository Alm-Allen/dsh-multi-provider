import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { Readable } from 'node:stream'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { ReasoningSeedSessionStore } from '../src/host/common/reasoning-seed-session-store.ts'
import { registerReasoningSeedRoutes } from '../src/host/reasoning-seed-routes.ts'

describe('reasoning seed routes', () => {
  let handler: (request: IncomingMessage, response: ServerResponse) => Promise<void>
  let filePath: string
  let store: ReasoningSeedSessionStore

  beforeEach(() => {
    filePath = path.join(tmpdir(), 'reasoning-seed-' + randomUUID() + '.json')
    store = new ReasoningSeedSessionStore(filePath)
    const ctx = {
      webServer: {
        register: (route: { handler: typeof handler }) => {
          handler = route.handler
          return () => undefined
        },
      },
    } as unknown as Context
    registerReasoningSeedRoutes(ctx, store, () => true)
  })

  afterEach(async () => { await fs.unlink(filePath).catch(() => undefined) })

  async function call(method: string, url: string, body?: unknown, origin = 'http://dsh.local') {
    const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as IncomingMessage
    request.method = method
    request.url = url
    request.headers = { host: 'dsh.local', origin }
    let status = 0
    let text = ''
    const response = {
      writeHead(code: number) { status = code },
      end(chunk: string) { text = chunk },
    } as unknown as ServerResponse
    await handler(request, response)
    return { status, json: text === '' ? null : JSON.parse(text) }
  }

  it('reads the default and stores one Session override', async () => {
    const before = await call('GET', '/api/dsh-multi-provider/reasoning-seed?sessionId=s-1')
    expect(before.status).toBe(200)
    expect(before.json.value).toEqual({ sessionId: 's-1', enabled: true, defaultEnabled: true })
    const off = await call('POST', '/api/dsh-multi-provider/reasoning-seed', { sessionId: 's-1', enabled: false })
    expect(off.status).toBe(200)
    expect(off.json.value.enabled).toBe(false)
    const after = await call('GET', '/api/dsh-multi-provider/reasoning-seed?sessionId=s-1')
    expect(after.json.value.enabled).toBe(false)
  })

  it('rejects a cross-origin write and an invalid Session id', async () => {
    const cross = await call('POST', '/api/dsh-multi-provider/reasoning-seed', { sessionId: 's-1', enabled: false }, 'https://evil.example')
    expect(cross.status).toBe(403)
    const invalid = await call('POST', '/api/dsh-multi-provider/reasoning-seed', { sessionId: '', enabled: false })
    expect(invalid.status).toBe(400)
    expect((await store.enabledAsync('s-1', true))).toBe(true)
  })
})