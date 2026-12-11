/**
 * Styles for the subscription hub: the overview's provider cards, the detail
 * page's back bar, and the provider switch. Installed through the shared
 * installer so the module system never claims the sheet (see
 * common/plugin-style.ts). Colors ride DSH theme tokens, so dark mode needs
 * no branch of its own.
 */
import { installPluginStyle } from '../common/plugin-style.ts'

const CSS = `
.dsh-hub-overview{display:flex;flex-direction:column;min-width:0}
.dsh-hub-hint{color:var(--dsw-alias-label-secondary,#5d5c52);font-size:13px;line-height:1.55;margin:0 0 14px}
.dsh-hub-cards{border-top:0.5px solid var(--dsw-alias-border-l2,#eceadf)}
.dsh-hub-card{align-items:center;background:transparent;border:none;border-bottom:0.5px solid var(--dsw-alias-border-l2,#eceadf);color:var(--dsw-alias-label-primary,#141413);cursor:pointer;display:flex;gap:14px;font:inherit;min-height:68px;padding:12px 6px;text-align:left;width:100%}
.dsh-hub-card:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dsh-hub-card[data-dragging=true]{opacity:.45}
.dsh-hub-card[data-drop-target=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));box-shadow:inset 0 2px var(--dsw-alias-button-info-fill,#397ee8)}
.dsh-hub-drag-handle{align-items:center;background:transparent;border:0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-caption,#a6a094);cursor:grab;display:inline-flex;flex:none;height:32px;justify-content:center;margin-left:-4px;padding:0;touch-action:none;width:20px}
.dsh-hub-drag-handle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#141413)}
.dsh-hub-drag-handle:active{cursor:grabbing}
.dsh-hub-drag-handle:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-hub-card:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.dsh-hub-card[data-enabled=false] .dsh-hub-card-name,.dsh-hub-card[data-enabled=false] .dsh-hub-card-note{opacity:.55}
.dsh-hub-card-copy{display:flex;flex:1;flex-direction:column;gap:3px;min-width:0}
.dsh-hub-card-name{font-size:14px;font-weight:600;line-height:1.3}
.dsh-hub-card-note{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:12px;line-height:1.4}
.dsh-hub-card-note.dsh-hub-note-danger{color:var(--dsw-alias-label-danger,#d94b4b)}
.dsh-hub-card-side{align-items:center;display:flex;flex:none;gap:10px}
.dsh-hub-proxy-select{background:var(--dsw-alias-bg-layer-1,#fff);border:0.5px solid var(--dsw-alias-border-l2,#e3e1d5);border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary,#5d5c52);cursor:pointer;font:inherit;font-size:12px;height:30px;max-width:122px;min-width:0;padding:0 24px 0 9px;width:122px}
.dsh-hub-proxy-select:hover:not(:disabled){border-color:var(--dsw-alias-label-caption,#a6a094);color:var(--dsw-alias-label-primary,#141413)}
.dsh-hub-proxy-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-hub-proxy-select:disabled{cursor:default;opacity:.55}
.dsh-hub-chevron{color:var(--dsw-alias-label-caption,#a6a094);display:inline-flex;flex:none}
/* The tile is the platform's card-tile fill, so a logo sits on the same surface
   the host uses behind its own marks in both themes; the brand colour stays in
   the mark, not in the tile. */
.dsh-hub-brand-tile{align-items:center;background:var(--dsw-alias-card-tile-fill,color-mix(in srgb,var(--dsh-hub-brand,#888) 10%,transparent));border-radius:var(--dsw-radius-md);display:inline-flex;flex:none;justify-content:center;overflow:hidden}
.dsh-hub-brand-tile>svg{display:block}
.dsh-hub-brand-image{display:block;height:100%;width:100%}
.dsh-hub-brand-mono{font-family:var(--ds-font-family-code);font-size:15px;font-weight:700;line-height:1}
/* The same capsule the platform's own Switch draws: 36x20 track, 16px thumb,
   16px of travel, brand fill for on and the switch-thumb token for off. */
.dsh-hub-switch{background:var(--dsw-alias-border-l3);border:0;border-radius:999px;corner-shape:round;box-sizing:border-box;cursor:pointer;flex:none;height:20px;padding:2px;position:relative;transition:background var(--ds-transition-duration-fast,.1s) ease;width:36px}
.dsh-hub-switch::after{background:var(--dsw-alias-switch-thumb);border-radius:50%;corner-shape:round;content:"";display:block;height:16px;transition:transform 120ms ease,background var(--ds-transition-duration-fast,.1s) ease;width:16px}
.dsh-hub-switch[aria-checked=true]{background:var(--dsw-alias-brand-primary)}
.dsh-hub-switch[aria-checked=true]::after{background:var(--dsw-alias-label-primary-foreground);transform:translateX(16px)}
.dsh-hub-switch:disabled{cursor:default;opacity:.5}
.dsh-hub-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-hub-skeleton{border-bottom:0.5px solid var(--dsw-alias-border-l2,#eceadf);display:flex;gap:14px;min-height:68px;padding:12px 6px;align-items:center}
.dsh-hub-skeleton i{background:var(--dsw-alias-bg-layer-2,#f2f1ea);border-radius:var(--dsw-radius-md);display:block;height:40px;width:40px}
.dsh-hub-skeleton span{background:var(--dsw-alias-bg-layer-2,#f2f1ea);border-radius:var(--dsw-radius-xs);display:block;height:12px}
.dsh-hub-skeleton .dsh-hub-skel-name{width:120px;margin-bottom:6px}
.dsh-hub-skeleton .dsh-hub-skel-note{width:180px;height:10px}
@media(max-width:640px){.dsh-hub-card{gap:8px}.dsh-hub-card-side{gap:6px}.dsh-hub-proxy-select{padding-left:7px;width:100px}.dsh-hub-chevron{display:none}}
.dsh-hub-backbar{align-items:center;display:flex;gap:10px;margin-bottom:14px;min-height:32px}
.dsh-hub-back{align-items:center;background:transparent;border:none;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary,#5d5c52);cursor:pointer;display:inline-flex;font:inherit;font-size:13px;font-weight:550;gap:2px;padding:5px 8px 5px 2px}
.dsh-hub-back:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-primary,#141413)}
.dsh-hub-back:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-hub-back svg{display:block}
.dsh-hub-backbar-name{color:var(--dsw-alias-label-tertiary,#8f8d84);font-size:13px;font-weight:600}
/* In the hub's detail page the back bar already names the provider, so the
   section's own page-level title would read as a duplicate. The intro line
   under it stays — it describes the line, not the location. Only ChatGPT's
   section renders such a header; the other seven begin with their content. */
.dsh-hub-detail .dsha-page>header .dsh-codex-title{display:none}
.dsh-hub-detail .dsha-page>header{margin-bottom:4px}
/* The seed switch's row inside the composer model menu. Sibling rows there are
   the platform's own 34px menu cells; this one matches their height, padding and
   radius so it reads as another option rather than a bolted-on panel, and it
   highlights on hover and keyboard focus the same way. (The row's class prefix
   stays general on purpose: the same stylesheet is loaded for the hub.) */
.dsh-seed-row{position:relative;align-items:center;border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);display:flex;font-size:13px;gap:16px;justify-content:space-between;line-height:20px;min-height:34px;padding:0 8px}
.dsh-seed-row[data-unavailable=true]{opacity:.6}
/* One line, like the model and effort rows above it: the explanation lives in
   the info mark's tooltip, not in a standing description. */
.dsh-seed-label{align-items:center;display:inline-flex;gap:4px;min-width:0}
/* Same mark the platform draws beside its own settings: a small ghost button so
   it is focusable and hoverable, sized so the row's height does not change. */
.dsh-seed-info{position:relative;z-index:1;flex:none;align-items:center;background:transparent;border:0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-caption,#a6a094);cursor:pointer;display:inline-flex;height:20px;justify-content:center;padding:0;width:20px}
.dsh-seed-info:hover{color:var(--dsw-alias-label-secondary,#5d5c52)}
.dsh-seed-info:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-seed-info svg{display:block}
/* Only drawn when there is state to report: the row sits among one-line menu
   cells, so a standing message would make it the tallest thing in the list. */
.dsh-seed-status{color:var(--dsw-alias-label-danger,#d94b4b);font-size:11px;line-height:1.4}
/* Extend the switch's hit target across the row without nesting the info mark. */
.dsh-seed-row .dsh-hub-switch{position:static}
.dsh-seed-row .dsh-hub-switch::before{content:"";position:absolute;inset:0;border-radius:var(--dsw-radius-md)}
.dsh-seed-row:has(.dsh-hub-switch:focus-visible){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
@media(hover:hover){.dsh-seed-row:has(.dsh-hub-switch:not(:disabled)):hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}}
`

export function installHubStyles(): void {
  installPluginStyle('hub', CSS)
}
