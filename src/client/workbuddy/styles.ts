import { installPluginStyle } from '../common/plugin-style.ts'

export const STYLE_ID = 'dsh-workbuddy-settings-style'

/**
 * WorkBuddy-only additions to the shared settings design system.
 *
 * The base control styles ('.dsha-page', '.dsha-group', '.dsha-models', the
 * account card, the composer badge, …) come from the stylesheet the sibling
 * routes install, in the same order the client installs them, so this file
 * declares only what stays unique to this card: the mono credential domain, the
 * login-progress action row, the guardrail/at-rest controls and the whole-pool
 * state banner.
 *
 * Two rules hold for everything here, and both are cheap to break by accident:
 *
 *   - every selector this line introduces is 'dsh-wb-'-prefixed, so it cannot
 *     collide with a sibling line's class of the same name;
 *   - nothing here redefines a shared primitive. A '.dsha-' selector may only
 *     appear as the shared class this card actually renders, never as a new
 *     definition — the shared sheet is the one place a primitive is described.
 */
export function installWorkBuddyStyles(): void {
  installPluginStyle('workbuddy', `
.dsh-wb-mono{font-family:var(--ds-font-family-code);font-size:11px}
.dsha-account-add-actions{display:flex;flex-wrap:wrap;gap:8px}
/* The whole-pool state banner. It renders BEFORE the account list on purpose:
   a paused pool means nothing is routable, and a list of green account cards
   above that sentence reads as "available" whatever the banner says. */
.dsh-wb-pool{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:flex;flex-direction:column;gap:4px;margin:0 0 14px;padding:10px 12px}
.dsh-wb-pool-title{align-items:center;display:flex;font-size:12px;font-weight:600;gap:8px}
.dsh-wb-pool-body{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.dsh-wb-pool-meta{color:var(--dsw-alias-label-tertiary);font-size:11px}
.dsh-wb-pool--paused{border-color:color-mix(in srgb,var(--dsw-alias-label-danger,#d94b4b) 45%,var(--dsw-alias-border-l2))}
.dsh-wb-pool--paused .dsh-wb-pool-title{color:var(--dsw-alias-label-danger,#d94b4b)}
/* One marker per account row, drawn inside the shared detail block: the row
   itself belongs to the shared card, and a second card-level badge would need
   the shared component taught a vocabulary it does not have. */
.dsh-wb-flag{color:var(--dsw-alias-label-danger,#d94b4b)}
.dsh-wb-flag--park{color:var(--dsw-alias-label-warning,#d9913b)}
.dsh-wb-parks{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.dsh-wb-park{border:0.5px solid color-mix(in srgb,var(--dsw-alias-label-warning,#d9913b) 45%,transparent);border-radius:999px;color:var(--dsw-alias-label-warning,#d9913b);font-size:11px;padding:1px 7px}
.dsh-wb-credit-expiry{display:block;margin-top:-6px}
/* Guardrails: one field per line, label left and control right — the same
   rhythm the context-window rows use, without a divider per row. Deliberately
   NOT .dsha-pref-row (a 58px full-width row with a border under it). */
.dsh-wb-fields{display:grid;gap:10px;margin:10px 0 14px}
.dsh-wb-field{align-items:center;display:flex;font-size:12px;gap:12px;justify-content:space-between}
.dsh-wb-control{align-items:center;display:flex;gap:8px}
.dsh-wb-control input{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font:inherit;font-family:var(--ds-font-family-code);font-size:12px;padding:7px 9px;width:120px;text-align:right;box-sizing:border-box}
.dsh-wb-control input:disabled{opacity:.5}
.dsh-wb-control small{color:var(--dsw-alias-label-tertiary);font-size:11px;width:52px;text-align:left}
/* One control row: a flexible input with its actions beside it, never wrapped
   into two ragged lines. */
.dsh-wb-inputrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0 14px}
.dsh-wb-inputrow>input{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:7px 9px;flex:1 1 260px;min-width:220px;max-width:420px;box-sizing:border-box}
.dsh-wb-inputrow>input:disabled{opacity:.5}
/* 登录凭证迁移：沿用分组标题、细线分隔和原生输入框，动作按导出一段、导入一段排列 */
.dsh-wb-transfer-intro{max-width:680px}
.dsh-wb-transfer-step{border-top:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:10px;padding:14px 0 16px}
.dsh-wb-transfer-stephead{align-items:baseline;display:flex;flex-wrap:wrap;gap:2px 10px}
.dsh-wb-transfer-stephead strong{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:1.35}
.dsh-wb-transfer-stephead .dsha-muted{font-size:12px}
.dsh-wb-transfer-control{align-items:center;display:flex;flex-wrap:wrap;gap:8px}
.dsh-wb-transfer-control>.dsha-select{box-sizing:border-box;flex:1 1 280px;height:32px;max-width:380px;min-width:220px}
.dsh-wb-transfer-control>.dsha-btn,.dsh-wb-transfer-file>.dsha-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;min-width:80px}
.dsh-wb-transfer-file{align-items:center;display:flex;flex-wrap:wrap;gap:10px}
.dsh-wb-transfer-fileinput{display:none}
.dsh-wb-transfer-filename{color:var(--dsw-alias-label-secondary);font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-wb-transfer-review{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:grid;gap:8px;padding:10px 12px}
.dsh-wb-transfer-reviewhead{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.dsh-wb-transfer-reviewlist{display:grid}
.dsh-wb-transfer-reviewrow{align-items:center;border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;font-size:12px;gap:12px;justify-content:space-between;padding:7px 0}
.dsh-wb-transfer-reviewrow:first-child{border-top:0}
.dsh-wb-transfer-confirm{align-items:flex-start;color:var(--dsw-alias-label-secondary);display:flex;font-size:12px;gap:8px;line-height:1.45}
.dsh-wb-transfer-confirm input{flex:none;margin:2px 0 0}
.dsh-wb-transfer-review .dsha-actions{padding-top:4px}
@media(max-width:640px){.dsh-wb-transfer-control>.dsha-select{max-width:none;width:100%}.dsh-wb-transfer-control>.dsha-btn,.dsh-wb-transfer-file>.dsha-btn{width:100%}}
/* Optional switches stay folded so the card keeps one heading and one hint line. */
.dsh-wb-details{margin:8px 0 12px}
.dsh-wb-details>summary{cursor:pointer;font-size:12px;font-weight:600;padding:4px 0}
.dsh-wb-task-account{border-top:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:6px;margin-top:8px;padding-top:10px}
.dsh-wb-task-account-head{align-items:baseline;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between}
.dsh-wb-task-row{display:flex;font-size:12px;gap:12px;justify-content:space-between;padding:5px 0}
.dsh-wb-task-row>div{min-width:0;overflow-wrap:anywhere}
.dsh-wb-rule{align-items:flex-start;border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:12px;justify-content:space-between;margin-top:8px;padding-top:10px}
.dsh-wb-rule>div:first-child{min-width:0;overflow-wrap:anywhere}
.dsh-wb-rule>.dsha-actions{flex-shrink:0;flex-wrap:wrap}
.dsh-wb-rule-editor{border-top:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:10px;margin-top:10px;padding-top:10px}
.dsh-wb-rule-editor .dsha-pref-row{align-items:center;display:flex;gap:12px;justify-content:space-between}
.dsh-wb-rule-editor input:not([type=checkbox]){background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;max-width:280px;padding:7px 9px}

/* 状态栏积分余额与 MOSBRIDGE 的居中统计栏同形：数字外只有图标，不显示货币符号 */
.dsh-wb-quota{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer}
.dsh-wb-quota svg{height:14px;width:14px;flex:none}
.dsh-wb-quota-spacer{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;visibility:hidden;pointer-events:none}
.dsh-wb-quota-spacer svg{height:14px;width:14px;flex:none}
@media(hover:hover){
.dsh-wb-quota:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
}
.dsh-wb-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-wb-quota[data-loading=true]{cursor:progress}
/* 余额紧挨在上下文占用之后、仍在同一条居中的统计栏里；前置换位占位抵消新增宽度，其他统计的像素位置不变。 */
[data-composer-dock] .dsh-wb-quota{order:1}
[data-composer-dock] .dsh-wb-quota-spacer{order:-1}
.dsh-wb-quota-value{flex:none;letter-spacing:-.01em}
.dsh-wb-quota-reel{font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-wb-quota-digit{display:inline-block;position:relative}
.dsh-wb-quota-digit>span{display:block;animation:dsh-wb-quota-in 500ms cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dsh-wb-quota-digit>[data-previous]{position:absolute;inset:0;animation-name:dsh-wb-quota-out;animation-fill-mode:both}
/* 旧数字只参与绘制，复制余额时只取当前值 */
.dsh-wb-quota-digit>[data-previous]::before{content:attr(data-previous)}
@keyframes dsh-wb-quota-in{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
@keyframes dsh-wb-quota-out{from{transform:none;opacity:1}to{transform:translateY(-6px);opacity:0}}
/* 状态栏数字轮按 ChatUX 的槽位法排：读数、数字槽和静态符号共用同一个行高，不靠垂直对齐属性去凑。 */
.dsh-wb-quota-value .dsh-wb-quota-reel{--dsh-wb-quota-reel-cell:calc(20px + var(--dsh-content-font-delta-secondary,0px));--dsh-wb-quota-reel-rise:6px;--dsh-wb-quota-reel-turn:500ms;display:inline-flex;align-items:center;height:var(--dsh-wb-quota-reel-cell);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:var(--dsh-wb-quota-reel-cell);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-wb-quota-value .dsh-wb-quota-digit{display:block;position:relative;flex:none;height:var(--dsh-wb-quota-reel-cell)}
.dsh-wb-quota-value .dsh-wb-quota-digit-cell{display:block;height:100%;line-height:var(--dsh-wb-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dsh-wb-quota-in var(--dsh-wb-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dsh-wb-quota-value .dsh-wb-quota-digit-was{display:block;position:absolute;inset:0;line-height:var(--dsh-wb-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dsh-wb-quota-out var(--dsh-wb-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) both;animation-delay:inherit}
.dsh-wb-quota-value .dsh-wb-quota-reel-static{display:block;flex:none;height:var(--dsh-wb-quota-reel-cell);line-height:var(--dsh-wb-quota-reel-cell)}
.dsh-wb-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
@media(prefers-reduced-motion:reduce){
.dsh-wb-quota{transition:none}
.dsh-wb-quota-digit>span{animation:none}
.dsh-wb-quota-digit>[data-previous]{display:none}
.dsh-wb-quota-value .dsh-wb-quota-digit-cell{animation:none}
.dsh-wb-quota-value .dsh-wb-quota-digit-was{display:none}
}
`, STYLE_ID)
}
