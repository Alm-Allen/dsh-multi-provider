import { installPluginStyle } from './plugin-style.ts'

export const REMOTE_COMPACTION_STYLE_ID = 'dsh-multi-provider-compaction-style'

export function installRemoteCompactionStyles(): void {
  installPluginStyle('remote-compaction', `
.dshmc-compaction-row{display:flex;align-items:center;width:100%;min-width:0;height:calc(24px + var(--dsh-content-font-delta,0px));padding:2px 0;color:var(--dsw-alias-label-tertiary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(24px + var(--dsh-content-font-delta,0px))}
.dshmc-compaction-icon{flex:none;display:inline-block;width:10px;height:10px;margin-right:6px;border:1.5px solid currentColor;border-radius:2px}
.dshmc-compaction-title{flex:none}
.dshmc-compaction-sep{flex:none;width:2px;height:2px;margin:0 8px;border-radius:1px;background:var(--dsw-alias-label-caption)}
.dshmc-compaction-summary{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshmc-compaction-row+.dshmc-compaction-row{margin-top:0}
`, REMOTE_COMPACTION_STYLE_ID)
}
