import { installPluginStyle } from '../common/plugin-style.ts'

export const STYLE_ID = 'dsh-workbuddy-settings-style'

/**
 * WorkBuddy-only additions to the shared settings design system.
 *
 * The base control styles ('.dsha-page', '.dsha-group', '.dsha-models', the
 * account card, the composer badge, …) come from the stylesheet the sibling
 * routes install, in the same order the client installs them, so this file
 * declares only what stays unique to this card: the
 * login-progress action row, the compact credential-transfer row and the whole-pool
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
.dsha-page .dsh-wb-account .dsha-setting-hint.dsh-wb-checkin-unavailable{color:var(--dsw-alias-state-warn-primary)}
.dsh-wb-account .dsha-badge[data-checkin=done]{background:var(--dsw-alias-state-success-tertiary,var(--dsw-alias-bg-module-platform));color:var(--dsw-alias-state-success-label,var(--dsw-alias-state-success-primary))}
.dsh-wb-account .dsha-badge[data-checkin=failed]{background:var(--dsw-alias-state-error-tertiary,var(--dsw-alias-bg-module-platform));color:var(--dsw-alias-state-error-label,var(--dsw-alias-state-error-primary))}
.dsha-page .dsh-wb-account{padding:10px 14px}
/* 账号卡余额：同 Qoder 的上下文占用环形读数，只画余额这一条。 */
.dsh-wb-account-balance{align-items:center;display:flex;flex-wrap:wrap;gap:3px 6px;font-size:12px;line-height:18px}
.dsh-wb-account-balance-meter{align-items:center;color:var(--dsw-alias-state-success-primary);display:inline-flex;flex:none;gap:4px;font-variant-numeric:tabular-nums}
.dsh-wb-account-balance[data-level=warning] .dsh-wb-account-balance-meter{color:var(--dsw-alias-state-warn-primary)}
.dsh-wb-account-balance[data-level=danger] .dsh-wb-account-balance-meter{color:var(--dsw-alias-state-error-primary)}
.dsh-wb-account-balance-ring{flex:none;height:18px;width:18px}
.dsh-wb-account-balance-ring-track{fill:none;stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary) 22%,transparent);stroke-width:2.5}
.dsh-wb-account-balance-ring-fill{fill:none;stroke:currentColor;stroke-linecap:round;stroke-width:2.5;transition:stroke-dasharray .2s ease}
.dsh-wb-account-balance-percent{font-weight:600;letter-spacing:-.01em}
.dsh-wb-account-balance-label{color:var(--dsw-alias-label-secondary)}
.dsh-wb-account-balance-value{color:var(--dsw-alias-label-primary);font-weight:600;font-variant-numeric:tabular-nums}
.dsh-wb-account-balance-unit{color:var(--dsw-alias-label-tertiary)}
.dsh-wb-account-options{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:11px}
.dsh-wb-account-options>summary{cursor:pointer}
.dsh-wb-account-options .dsha-account-protocol{margin-left:0}
.dsha-account-add-actions{display:flex;flex-wrap:wrap;gap:8px}
.dsh-wb-transfer .dsha-badge{white-space:nowrap}
/* The whole-pool state banner. It renders BEFORE the account list on purpose:
   a paused pool means nothing is routable, and a list of green account cards
   above that sentence reads as "available" whatever the banner says. */
.dsh-wb-pool{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:flex;flex-direction:column;gap:4px;margin:0 0 14px;padding:10px 12px}
.dsh-wb-pool-title{align-items:center;display:flex;font-size:12px;font-weight:600;gap:8px}
.dsh-wb-pool-body{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.dsh-wb-pool--paused{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l2))}
.dsh-wb-pool--paused .dsh-wb-pool-title{color:var(--dsw-alias-state-error-primary)}
/* One marker per account row, drawn inside the shared detail block: the row
   itself belongs to the shared card, and a second card-level badge would need
   the shared component taught a vocabulary it does not have. */
.dsh-wb-flag{color:var(--dsw-alias-state-error-primary)}
/* Account heading row: the rescan icon keeps its top-left seat while the two
   region-specific login actions stay right-aligned. */
