import { installPluginStyle } from '../common/plugin-style.ts'

export const STYLE_ID = 'dsh-kimi-code-settings-style'

/**
 * Node the base control styles come from.
 *
 * The Kimi Code card renders the same controls as the sibling routes, so it
 * reuses one extracted stylesheet verbatim rather than re-declaring a parallel
 * design system that would drift from it.
 */
const BASE = `
.dsha-page{box-sizing:border-box;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:20px;max-width:780px;min-width:0;padding:2px 0 30px}
.dsha-page *{box-sizing:border-box}
.dsha-group{min-width:0;overflow-wrap:anywhere}
.dsha-grouphead{align-items:center;display:flex;flex-wrap:wrap;gap:4px;min-height:24px;margin:0 0 10px}
.dsha-grouphead h3{font-size:13px;font-weight:500;line-height:22px;margin:0;color:var(--dsw-alias-label-primary)}
.dsha-row{align-items:center;border-bottom:.5px solid var(--dsw-alias-border-l2);display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:space-between;min-height:38px;padding:8px 0}
.dsha-label{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;min-width:0}
.dsha-value{font-size:13px;min-width:0;overflow-wrap:anywhere;text-align:right;color:var(--dsw-alias-label-primary)}
.dsha-actions{align-items:center;display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding-top:8px}
/* The shared button follows the platform's Button geometry: a rounded rect on
   the control-radius scale, not a pill. Notion of a pill belongs to switches and
   meters, which opt out of the corner scale on purpose. */
.dsha-btn{align-items:center;background:transparent;border:0.5px solid transparent;border-radius:var(--dsw-radius-sm);box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);cursor:pointer;display:inline-flex;font:inherit;font-size:12px;gap:4px;justify-content:center;line-height:18px;max-width:100%;min-height:28px;padding:0 10px;text-align:center;white-space:normal;overflow-wrap:anywhere}
/* The hover tint belongs to the unfilled button only: it is a translucent wash
   over the neutral fill, and letting it match .dsha-btn-primary would paint the
   filled button with the wash while the label stayed white — the primary fill
   is (0,1,0) and this rule is (0,3,0), so nothing else could win it back. The
   exclusion is written into the selector, like the shared chip's
   :not([aria-pressed='true']), so a later filled variant cannot reintroduce it. */
.dsha-btn:hover:not(:disabled):not(.dsha-btn-primary){background:var(--dsw-alias-interactive-bg-hover)}
.dsha-btn:disabled{cursor:not-allowed;opacity:.4}
.dsha-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.dsha-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.dsha-notice{background:var(--dsw-alias-bg-module-platform);border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;margin:8px 0 0;padding:8px 12px}
.dsha-muted{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;margin:0}
.dsha-pref-row{align-items:center;border-bottom:.5px solid var(--dsw-alias-border-l2);display:flex;gap:12px;justify-content:space-between;min-height:52px;padding:10px 0}
.dsha-pref-row strong{font-size:14px;font-weight:400;line-height:20px;color:var(--dsw-alias-label-primary)}
.dsha-select{background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);box-sizing:border-box;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;height:32px;line-height:22px;max-width:100%;min-width:0;padding:0 8px}
.dsha-page select.dsha-select{height:36px;font-size:14px;padding:0 14px;max-width:min(280px,60%);border:0;background:var(--dsw-alias-bg-layer-3);cursor:pointer}
.dsha-page select.dsha-select:hover:enabled{background:var(--dsw-alias-interactive-bg-hover)}
.dsha-page select.dsha-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
/* 保留原生选择与键盘交互，支持可定制选择器的宿主使用 DSH 菜单外观。 */
@supports (appearance:base-select){
.dsha-page select.dsha-select,.dsha-page select.dsha-select::picker(select){appearance:base-select}
.dsha-page select.dsha-select{align-items:center;field-sizing:content;gap:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsha-page select.dsha-select::picker-icon{content:"";flex:none;width:12px;height:12px;background:currentColor;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1.25'%3E%3Cpath d='M3 6l5 5 5-5'/%3E%3C/svg%3E") center/contain no-repeat}
.dsha-page select.dsha-select::picker(select){--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-3));backdrop-filter:var(--dsw-menu-backdrop-filter);border:0;border-radius:var(--dsw-radius-lg);box-shadow:var(--dsw-elevation-prominent);box-sizing:border-box;color:var(--dsw-alias-label-primary);margin-block:4px;padding:4px;min-width:min(max(144px,anchor-size(width)),360px,calc(100vw - 24px));max-width:min(360px,calc(100vw - 24px));width:max-content;max-height:min(360px,calc(100dvh - 24px));overflow:auto;overscroll-behavior:contain;position-area:bottom span-left;position-try-fallbacks:flip-block,flip-inline,flip-block flip-inline}
.dsha-page select.dsha-select option{align-items:center;background:transparent;border:0;border-radius:var(--dsw-radius-md);box-sizing:border-box;color:var(--dsw-alias-label-primary);cursor:pointer;display:flex;font-size:13px;font-weight:400;gap:6px;line-height:20px;min-height:34px;overflow-wrap:anywhere;padding:6px 8px;text-align:left;white-space:normal}
.dsha-page select.dsha-select option:is(:hover,:focus-visible):enabled{background:var(--dsw-alias-interactive-bg-hover);outline:none}
.dsha-page select.dsha-select option:disabled{opacity:.4;cursor:default}
.dsha-page select.dsha-select option::checkmark{content:none}
.dsha-page select.dsha-select option::after{content:"";flex:none;width:14px;height:14px;margin-inline-start:auto}
.dsha-page select.dsha-select option:checked::after{background:currentColor;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1'%3E%3Cpath vector-effect='non-scaling-stroke' d='M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4'/%3E%3C/svg%3E") center/contain no-repeat}
}
.dsha-page :is(.dsha-input,.dsh-codex-proxy-control input,.dsha-capacity-control input){background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);box-sizing:border-box;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;height:32px;line-height:22px;max-width:100%;min-width:0;padding:0 8px}
.dsha-page textarea.dsha-select{height:auto;min-height:72px;padding:6px 10px;resize:vertical}
.dsha-page :is(input:not([type=checkbox],[type=radio],[type=file],[type=search]),textarea):focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dsha-page :is(input,textarea)::placeholder{color:var(--dsw-alias-label-tertiary)}
.dsha-page :is(input,textarea,select)[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}
.dsha-page :is(.dsha-select,.dsha-input):disabled{cursor:default;opacity:.6}
.dsha-page [role=alert]{color:var(--dsw-alias-state-error-primary)}
.dsha-page a.dsha-btn,.dsha-page a.dsha-btn:is(:visited,:hover){box-sizing:border-box;color:var(--dsw-alias-label-primary);text-decoration:none}
.dsha-context-settings{border-bottom:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:10px;padding:12px 0}
.dsha-context-settings>div>strong{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsha-context-row{align-items:center;display:flex;font-size:12px;gap:14px;justify-content:space-between}
.dsha-capacity-control{align-items:center;display:flex;gap:7px}
.dsha-capacity-control input{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font:inherit;font-family:var(--ds-font-family-code);font-size:12px;padding:7px 9px;text-align:right;width:90px}
.dsha-capacity-control small{color:var(--dsw-alias-label-tertiary);font-size:11px;width:42px}
.dsha-context-save{align-items:center;background:transparent;border:0.5px solid transparent;border-radius:var(--dsw-radius-sm);box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);cursor:pointer;display:inline-flex;font:inherit;font-size:12px;gap:4px;justify-content:center;line-height:18px;max-width:100%;min-height:28px;padding:0 10px;text-align:center;white-space:normal;overflow-wrap:anywhere}
.dsha-context-save:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsha-context-save:disabled{cursor:default;opacity:.45}
.dsha-context-reset{color:var(--dsw-alias-label-secondary)}
.dsha-context-reset:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dsha-context-editor{display:flex;flex-direction:column;gap:12px;min-width:0;background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-2));border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl);padding:14px 16px 0}
.dsha-context-editor-head{align-items:center;display:flex;flex-wrap:wrap;gap:4px 8px;min-height:22px}
.dsha-context-editor-title{font-size:14px;line-height:22px;font-weight:500;margin:0;color:var(--dsw-alias-label-primary)}
.dsha-context-editor-spacer{flex:1}
.dsha-context-editor-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.dsha-context-text-action{padding:0 2px;border:none;border-radius:var(--dsw-radius-xs);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.dsha-context-text-action:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dsha-context-text-action:disabled{cursor:default;opacity:.4}
.dsha-context-editor-empty{margin:0 0 14px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.dsha-context-scroll{max-width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;padding:1px 1px 2px;margin:-1px -1px -2px;overscroll-behavior-x:contain;scrollbar-width:thin}
.dsha-context-scroll:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsha-context-table{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsha-context-item{display:grid;grid-template-columns:minmax(0,1fr) minmax(190px,42%) auto;align-items:center;gap:4px 12px;min-height:34px}
.dsha-context-identity{align-items:center;display:flex;flex-wrap:wrap;gap:2px 8px;min-width:0;overflow-wrap:anywhere}
.dsha-context-model>svg{flex:none}
.dsha-context-model{align-items:center;display:inline-flex;gap:6px;min-width:0;font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dsha-context-state{font-size:12px;line-height:18px;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.dsha-context-state.is-accent{color:var(--dsw-alias-state-business-primary)}
.dsha-context-field{align-items:center;display:flex;gap:8px;min-width:0}
.dsha-context-field-label{font-size:12px;line-height:18px;font-weight:500;flex:none;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.dsha-context-input-wrap{flex:1 1 auto;max-width:200px;min-width:100px;position:relative}
.dsha-context-input{box-sizing:border-box;width:100%;height:32px;padding:0 54px 0 10px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;font-variant-numeric:tabular-nums}
.dsha-context-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dsha-context-unit{position:absolute;right:10px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;pointer-events:none}
.dsha-context-item-actions{align-items:center;display:flex;justify-content:flex-end;min-width:0}
.dsha-context-editor-footer{align-items:center;display:flex;flex-wrap:wrap;gap:8px;min-height:52px;margin:0 -16px;padding:10px 16px;border-top:.5px solid var(--dsw-alias-border-l2)}
.dsha-context-editor-note{margin-right:auto;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.dsha-context-editor-note.is-accent{color:var(--dsw-alias-state-business-primary)}
.dsha-context-footer-button{align-items:center;background:transparent;border:0.5px solid transparent;border-radius:var(--dsw-radius-sm);box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);cursor:pointer;display:inline-flex;font:inherit;font-size:12px;gap:4px;justify-content:center;line-height:18px;max-width:100%;min-height:28px;padding:0 10px;text-align:center;white-space:normal;overflow-wrap:anywhere}
.dsha-context-footer-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsha-context-footer-button:disabled{cursor:default;opacity:.4}
.dsha-context-footer-button.is-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.dsha-context-footer-button.is-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
@container provider-detail (max-width:660px){
.dsha-context-item{grid-template-columns:minmax(0,1fr) auto;padding-bottom:6px}
.dsha-context-identity{grid-column:1/-1}
.dsha-context-field{flex-wrap:wrap}
.dsha-context-field-label{white-space:normal}
.dsha-context-input-wrap{max-width:none}
.dsha-context-item-actions:empty{display:none}
}
.dsha-quota-card{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);margin-top:12px;padding:12px}
.dsha-quota-title{align-items:center;display:flex;font-size:13px;gap:8px;justify-content:space-between;color:var(--dsw-alias-label-primary);font-weight:600}
.dsha-quota-title span{color:var(--dsw-alias-label-tertiary);font-size:11px;text-transform:uppercase}
.dsha-meter-wrap{margin-top:13px}
.dsha-meter-label,.dsha-meter-meta{display:flex;gap:10px;justify-content:space-between}
.dsha-meter-label{font-size:12px;margin-bottom:6px;color:var(--dsw-alias-label-primary)}
.dsha-meter-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.45;margin-top:6px}
.dsha-meter{background:var(--dsw-alias-bg-layer-1);border-radius:999px;corner-shape:round;height:7px;overflow:hidden;width:100%}
.dsha-meter>span{background:var(--dsw-alias-button-info-fill);border-radius:inherit;display:block;height:100%;max-width:100%;min-width:0;transition:width .25s ease}
.dsha-meter-green>span{background:var(--dsw-alias-state-success-primary)}
.dsha-meter-cyan>span{background:var(--dsw-alias-state-business-primary)}
.dsha-timestamp{color:var(--dsw-alias-label-tertiary);font-size:11px;margin:10px 0 0;text-align:right}
.dsha-mini-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;cursor:pointer;padding:0;margin-left:8px}
.dsha-mini-btn:hover{text-decoration:underline}
.dsha-empty{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;padding:8px 0}
.dsha-error{color:var(--dsw-alias-state-error-primary);font-size:12px;margin:8px 0 0}
.dsha-device-box{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:flex;flex-direction:column;gap:10px;margin-top:12px;padding:12px}
.dsha-code-row{align-items:center;display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between}
.dsha-code{background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:16px;font-weight:600;letter-spacing:.14em;padding:8px 12px}
.dsha-model-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-left:5px}
.dsha-badge{align-items:center;background:var(--dsw-alias-bg-module-platform);border-radius:999px;color:var(--dsw-alias-label-secondary);corner-shape:round;display:inline-flex;font-size:11px;font-weight:500;line-height:17px;padding:1px 8px}
.dsha-warn{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);line-height:1.55;margin:0 0 10px;padding:8px 10px}

/* ---------- Kimi Code 账号卡片里的额度区（KimiQuotaCard） ----------
   档位名用 Georgia 字标，右侧压一条五线谱；音符按档位换插图，悬停时逐笔浮入。
   总使用量是 Kimi 池与 Code 池的堆叠条，5 小时与 7 天各一条单行进度。 */
/* ---------- 卡面：圆角、细边与顶部一道极淡的高光 ----------
   形状与层次照搬 index.html 里那张卡；颜色仍走 dsw 令牌，浅色主题下同一套规则也成立。 */
.dsha-account-card.dsha-account-card--kimi{border-radius:var(--dsw-radius-md);border-width:1px;background-image:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent),transparent 46%);transition:border-color .3s ease,box-shadow .3s ease}
.dsha-account-card.dsha-account-card--kimi:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,var(--dsw-alias-border-l2));box-shadow:var(--dsw-elevation-panel)}

.dsha-kq{--kq-fg:var(--dsw-alias-label-primary);--kq-fg-2:var(--dsw-alias-label-secondary);--kq-fg-3:var(--dsw-alias-label-tertiary);--kq-line:var(--dsw-alias-border-l2);--kq-track:color-mix(in srgb,var(--dsw-alias-label-primary) 9%,transparent);--kq-rest:var(--dsw-alias-label-primary);--kq-code:var(--dsw-alias-button-info-fill);--kq-tip-bg:var(--dsw-alias-label-primary);color:var(--kq-fg);display:flex;flex-direction:column;min-width:0}
.dsha-kq-head{align-items:center;display:flex;gap:6px}
.dsha-kq-tier{font-family:Georgia,"Times New Roman",serif;font-size:24px;font-weight:400;letter-spacing:-1.4px;line-height:1.4;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsha-kq-staff{display:flex;flex:1;flex-direction:column;gap:4px;height:21px;margin-right:-6px;min-width:48px;position:relative}
.dsha-kq-staff>i{background:var(--kq-line);display:block;height:1px;width:100%}
.dsha-kq-art{overflow:visible;position:absolute;right:6px;top:50%;transform:translateY(-50%)}
.dsha-kq-art path{opacity:0;transform:scale(.8) translateY(16px);transform-origin:bottom;transition:opacity .2s ease-in-out,transform .2s ease-in-out}
.dsha-account-card:hover .dsha-kq-art path,.dsha-kq:focus-within .dsha-kq-art path{opacity:1;transform:scale(1) translateY(0);transition:opacity .6s ease-in-out,transform .6s ease-in-out;transition-delay:calc(var(--i,0) * 80ms)}
.dsha-kq-total{margin-top:14px}
.dsha-kq-row{align-items:baseline;column-gap:10px;display:flex;flex-wrap:wrap;min-width:0;row-gap:2px}
.dsha-kq-label{color:var(--kq-fg);font-size:14px;white-space:nowrap}
.dsha-kq-value{color:var(--kq-fg);font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dsha-kq-barwrap{margin-top:11px;position:relative}
.dsha-kq-meter{background:var(--kq-track);border-radius:999px;display:flex;gap:2px;height:8px;overflow:hidden}
.dsha-kq-meter--total{border-radius:var(--dsw-radius-xs);height:12px}
.dsha-kq-meter--total .dsha-kq-seg{border-radius:2px}
.dsha-kq-seg{border-radius:999px;display:block;height:100%;transition:width .9s cubic-bezier(.22,.61,.36,1)}
.dsha-kq-seg--recent{background:var(--kq-code)}
.dsha-kq-seg--rest{background:var(--kq-rest)}
.dsha-kq-tip{background:var(--kq-tip-bg);border-radius:var(--dsw-radius-md);bottom:calc(100% + 10px);color:var(--dsw-alias-bg-base);font-size:13px;line-height:1;left:var(--kq-tip-x,50%);opacity:0;padding:9px 14px;pointer-events:none;position:absolute;transform:translate(calc(-50% + var(--kq-tip-shift,0px)),4px);transition:opacity .16s ease-out,transform .16s ease-out;white-space:nowrap}
/* 箭头不跟气泡的位移走：气泡被 --kq-tip-shift 收回卡片内时，箭头按
   --kq-tip-arrow 单独挪回「已用段末端」在气泡里的位置，所以它指的一直是那个数字。 */
.dsha-kq-tip::after{border:6px solid transparent;border-top-color:var(--kq-tip-bg);content:"";left:var(--kq-tip-arrow,50%);margin-left:-6px;position:absolute;top:100%}
.dsha-kq-barwrap:hover .dsha-kq-tip{opacity:1;transform:translate(calc(-50% + var(--kq-tip-shift,0px)),0)}
.dsha-kq-legend{align-items:center;color:var(--kq-fg-2);column-gap:16px;display:flex;flex-wrap:wrap;font-size:13px;margin-top:11px;row-gap:6px}
.dsha-kq-legend-item{align-items:center;display:inline-flex;gap:6px;white-space:nowrap}
.dsha-kq-legend-note{color:var(--kq-fg-3);white-space:nowrap}
.dsha-kq-dot{border-radius:2px;display:block;height:8px;width:8px}
.dsha-kq-dot--recent{background:var(--kq-code)}
.dsha-kq-dot--rest{background:var(--kq-rest)}
.dsha-kq-reset{color:var(--kq-fg-3);font-size:12px;font-variant-numeric:tabular-nums;margin-left:auto;white-space:nowrap}
.dsha-kq-sep{border:0;border-top:0.5px solid var(--kq-line);height:0;margin:16px 0}
.dsha-kq-window+.dsha-kq-window{margin-top:16px}
.dsha-kq-window-label{color:var(--kq-fg);font-size:14px}
.dsha-kq-window-pct{color:var(--kq-fg);font-size:14px;font-variant-numeric:tabular-nums}
.dsha-kq-window .dsha-kq-meter{margin-top:8px}
.dsha-kq-foot{align-items:baseline;color:var(--kq-fg-3);column-gap:12px;display:flex;flex-wrap:wrap;font-size:11px;font-variant-numeric:tabular-nums;justify-content:space-between;margin-top:14px;row-gap:4px}
.dsha-kq-foot-left{align-items:baseline;column-gap:10px;display:inline-flex;flex-wrap:wrap;min-width:0;row-gap:2px}
.dsha-kq-foot-left>span{white-space:nowrap}
.dsha-kq-blank{margin:12px 0 0}
/* Two sign-in entries share the heading row: the device code and the pasted
   membership API key. The key field opens below the list, never in the heading. */
.dshkc-login-actions{display:flex;flex-wrap:wrap;gap:8px}
.dshkc-apikey{display:flex;flex-direction:column;gap:8px;margin-top:12px}
/* The key field spans the card: the shared .dsha-select caps itself at 220px for
   short pickers, which left a key field a third of the row wide. */
.dshkc-apikey-row{align-items:center;display:flex;gap:8px}
.dshkc-apikey-row input.dsha-select{flex:1 1 auto;font-size:13px;max-width:none;min-width:0;padding:8px 12px;width:auto}
.dshkc-apikey-row .dsha-btn{flex:0 0 auto}
`

/** Kimi-specific rules layered on top of the shared control styles. */
export function installKimiCodeStyles(): void {
  installPluginStyle('kimi-code', BASE, STYLE_ID)
}
