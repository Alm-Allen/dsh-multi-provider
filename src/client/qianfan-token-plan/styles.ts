import { installPluginStyle } from '../common/plugin-style.ts'
export const STYLE_ID = 'dsh-qianfan-token-plan-settings-style'
export function installQianfanStyles(): void {
  installPluginStyle('qianfan-token-plan', `
/* 输入行与上方 .dsha-row / .dsha-pref-row 的底部分界线保持间距，避免框线重合 */
.dshqfp-key-row{align-items:stretch;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) auto;margin-top:10px;width:100%}
.dshqfp-key-row input{box-sizing:border-box;display:block;height:32px;max-width:none;min-width:0;width:100%}
.dshqfp-key-row .dsha-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;min-width:80px;white-space:nowrap}
@media(max-width:640px){
.dshqfp-key-row{grid-template-columns:minmax(0,1fr)}
.dshqfp-key-row .dsha-btn{width:100%}
}
.dshqfp-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:5px}
`, STYLE_ID)
}
