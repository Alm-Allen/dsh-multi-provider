// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { installStyles } from '../src/client/styles.ts'
import { installGlmCodingPlanStyles } from '../src/client/glm-coding-plan/styles.ts'
import { installHubStyles } from '../src/client/hub/hub-styles.ts'
import { installKimiCodeStyles } from '../src/client/kimi-code/styles.ts'
import { installModelChecklistStyles } from '../src/client/common/model-checklist-styles.ts'
import { installPoolStyles } from '../src/client/common/styles.ts'
import { installWorkBuddyStyles } from '../src/client/workbuddy/styles.ts'

const SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/main"]'
const HUB_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/hub"]'
const CHECKLIST_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/model-checklist"]'
const POOL_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/pool"]'
const KIMI_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/kimi-code"]'
const GLM_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/glm-coding-plan"]'
const WORKBUDDY_SELECTOR = 'style[data-plugin-css="@alm-allen/dsh-multi-provider/workbuddy"]'
const tags = () => document.querySelectorAll<HTMLStyleElement>(SELECTOR)

/**
 * One sheet's text with its CSS comments removed, so a rule can be looked up by
 * the selector it declares rather than by the prose written above it.
 */
function sheetText(selector: string): string {
  const css = document.querySelector<HTMLStyleElement>(selector)?.textContent ?? ''
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/**
 * The declaration block a selector carries in one sheet, or undefined.
 *
 * The sheets are plain text, so a cascade decision ("does this hover rule
 * match that button?") can only be asserted on the selector itself. Reading a
 * rule by its exact selector keeps the assertion about the rule, not about the
 * order the declarations happen to be written in.
 */
function ruleBody(css: string, selector: string): string | undefined {
  for (const chunk of css.split('}')) {
    const [rawSelector, body] = chunk.split('{')
    if (rawSelector?.trim() === selector) return body
  }
  return undefined
}

afterEach(() => {
  for (const selector of [
    SELECTOR,
    HUB_SELECTOR,
    CHECKLIST_SELECTOR,
    POOL_SELECTOR,
    KIMI_SELECTOR,
    GLM_SELECTOR,
    WORKBUDDY_SELECTOR,
  ]) {
    for (const tag of [...document.querySelectorAll<HTMLStyleElement>(selector)]) tag.remove()
  }
})

describe('provider hub overview styles', () => {
  it('ships the overview card, the switch and the back bar as one tagged sheet', () => {
    installHubStyles()
    const css = document.querySelector<HTMLStyleElement>(HUB_SELECTOR)?.textContent ?? ''
    // The enabled-first home has enlarged cards above a three-column directory.
    expect(css).toContain('.dsh-hub-card{')
    expect(css).toContain('.dsh-hub-brand-tile{')
    expect(css).toContain('.dsh-hub-brand-art{')
    expect(css).toContain('.dsh-hub-brand-art>svg{')
    expect(css).toContain('.dsh-hub-active-grid{')
    expect(css).toContain('.dsh-hub-directory{')
    expect(css).toContain('.dsh-hub-search{')
    expect(css).toContain('.dsh-hub-searchbar{')
    expect(css).toContain('justify-content:center')
    // The switch is a sliding pill, not a native checkbox.
    expect(css).toContain('.dsh-hub-switch[aria-checked=true]')
    expect(css).toContain('.dsh-hub-switch::after')
    expect(css).toContain('.dsh-hub-detail-body .dsha-switch{')
    expect(css).toContain('.dsh-hub-detail-body .dsha-switch{appearance:none;-webkit-appearance:none;background:var(--dsw-alias-border-l3);border:0;border-radius:999px;corner-shape:round;')
    expect(css).toContain('.dsh-hub-detail-body .dsha-switch:checked::after')
    expect(css).not.toContain('.dsh-hub-sort-toggle{')
    expect(css).not.toContain('.dsh-hub-sortlist{')
    expect(css).not.toContain('.dsh-hub-drag-handle{')
    // Per-line proxy belongs to the detail page, not the default overview rows.
    expect(css).not.toContain('.dsh-hub-proxy-select{')
    expect(css).not.toContain('[data-drop-target=true]')
    // The detail page's back bar, which replaced the tab strip.
    expect(css).toContain('.dsh-hub-detail-page{')
    expect(css).toContain('.dsh-hub-detail-side{')
    expect(css).toContain('.dsh-hub-detail-sidehead{')
    expect(css).toContain('.dsh-hub-detail-sidehead .dsh-hub-backbar{')
    expect(css).toContain('.dsh-hub-detail-navbtn{')
    expect(css).toContain('.dsh-hub-detail-navbtn:hover')
    expect(css).toContain('.dsh-hub-detail-navbtn[aria-current=page]')
    expect(css).toContain('.dsh-hub-detail-main{')
    expect(css).toContain('.dsh-hub-backbar{')
    expect(css).toContain('.dsh-hub-back{')
    expect(css).toContain(':is(.dsh-hub-detail-body,.dsh-wb-modal) input[type=checkbox]:not([role=switch]){')
    expect(css).toContain('border-radius:var(--dsw-radius-xs,4px)')
    expect(css).toContain(':checked::after{')
    expect(css).toContain('M2.25 8.5L5.49732 11.7473')
    expect(ruleBody(css, ':is(.dsha-page,.dsh-wb-modal) .dsha-setting-hint')).toContain('cursor:help')
    expect(ruleBody(css, '.dsha-help-bubble')).toContain('position:fixed')
    expect(ruleBody(css, '.dsha-help-bubble')).toContain('var(--dsw-alias-tooltip-bg)')
    expect(css).not.toContain('content:attr(data-dsh-info-hint)')
    expect(css).toContain('@container provider-detail')
    // A disabled line's directory name reads as secondary.
    expect(css).toContain('[data-enabled=false]')
  })

  it('no longer carries the removed tab strip in the main sheet', () => {
    installStyles()
    const css = tags()[0]!.textContent ?? ''
    expect(css).not.toContain('.dsh-hub-tabs')
    // The overview styles live in their own sheet, installed separately.
    expect(css).not.toContain('.dsh-hub-card')
  })

  it('ships the in-row account quota block in the pool sheet', () => {
    installPoolStyles()
    const css = document.querySelector<HTMLStyleElement>(POOL_SELECTOR)?.textContent ?? ''
    // Quota follows the account, so its bar lives inside the account row.
    expect(css).toContain('.dsha-account-quota-row{')
    expect(css).toContain('.dsha-account-quota-fill{')
    expect(css).toContain('.dsha-account-quota-track{')
    // The warning/danger levels the page-level bars already use.
    expect(css).toContain('[data-level=warning]')
    expect(css).toContain('[data-level=danger]')
  })

  it('ships the shared account-pool card skeleton every line depends on', () => {
    // The roster rendered by AccountPoolSection across all providers (list, card,
    // header, identity, title, badges, details, actions) gets its layout from
    // these rules. They once lived in a per-line stylesheet and vanished with it,
    // collapsing every line's card onto itself; a compound descendant rule like
    // .dsha-account-card.dsha-account-card--kimi must not be mistaken for the
    // bare skeleton, so assert the exact bare selectors here.
    installPoolStyles()
    const css = sheetText(POOL_SELECTOR)
    for (const selector of [
      '.dsha-accounts-list',
      '.dsha-account-card',
      '.dsha-account-card.active',
      '.dsha-account-header',
      '.dsha-account-identity',
      '.dsha-account-title',
      '.dsha-badges',
      '.dsha-badge.primary',
      '.dsha-badge.active',
      '.dsha-badge.cooldown',
      '.dsha-account-details',
      '.dsha-account-actions',
    ]) {
      expect(ruleBody(css, selector), selector).toBeDefined()
    }
  })

  it('centers context states beside model marks and aligns all account protocols at the end', () => {
    installKimiCodeStyles()
    installPoolStyles()
    installHubStyles()
    expect(ruleBody(sheetText(KIMI_SELECTOR), '.dsha-context-identity')).toContain('align-items:center')
    expect(ruleBody(sheetText(KIMI_SELECTOR), '.dsha-context-state')).toContain('white-space:nowrap')
    expect(ruleBody(sheetText(KIMI_SELECTOR), '.dsha-badge')).toContain('border-radius:999px')
    const contextItem = ruleBody(sheetText(KIMI_SELECTOR), '.dsha-context-item')
    expect(contextItem).toContain('grid-template-columns:minmax(0,1fr) minmax(190px,42%)')
    expect(contextItem).not.toContain('auto')
    expect(sheetText(KIMI_SELECTOR)).not.toContain('.dsha-context-item-actions')
    const protocol = ruleBody(sheetText(POOL_SELECTOR), '.dsha-account-protocol')
    expect(protocol).toContain('order:1')
    expect(protocol).toContain('margin-left:auto')
    expect(ruleBody(sheetText(HUB_SELECTOR), '.dsha-page .dsha-account-protocol')).toContain('margin-left:0')
  })

  it('ships the shared model checklist rows in their own sheet', () => {
    installModelChecklistStyles()
    const css = document.querySelector<HTMLStyleElement>(CHECKLIST_SELECTOR)?.textContent ?? ''
    expect(css).toContain('.dsh-mcl-option{')
    expect(css).toContain('.dsh-mcl-check{')
    expect(css).toContain('.dsh-mcl-option[aria-checked=true] .dsh-mcl-check')
    expect(css).toContain('.dsh-mcl-head{')
    expect(css).toContain('.dsh-mcl-surface{')
    expect(css).toContain('.dsh-mcl-group-head{')
    expect(ruleBody(css, '.dsh-mcl')).toContain('width:100%')
    expect(css).toContain('.dsh-mcl-footer{')
    expect(css).toContain('.dsh-mcl-searchbox{')
    expect(css).toContain('svg[data-brand-color] .dsh-mbrand-color:not(.dsh-mbrand-mono){display:block}')
    expect(css).toContain('svg[data-brand-color] .dsh-mbrand-mono:not(.dsh-mbrand-color){display:none}')
  })

  it('drops the replaced chip rules from the line sheets that still carried them', () => {
    // The shared checklist owns the model rows now, so a line sheet that still
    // defined the old chip list would be carrying a rule nothing can match — the
    // same dead CSS the main sheet already shed.
    installKimiCodeStyles()
    for (const selector of [KIMI_SELECTOR]) {
      const css = document.querySelector<HTMLStyleElement>(selector)?.textContent ?? ''
      expect(css).not.toContain('.dsha-models{')
      expect(css).toContain('.dsha-context-editor{')
    }
  })

  it('keeps the filled primary button painted while the pointer is on it', () => {
    // The resting fill is .dsha-btn-primary at (0,1,0); the shared hover tint is
    // (0,3,0) and paints a ~6% wash. When the tint also matched the filled
    // button it replaced the blue outright while the label stayed white, so a
    // hovered "保存设置" read as an empty pill. The exclusion is part of the
    // selector — the same shape the shared chip uses for its pressed state — so
    // the line sheets that carry this vocabulary cannot drift apart on it.
    installKimiCodeStyles()
    for (const selector of [KIMI_SELECTOR]) {
      const css = sheetText(selector)
      // The unguarded rule is what made the fill disappear: it must be gone.
      expect(ruleBody(css, '.dsha-btn:hover:not(:disabled)')).toBeUndefined()
      const hover = ruleBody(css, '.dsha-btn:hover:not(:disabled):not(.dsha-btn-primary)')
      expect(hover).toBeDefined()
      expect(ruleBody(css, '.dsha-btn-primary')).toContain('var(--dsw-alias-button-primary-fill')
      expect(ruleBody(css, '.dsha-btn-primary:hover:not(:disabled)')).toContain('var(--dsw-alias-button-primary-hover')
    }
  })

  it('uses the DSH menu surface with a trailing check instead of a system highlight', () => {
    installKimiCodeStyles()
    const css = sheetText(KIMI_SELECTOR)
    expect(css).toContain('appearance:base-select')
    const picker = ruleBody(css, '.dsha-page select.dsha-select::picker(select)')
    expect(picker).toContain('var(--dsw-menu-surface-fill')
    expect(picker).toContain('border-radius:var(--dsw-radius-lg)')
    expect(ruleBody(css, '.dsha-page select.dsha-select option')).toContain('min-height:34px')
    expect(ruleBody(css, '.dsha-page select.dsha-select option::after')).toContain('margin-inline-start:auto')
    expect(ruleBody(css, '.dsha-page select.dsha-select option:checked::after')).toContain('background:currentColor')
  })

  it('leaves the login row its own hierarchy instead of repainting every button', () => {
    // The login row used to repaint *every* .dsha-btn inside it with the info
    // fill, which was the workaround for the hover bug above. With the hover
    // fixed, what remained was the side effect: "设备码登录" and "导入本地登录"
    // sit beside "添加账号" as the two alternative ways in, and painting all
    // three the same is what makes a row of one primary plus two secondary
    // entries read as three primaries. test/codex-local-signin-ui.test.tsx
    // already asserts the two alternatives are not dsha-btn-primary; this keeps
    // the sheet from contradicting it.
    installGlmCodingPlanStyles()
    installWorkBuddyStyles()
    for (const selector of [GLM_SELECTOR, WORKBUDDY_SELECTOR]) {
      const css = sheetText(selector)
      expect(ruleBody(css, '.dsha-account-add-actions .dsha-btn')).toBeUndefined()
      // The row itself stays: it is the flex line every provider's login entries
      // are laid out in, and it is what the codex page's shrink rule targets.
      expect(ruleBody(css, '.dsha-account-add-actions')).toBeDefined()
    }
  })

  it('gives the WorkBuddy passphrase inputs a visible field outline', () => {
    installWorkBuddyStyles()
    const css = sheetText(WORKBUDDY_SELECTOR)
    const input = ruleBody(css, '.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select')
    expect(input).toContain('background:var(--dsw-alias-bg-layer-1)')
    expect(input).toContain('border:0.5px solid var(--dsw-alias-border-l4)')
    expect(input).toContain('border-radius:var(--dsw-radius-md)')
    expect(ruleBody(css, '.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select:focus')).toContain('border-color:var(--dsw-alias-state-business-primary)')
    expect(ruleBody(css, '.dsh-hub-detail-body .dsh-wb-transfer-control>.dsha-select::placeholder')).toContain('color:var(--dsw-alias-label-tertiary)')
    expect(ruleBody(css, '.dsh-wb-modal-root')).toContain('position:fixed')
    expect(ruleBody(css, '.dsh-wb-modal')).toContain('max-height:100%')
  })
})

describe('client stylesheet installation', () => {
  it('creates exactly one marked stylesheet element', () => {
    expect(installStyles()).toBeTypeOf('function')
    expect(tags()).toHaveLength(1)
    expect(tags()[0].dataset.plugin).toBe('@alm-allen/dsh-multi-provider')
    expect(tags()[0].textContent).toContain('.dsh-codex-page')
  })

  it('is idempotent: a second install never duplicates the tag', () => {
    installStyles()
    installStyles()
    expect(tags()).toHaveLength(1)
  })

  it('never removes the stylesheet on dispose — the document owns the tag', () => {
    const dispose = installStyles()
    dispose()
    expect(tags()).toHaveLength(1)
  })

  it('restores the stylesheet after something else removed it', () => {
    installStyles()
    tags()[0]!.remove()
    expect(tags()).toHaveLength(0)
    // Any later install (a restart, a re-mounted settings page) brings it back.
    installStyles()
    expect(tags()).toHaveLength(1)
    expect(tags()[0]!.textContent).toContain('.dsh-codex-page')
  })

  it('refreshes stale content left by an older bundle', () => {
    installStyles()
    tags()[0]!.textContent = '.stale-from-old-bundle{}'
    installStyles()
    expect(tags()).toHaveLength(1)
    expect(tags()[0]!.textContent).toContain('.dsh-codex-page')
    expect(tags()[0]!.textContent).not.toContain('.stale-from-old-bundle')
  })

  it('keeps the stylesheet alive across a real Cordis restart and a stale-fiber teardown', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const root = new Context()
    const plugin = { apply: () => installStyles() }
    await root.plugin(plugin)
    expect(tags()).toHaveLength(1)

    // A plugin fiber restart (config change, dependency reload) mounts a new
    // fiber while the old one is still tearing down asynchronously.
    const fiber = root.plugin(plugin)
    await fiber
    await Promise.resolve()
    expect(tags()).toHaveLength(1)

    // The old fiber is disposed only after the new one already ran its apply —
    // the window where the previous installer's `element.remove()` disposer
    // deleted the only copy and every later install kept deduping to a no-op.
    await fiber.dispose()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(tags()).toHaveLength(1)
    expect(tags()[0]!.textContent).toContain('.dsh-codex-page')
  })

  it('recovers from the historical fiber-owned removal shape', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const root = new Context()
    // Model the previous installer verbatim: the first fiber owned the element
    // and removed it on unload, while a second fiber's install deduped to a
    // no-op disposer.
    const owning = root.plugin({
      apply: () => {
        installStyles()
        return () => document.querySelector(SELECTOR)?.remove()
      },
    })
    await owning
    expect(tags()).toHaveLength(1)
    await root.plugin({ apply: () => installStyles() })
    expect(tags()).toHaveLength(1)

    await owning.dispose()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The stale owner still takes the tag — that is the reported failure —
    // but the very next install must rebuild it instead of deduping forever.
    expect(tags()).toHaveLength(0)
    installStyles()
    expect(tags()).toHaveLength(1)
  })
})
