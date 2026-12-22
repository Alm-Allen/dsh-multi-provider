import { installPluginStyle } from '../common/plugin-style.ts'

/** Only what nothing else has: the device-code row. */
export const STYLE_ID = 'dsh-copilot-settings-style'
export function installCopilotStyles(): void {
  installPluginStyle('copilot', `
.dshcp-page{display:flex;flex-direction:column;gap:12px}
.dshcp-login{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dshcp-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;letter-spacing:.14em;padding:4px 10px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2)}
`, STYLE_ID)
}