.dsh-wb-icon-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;padding:0;width:32px}
.dsh-wb-icon-btn>svg{display:block}
.dsh-wb-icon-btn[aria-busy='true']>svg{animation:dsh-wb-spin 900ms linear infinite}
@keyframes dsh-wb-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.dsh-wb-icon-btn[aria-busy='true']>svg{animation:none}}
.dsh-wb-grouphead-hint{gap:4px;justify-content:flex-start}
.dsh-wb-grouphead-hint>.dsha-badge{margin-left:auto}
/* 登录凭证迁移：导出与导入各一张卡片；说明收进标题旁 info 图标，导入用单按钮直接选文件。 */
.dsh-wb-transfer-cards{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
.dsh-wb-transfer-card{background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-2));border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl);display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px 16px}
.dsh-wb-transfer-cardhead{align-items:center;display:flex;gap:6px;min-height:22px}
.dsh-wb-transfer-cardhead h4{font-size:13px;font-weight:500;line-height:22px;margin:0;color:var(--dsw-alias-label-primary)}
.dsh-wb-transfer-control{align-items:center;display:flex;flex-wrap:wrap;gap:8px;min-width:0}
.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select{background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);box-sizing:border-box;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;height:32px;line-height:22px;max-width:100%;min-width:0;padding:0 8px;flex:1 1 140px}
.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select::placeholder{color:var(--dsw-alias-label-tertiary);opacity:1}
.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select:disabled{opacity:.6;cursor:default}
.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-btn{flex:none;min-width:0}
.dsh-wb-transfer-fileinput{display:none}
.dsh-wb-transfer-reviewhead{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.dsh-wb-transfer-reviewlist{display:grid}
.dsh-wb-transfer-reviewrow{align-items:center;border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;font-size:12px;gap:12px;justify-content:space-between;padding:7px 0}
.dsh-wb-transfer-reviewrow:first-child{border-top:0}
.dsh-wb-modal-root{align-items:center;display:flex;inset:0;justify-content:center;box-sizing:border-box;padding:max(24px,var(--dsh-frame-overlay-top,24px)) 24px;position:fixed;z-index:1000}
.dsh-wb-modal-mask{backdrop-filter:var(--dsw-mask-blur);background:var(--dsw-alias-bg-mask-1);inset:var(--dsh-frame-chrome-top,0px) 0 0;position:absolute}
.dsh-wb-modal{color:var(--dsw-alias-label-primary);font-size:13px;background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-panel);box-shadow:var(--dsw-elevation-prominent);display:flex;flex-direction:column;max-height:100%;max-width:480px;min-width:0;overflow:hidden;position:relative;width:100%;z-index:1}
.dsh-wb-modal:focus{outline:none}
.dsh-wb-modal-head{align-items:center;display:flex;flex-wrap:wrap;gap:6px;padding:22px 24px 12px}
.dsh-wb-modal-head h2{color:var(--dsw-alias-label-primary);font-size:16px;font-weight:500;line-height:24px;margin:0}
.dsh-wb-modal-head>:is(h2,.dsha-setting-hint)+button{margin-left:auto}
.dsh-wb-modal-close{align-items:center;background:transparent;border:0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary);cursor:pointer;display:inline-flex;flex:none;height:28px;justify-content:center;padding:0;width:28px}
.dsh-wb-modal-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsh-wb-modal-close:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-wb-modal-body{display:flex;flex-direction:column;gap:12px;min-height:0;overflow:auto;padding:0 24px 24px}
.dsh-wb-modal-actions{border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:8px;justify-content:flex-end;padding-top:12px}
.dsh-wb-modal .dsh-wb-transfer-reviewrow>span:first-child{min-width:0;overflow-wrap:anywhere}
.dsh-wb-transfer-confirm{align-items:flex-start;color:var(--dsw-alias-label-secondary);display:flex;font-size:12px;gap:8px;line-height:1.45}
.dsh-wb-transfer-confirm input{flex:none;margin:2px 0 0}
/* Optional switches stay folded so the card keeps one heading and one hint line. */
.dsh-wb-details{margin:8px 0 12px}
.dsh-wb-details>summary{cursor:pointer;font-size:12px;font-weight:600;padding:4px 0}
.dsh-wb-task-account{background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-2));border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl);display:grid;gap:6px;min-width:0;overflow-wrap:anywhere;padding:12px 14px}
.dsh-wb-task-account-head{align-items:baseline;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between}
.dsh-wb-task-row{border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;font-size:13px;gap:12px;justify-content:space-between;padding-top:6px}
.dsh-wb-task-row>div{min-width:0;overflow-wrap:anywhere}
.dsh-wb-rule{align-items:flex-start;border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:12px;justify-content:space-between;margin-top:8px;padding-top:10px}
.dsh-wb-rule>div:first-child{min-width:0;overflow-wrap:anywhere}
.dsh-wb-rule>.dsha-actions{flex-shrink:0;flex-wrap:wrap}
.dsh-wb-rule-editor{border-top:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:10px;margin-top:10px;padding-top:10px}
.dsh-wb-rule-editor .dsha-pref-row{align-items:center;display:flex;gap:12px;justify-content:space-between}
.dsh-wb-rule-editor input:not([type=checkbox]){background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;max-width:280px;padding:7px 9px}

/* 状态栏积分余额与 MOSSBRIDGE 的居中统计栏同形：数字外只有图标，不显示货币符号 */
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
