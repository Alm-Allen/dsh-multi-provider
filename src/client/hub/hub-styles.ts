/**
 * Styles for the subscription hub: the enabled-first overview, its three-column
 * directory, its centered search field, and the detail page's back bar. Colors use
 * DSH theme tokens, so dark mode needs no branch of its own.
 */
import { installPluginStyle } from '../common/plugin-style.ts'

const CSS = `
.dsh-hub-panel{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);display:flex;flex:1 1 auto;flex-direction:column;min-height:0;min-width:0;overflow:hidden}
.dsh-hub-panel-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;scrollbar-gutter:stable}
.dsh-hub-panel-content{align-items:center;box-sizing:border-box;display:flex;flex-direction:column;margin:0 auto;max-width:calc(1120px + 2 * clamp(24px,4vw,48px));padding:28px clamp(24px,4vw,48px) 48px;width:100%}
.dsh-hub-panel-heading{align-self:stretch;margin:0 0 24px}
.dsh-hub-panel-heading h1{font-size:20px;font-weight:500;line-height:28px;margin:0}
[data-platform='darwin'] .dsh-hub-panel-content{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
@media(max-width:767px){.dsh-hub-panel-content{padding-left:20px;padding-right:20px}}
.dsh-hub-overview{display:flex;flex-direction:column;min-width:0;color:var(--dsw-alias-label-primary,#141413)}
.dsh-hub-searchbar{display:flex;justify-content:center;margin:0 0 22px}
.dsh-hub-search{align-items:center;background:var(--dsw-alias-bg-layer-1,#fff);border:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-tertiary,#8f8d84);display:flex;flex:none;gap:7px;height:34px;min-width:0;padding:0 10px;width:min(100%,380px)}
.dsh-hub-search:focus-within{border-color:var(--dsw-alias-state-business-primary,#397ee8);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#397ee8)}
.dsh-hub-search>span{display:inline-flex;flex:none}
.dsh-hub-search input{background:transparent;border:0;color:var(--dsw-alias-label-primary,#141413);flex:1;font:inherit;font-size:12px;min-width:0;outline:0;width:100%}
.dsh-hub-search input::placeholder{color:var(--dsw-alias-label-tertiary,#8f8d84)}
.dsh-hub-sections{display:flex;flex-direction:column;gap:28px;min-width:0}
.dsh-hub-section{display:flex;flex-direction:column;min-width:0}
.dsh-hub-sectionhead{align-items:baseline;display:flex;gap:7px;margin:0 0 12px}
.dsh-hub-sectionhead h3{font-size:14px;font-weight:600;line-height:1.4;margin:0}
.dsh-hub-sectionhead span{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:12px;font-variant-numeric:tabular-nums}
.dsh-hub-section-empty{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:12px;margin:0 0 4px}
.dsh-hub-active-grid{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.dsh-hub-card{box-sizing:border-box;color:inherit;font:inherit;text-align:left}
.dsh-hub-card-active{align-items:center;background:var(--dsw-alias-bg-layer-1,#fff);border:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);border-radius:var(--dsw-radius-md,12px);cursor:pointer;display:flex;gap:12px;min-height:68px;padding:12px 14px;width:100%}
.dsh-hub-card-active:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dsh-hub-card-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsh-hub-card-name{font-size:15px;font-weight:600;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-hub-card-side{align-items:center;display:flex;flex:none;gap:10px;margin-left:auto}
.dsh-hub-chevron{color:var(--dsw-alias-label-caption,#a6a094);display:inline-flex;flex:none}
.dsh-hub-directory{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:22px;border-top:0.5px solid var(--dsw-alias-border-l2,#eceadf)}
.dsh-hub-directory-item{align-items:center;border-bottom:0.5px solid var(--dsw-alias-border-l2,#eceadf);cursor:pointer;display:flex;gap:9px;min-height:44px;min-width:0;padding:0 2px}
.dsh-hub-directory-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dsh-hub-directory-name{color:var(--dsw-alias-label-secondary,#5d5c52);font-size:12px;font-weight:500;line-height:1.35;min-width:0;overflow-wrap:anywhere}
.dsh-hub-directory-side{align-items:center;display:flex;flex:none;margin-left:auto}
.dsh-hub-directory-item .dsh-hub-switch{transform:scale(.9);transform-origin:right center}
.dsh-hub-card[data-error=true] .dsh-hub-card-name,.dsh-hub-card[data-error=true] .dsh-hub-directory-name{color:var(--dsw-alias-label-danger,#d94b4b)}
.dsh-hub-card[data-enabled=false] .dsh-hub-directory-name{color:var(--dsw-alias-label-secondary,#5d5c52)}
.dsh-hub-card:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.dsh-hub-skeleton{background:var(--dsw-alias-bg-layer-2,#f2f1ea);border-radius:var(--dsw-radius-sm,8px);min-height:32px}
.dsh-hub-skeleton-directory{min-height:32px}
.dsh-hub-empty{align-items:center;color:var(--dsw-alias-label-tertiary,#8f8d84);display:flex;font-size:13px;gap:12px;padding:32px 0}
/* The tile is the platform's card-tile fill, so a logo sits on the same surface
   the host uses behind its own marks in both themes; the brand colour stays in
   the mark, not in the tile. */
.dsh-hub-brand-tile{align-items:center;display:inline-flex;flex:none;justify-content:center}
.dsh-hub-brand-art{align-items:center;display:inline-flex;flex:none;justify-content:center;transform-origin:center}
.dsh-hub-brand-art>svg{display:block;height:100%;width:100%}
.dsh-hub-brand-image{display:block;height:100%;width:100%}
.dsh-hub-brand-mono{font-family:var(--ds-font-family-code);font-size:15px;font-weight:700;line-height:1}
body[data-ds-dark-theme] .dsh-hub-brand-image{filter:var(--dsh-hub-brand-dark-filter,none)}
/* The same capsule the platform's own Switch draws: 36x20 track, 16px thumb,
   16px of travel, brand fill for on and the switch-thumb token for off. */
.dsh-hub-switch{background:var(--dsw-alias-border-l3);border:0;border-radius:999px;corner-shape:round;box-sizing:border-box;cursor:pointer;flex:none;height:20px;padding:2px;position:relative;transition:background var(--ds-transition-duration-fast,.1s) ease;width:36px}
.dsh-hub-switch::after{background:var(--dsw-alias-switch-thumb);border-radius:50%;corner-shape:round;content:"";display:block;height:16px;transition:transform 120ms ease,background var(--ds-transition-duration-fast,.1s) ease;width:16px}
.dsh-hub-switch[aria-checked=true]{background:var(--dsw-alias-brand-primary)}
.dsh-hub-switch[aria-checked=true]::after{background:var(--dsw-alias-label-primary-foreground);transform:translateX(16px)}
.dsh-hub-switch:disabled{cursor:default;opacity:.5}
.dsh-hub-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
/* Native checkbox switches that use .dsha-switch had no skin; use the same 36x20 pill as the hub switch. */
.dsh-hub-detail-body .dsha-switch{appearance:none;-webkit-appearance:none;background:var(--dsw-alias-border-l3);border:0;border-radius:999px;corner-shape:round;box-sizing:border-box;cursor:pointer;flex:none;height:20px;margin:0;padding:2px;position:relative;transition:background var(--ds-transition-duration-fast,.1s) ease;vertical-align:middle;width:36px}
.dsh-hub-detail-body .dsha-switch::after{background:var(--dsw-alias-switch-thumb);border-radius:50%;corner-shape:round;content:"";display:block;height:16px;transition:transform 120ms ease,background var(--ds-transition-duration-fast,.1s) ease;width:16px}
.dsh-hub-detail-body .dsha-switch:checked{background:var(--dsw-alias-brand-primary)}
.dsh-hub-detail-body .dsha-switch:checked::after{background:var(--dsw-alias-label-primary-foreground);transform:translateX(16px)}
.dsh-hub-detail-body .dsha-switch:disabled{cursor:default;opacity:.5}
.dsh-hub-detail-body .dsha-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
@media(prefers-reduced-motion:reduce){.dsh-hub-detail-body .dsha-switch,.dsh-hub-detail-body .dsha-switch::after{transition:none}}
@media(max-width:640px){.dsh-hub-active-grid{grid-template-columns:minmax(0,1fr)}.dsh-hub-directory{grid-template-columns:repeat(2,minmax(0,1fr))}}
.dsh-hub-backbar{align-items:center;display:flex;gap:10px;margin-bottom:14px;min-height:32px}
.dsh-hub-back{align-items:center;background:transparent;border:none;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,#5d5c52);cursor:pointer;display:inline-flex;font:inherit;font-size:13px;font-weight:550;gap:2px;padding:5px 8px 5px 2px}
.dsh-hub-back:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#141413)}
.dsh-hub-back:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-hub-back svg{display:block}
.dsh-hub-backbar-name{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:13px;font-weight:600}
/* In the hub's detail page the back bar already names the provider, so the
   section's own page-level title would read as a duplicate. */
.dsh-hub-detail .dsha-page>header .dsh-codex-title{display:none}
.dsh-hub-detail .dsha-page>header{margin-bottom:4px}
/* Dual-column detail centre. The wrapper is the only new block: each provider's
   section keeps its state and data code, while the whole detail page shares this
   frame and its design-element tokens. */
.dsh-codex-page.dsh-hub-detail-page{gap:0;max-width:1120px;width:100%}
.dsh-hub-detail{background:var(--dsw-alias-bg-layer-1,#fff);border:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);border-radius:18px;display:grid;grid-template-columns:236px minmax(0,1fr);min-height:680px;overflow:hidden}
.dsh-hub-detail-side{background:var(--dsw-alias-bg-layer-2,#f7f8fa);border-right:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);display:flex;flex-direction:column;min-width:0;padding:25px 20px 20px}
.dsh-hub-detail-title{color:var(--dsw-alias-label-primary);font-size:16px;font-weight:650;line-height:1.3;margin:12px 0 3px}
.dsh-hub-detail-summary{color:var(--dsw-alias-label-tertiary);font-size:12px;margin:0}
.dsh-hub-detail-nav{display:flex;flex-direction:column;gap:3px;margin-top:22px}
.dsh-hub-detail-navbtn{background:transparent;border:0;border-radius:8px;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:13px;overflow:hidden;padding:8px 9px;text-align:left;text-overflow:ellipsis;white-space:nowrap;width:100%}
.dsh-hub-detail-navbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dsh-hub-detail-navbtn[aria-current=page]{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.08));color:var(--dsw-alias-label-primary);font-weight:600}
.dsh-hub-detail-navbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.dsh-hub-detail-sidehead{align-items:center;display:flex;gap:8px}
.dsh-hub-detail-sidehead .dsh-hub-backbar{flex:1 1 auto;justify-content:flex-end;margin:0;min-height:0;min-width:0}
.dsh-hub-detail-sidehead .dsh-hub-detail-brand{flex:none}
.dsh-hub-detail-side .dsh-hub-back{font-size:12px;max-width:100%;min-width:0;padding:4px 0;text-align:left}
.dsh-hub-detail-main{min-width:0;padding:27px 34px 34px}
.dsh-hub-detail-crumb{color:var(--dsw-alias-label-secondary);font-size:12px;margin-bottom:13px}
.dsh-hub-detail-mainhead{align-items:center;display:flex;gap:10px}
.dsh-hub-detail-main-title{font-size:24px;font-weight:650;letter-spacing:-.02em;line-height:1.3;margin:0}
.dsh-hub-detail-mainhead .dsh-hub-switch{margin-left:auto}
.dsh-hub-detail-body{padding-top:20px}
.dsh-hub-detail-body .dsha-page{gap:26px;max-width:none;min-width:0;padding:0;width:100%}
.dsh-hub-detail-body .dsha-grouphead{min-height:40px}
.dsh-hub-detail-body .dsha-grouphead h3{font-size:14px;font-weight:650}
.dsh-hub-detail-body .dsha-muted{font-size:12px}
.dsh-hub-detail-body .dsha-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.dsh-hub-detail-body .dsha-select{background:var(--dsw-alias-bg-module-platform,#f5f6f7);border:0;border-radius:var(--dsw-radius-md,12px);font-size:14px;height:36px;padding:0 14px}
/* Native checkboxes use the same geometry as DSH Checkbox: 16px square, 0.5px outline, primary fill when checked and the 12px check-outline mark. */
.dsh-hub-detail-body input[type=checkbox]:not([role=switch]){appearance:none;-webkit-appearance:none;background:var(--dsw-alias-bg-layer-1,#fff);border:0.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.16));border-radius:var(--dsw-radius-xs,4px);box-sizing:border-box;cursor:pointer;flex:0 0 auto;height:16px;margin:0;padding:0;position:relative;width:16px}
.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):checked,.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):indeterminate{border-color:var(--dsw-alias-button-primary-fill);background:var(--dsw-alias-button-primary-fill)}
.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):checked::after{background:var(--dsw-alias-label-primary-foreground);content:"";display:block;height:12px;left:50%;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1'%3E%3Cpath vector-effect='non-scaling-stroke' d='M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23000' stroke-width='1'%3E%3Cpath vector-effect='non-scaling-stroke' d='M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4'/%3E%3C/svg%3E") center/contain no-repeat;pointer-events:none;position:absolute;top:50%;transform:translate(-50%,-50%);width:12px}
.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):disabled{cursor:default;opacity:.5}
@media(forced-colors:active){.dsh-hub-detail-body input[type=checkbox]:not([role=switch]){appearance:auto;-webkit-appearance:auto}.dsh-hub-detail-body input[type=checkbox]:not([role=switch]):checked::after{display:none}}
/* Setting-row explanations collapse to DSH's 12px info-outline control; hover/focus opens its tooltip bubble. */
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) *:has(> [data-dsh-info-hint]){align-items:center;display:flex;flex-direction:row;flex-wrap:wrap;gap:4px}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint],.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]{align-items:center;background:transparent;border-radius:8px;color:var(--dsw-alias-label-tertiary);cursor:help;display:inline-flex;flex:none;font-size:0!important;height:16px;justify-content:center;line-height:0;margin:0;padding:0;position:relative;width:16px}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]::before,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]::before{background:currentColor;content:"";display:block;height:12px;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke-width='1'%3E%3Ccircle vector-effect='non-scaling-stroke' cx='8' cy='8' r='6.5' stroke='%23000'/%3E%3Cpath vector-effect='non-scaling-stroke' d='M8 7V11M8 4.5V5.5' stroke='%23000'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke-width='1'%3E%3Ccircle vector-effect='non-scaling-stroke' cx='8' cy='8' r='6.5' stroke='%23000'/%3E%3Cpath vector-effect='non-scaling-stroke' d='M8 7V11M8 4.5V5.5' stroke='%23000'/%3E%3C/svg%3E") center/contain no-repeat;width:12px}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]:hover,.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]:focus-visible,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]:hover,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]:focus-visible{background:var(--dsw-alias-bg-layer-4);color:var(--dsw-alias-label-secondary)}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]:focus-visible,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]::after,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]::after{background:var(--dsw-alias-tooltip-bg,#1f1f1f);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-tooltip-label,#fff);content:attr(data-dsh-info-hint);display:none;font-size:13px;font-weight:400;left:50%;line-height:20px;max-width:300px;overflow-wrap:break-word;padding:3px 7px;pointer-events:none;position:absolute;text-align:left;top:calc(100% + 6px);transform:translateX(-50%);white-space:pre-line;width:max-content;z-index:100}
.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]:hover::after,.dsh-hub-detail-body :is(.dsha-pref-row,.dsh-codex-check) [data-dsh-info-hint]:focus-visible::after,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]:hover::after,.dsh-hub-detail-body :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]:focus-visible::after{display:block}
.dsh-hub-detail-body .dsha-grouphead:has(> :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint]){gap:4px;justify-content:flex-start}
.dsh-hub-detail-body .dsha-grouphead:has(> :is(.dsha-models-hint,.dsha-setting-hint)[data-dsh-info-hint])>:not(h3):not(:is(.dsha-models-hint,.dsha-setting-hint)){margin-left:auto}
.dsh-hub-detail-body .dsha-account-card{border-radius:var(--dsw-radius-md,12px)}
.dsh-hub-detail-body .dsha-badge.active,.dsh-hub-detail-body .dsha-badge.primary{display:none}
.dsh-hub-detail-body .dsha-account-header .dsh-hub-switch{margin-left:4px}

.dsh-hub-detail-body .dsha-account-card.active{border-color:var(--dsw-alias-border-l4,rgba(0,0,0,.16))}
.dsh-hub-detail-body .dsha-account-title{font-size:13px}

@media(max-width:800px){.dsh-hub-detail{grid-template-columns:minmax(0,1fr)}.dsh-hub-detail-side{border-bottom:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);border-right:0;padding:16px 20px}.dsh-hub-detail-nav{flex-direction:row;flex-wrap:wrap}.dsh-hub-detail-main{padding:20px 22px}}

`

export function installHubStyles(): void {
  installPluginStyle('hub', CSS)
}
