import { installPluginStyle } from '../common/plugin-style.ts'

export const STYLE_ID = 'dsh-qoder-settings-style'

/**
 * Qoder（订阅）卡片独有的样式。
 *
 * 共享样式一律不重复声明：模型清单（.dsh-mcl-*）由 common/model-checklist-styles.ts
 * 负责，账号卡与其配额条（.dsha-account-*）由 common/styles.ts 负责，基础控件
 * （.dsha-page / .dsha-group / .dsha-row / 计量条 .dsha-meter-* 等）由兄弟线路的安装器
 * 负责；本卡直接用它们，不在这里再写一遍。
 *
 * 本文件只声明别处没有的几样：登录流程块（临时内容）、兜底入口行与 PAT 粘贴面板、
 * 等宽文本与额度桶列表、错峰折扣横幅、设置开关行。
 *
 * 前缀统一 .dshq-（Qoder），不与任何兄弟线路的选择器相撞。
 */
export function installQoderStyles(): void {
  installPluginStyle('qoder', `
/* 登录流程块是**临时内容**：idle 时整块不渲染，因此它是一条顶部分隔线加间距。 */
.dshq-flow{border-top:0.5px solid var(--dsw-alias-border-l2);display:flex;flex-direction:column;gap:10px;margin-top:12px;padding-top:12px}
.dshq-flow-url{background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:11px;overflow-wrap:anywhere;padding:8px 10px;user-select:all}
/* 兜底入口行：闲置时只有一行——idle 说明占左侧剩余宽度，PAT 粘贴开关在右侧。
   展开的面板用 flex-basis:100% 折到下一行占满整宽，窄屏回落是自然换行。 */
.dshq-paste{align-items:center;display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.dshq-paste-note{flex:1 1 260px;font-size:12px;min-width:0}
.dshq-paste-body{display:flex;flex:1 1 100%;flex-direction:column;gap:8px}
.dshq-paste-row{align-items:center;display:flex;flex-wrap:wrap;gap:8px}
.dshq-paste-row input{flex:1 1 260px;min-width:200px}
.dshq-mono{font-family:var(--ds-font-family-code);font-size:11px;overflow-wrap:anywhere}
.dshq-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:5px}
/* 错峰折扣横幅：全局时段，不是单行模型属性；颜色只做提示，不替代倍率本身。 */
.dshq-promotion{align-items:center;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent);border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,transparent);border-radius:7px;color:var(--dsw-alias-state-success-primary);display:flex;flex-wrap:wrap;font-size:12px;gap:4px 10px;line-height:1.4;margin:8px 0 2px;padding:6px 9px}
/* 账号卡额度：剩余比例读数借 chat-ux 上下文占用的环形样式；只留桶名、占比和绝对量。 */
.dshq-quota-list{display:grid;gap:6px 24px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));margin-top:2px}
.dshq-quota-row{align-items:center;display:flex;flex-wrap:wrap;gap:3px 8px;min-width:0}
.dshq-quota-meter{align-items:center;color:var(--dsw-alias-state-success-primary);display:inline-flex;flex:none;gap:4px;font-size:12px;font-variant-numeric:tabular-nums;line-height:18px}
.dshq-quota-ring{flex:none;height:18px;width:18px}
.dshq-quota-ring-track{fill:none;stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary) 22%,transparent);stroke-width:2.5}
.dshq-quota-ring-fill{fill:none;stroke:currentColor;stroke-linecap:round;stroke-width:2.5;transition:stroke-dasharray .2s ease}
.dshq-quota-row[data-level=warning] .dshq-quota-meter{color:var(--dsw-alias-state-warn-primary)}
.dshq-quota-row[data-level=danger] .dshq-quota-meter{color:var(--dsw-alias-state-error-primary)}
.dshq-quota-percent{font-weight:600;letter-spacing:-.01em}
.dshq-quota-name{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:500}
.dshq-quota-value{color:var(--dsw-alias-label-secondary);font-size:12px;font-variant-numeric:tabular-nums;margin-left:auto}
.dshq-quota-meta{color:var(--dsw-alias-label-tertiary);font-size:11px}
/* 额度用尽：账号层面的一条事实（上游明说），与三只桶的数字并排给出。 */
.dshq-quota-exhausted{align-items:center;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;margin:0 0 6px}
.dshq-quota-exhausted-title{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}


/* 开关行：沿用 .dsha-pref-row 的标题/说明排版，右侧是开关而不是行首的原生复选框。 */
.dshq-switch-row{cursor:pointer}
.dshq-switch-row[data-disabled]{cursor:default}

.dsha-badge.dshq-adopted{background:color-mix(in srgb,var(--dsw-alias-button-info-fill) 16%,var(--dsw-alias-bg-layer-1));border-color:color-mix(in srgb,var(--dsw-alias-button-info-fill) 45%,var(--dsw-alias-border-l2));color:var(--dsw-alias-label-primary)}
/* 状态栏额度胶囊：与 WorkBuddy 的积分余额同形，只显示所选账号的剩余额度 */
.dshq-composer-quota{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer}
.dshq-composer-quota svg{height:14px;width:14px;flex:none}
.dshq-composer-quota-spacer{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;visibility:hidden;pointer-events:none}
.dshq-composer-quota-spacer svg{height:14px;width:14px;flex:none}
@media(hover:hover){.dshq-composer-quota:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}
.dshq-composer-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dshq-composer-quota[data-loading=true]{cursor:progress}
[data-composer-dock] .dshq-composer-quota{order:1}
[data-composer-dock] .dshq-composer-quota-spacer{order:-1}
.dshq-composer-quota-value{flex:none;letter-spacing:-.01em}
.dshq-composer-quota-reel{font-variant-numeric:tabular-nums;white-space:nowrap}
.dshq-composer-quota-digit{display:inline-block;position:relative}
.dshq-composer-quota-digit>span{display:block;animation:dshq-composer-quota-in 500ms cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dshq-composer-quota-digit>[data-previous]{position:absolute;inset:0;animation-name:dshq-composer-quota-out;animation-fill-mode:both}
/* 旧数字只参与绘制，复制余额时只取当前值 */
.dshq-composer-quota-digit>[data-previous]::before{content:attr(data-previous)}
@keyframes dshq-composer-quota-in{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
@keyframes dshq-composer-quota-out{from{transform:none;opacity:1}to{transform:translateY(-6px);opacity:0}}
/* 状态栏数字轮按 ChatUX 的槽位法排：读数、数字槽和静态符号共用同一个行高，不靠垂直对齐属性去凑。 */
.dshq-composer-quota-value .dshq-composer-quota-reel{--dshq-composer-quota-reel-cell:calc(20px + var(--dsh-content-font-delta-secondary,0px));--dshq-composer-quota-reel-rise:6px;--dshq-composer-quota-reel-turn:500ms;display:inline-flex;align-items:center;height:var(--dshq-composer-quota-reel-cell);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:var(--dshq-composer-quota-reel-cell);font-variant-numeric:tabular-nums;white-space:nowrap}
.dshq-composer-quota-value .dshq-composer-quota-digit{display:block;position:relative;flex:none;height:var(--dshq-composer-quota-reel-cell)}
.dshq-composer-quota-value .dshq-composer-quota-digit-cell{display:block;height:100%;line-height:var(--dshq-composer-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshq-composer-quota-in var(--dshq-composer-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) backwards;animation-delay:inherit}
.dshq-composer-quota-value .dshq-composer-quota-digit-was{display:block;position:absolute;inset:0;line-height:var(--dshq-composer-quota-reel-cell);text-align:center;will-change:transform,opacity;animation:dshq-composer-quota-out var(--dshq-composer-quota-reel-turn) cubic-bezier(.34,1.45,.64,1) both;animation-delay:inherit}
.dshq-composer-quota-value .dshq-composer-quota-reel-static{display:block;flex:none;height:var(--dshq-composer-quota-reel-cell);line-height:var(--dshq-composer-quota-reel-cell)}
.dshq-composer-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
@media(prefers-reduced-motion:reduce){
.dshq-composer-quota{transition:none}
.dshq-composer-quota-digit>span{animation:none}
.dshq-composer-quota-digit>[data-previous]{display:none}
.dshq-composer-quota-value .dshq-composer-quota-digit-cell{animation:none}
.dshq-composer-quota-value .dshq-composer-quota-digit-was{display:none}
}
`, STYLE_ID)
}
