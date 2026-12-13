// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Root } from 'react-dom/client'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string, children: React.ReactElement }) =>
    createElement('span', { 'data-tooltip': label }, children),
  IconInfoOutlineRegular: () => createElement('svg', { 'data-icon': 'info' }),
}))

const { SeedMenuSwitch } = await import('../src/client/hub/SeedMenuSwitch.tsx')
type SeedMenuSwitchProps = import('../src/client/hub/SeedMenuSwitch.tsx').SeedMenuSwitchProps
import { zh } from '../src/client/locales.ts'

const t = ((key: keyof typeof zh) => zh[key]) as never

interface FetchCall { readonly url: string, readonly init: RequestInit | undefined }

function propsOf(sessionId: string | undefined, locked = false): SeedMenuSwitchProps {
  return { sessionId, locked, t } as never
}

function json(value: unknown, status = 200): Response {
  return Response.json({ ok: status < 400, value }, { status })
}

describe('the per-Session reasoning seed switch', () => {
  let container: HTMLDivElement
  let fetchMock: ReturnType<typeof vi.fn>
  let calls: FetchCall[]
  const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    calls = []
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { sessionId: string, enabled: boolean }
        return json({ enabled: body.enabled, defaultEnabled: true })
      }
      return json({ enabled: true, defaultEnabled: true })
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    container.remove()
    vi.unstubAllGlobals()
    globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  })

  async function mount(sessionId: string | undefined = 's-1', locked = false) {
    const root: Root = createRoot(container)
    await act(async () => {
      root.render(createElement(SeedMenuSwitch, propsOf(sessionId, locked)))
    })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    return {
      switchOf: () => container.querySelector<HTMLButtonElement>('button[role="switch"]'),
      text: () => container.textContent ?? '',
      unmount: async () => { await act(async () => { root.unmount() }) },
    }
  }

  it('reads the current Session and starts on by default', async () => {
    const mounted = await mount()
    expect(calls[0]?.url).toBe('/api/dsh-multi-provider/reasoning-seed?sessionId=s-1')
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('true')
    expect(mounted.text()).toBe(zh.seedTitle)
    expect(container.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')).toBe(zh.seedDescription)
    expect(zh.seedDescription).toContain('只改当前会话')
    await mounted.unmount()
  })

  it('writes only this Session and takes the value back from the Host', async () => {
    const mounted = await mount('s-2')
    await act(async () => { mounted.switchOf()?.click() })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const post = calls[1]!
    expect(post.init?.method).toBe('POST')
    expect(JSON.parse(String(post.init?.body))).toEqual({ sessionId: 's-2', enabled: false })
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('false')
    expect(mounted.text()).not.toContain(zh.seedFailed)
    await mounted.unmount()
  })

  it('reports a write the Host did not absorb instead of showing it', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return json({ enabled: true, defaultEnabled: true })
    })
    const mounted = await mount()
    await act(async () => { mounted.switchOf()?.click() })
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('true')
    expect(mounted.text()).toContain(zh.seedFailed)
    await mounted.unmount()
  })

  it('disables the switch when the Session setting cannot be read', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return json(undefined, 500)
    })
    const mounted = await mount()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mounted.switchOf()?.disabled).toBe(true)
    expect(mounted.text()).toContain(zh.seedUnavailable)
    await mounted.unmount()
  })

  it('disables the switch while the menu refuses selection changes', async () => {
    const mounted = await mount('s-1', true)
    expect(mounted.switchOf()?.disabled).toBe(true)
    await mounted.unmount()
  })

  it('renders nothing without a Session id', () => {
    expect(renderToStaticMarkup(createElement(SeedMenuSwitch, propsOf(undefined)))).toBe('')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})