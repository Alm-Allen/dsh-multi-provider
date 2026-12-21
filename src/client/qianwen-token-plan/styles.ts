import { installPluginStyle } from '../common/plugin-style.ts'
export const STYLE_ID = 'dsh-qianwen-token-plan-settings-style'
export function installQianwenStyles(): void {
  installPluginStyle('qianwen-token-plan', `
/* 输入行与上方 .dsha-row / .dsha-pref-row 的底部分界线保持间距，避免框线重合 */
.dshqw-key-row{align-items:stretch;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) auto;margin-top:10px;width:100%}
.dshqw-vision-row{grid-template-columns:minmax(0,1fr) auto auto}
.dshqw-key-row input{box-sizing:border-box;display:block;height:32px;max-width:none;min-width:0;width:100%}
.dshqw-key-row .dsha-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;min-width:80px;white-space:nowrap}
@media(max-width:640px){
.dshqw-key-row,.dshqw-vision-row{grid-template-columns:minmax(0,1fr)}
.dshqw-key-row .dsha-btn{width:100%}
}
.dshqw-details{border-top:0.5px solid var(--dsw-alias-border-l2);padding:10px 0 2px}
.dshqw-details>summary{color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px;list-style:none}
.dshqw-details>p{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.55;margin:9px 0 0}
.dshqw-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:5px}
.dshqw-quota-card{display:grid;gap:8px;margin:8px 0 12px}
.dshqw-quota-main{align-items:baseline;display:flex;flex-wrap:wrap;gap:12px}
.dshqw-quota-remaining{font-size:20px;font-weight:600}
.dshqw-quota-meter{align-items:center;display:grid;font-size:12px;gap:10px;grid-template-columns:minmax(0,1fr) auto}
.dshqw-quota-bar{background:var(--dsw-alias-bg-layer-2);border-radius:3px;display:block;height:6px;overflow:hidden}
.dshqw-quota-fill{background:var(--dsw-alias-brand-primary);display:block;height:100%}
.dshqw-quota-meta{color:var(--dsw-alias-label-tertiary);display:flex;flex-wrap:wrap;font-size:12px;gap:4px 12px}
.dshqw-quota-cookie{border-top:0.5px solid var(--dsw-alias-border-l2);margin-top:12px;padding-top:10px}
/* 输入框下方状态栏的千问套餐积分余额，沿用 WorkBuddy 的 Lucide Coins 胶囊形态。 */
.dshqw-composer-quota{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer}
.dshqw-composer-quota svg{height:14px;width:14px;flex:none}
.dshqw-composer-quota-spacer{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;visibility:hidden;pointer-events:none}
.dshqw-composer-quota-spacer svg{height:14px;width:14px;flex:none}
@media(hover:hover){.dshqw-composer-quota:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dshqw-composer-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dshqw-composer-quota[data-loading=true]{cursor:progress}
[data-composer-dock] .dshqw-composer-quota{order:1}
[data-composer-dock] .dshqw-composer-quota-spacer{order:-1}
.dshqw-composer-quota-value{flex:none;letter-spacing:-.01em}
.dshqw-composer-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
`, STYLE_ID)
}
