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
.dshro-quota{
  --dshro-quota-tint:var(--dsw-alias-bg-overlay);
  --dshro-quota-glint:color-mix(in srgb,var(--dsw-alias-label-on-color) 22%,var(--dsw-alias-button-floating-fill));
  align-items:center;appearance:none;border:0;border-radius:999px;corner-shape:round;cursor:pointer;display:inline-flex;flex:none;gap:6px;height:28px;padding:0 12px;
  color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-variant-numeric:tabular-nums;font-weight:500;line-height:17px;user-select:none;white-space:nowrap;
  background-color:color-mix(in srgb,var(--dshro-quota-tint) 14%,transparent);
  background-image:linear-gradient(165deg,color-mix(in srgb,var(--dshro-quota-glint) 68%,transparent),transparent 48%,var(--dsw-alias-border-l1) 72%,color-mix(in srgb,var(--dshro-quota-glint) 45%,transparent));
  backdrop-filter:blur(12px) saturate(150%);
  box-shadow:inset 0 1px 0 var(--dshro-quota-glint),inset 0 -1px 1px var(--dsw-alias-border-l1),0 0 0 .5px var(--dsw-alias-border-l2),var(--dsw-shadow-lv1);
  transition:background-color .15s ease;
}
.dshro-quota[data-level=warning]{--dshro-quota-tint:var(--dsw-alias-state-warn-primary)}
.dshro-quota[data-level=danger]{--dshro-quota-tint:var(--dsw-alias-state-error-primary)}
@media(hover:hover){
.dshro-quota:hover{background-color:color-mix(in srgb,var(--dshro-quota-tint) 24%,transparent)}
}
.dshro-quota:active{background-color:color-mix(in srgb,var(--dshro-quota-tint) 32%,transparent)}
.dshro-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dshro-quota-value{flex:none;letter-spacing:-.01em}
.dshro-quota-reel{font-variant-numeric:tabular-nums;white-space:nowrap}
.dshro-quota-digit{display:inline-block;position:relative}
.dshro-quota-digit>span{display:block;animation:dshro-quota-in 500ms cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dshro-quota-digit>[data-previous]{position:absolute;inset:0;animation-name:dshro-quota-out;animation-fill-mode:both}
/* 旧数字只参与绘制，复制余额时只取当前值 */
.dshro-quota-digit>[data-previous]::before{content:attr(data-previous)}
@keyframes dshro-quota-in{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
@keyframes dshro-quota-out{from{transform:none;opacity:1}to{transform:translateY(-6px);opacity:0}}
.dshro-quota-alert{line-height:1}
.dshro-quota-stale{color:var(--dsw-alias-label-secondary);font-size:11px}
.dshro-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
@media(prefers-reduced-motion:reduce){
.dshro-quota{transition:none}
.dshro-quota-digit>span{animation:none}
.dshro-quota-digit>[data-previous]{display:none}
}
@media(max-width:640px){
.dshro-key-row{grid-template-columns:minmax(0,1fr)}
.dshro-key-row .dsha-btn{width:100%}
.dshro-media-row{align-items:stretch;flex-direction:column}
.dshro-media-row .dsha-select{max-width:none;min-width:0;width:100%}
}
`, STYLE_ID)
}
