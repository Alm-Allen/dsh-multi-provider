/**
 * Local structural stand-ins for the harness settings seam.
 *
 * Harness 0.1.7 replaced the register-based settings API with `SettingsForms`
 * (plugin `Config` fields plus the profile patch), so `@deepseek-ai/dsh-settings`
 * no longer exports `SettingsProvider`, `SettingsScope`, `SettingsRegisterOptions`
 * or `settingsNamespace`, and `ctx.settings.register` is gone. This plugin still
 * supports 0.1.2-alpha.5 … 0.1.6-alpha.2, where the register seam is the only
 * storage, so the small shape it actually uses is declared here instead of being
 * imported from the harness, and the seam is probed at runtime.
 *
 * Nothing else in `src/host/**` may import those removed names.
 * @module dsh-multi-provider/settings-compat
 */

import * as SettingsModule from '@deepseek-ai/dsh-settings'

/** Change listener a settings scope calls with the next and previous value. */
export type SettingsWatch<T> = (next: T, prev: T) => void | Promise<void>

/** One registered settings namespace, as this plugin reads and writes it. */
export interface SettingsScope<T> {
  /** Current value of the namespace; the scope owns the defaults. */
  get(): T
  /**
   * Merge a partial patch into the namespace and persist it.
   *
   * Typed `object` because that is what the 0.1.5/0.1.6 harness accepted and
   * what this plugin hands over: a deep partial of the namespace value.
   */
  update(patch: object): Promise<unknown>
  /** Observe later changes; the returned function unsubscribes. */
  watch(callback: SettingsWatch<T>): () => void
}

/** The `settings` service on a harness generation that still registers namespaces. */
export interface SettingsService {
  /** Register (or look up) one namespace scope. */
  register(namespace: unknown, schema: unknown): SettingsScope<unknown>
}

/**
 * Whether a live settings service still exposes the register-based seam.
 *
 * `false` for harness 0.1.7's `SettingsForms`, for a reduced test context, and
 * for a composition that injects no settings service at all.
 * @param settings - Candidate service from `ctx.settings` or a caller.
 * @returns Whether {@link SettingsService.register} may be called.
 */
export function hasRegister(settings: unknown): settings is SettingsService {
  if (typeof settings !== 'object' || settings === null) return false
  return typeof (settings as { register?: unknown }).register === 'function'
}

/**
 * Resolve the handle one namespace is registered under.
 *
 * Harness builds up to 0.1.6 brand a namespace string through an exported
 * `settingsNamespace` factory; a build that dropped that export — and every
 * register-capable test double — takes the plain string.
 * @param namespace - Plain namespace id, e.g. `dsh-chatgpt-subscription`.
 * @returns The namespace handle the settings service expects.
 */
export function resolveSettingsNamespace(namespace: string): unknown {
  const factory = (SettingsModule as unknown as { settingsNamespace?: (namespace: string) => unknown })
    .settingsNamespace
  return typeof factory === 'function' ? factory(namespace) : namespace
}

/** 注册式命名空间与 JSON 回退文件之间的绑定参数。 */
export interface RegisteredPreferenceStoreConfig<TState, TPatch> {
  readonly settings: unknown
  readonly namespace: string
  readonly schema: unknown
  /** 宿主没有 register 接缝时落到这个同目录 JSON 存储。 */
  readonly fallbackStore: {
    read(): Promise<TState>
    updateSettings(patch: TPatch): Promise<TState>
  }
  readonly initialFallback: () => TState
  readonly readStatus: (raw: unknown) => TState
  readonly parseCurrent?: (raw: unknown) => TState
  readonly merge: (current: TState, patch: TPatch) => TState
  readonly toScopeUpdate?: (normalized: TState) => object
  readonly onReady?: (scope: SettingsScope<unknown>) => Promise<void>
}

export interface RegisteredPreferenceStore<TState, TPatch> {
  ready(): Promise<void>
  status(): TState
  update(patch: TPatch): Promise<TState>
}

/**
 * 把偏好绑定到 settings.register；宿主没有该接缝时绑定到同目录 JSON 文件。
 *
 * 为什么两条路都保留写：注册式命名空间是主存储，JSON 文件是用户切换回旧代
 * 宿主时仍能读到的那份。只写其中一边，版本回退就会表现为"设置丢了"。
 */
export function createRegisteredPreferenceStore<TState extends object, TPatch>(
  config: RegisteredPreferenceStoreConfig<TState, TPatch>,
): RegisteredPreferenceStore<TState, TPatch> {
  if (!hasRegister(config.settings)) {
    let snapshot = config.initialFallback()
    const warmed = config.fallbackStore.read().then((stored) => { snapshot = stored }).catch(() => undefined)
    return {
      ready: () => warmed,
      status: () => snapshot,
      update: async (patch) => {
        snapshot = await config.fallbackStore.updateSettings(patch)
        return snapshot
      },
    }
  }
  const scope = config.settings.register(resolveSettingsNamespace(config.namespace), config.schema)
  const parseCurrent = config.parseCurrent ?? config.readStatus
  return {
    ready: config.onReady ? () => config.onReady!(scope).catch(() => undefined) : async () => undefined,
    status: () => config.readStatus(scope.get()),
    update: async (patch) => {
      const normalized = config.merge(parseCurrent(scope.get()), patch)
      await scope.update(config.toScopeUpdate ? config.toScopeUpdate(normalized) : normalized)
      void config.fallbackStore.updateSettings(patch).catch(() => undefined)
      return normalized
    },
  }
}
