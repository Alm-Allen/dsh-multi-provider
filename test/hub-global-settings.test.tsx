// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Root } from 'react-dom/client'
import {
  HubGlobalSettings,
  REASONING_SEED_FIELD,
  SETTINGS_ENTRY_ID,
  type ConfigFormLike,
  type ConfigFormsLike,
  type HubSettingsSection,
} from '../src/client/hub/HubGlobalSettings.tsx'
import { zh } from '../src/client/locales.ts'

const t = ((key: keyof typeof zh) => zh[key]) as never

/** A shared form that answers with whatever the test set, counting reads and writes. */
function fakeForm(initial: Partial<HubSettingsSection> = {}, options: {
  writable?: boolean
  status?: 'loading' | 'ready' | 'unavailable'
  /** Write result the host reports; `false` is a refused write. */
  accepts?: boolean
} = {}): ConfigFormLike<HubSettingsSection> & { readonly writes: Array<[string, unknown]> } {
  let value: HubSettingsSection = { ...initial }
  const listeners = new Set<() => void>()
  const writes: Array<[string, unknown]> = []
  let status = options.status ?? 'ready'
  return {
    writes,
    getSnapshot: () => ({ status, value, writable: options.writable ?? true }),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async set(field: string, next: unknown): Promise<boolean> {
      writes.push([field, next])
      if (options.accepts === false) return false
      value = { ...value, [field]: next }
      status = 'ready'
      for (const listener of [...listeners]) listener()
      return true
    },
  }
}

function serviceOf(form: ConfigFormLike<HubSettingsSection>): ConfigFormsLike & { readonly asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    get<T>(entryId: string): ConfigFormLike<T> {
      asked.push(entryId)
      return form as unknown as ConfigFormLike<T>
    },
  }
}

describe('the hub-wide reasoning seed switch', () => {
  let container: HTMLDivElement
  const originalActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
    globalThis.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  })

  async function mount(form: ConfigFormLike<HubSettingsSection>, service = serviceOf(form)) {
    const root: Root = createRoot(container)
    await act(async () => {
      root.render(createElement(HubGlobalSettings, { configForms: service, t }))
    })
    return {
      service,
      switchOf: () => container.querySelector<HTMLButtonElement>('button.dsh-hub-switch'),
      text: () => container.textContent ?? '',
      rerender: async () => { await act(async () => { root.render(createElement(HubGlobalSettings, { configForms: service, t })) }) },
      unmount: async () => { await act(async () => { root.unmount() }) },
    }
  }

  it('reads this plugin\'s own entry and starts off, because the Host default is off', async () => {
    const form = fakeForm()
    const mounted = await mount(form)
    // The form is keyed by the loader row id, not the package name: the settings
    // service namespaces by entry id, and the row id is what the patch declares.
    expect(mounted.service.asked).toEqual([SETTINGS_ENTRY_ID])
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('false')
    expect(mounted.text()).toContain(zh.seedTitle)
    await mounted.unmount()
  })

  it('writes the switch through the shared form and takes the value back from the host', async () => {
    const form = fakeForm()
    const mounted = await mount(form)
    await act(async () => { mounted.switchOf()?.click() })
    expect(form.writes).toEqual([[REASONING_SEED_FIELD, true]])
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('true')
    expect(mounted.text()).not.toContain(zh.seedFailed)
    await mounted.unmount()
  })

  it('reports a refused write instead of showing a switch the host never stored', async () => {
    const form = fakeForm({}, { accepts: false })
    const mounted = await mount(form)
    await act(async () => { mounted.switchOf()?.click() })
    expect(form.writes).toEqual([[REASONING_SEED_FIELD, true]])
    expect(mounted.switchOf()?.getAttribute('aria-checked')).toBe('false')
    expect(mounted.text()).toContain(zh.seedFailed)
    await mounted.unmount()
  })

  it('disables the switch on a page that cannot read the plugin configuration', async () => {
    const form = fakeForm({}, { status: 'unavailable' })
    const mounted = await mount(form)
    expect(mounted.switchOf()?.disabled).toBe(true)
    expect(mounted.text()).toContain(zh.seedUnavailable)
    await mounted.unmount()
  })

  it('disables the switch on a read-only document', async () => {
    const form = fakeForm({}, { writable: false })
    const mounted = await mount(form)
    expect(mounted.switchOf()?.disabled).toBe(true)
    await mounted.unmount()
  })

  it('renders nothing at all when the host has no settings service', () => {
    // A control that cannot write is worse than no control: a host without
    // `configForms` gets no switch rather than a dead one.
    expect(renderToStaticMarkup(createElement(HubGlobalSettings, { configForms: undefined, t }))).toBe('')
  })
})
