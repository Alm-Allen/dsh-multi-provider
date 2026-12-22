import { installPluginStyle } from '../common/plugin-style.ts'
export const STYLE_ID = 'dsh-tencent-tokenhub-settings-style'
export function installTokenHubStyles(): void {
  installPluginStyle('tencent-tokenhub', `
/* 输入行与上方 .dsha-row / .dsha-pref-row 的底部分界线保持间距，避免框线重合 */
.dshtkh-key-row{align-items:stretch;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) auto;margin-top:10px;width:100%}
.dshtkh-key-row input{box-sizing:border-box;display:block;height:32px;max-width:none;min-width:0;width:100%}
.dshtkh-key-row .dsha-btn{align-items:center;display:inline-flex;height:32px;justify-content:center;min-width:80px;white-space:nowrap}
@media(max-width:640px){
.dshtkh-key-row{grid-template-columns:minmax(0,1fr)}
.dshtkh-key-row .dsha-btn{width:100%}
}
.dshtkh-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:5px}
.dshtkh-quota{display:grid;gap:6px;margin-top:6px}
.dshtkh-quota-row{align-items:baseline;display:grid;gap:10px;grid-template-columns:76px minmax(0,1fr) auto}
.dshtkh-quota-bar{background:var(--dsw-alias-bg-layer-2);border-radius:3px;height:6px;overflow:hidden}
.dshtkh-quota-fill{background:var(--dsw-alias-brand-primary);height:100%}
.dshtkh-quota-fill[data-level='warn']{background:var(--dsw-alias-state-warn-primary)}
.dshtkh-quota-fill[data-level='danger']{background:var(--dsw-alias-state-error-primary)}
.dshtkh-quota-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;white-space:nowrap}
`, STYLE_ID)
}
