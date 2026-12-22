/**
 * Styles for the shared ModelChecklist. They follow DSH's own composer model
 * menu (ui-model-selection/ModelSelect.module.css and MenuGroup.module.css):
 * a padded menu surface, sticky 11px group captions, 34px option rows with
 * 13px text, and a bare 14px trailing check as the only selection mark.
 */
import { installPluginStyle } from './plugin-style.ts'

const CSS = `
.dsh-mcl{box-sizing:border-box;color:var(--dsw-alias-label-primary,#161616);display:flex;flex-direction:column;min-width:0;width:100%}
.dsh-mcl-surface{background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-1,#fff));border-radius:var(--dsw-radius-lg,16px);box-shadow:var(--dsw-elevation-prominent,0 6px 24px rgba(0,0,0,.14));box-sizing:border-box;display:flex;flex-direction:column;max-height:min(360px,calc(100dvh - 96px));min-width:0;overflow:hidden;padding:4px}
.dsh-mcl-head{align-items:center;display:flex;flex:none;gap:8px;min-height:32px;padding:2px 4px 4px}
.dsh-mcl-count{color:var(--dsw-alias-label-tertiary,#8f8d84);flex:none;font-size:11px;font-variant-numeric:tabular-nums;line-height:16px;white-space:nowrap}
.dsh-mcl-searchbox{align-items:center;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));border-radius:var(--dsw-radius-md,12px);box-sizing:border-box;display:flex;flex:1 1 auto;gap:6px;height:30px;min-width:100px;padding:0 8px}
.dsh-mcl-searchbox:focus-within{box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#397ee8)}
.dsh-mcl-search-icon{color:var(--dsw-alias-label-tertiary,#8f8d84);display:inline-flex;flex:none}
.dsh-mcl-search{-webkit-appearance:none;appearance:none;background:transparent;border:0;color:inherit;flex:1;font:inherit;font-size:12px;height:100%;line-height:18px;min-width:0;outline:none;padding:0;width:100%}
.dsh-mcl-search::placeholder{color:var(--dsw-alias-label-caption,#a6a094)}
.dsh-mcl-search::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
.dsh-mcl-search-clear{align-items:center;background:transparent;border:0;border-radius:50%;color:var(--dsw-alias-label-secondary,#5d5c52);cursor:pointer;display:inline-flex;flex:none;height:20px;justify-content:center;padding:0;width:20px}
.dsh-mcl-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.dsh-mcl-search-clear:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-mcl-head-actions{display:inline-flex;flex:none;gap:2px}
.dsh-mcl-action{background:transparent;border:none;border-radius:var(--dsw-radius-xs);color:var(--dsw-alias-label-secondary,#5d5c52);cursor:pointer;font:inherit;font-size:12px;line-height:18px;padding:3px 7px}
.dsh-mcl-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.dsh-mcl-action:disabled{cursor:default;opacity:.45}
.dsh-mcl-action:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-mcl-groups{display:flex;flex-direction:column;min-height:0;overflow-x:hidden;overflow-y:auto}
.dsh-mcl-group{display:flex;flex-direction:column;gap:1px;min-width:0;position:relative}
.dsh-mcl-group+.dsh-mcl-group{margin-top:3px}
.dsh-mcl-group-head{align-items:center;display:flex;flex:none;gap:6px;min-height:22px;padding:4px 7px 2px}
.dsh-mcl-group-label{align-items:center;color:var(--dsw-alias-label-tertiary,#8f8d84);display:inline-flex;font-size:11px;font-weight:500;gap:5px;line-height:16px}
.dsh-mcl-vendor-mono{align-items:center;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.07));border-radius:4px;color:var(--dsw-alias-label-secondary,#5d5c52);display:inline-flex;flex:none;font-size:9px;font-weight:650;height:14px;justify-content:center;line-height:1;width:14px}
.dsh-mcl-group-count{color:var(--dsw-alias-label-caption,#a6a094);font-size:11px;font-variant-numeric:tabular-nums;line-height:16px}
.dsh-mcl-group-count[data-has-enabled=true]{color:var(--dsw-alias-state-business-primary,#397ee8);font-weight:600}
.dsh-mcl-group-actions{display:inline-flex;gap:2px;margin-left:auto;opacity:0;transition:opacity .12s ease}
.dsh-mcl-group:hover .dsh-mcl-group-actions,.dsh-mcl-group:focus-within .dsh-mcl-group-actions{opacity:1}
@media(hover:none){.dsh-mcl-group-actions{opacity:1}}
.dsh-mcl-list{display:flex;flex-direction:column;gap:1px;min-width:0}
.dsh-mcl-option{align-items:center;background:transparent;border:none;border-radius:var(--dsw-radius-md,12px);box-sizing:border-box;color:inherit;cursor:pointer;display:flex;font:inherit;gap:6px;min-height:34px;padding:5px 7px;text-align:left;width:100%}
@media(hover:hover){.dsh-mcl-option:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}}
.dsh-mcl-option:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));outline:none}
.dsh-mcl-option:disabled{cursor:default;opacity:.55}
.dsh-mcl-option>svg{flex:none}
.dsh-mcl-copy{display:flex;flex:1;flex-direction:column;gap:1px;min-width:0}
.dsh-mcl-name{color:inherit;font-size:13px;font-weight:400;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-mcl-hint{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:11px;line-height:14px}
.dsh-mcl-meta{color:var(--dsw-alias-label-tertiary,#8f8d84);flex:none;font-size:11px;font-variant-numeric:tabular-nums;line-height:14px;white-space:nowrap}
.dsh-mcl-check{align-items:center;color:var(--dsw-alias-label-primary,#161616);display:inline-flex;flex:0 0 14px;height:14px;justify-content:center;width:14px}
.dsh-mcl-check svg{display:block;height:14px;width:14px}
.dsh-mcl-option[aria-checked=true] .dsh-mcl-check{display:inline-flex}
.dsh-mcl-footer{display:flex;flex:none;justify-content:flex-end;padding:4px 4px 2px}
.dsh-mcl-empty{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:12px;line-height:18px;margin:0;padding:18px 10px;text-align:center}
.dsh-mcl .dsh-mbrand-mono:not(.dsh-mbrand-color){display:none}
body[data-ds-dark-theme] .dsh-mcl .dsh-mbrand-color:not(.dsh-mbrand-mono){display:none}
body[data-ds-dark-theme] .dsh-mcl .dsh-mbrand-mono:not(.dsh-mbrand-color){display:block}
@media(max-width:560px){.dsh-mcl{width:100%}}
`

export function installModelChecklistStyles(): void {
  installPluginStyle('model-checklist', CSS)
}
