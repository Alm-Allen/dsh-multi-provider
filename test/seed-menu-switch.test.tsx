// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Root } from 'react-dom/client'

/**
 * The platform primitives, stood in for.
 *
 * In production the shell seeds this module into the frozen module table and
 * every plugin resolves the same copy through the loader's `require` (see
 * `PLATFORM_MODULES` in `@deepseek-ai/dsh-client-web`). Under Vitest there is no
 * shell, and the published package carries runtime-only dependencies
 * (`clsx`, `shiki`) this bundle never uses — so the test supplies the two
 * exports the row touches and asserts on THIS plugin's markup, not on the
 * platform's tooltip behaviour.
 */
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tooltip: ({ label, children }: { label: string, children: React.ReactElement }) =>
    createElement('span', { 'data-tooltip': label }, children),
  IconInfoOutlineRegular: () => createElement('svg', { 'data-icon': 'info' }),
}))

const { SeedMenuSwitch } = await import('../src/client/hub/SeedMenuSwitch.tsx')
type SeedMenuSwitchProps = import('../src/client/hub/SeedMenuSwitch.tsx').SeedMenuSwitchProps
import {
  REASONING_SEED_FIELD,
  SETTINGS_ENTRY_ID,
  type ConfigFormLike,
  type ConfigFormsLike,
  type SeedSettingsSection,
} from '../src/client/hub/HubGlobalSettings.tsx'
import { zh } from '../src/client/locales.ts'

const t = ((key: keyof typeof zh) => zh[key]) as never

/** A shared form that answers with whatever the test set, counting reads and writes. */
function fakeForm(initial: Partial<SeedSettingsSection> = {}, options: {
  writable?: boolean
  status?: 'loading' | 'ready' | 'unavailable'
  /** Write result the host reports; `false` is a refused write. */
  accepts?: boolean
} = {}): ConfigFormLike<SeedSettingsSection> & { readonly writes: Array<[string, unknown]> } {
  let value: SeedSettingsSection = { ...initial }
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

function serviceOf(form: ConfigFormLike<SeedSettingsSection>): ConfigFormsLike & { readonly asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    get<T>(entryId: string): ConfigFormLike<T> {
      asked.push(entryId)
      return form as unknown as ConfigFormLike<T>
    },
  }
}

/** Minimal runtime seat; the slot's own standard props are not read by this row. */
function propsOf(configForms: ConfigFormsLike | undefined, locked = false): SeedMenuSwitchProps {
  return { configForms: () => configForms, locked, t, sessionId: 's-1' } as never
}

describe('the reasoning seed switch in the model menu', () => {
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

  async function mount(form: ConfigFormLike<SeedSettingsSection>, service = serviceOf(form), locked = false) {
    const root: Root = createRoot(container)
    await act(async () => {
      root.render(createElement(SeedMenuSwitch, propsOf(service, locked)))
    })
    return {
      service,
      switchOf: () => container.querySelector<HTMLButtonElement>('button[role="switch"]'),
      text: () => container.textContent ?? '',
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
    // One line, like the model and effort rows above it: the explanation is in
    // the info mark's tooltip, not in standing copy under the title.
    expect(mounted.text()).toBe(zh.seedTitle)
    expect(container.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')).toBe(zh.seedDescription)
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

  it('disables the switch on a host that cannot read the plugin configuration', async () => {
    const form = fakeForm({}, { status: 'unavailable' })
    const mounted = await mount(form)
    expect(mounted.switchOf()?.disabled).toBe(true)
    // The reason only appears when there is one.
    expect(mounted.text()).toContain(zh.seedUnavailable)
    await mounted.unmount()
  })

  it('disables the switch on a read-only document', async () => {
    const form = fakeForm({}, { writable: false })
    const mounted = await mount(form)
    expect(mounted.switchOf()?.disabled).toBe(true)
    await mounted.unmount()
  })

  it('disables the switch while the menu refuses selection changes', async () => {
    // `locked` is the menu owner's own signal: the composer is mid-commit, or
    // the Session is not addressable. The row stays visible and inert rather
    // than disappearing under the pointer.
    const form = fakeForm()
    const mounted = await mount(form, undefined, true)
    expect(mounted.switchOf()?.disabled).toBe(true)
    await mounted.unmount()
  })

  it('renders nothing at all when the host has no settings service', () => {
    // A control that cannot write is worse than no control: a host without
    // `configForms` gets no row rather than a dead one.
    expect(renderToStaticMarkup(createElement(SeedMenuSwitch, propsOf(undefined)))).toBe('')
  })
})
