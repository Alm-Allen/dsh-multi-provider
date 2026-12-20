import { installPluginStyle } from '../common/plugin-style.ts'
export const STYLE_ID = 'dsh-relayone-settings-style'
export function installRelayOneStyles(): void {
  installPluginStyle('relayone', `
.dshro-page{display:flex;flex-direction:column;gap:12px}
.dshro-key-row{align-items:stretch;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) auto auto;margin-top:10px;width:100%}
.dshro-key-row input{box-sizing:border-box;display:block;height:32px;max-width:none;min-width:0;width:100%}
.dshro-key-row .dsha-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;min-width:80px;white-space:nowrap}
.dshro-details{border-top:0.5px solid var(--dsw-alias-border-l2);margin-top:8px;padding:10px 0 2px;color:var(--dsw-alias-label-secondary,#888);font-size:12px}
.dshro-details>summary{cursor:pointer;list-style:none}
.dshro-details p{margin:9px 0 0;line-height:1.55}
.dshro-details a{margin-right:12px}
.dshro-media-row .dsha-select{min-width:180px;max-width:320px}
.dshro-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:6px}
.dshro-quota{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer}
.dshro-quota svg{height:14px;width:14px;flex:none}
.dshro-quota-spacer{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;visibility:hidden;pointer-events:none}
.dshro-quota-spacer svg{height:14px;width:14px;flex:none}
@media(hover:hover){
.dshro-quota:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
}
.dshro-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dshro-quota[data-loading=true]{cursor:progress}
/* 余额紧挨在上下文占用之后、仍在同一条居中的统计栏里；前置换位占位抵消新增宽度，其他统计的像素位置不变。 */
[data-composer-dock] .dshro-quota{order:1}
[data-composer-dock] .dshro-quota-spacer{order:-1}
.dshro-quota-value{flex:none;letter-spacing:-.01em}
.dshro-quota-reel{font-variant-numeric:tabular-nums;white-space:nowrap}
.dshro-quota-digit{display:inline-block;position:relative}
.dshro-quota-digit>span{display:block;animation:dshro-quota-in 500ms cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dshro-quota-digit>[data-previous]{position:absolute;inset:0;animation-name:dshro-quota-out;animation-fill-mode:both}
/* 旧数字只参与绘制，复制余额时只取当前值 */
.dshro-quota-digit>[data-previous]::before{content:attr(data-previous)}
@keyframes dshro-quota-in{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
@keyframes dshro-quota-out{from{transform:none;opacity:1}to{transform:translateY(-6px);opacity:0}}
/* 状态栏数字轮按 ChatUX 的槽位法排：读数、数字槽和静态符号共用同一个行高，不靠垂直对齐属性去凑。 */
.dshro-quota-value .dshro-quota-reel{--dshro-quota-reel-cell:calc(20px + var(--dsh-content-font-delta-secondary,0px));--dshro-quota-reel-rise:6px;--dshro-quota-reel-turn:500ms;display:inline-flex;align-items:center;height:var(--dshro-quota-reel-cell);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:var(--dshro-quota-reel-cell);font-variant-numeric:tabular-nums;white-space:nowrap}
.dshro-quota-value .dshro-quota-digit{display:block;position:relative;flex:none;height:var(--dshro-quota-reel-cell)}
.dshro-quota-value .dshro-quota-digit-cell{display:block;height:100%;line-height:var(--dshro-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshro-quota-in var(--dshro-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dshro-quota-value .dshro-quota-digit-was{display:block;position:absolute;inset:0;line-height:var(--dshro-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshro-quota-out var(--dshro-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) both;animation-delay:inherit}
.dshro-quota-value .dshro-quota-reel-static{display:block;flex:none;height:var(--dshro-quota-reel-cell);line-height:var(--dshro-quota-reel-cell)}
.dshro-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
@media(prefers-reduced-motion:reduce){
.dshro-quota{transition:none}
.dshro-quota-digit>span{animation:none}
.dshro-quota-digit>[data-previous]{display:none}
.dshro-quota-value .dshro-quota-digit-cell{animation:none}
.dshro-quota-value .dshro-quota-digit-was{display:none}
}
@media(max-width:640px){
.dshro-key-row{grid-template-columns:minmax(0,1fr)}
.dshro-key-row .dsha-btn{width:100%}
.dshro-media-row{align-items:stretch;flex-direction:column}
.dshro-media-row .dsha-select{max-width:none;min-width:0;width:100%}
}
`, STYLE_ID)
}
