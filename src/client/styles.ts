import { installPluginStyle } from './common/plugin-style.ts'

const CSS = `
.dsh-codex-page{box-sizing:border-box;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:20px;max-width:780px;min-width:0;padding:2px 0 30px}
.dsh-codex-page *{box-sizing:border-box}
.dsh-codex-title{font-size:15px;font-weight:600;line-height:1.4;margin:0 0 5px}
.dsh-codex-intro,.dsh-codex-muted{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.55;margin:0}
.dsh-codex-group{border-top:0.5px solid var(--dsw-alias-border-l2);min-width:0}
.dsh-codex-grouphead{align-items:center;display:flex;gap:12px;justify-content:space-between;min-height:48px}
.dsh-codex-grouphead h3{font-size:14px;font-weight:600;margin:0}
.dsh-codex-row{align-items:center;border-bottom:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:20px;justify-content:space-between;min-height:44px;padding:8px 0}
.dsh-codex-label{color:var(--dsw-alias-label-secondary);font-size:13px;flex:0 0 auto}
.dsh-codex-value{font-size:13px;min-width:0;overflow-wrap:anywhere;text-align:right}
.dsh-codex-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding-top:12px}
.dsh-codex-button{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;font-size:13px;line-height:1;padding:8px 13px;white-space:nowrap}
.dsh-codex-button-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.dsh-codex-button:hover:not(:disabled):not(.dsh-codex-button-primary){background:var(--dsw-alias-interactive-bg-hover)}
.dsh-codex-button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-codex-button:disabled{cursor:default;opacity:.5}
.dsh-codex-button-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.dsh-codex-notice{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;margin:12px 0 0;padding:10px 12px}
.dsh-codex-error,.dsh-codex-warning,.dsh-codex-success{font-size:12px;line-height:1.5;margin:8px 0 0}
.dsh-codex-error{color:var(--dsw-alias-state-error-primary)}
.dsh-codex-warning{color:var(--dsw-alias-state-warn-primary)}
.dsh-codex-success{color:var(--dsw-alias-state-success-primary)}
.dsh-codex-errorbar{align-items:center;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent);border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 28%,transparent);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-state-error-primary);display:flex;font-size:13px;gap:12px;justify-content:space-between;padding:10px 12px}
.dsh-codex-device{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:flex;flex-direction:column;gap:6px;margin-top:12px;padding:10px 12px}
.dsh-codex-device-row{align-items:center;display:flex;flex-wrap:wrap;gap:10px}
.dsh-codex-device-value{align-items:center;display:inline-flex;gap:8px;min-width:0}
/* One class, one size: the icon beside the code and the one beside the link are
   the same control, so a later tweak cannot leave them different heights. */
.dsh-codex-copy{align-items:center;background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary);cursor:pointer;display:inline-flex;flex:0 0 auto;height:22px;justify-content:center;padding:0;vertical-align:middle;width:22px}
.dsh-codex-copy:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsh-codex-copy:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-codex-copy-done,.dsh-codex-copy-done:hover{color:var(--dsw-alias-state-success-primary)}
.dsh-codex-device-code{border:0.5px solid var(--dsw-alias-brand-primary);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:18px;font-weight:700;letter-spacing:.14em;padding:6px 12px}
.dsh-codex-pref-row{align-items:center;border-bottom:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:16px;justify-content:space-between;min-height:58px;padding:10px 0}
.dsh-codex-pref-row strong,.dsh-codex-check strong{display:block;font-size:13px;font-weight:600;line-height:1.35}
.dsh-codex-segments{background:var(--dsw-alias-interactive-bg-hover);border-radius:var(--dsw-radius-md);display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;padding:4px}
.dsh-codex-segments label{cursor:pointer;display:block;margin:0}
.dsh-codex-segments input{position:absolute;opacity:0;pointer-events:none}
.dsh-codex-segments span,.dsh-codex-segments button{border:0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;line-height:20px;min-height:28px;padding:0 16px}
.dsh-codex-segments button{background:transparent;cursor:pointer}
.dsh-codex-segments label:hover span,.dsh-codex-segments button:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.dsh-codex-segments input:checked+span,.dsh-codex-segments button.active,.dsh-codex-segments button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-soft)}
.dsh-codex-segments input:focus-visible+span,.dsh-codex-segments button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-codex-segments input:disabled+span,.dsh-codex-segments button:disabled{cursor:default;opacity:.5}
.dsh-codex-select,.dsh-codex-capacity-control input{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;padding:7px 9px}
.dsh-codex-select{max-width:210px;min-width:150px}
.dsh-codex-context-settings{border-bottom:0.5px solid var(--dsw-alias-border-l2);display:grid;gap:10px;padding:12px 0}
.dsh-codex-context-settings>div>strong{font-size:13px;font-weight:600}
.dsh-codex-context-row{align-items:center;display:flex;font-size:12px;gap:14px;justify-content:space-between}
.dsh-codex-proxy-control{align-items:center;display:flex;gap:8px;width:100%}
.dsh-codex-proxy-control input{flex:1;min-width:0}
.dsh-codex-proxy-status{align-items:center;color:var(--dsw-alias-label-secondary);display:flex;flex-wrap:wrap;font-size:12px;gap:6px;margin:6px 0 0}
.dsh-codex-proxy-tag{background:color-mix(in srgb,var(--dsw-alias-button-info-fill) 18%,transparent);border:0.5px solid color-mix(in srgb,var(--dsw-alias-button-info-fill) 45%,transparent);border-radius:var(--dsw-radius-xs);color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:11px;padding:2px 6px}
.dsh-codex-capacity-control{align-items:center;display:flex;gap:7px}
.dsh-codex-capacity-control input{font-family:var(--ds-font-family-code);text-align:right;width:90px}
.dsh-codex-capacity-control input[type=number]{width:110px}
.dsh-codex-capacity-control small{color:var(--dsw-alias-label-tertiary);font-size:11px;width:42px}
.dsh-codex-context-save{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;font-size:12px;line-height:1;padding:8px 10px;white-space:nowrap}
.dsh-codex-context-save:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsh-codex-context-save:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-codex-context-save:disabled{cursor:default;opacity:.45}
.dsh-codex-check{align-items:center;border-bottom:.5px solid var(--dsw-alias-border-l2);cursor:pointer;display:flex;flex-direction:row-reverse;justify-content:space-between;gap:12px;padding:12px 0}
.dsh-codex-check input{flex:none;margin:0}
.dsh-codex-check small{color:var(--dsw-alias-label-secondary);display:block;font-size:12px;line-height:1.45;margin-top:2px}
.dsh-codex-quota-card{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);margin-top:12px;padding:12px}
.dsh-codex-quota-title{align-items:center;display:flex;font-size:13px;gap:8px;justify-content:space-between}
.dsh-codex-quota-title span{color:var(--dsw-alias-label-tertiary);font-size:11px;text-transform:uppercase}
.dsh-codex-quota-fact{align-items:flex-start;border-bottom:0.5px solid var(--dsw-alias-border-l2);display:flex;font-size:12px;gap:12px;justify-content:space-between;line-height:1.45;padding:10px 0}
.dsh-codex-quota-fact span{color:var(--dsw-alias-label-secondary);flex:none}
.dsh-codex-quota-fact strong{font-weight:600;min-width:0;overflow-wrap:anywhere;text-align:right}
.dsh-codex-reset-credits{align-items:center;border-bottom:0.5px solid var(--dsw-alias-border-l2);display:flex;gap:16px;justify-content:space-between;padding:10px 0}
.dsh-codex-reset-credits-info{display:grid;font-size:12px;gap:2px;grid-template-columns:auto auto}
.dsh-codex-reset-credits-info>span{color:var(--dsw-alias-label-secondary)}
.dsh-codex-reset-credits-info>strong{font-weight:600;text-align:right}
.dsh-codex-reset-credits-info>small{color:var(--dsw-alias-label-tertiary);font-size:11px;grid-column:1/-1}
.dsh-codex-meter-wrap{margin-top:13px}
.dsh-codex-meter-label,.dsh-codex-meter-meta{display:flex;gap:10px;justify-content:space-between}
.dsh-codex-meter-label{font-size:12px;margin-bottom:6px}
.dsh-codex-meter-meta{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.45;margin-top:6px}
.dsh-codex-meter{background:var(--dsw-alias-bg-layer-1);border-radius:999px;corner-shape:round;height:7px;overflow:hidden;width:100%}
.dsh-codex-meter>span{background:var(--dsw-alias-button-info-fill);border-radius:inherit;display:block;height:100%;max-width:100%;min-width:0;transition:width .25s ease}
.dsh-codex-meter-warning>span{background:var(--dsw-alias-state-warn-primary)}
.dsh-codex-meter-danger>span{background:var(--dsw-alias-state-error-primary)}
.dsh-codex-empty{border:0.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);font-size:12px;margin:12px 0 0;padding:16px;text-align:center}
.dsh-codex-timestamp{color:var(--dsw-alias-label-tertiary);font-size:11px;margin:10px 0 0;text-align:right}
.dsh-codex-skeleton{display:grid;gap:9px;padding-top:10px}
.dsh-codex-skeleton span{animation:dsh-codex-pulse 1.4s ease-in-out infinite;background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-xs);height:42px}
.dsh-codex-skeleton span:nth-child(2){animation-delay:.12s}.dsh-codex-skeleton span:nth-child(3){animation-delay:.24s}
.dsh-codex-sr{height:1px;margin:-1px;overflow:hidden;padding:0;position:absolute;width:1px;clip:rect(0 0 0 0);white-space:nowrap}
.dsh-codex-image-tool{border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:flex;flex-direction:column;gap:8px;margin:4px 0 4px 4px;max-width:520px;padding:10px 12px}
/* One line, always. In a 320px column the label used to be squeezed until it
   stacked one character per row, which reads as broken text rather than a card.
   The dot and the label therefore keep their own size (flex:none + nowrap) and
   the summary is the only thing that gives way — it shrinks to zero width and
   ellipsizes, with the full prompt left in its title attribute. */
.dsh-codex-image-tool-head{align-items:center;display:flex;flex-wrap:nowrap;font-size:13px;gap:8px;min-width:0}
.dsh-codex-image-dot{background:var(--dsw-alias-button-info-fill);border-radius:50%;corner-shape:round;display:inline-block;flex:none;height:8px;width:8px}
.dsh-codex-image-tool[data-state=error] .dsh-codex-image-dot{background:var(--dsw-alias-state-error-primary)}
.dsh-codex-image-title{flex:none;font-weight:600;white-space:nowrap}
.dsh-codex-image-summary{color:var(--dsw-alias-label-tertiary);flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-codex-image-grid{display:flex;flex-wrap:wrap;gap:8px}
/* The tray the image will land in, drawn while the call is still running so the
   card does not jump from one text row to a full picture when the result
   arrives. Neither dimension is set here: the view fixes the short side (height
   for a portrait frame, width for a landscape one) and the inline aspect-ratio
   derives the other, which is what keeps the 4:1 and 8:1 strips from being
   clamped into squarer boxes. max-width is the card's edge. The breathe is the
   same restrained opacity pulse the settings skeleton uses, and the
   reduced-motion block below turns it off. */
.dsh-codex-image-placeholder{animation:dsh-codex-pulse 2s ease-in-out infinite;background:var(--dsw-alias-bg-layer-2);border:0.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:block;flex:none;max-width:100%}
.dsh-codex-image-preview{background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);display:block;max-height:260px;max-width:min(100%,360px);object-fit:contain}
.dsh-codex-image-loading,.dsh-codex-image-failed{border:0.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);display:inline-flex;font-size:12px;line-height:1.4;padding:18px 20px}
.dsh-codex-image-failed{color:var(--dsw-alias-state-error-primary)}
/* 输入框下沿的 ChatGPT 订阅额度与 MOSSBRIDGE、WorkBuddy 的余额同形：普通文字、无底色；数字是 5 小时剩余百分比，周额度只进 Tooltip。 */
.dsh-codex-composer-quota{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer}
.dsh-codex-composer-quota svg{height:14px;width:14px;flex:none}
.dsh-codex-composer-quota-spacer{display:inline-flex;align-items:center;flex:none;gap:6px;max-width:100%;box-sizing:border-box;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);font-weight:400;font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;visibility:hidden;pointer-events:none}
.dsh-codex-composer-quota-spacer svg{height:14px;width:14px;flex:none}
@media(hover:hover){
.dsh-codex-composer-quota:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
}
.dsh-codex-composer-quota:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-codex-composer-quota[data-loading=true]{cursor:progress}
/* 额度紧挨在上下文占用之后、仍在同一条居中的统计栏里；前置换位占位抵消新增宽度，其他统计的像素位置不变。 */
[data-composer-dock] .dsh-codex-composer-quota{order:1}
[data-composer-dock] .dsh-codex-composer-quota-spacer{order:-1}
.dsh-codex-composer-quota-value{flex:none;letter-spacing:-.01em}
.dsh-codex-composer-quota-sr{clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
@keyframes dsh-codex-pulse{0%,100%{opacity:.45}50%{opacity:.85}}
@media(max-width:560px){.dsh-codex-row,.dsh-codex-pref-row,.dsh-codex-quota-fact,.dsh-codex-reset-credits{align-items:flex-start;flex-direction:column;gap:3px}.dsh-codex-value,.dsh-codex-quota-fact strong{text-align:left}.dsh-codex-actions{justify-content:flex-start}.dsh-codex-grouphead{align-items:flex-start;flex-direction:column;gap:0;padding:12px 0}.dsh-codex-meter-meta{align-items:flex-start;flex-direction:column;gap:2px}.dsh-codex-errorbar{align-items:flex-start;flex-direction:column}.dsh-codex-segments{width:100%}.dsh-codex-select{max-width:none;width:100%}.dsh-codex-context-row{align-items:flex-start;flex-direction:column;gap:5px}.dsh-codex-segments label{flex:1}.dsh-codex-segments span{text-align:center}.dsh-codex-image-tool{max-width:100%;margin-left:0}}
@media(prefers-reduced-motion:reduce){.dsh-codex-meter>span{transition:none}.dsh-codex-skeleton span{animation:none}.dsh-codex-image-placeholder{animation:none}}
`

/**
 * Install the ChatGPT tab's stylesheet as a document-owned, never-removed
 * `<style>` element.
 *
 * The other client stylesheets this plugin installs are additive: their
 * installers no-op when the element already exists and their disposers do
 * nothing, so a restart can never take the styles away. This one used to
 * create *and remove* its element, and the dedupe handoff was racy: on a
 * plugin fiber restart (config change, dependency reload, HMR) the new fiber
 * ran `apply()` before the old fiber's async unload removed the element —
 * dedupe saw the old tag, returned a no-op disposer, and the old unload then
 * deleted the only copy. Every later restart kept returning the no-op, so the
 * stylesheet never came back and the settings page rendered unstyled.
 *
 * Fix: treat the tag as owned by the document rather than by one fiber —
 * create it when missing, refresh `textContent` when a rebuilt bundle ships
 * different CSS (HMR), and return a no-op disposer unconditionally, matching
 * the additive installers.
 *
 * Every other sheet this plugin injects now goes through the same installer
 * (`installPluginStyle`), which additionally stamps the ownership attributes
 * the client module system needs so the tag cannot be claimed by, and later
 * removed with, some other package.
 */
export function installStyles(): () => void {
  return installPluginStyle('main', CSS)
}
