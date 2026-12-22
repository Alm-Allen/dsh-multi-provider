import { installPluginStyle } from './plugin-style.ts'

export const POOL_STYLE_ID = 'dsh-provider-pool-style'

export function installPoolStyles(): void {
  installPluginStyle('pool', `
.dsha-badge.danger,.dsha-account-card .dsha-btn.danger{color:var(--dsw-alias-state-error-primary)}
/* Quota inside one account row. It follows the account, so it sits with the
   account's identity, badges and timestamps rather than in a page-level block
   that could only ever describe whichever account was active when it was read. */
.dsha-account-quota{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsha-account-quota-head{align-items:baseline;color:var(--dsw-alias-label-secondary);display:flex;font-size:12px;gap:8px;line-height:18px}
.dsha-account-quota-head em{color:var(--dsw-alias-label-tertiary);font-style:normal;font-weight:400}
.dsha-account-quota-empty{color:var(--dsw-alias-label-tertiary);font-size:12px}
.dsha-account-quota-row{align-items:center;display:flex;font-size:12px;gap:8px}
.dsha-account-quota-name{color:var(--dsw-alias-label-secondary);flex:none;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* The track is drawn even when nothing is used: an empty bar nobody can see
   leaves the row reading as a stray label next to a number. */
.dsha-account-quota-track{background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 16%,transparent);border-radius:999px;box-shadow:inset 0 0 0 0.5px var(--dsw-alias-border-l2);flex:1;height:6px;min-width:56px;overflow:hidden}
.dsha-account-quota-fill{background:var(--dsw-alias-button-info-fill);border-radius:999px;display:block;height:100%;min-width:2px;transition:width .2s ease}
.dsha-account-quota-row[data-level=warning] .dsha-account-quota-fill{background:var(--dsw-alias-state-warn-primary)}
.dsha-account-quota-row[data-level=danger] .dsha-account-quota-fill{background:var(--dsw-alias-state-error-primary)}
.dsha-account-quota-value{color:var(--dsw-alias-label-primary);flex:none;font-variant-numeric:tabular-nums;min-width:40px;text-align:right}
.dsha-account-quota-meta{color:var(--dsw-alias-label-tertiary);flex:none;font-size:11px;font-variant-numeric:tabular-nums}
.dsha-accounts-list{display:flex;flex-direction:column;gap:10px;min-width:0}
.dsha-account-card{background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-2));border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl);display:flex;flex-direction:column;gap:6px;min-width:0;padding:12px 16px;font-size:13px;line-height:20px;overflow-wrap:anywhere}
.dsha-account-card.active{border-color:var(--dsw-alias-border-l4)}
.dsha-account-header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;justify-content:space-between}
.dsha-account-identity{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-width:0}
.dsha-account-title{font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary);min-width:0}
.dsha-badges{display:flex;align-items:center;flex-wrap:wrap;gap:4px}
.dsha-badge.primary{color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l4)}
.dsha-badge.active{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}
.dsha-badge.cooldown{background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-label)}
.dsha-account-details{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;line-height:18px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsha-account-protocol{order:1;margin-left:auto;display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%}
.dsha-account-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-left:auto}
.dsha-badges:empty,.dsha-account-details:empty,.dsha-account-actions:empty{display:none}
@container (max-width:480px){.dsha-account-header{align-items:flex-start;flex-direction:column}.dsha-account-actions{margin:0}.dsha-account-quota-row{flex-wrap:wrap;gap:3px 8px}.dsha-account-quota-meta{flex-shrink:1}}
`, POOL_STYLE_ID)
}
