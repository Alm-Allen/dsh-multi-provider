/**
 * The condensed-reasoning-seed row in the composer's model menu.
 *
 * The platform appends `conversation.input.model.options` below the model and
 * reasoning rows; this module is one entry in that session-scoped list. The
 * Agent Team toggle is the other one, and it is also the shape this row copies:
 * a label with an info mark on its right, the platform's own Tooltip behind that
 * mark, and the platform's Switch on the far right. The explanation lives in the
 * tooltip, not in a standing line under the title.
 *
 * This switch is Session-scoped: the slot supplies the Session id, and the Host
 * stores that one Session's override. A Session that never chose a value follows
 * the plugin default, which ships on.
 */
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { IconInfoOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { NS } from '../locales.ts'
import { useSeedSwitch, type SeedSwitchCopy } from './HubGlobalSettings.tsx'

/** Full props of the model-menu seed switch. */
export type SeedMenuSwitchProps = PropsRuntime<'conversation.input.model.options'>
  & PropsLocale<typeof NS>
  // `ui-session` owns the declaration-merged `SessionStandardProps` that adds
  // `sessionId` at runtime. This bundle does not import that client package, so
  // state the one field it needs instead of making the whole package a dependency.
  & { readonly sessionId?: string }

/**
 * Render the seed switch inside the model menu.
 * @param props - Slot runtime seat and localized copy.
 * @returns the switch row, or nothing when the slot has no Session id.
 */
export function SeedMenuSwitch({ t, sessionId, locked }: SeedMenuSwitchProps): React.JSX.Element | null {
  const copy: SeedSwitchCopy = {
    title: t('seedTitle'),
    description: t('seedDescription'),
    failed: t('seedFailed'),
    unavailable: t('seedUnavailable'),
  }
  const state = useSeedSwitch(sessionId, copy)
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
