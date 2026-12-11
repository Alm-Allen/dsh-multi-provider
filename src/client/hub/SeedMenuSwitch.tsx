/**
 * The condensed-reasoning-seed row in the composer's model menu.
 *
 * The platform appends `conversation.input.model.options` below the model and
 * reasoning rows; this module is one entry in that session-scoped list. The
 * Agent Team toggle is the other one, and it is also the shape this row copies:
 * a label with an info mark on its right, the platform's own Tooltip behind that
 * mark, and the platform's Switch on the far right. Where it differs is that the
 * explanation is not a standing line under the title — it lives in the tooltip,
 * opened on hover or click, exactly like the neighbour's.
 *
 * Unlike its neighbour, this switch is NOT a Session selection: it writes one
 * plugin-wide Config field, which is the first thing the tooltip says. The row
 * grows a second line only when there is something wrong to report (a refused
 * write, a host with no settings service), because that is state, not copy.
 */
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { IconInfoOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { NS } from '../locales.ts'
import { useSeedSwitch, type ConfigFormsGetter, type SeedSwitchCopy } from './HubGlobalSettings.tsx'

/** Props the registration supplies beyond the slot's own runtime seat. */
export interface SeedMenuSwitchInjected {
  /**
   * Read the settings service.
   *
   * Deliberately a thunk rather than the service itself: the registration reads
   * it through `ctx.reflect.get`, which answers `undefined` instead of throwing
   * when a host composed no settings service, and reading `ctx.configForms`
   * without `inject` throws from inside render.
   */
  readonly configForms: ConfigFormsGetter
}

/** Full props of the model-menu seed switch. */
export type SeedMenuSwitchProps = PropsRuntime<'conversation.input.model.options'>
  & PropsLocale<typeof NS>
  & SeedMenuSwitchInjected

/**
 * Render the seed switch inside the model menu.
 * @param props - Slot runtime seat, menu state, localized copy, and the settings reader.
 * @returns the switch row, or nothing on a host without a settings service.
 */
export function SeedMenuSwitch({ t, locked, configForms }: SeedMenuSwitchProps): React.JSX.Element | null {
  const copy: SeedSwitchCopy = {
    title: t('seedTitle'),
    description: t('seedDescription'),
    failed: t('seedFailed'),
    unavailable: t('seedUnavailable'),
  }
  const state = useSeedSwitch(configForms, copy)
  if (state === undefined) return null
  return <div className="dsh-seed-row" data-unavailable={state.unavailable}>
    <span className="dsh-seed-label">
      <span>{copy.title}</span>
      <Tooltip label={copy.description} side="top" delayMs={300} maxWidth={300} portal openOnClick>
        <button type="button" className="dsh-seed-info" aria-label={copy.description}>
          <IconInfoOutlineRegular size={11} aria-hidden="true" />
        </button>
      </Tooltip>
      {state.message !== undefined && <span className="dsh-seed-status" role="status">{state.message}</span>}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={state.enabled}
      aria-label={copy.title}
      className="dsh-hub-switch"
      disabled={state.disabled || locked}
      onClick={state.toggle}
    />
  </div>
}
