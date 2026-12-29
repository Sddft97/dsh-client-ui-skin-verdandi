import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const CSS = readFileSync(resolve(process.cwd(), 'src/client/verdandi.module.css'), 'utf8')

/**
 * The same stylesheet with comments stripped, for the guards that assert a rule
 * is *absent*. Each removal carries a `[P0 fix]` note naming the selector it
 * dropped, so matching the raw source would make every one of them fail.
 */
const CSS_NO_COMMENTS = CSS.replace(/\/\*[\s\S]*?\*\//g, '')

/**
 * Linear-luminance extremes of the artwork band the running status floats in,
 * measured on the real scenes with the pane veil applied (design note §15.7).
 * The status has no surface, so this band — not a slip — is its backing.
 */
const STATUS_BAND: Record<string, [number, number]> = {
  light: [0.245, 0.708],
  dark: [0.062, 0.423],
}

describe('verdandi compatibility guardrails', () => {
  it('paints the host root behind its transparent scrollbar gutter in both palettes', () => {
    expect(CSS).toMatch(/body\[data-dsh-verdandi\]\s*\{[\s\S]*?background-color:\s*#f8f2ed/)
    expect(CSS).toMatch(/body\[data-dsh-verdandi\]\[data-ds-dark-theme\]\s*\{[\s\S]*?background-color:\s*#171015/)
    expect(CSS).toMatch(/body\[data-dsh-verdandi\] > \[id='root'\]\s*\{[^}]*background:\s*transparent/)
  })

  it('keeps the zero-height better-sidebar host from creating page overflow', () => {
    const hostRule = CSS.match(/body\[data-dsh-verdandi\] \[data-dsh-better-sidebar\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(hostRule).toMatch(/background:\s*transparent/)
    expect(hostRule).toMatch(/border:\s*0/)
    expect(hostRule).toMatch(/box-shadow:\s*none/)
    expect(CSS).not.toMatch(/:is\(\[data-dsh-better-sidebar\], \[data-cordis-panel\]\)/)
  })

  it('re-establishes high-contrast host tokens inside the settings dialog', () => {
    expect(CSS).toMatch(
      /\[data-slot='sidebar\.settings'\] \[role='dialog'\]\[aria-modal='true'\][\s\S]*?--dsw-alias-label-primary: rgb\(15, 17, 21\)/,
    )
    expect(CSS).toMatch(
      /\[data-ds-dark-theme\] \[data-slot='sidebar\.settings'\] \[role='dialog'\]\[aria-modal='true'\][\s\S]*?--dsw-alias-label-primary: rgb\(245, 246, 247\)/,
    )
  })

  it('releases sidebar clipping only for its active settings portal', () => {
    expect(CSS).toMatch(
      /\[data-verdandi-pane='sidebar'\]:has\([\s\S]*?\[data-slot='sidebar\.settings'\] \[role='dialog'\]\[aria-modal='true'\][\s\S]*?\)\s*\{[\s\S]*?overflow: visible/,
    )
  })

  it('does not leak sidebar button foreground into the settings portal', () => {
    expect(CSS).toMatch(
      /\[data-verdandi-pane='sidebar'\] button:not\([\s\S]*?\[data-slot='sidebar\.settings'\] \*[\s\S]*?\)\s*\{[\s\S]*?color: inherit/,
    )
  })

  it('keeps the character inside the conversation stage instead of fixing it to the viewport', () => {
    const stageRule = CSS.match(/\.characterStage\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(stageRule).toContain('display: block !important')
    expect(CSS).toMatch(/data-verdandi-pane='conversation'\] > \.characterStage\s*\{[\s\S]*?display: block !important/)
    const figureRule = CSS.match(/\.characterFigure\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(figureRule).toContain('position: absolute')
    expect(figureRule).not.toContain('position: fixed')
  })

  it('uses paired edge figures and a hero-to-active scale transition', () => {
    expect(CSS).toMatch(/\.figureLeft\s*\{[\s\S]*?--vd-art-character-left/)
    expect(CSS).toMatch(/\.figureRight\s*\{[\s\S]*?--vd-art-character-right/)
    expect(CSS).toMatch(/\.figureLeft[\s\S]*?scale\(0\.55\)/)
    expect(CSS).toMatch(/\.figureRight[\s\S]*?scale\(0\.64\)/)
    expect(CSS).toMatch(/data-verdandi-phase='hero'[\s\S]*?scale\(0\.94\)/)
    expect(CSS).not.toMatch(/data-verdandi-modal-open[^}]*\.characterFigure[\s\S]*?opacity:\s*0/)
  })

  it('hides the composer on the trace tab and keeps its seat transparent', () => {
    expect(CSS).toMatch(/data-verdandi-view='trace'[\s\S]*?\[data-composer-seat\][\s\S]*?display: none !important/)
    expect(CSS).toMatch(/\[data-composer-seat\]\s*\{[\s\S]*?background: transparent !important/)
  })

  it('pads markdown cards without painting the whole user row', () => {
    expect(CSS).toMatch(/\[class\*='_markdown_'\][\s\S]*?padding: 14px 16px/)
    expect(CSS).toMatch(/\[class\*='_userRow'\][\s\S]*?background: transparent !important/)
    expect(CSS).toMatch(/\[class\*='_userRow'\] \[class\*='_bubble'\][\s\S]*?border:/)
    expect(CSS).toMatch(/data-ds-dark-theme[^{}]*\[class\*='_userRow'\] \[class\*='_bubble'\][\s\S]*?background: rgba\(43, 25, 31, 0\.96\) !important/)
  })

  it('keeps the workspace scene visible under a graduated legibility veil', () => {
    expect(CSS).toMatch(/\[data-phase='active'\],[\s\S]*?\[data-phase='hero'\][\s\S]*?background-color: transparent !important/)
    const conversationRule = CSS.match(/\[data-verdandi-pane='conversation'\]\s*\{([^}]*)\}/)?.[1] ?? ''
    // The artwork stays the bottom layer; the veil only compresses its range.
    expect(conversationRule).toContain('--vd-art-workspace-light')
    expect(conversationRule).toMatch(/var\(--vd-stage-veil-edge\) 0%/)
    expect(conversationRule).toMatch(/var\(--vd-stage-veil\) 9%/)
    // Both palettes carry the veil as a token, not as a hard-coded wash. The
    // light veil is a warm neutral rather than white: a white wash pushed the
    // column towards paper white and read as an overlay over the artwork.
    expect(CSS).toMatch(/--vd-stage-veil: rgba\(255, 253, 251, 0\.22\)/)
    expect(CSS).toMatch(/--vd-stage-veil: rgba\(18, 11, 15, 0\.24\)/)
    // Lighter than the original wash, which read as an overlay over the artwork,
    // but still light: a darker veil lowers the luminance behind dark ink and
    // therefore lowers its contrast.
    expect(CSS).not.toMatch(/--vd-stage-veil: rgba\(255, 253, 251, 0\.3\)/)
    // The empty-session composition is not veiled; there is no text to carry.
    const heroRule = CSS.match(/\[data-verdandi-phase='hero'\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(heroRule).toContain('--vd-stage-veil-hero')
  })

  it('keeps both conversation slot layouts transparent and above the stage', () => {
    const transparent = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-pane='conversation'\] :is\(\s*\[data-slot='conversation'\],\s*\[data-slot='main\.conversation'\] > \*,[\s\S]*?\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(transparent).toContain('background-color: transparent !important')

    const content = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-pane='conversation'\] :is\(\s*\[data-slot='conversation'\],\s*\[data-slot='main\.conversation'\] > \*\s*\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(content).toContain('position: relative')
    expect(content).toContain('z-index: 1')
  })

  it('preserves current right-panel positioning and positions only the legacy details pane', () => {
    const details = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-pane='details'\]\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(details).toContain('--vd-art-details-light')
    expect(details).not.toMatch(/(?:^|[;\s])position\s*:/)
    expect(CSS).toMatch(
      /\[data-verdandi-pane='details'\]\[data-pane='details'\]\s*\{\s*position: relative;\s*\}/,
    )
    expect(CSS_NO_COMMENTS.match(/\[data-pane=[^\]]+\]/g) ?? []).toEqual(["[data-pane='details']"])
  })

  it('uses bridal ornaments without creating interactive overlays', () => {
    expect(CSS).toMatch(/data-verdandi-decoration='sidebar-portrait'[\s\S]*?--vd-art-sidebar-bridal/)
    expect(CSS).not.toMatch(
      /data-verdandi-modal-open[^{}]*data-verdandi-decoration='sidebar-portrait'[^{}]*\{[^}]*opacity:\s*0/,
    )
    expect(CSS).not.toMatch(
      /data-verdandi-modal-open[^{}]*data-verdandi-decoration\^='sidebar-veil-corners-'[^{}]*\{[^}]*opacity:\s*0/,
    )
    expect(CSS).toMatch(/data-verdandi-decoration='header-veil'[\s\S]*?--vd-art-header-veil/)
    expect(CSS).toMatch(/data-verdandi-decoration='header-vow-crest'[\s\S]*?--vd-art-bridal-avatar-framed/)
    expect(CSS).toMatch(/data-verdandi-decoration='header-namecard'[\s\S]*?--vd-art-vow-namecard/)
    expect(CSS).toMatch(/data-verdandi-decoration='header-bridal-corners'[\s\S]*?--vd-art-bridal-floral-corner/)
    expect(CSS).toMatch(/data-verdandi-decoration='header-veil-corners'[\s\S]*?--vd-art-bridal-veil-corner/)
    expect(CSS).toMatch(/data-verdandi-decoration='composer-seal'[\s\S]*?--vd-art-vow-rings/)
    expect(CSS).toMatch(/data-verdandi-decoration='composer-seal'[\s\S]*?--vd-art-vow-seal/)
    expect(CSS).toMatch(/data-verdandi-decoration='composer-bridal-corners'[\s\S]*?--vd-art-bridal-floral-corner/)
    expect(CSS).toMatch(/data-verdandi-decoration='composer-veil-inner'[\s\S]*?--vd-art-bridal-veil-corner/)
    expect(CSS).toMatch(
      /data-verdandi-decoration='composer-veil-inner'\]::before,[\s\S]*?bottom:\s*-8px;[\s\S]*?width:\s*156px;[\s\S]*?opacity:\s*0\.68/,
    )
    expect(CSS).toMatch(/data-verdandi-decoration='sidebar-veil-corners-top'[\s\S]*?--vd-art-bridal-veil-corner/)
    expect(CSS).toMatch(/data-verdandi-decoration='workspace-lace'[\s\S]*?pointer-events: none/)
  })

  it('uses official art only in scoped structural and hero decorations', () => {
    expect(CSS).toMatch(/sidebar-sacred-tree[\s\S]*?--vd-art-official-sacred-tree/)
    expect(CSS).toMatch(/aria-selected='true'[\s\S]*?--vd-art-vow-namecard/)
    expect(CSS).toMatch(/role='treeitem'\]\[aria-expanded\]::before[\s\S]*?--vd-art-vow-namecard/)
    expect(CSS).toMatch(/role='treeitem'\]\[aria-expanded\] > :first-child[\s\S]*?--vd-art-vow-folder/)
    expect(CSS).toMatch(/aria-selected='true'\]::after[\s\S]*?--vd-art-ring-tag/)
    expect(CSS).toMatch(/data-verdandi-phase='hero'[\s\S]*?hero-chibi/)
    expect(CSS).toMatch(/hero-chibi-left'[\s\S]*?--vd-art-hero-chibi-left/)
    expect(CSS).toMatch(/hero-chibi-right'[\s\S]*?--vd-art-hero-chibi-right/)
    expect(CSS).not.toMatch(/hero-supply|补给已备好|--vd-art-barbecue/)
  })

  it('hangs the framed wedding portrait in a responsive gutter without shortening the paper card', () => {
    expect(CSS).toMatch(/assistant-avatar'[\s\S]*?--vd-art-bridal-avatar-framed/)
    expect(CSS).toMatch(/conversation\.chat\.node'\] :is\(\[class\*='_markdown_'\],\[class\$='_markdown'\],\[class\*='_markdown '\]\):has\([\s\S]*?assistant-avatar'[\s\S]*?margin-left: 0/)
    expect(CSS).not.toMatch(/assistant-avatar'[\s\S]*?margin-left:\s*[1-9]\d*px/)
    expect(CSS).toMatch(/assistant-avatar'[\s\S]*?left: -60px/)
    expect(CSS).not.toMatch(/assistant-avatar'[\s\S]*?padding-left: 76px/)
    expect(CSS).toMatch(/max-width: 840px[\s\S]*?assistant-avatar'[\s\S]*?display: none/)
  })

  it('aligns sidebar navigation and removes the selected-session wedge', () => {
    // The registered panel rows (task-board / skill-explorer / ssh) used to
    // carry their own 24px gold ring and a taller row box, which left them
    // ringed and indented beside the bare official rows. The marker now paints
    // nothing at all, so every row keeps the host's own geometry — 16px glyph,
    // 8px gap, 36px row — and the alignment comes from not overriding it.
    expect(CSS_NO_COMMENTS).not.toMatch(/\[data-verdandi-nav-entry\]/)
    expect(CSS).not.toMatch(/aria-selected='true'\]::before[\s\S]*?clip-path: polygon/)
    expect(CSS).not.toContain('left: -7px')
  })

  it('keeps header tabs flat and gives the composer a roomier bridal interior', () => {
    expect(CSS).toMatch(/data-verdandi-header[\s\S]*?\[role='tab'\][\s\S]*?background: transparent !important/)
    expect(CSS).toMatch(/data-verdandi-header[\s\S]*?\[role='tab'\][\s\S]*?border-radius: 0 !important/)
    expect(CSS).toMatch(/\[data-composer-card\]\s*\{[\s\S]*?min-height: 112px/)
  })

  it('leaves the header unclipped and stacks the dropdown row above the tabs', () => {
    // The host renders the title-row dropdowns inside the header instead of
    // portalling them, so a header `overflow: hidden` cut every header menu off
    // at the header's bottom edge. Measured with the menu open: the panel spans
    // y 43-255 inside a 76px header, and the tab row (y 50-75, later in DOM
    // order at the same default z-index) painted over its top.
    const headerRule = CSS.match(/body\[data-dsh-verdandi\] \[data-verdandi-header\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(headerRule).toMatch(/position:\s*relative/)
    // The pane lifts stay in the single digits on purpose: anything the host raises for
    // an overlay lives in the tens or hundreds, and a decoration that outranks it paints
    // over the overlay (reported: the composer seal covering the model picker). This used
    // to be 20, which was above the host's own in-header menu layer.
    const zIndex = Number(/z-index:\s*(\d+)/.exec(headerRule)?.[1])
    expect(zIndex).toBeGreaterThan(0)
    expect(zIndex).toBeLessThan(10)
    // Match the declaration, not the prose in the comment that explains it.
    expect(headerRule).not.toMatch(/(?:^|\n)\s*overflow\s*:/)
    expect(CSS).toMatch(
      /\[data-verdandi-header\] > :not\(\[data-verdandi-decoration\]\),[\s\S]*?z-index:\s*3/,
    )
    // 0.1.7 nests the header content one slot level deeper inside a
    // `display: contents` anchor, so the lift has to reach through it; otherwise
    // the veil (z-index 0) paints over the title row. The block is addressed
    // through its second selector, which is the one the real shell needs: the
    // first selector in the same list only receives the shared declarations.
    const liftRule = CSS.match(
      /\nbody\[data-dsh-verdandi\] \[data-verdandi-header\] \[data-slot='conversation\.session\.header'\] > :not\(\[data-verdandi-decoration\] \*\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(liftRule).toContain('z-index: 3')
    expect(liftRule).toContain('position: relative')
    // The title row hangs off that same anchor rather than sitting directly under
    // the header, so this rule is a descendant one as well; a `>` here matched
    // nothing on the real shell. It is written as a selector list that reaches three
    // components (and matches the trigger-bearing row structurally), because on 0.2.0
    // the nested form of the `z-index: 3` rule above is 0-3-0 and a 0-2-0 title-row
    // rule loses to it -- and the menu then paints under the tabs.
    const titleRowRule = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\] > \[class\*='_titleRow'\],([\s\S]*?)\{([^}]*)\}/,
    )?.[2] ?? ''
    expect(titleRowRule).toMatch(/z-index:\s*5/)
    expect(titleRowRule).toMatch(/letter-spacing:\s*0\.012em/)
    expect(CSS).toMatch(
      /\[data-verdandi-header\] \[data-slot='conversation\.session\.header'\] > \[class\*='_titleRow'\],/,
    )
    expect(CSS).toMatch(/\[data-verdandi-header\] > :has\(\[aria-haspopup\]\)/)
    expect(CSS).toMatch(/\[data-verdandi-header\] \[class\*='_titleRow'\]:has\(\[aria-haspopup\]\)/)
  })

  it('draws a split header control as one pill instead of two capsules', () => {
    // The host's split control is `div > button + button` (`open with <app>` plus its
    // chevron). The blanket button rule gave each half its own capsule, so the seam
    // showed a notch and two inset rings butting together.
    const group = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\] :is\(div, span\):has\(> button \+ button\):not\(\[role='tablist'\]\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(group).toMatch(/border-radius:\s*999px/)
    expect(group).toMatch(/overflow:\s*hidden/)
    expect(group).toMatch(/background:\s*rgba\(255, 253, 251, 0\.66\)/)
    const halves = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\] :is\(div, span\):has\(> button \+ button\):not\(\[role='tablist'\]\) > button\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(halves).toMatch(/border-radius:\s*0 !important/)
    expect(halves).toMatch(/box-shadow:\s*none !important/)
    expect(halves).toMatch(/background:\s*none !important/)
    // The tab list is also `button + button` and must keep its flat, unboxed look.
    expect(CSS).toMatch(/:is\(div, span\):has\(> button \+ button\):not\(\[role='tablist'\]\)/)
  })

  it('keeps skin layers out of the shell window-drag region', () => {
    // The desktop shell's top bar is an Electron drag region: the header and its rows
    // carry `-webkit-app-region: drag` and every control opts out with `no-drag`. The
    // property is inherited, so a skin layer mounted inside the header inherits `drag`
    // and re-declares the whole band -- including the area over the controls -- as
    // draggable, and a real mouse press on the overflow menu or the panel toggle starts
    // a window drag instead of reaching the button. Nothing in-page can observe that:
    // `elementFromPoint` skips these layers (they are `pointer-events: none`) and
    // CDP-injected clicks never enter the native drag path.
    // Declarations only: the rule's own comment names `-webkit-app-region: drag`.
    const declarations = CSS.replace(/\/\*[\s\S]*?\*\//g, '')
    const optOut = declarations.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\] > \[data-verdandi-decoration\],([\s\S]*?)\{([^}]*)\}/,
    )?.[2] ?? ''
    expect(optOut).toMatch(/-webkit-app-region:\s*no-drag/)
    expect(declarations).toMatch(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\]::after\s*\{[^}]*-webkit-app-region:\s*no-drag/,
    )
    // ...and exactly one deliberate exception: the handle that gives window dragging
    // back. It sits over the empty middle of the bar (left 40% / width 20%), which was
    // measured to clear every control, so it can never swallow a click.
    const strip = declarations.match(
      /\[data-verdandi-decoration='header-drag-strip'\]\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(strip).toMatch(/-webkit-app-region:\s*drag/)
    expect(strip).toMatch(/left:\s*40%/)
    expect(strip).toMatch(/width:\s*20%/)
    expect(strip).toMatch(/pointer-events:\s*none/)
    // It is the only drag declaration in the whole sheet.
    expect(declarations.match(/-webkit-app-region:\s*drag/g) ?? []).toHaveLength(1)
  })

  it('drops the character stage behind a page surface', () => {
    // The stage is `position: absolute; z-index: 0`, which beats a static page in paint
    // order -- that is how the figures ended up over the MCP connector's cards. The
    // conversation is the only occupant of `[data-slot="main"]` that carries `data-slot`
    // on the node the slot hands out; every page (plugin manager, plugin pages, task
    // board, memory page, the MCP connector's iframe host) does not. Any of them drops
    // the stage to -1: still inside this pane's stacking context (above its own
    // background) and below the page's in-flow content, so a page with its own
    // background hides the art and a page without one shows it behind the content.
    const rule = CSS.match(
      /:has\(\[data-slot='main'\] > :not\(\[data-slot\]\)\)[^{]*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(rule).toMatch(/z-index:\s*-1/)
    expect(CSS).toMatch(/:has\(\[data-slot='main'\] \[data-plugin-panel\]\)[^{]*\.characterStage/)
    expect(CSS).toMatch(/:has\(\[data-slot='main'\] \[data-plugin-detail\]\)[^{]*\.characterStage/)
    // The chat page keeps the stage at its normal level.
    expect(CSS).toMatch(/\.characterStage\s*\{[^}]*z-index:\s*0/)
  })

  it('keeps the decorative lifts below any host overlay', () => {
    // A purely decorative layer must never outrank a popover. The composer seal did:
    // it sat at z-index 5 inside a composer that the skin had lifted to 15.
    const seat = CSS.match(/body\[data-dsh-verdandi\] \[data-composer-seat\]\s*\{([^}]*)\}/)?.[1] ?? ''
    const seal = CSS.match(
      /body\[data-dsh-verdandi\] \[data-composer-card\] > \[data-verdandi-decoration='composer-seal'\]\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(Number(/z-index:\s*(\d+)/.exec(seat)?.[1])).toBeLessThan(10)
    expect(Number(/z-index:\s*(\d+)/.exec(seal)?.[1])).toBeLessThan(10)
    expect(Number(/z-index:\s*(\d+)/.exec(seal)?.[1])).toBeLessThan(Number(/z-index:\s*(\d+)/.exec(seat)?.[1]))
    // The message nodes are lifted to 2, so the composer has to stay above them.
    expect(Number(/z-index:\s*(\d+)/.exec(seat)?.[1])).toBeGreaterThan(2)
  })

  it('keeps header buttons bare like the stock shell, capsule only on the file-manager split', () => {
    // The gold capsules wrapped controls the host leaves unboxed (and anything a
    // plugin mounts into the header), so they are gone: ink colour only, the
    // host's own hover and geometry apply. The stock shell draws exactly one
    // capsule — the file-manager split control — which keeps its pill, and its
    // halves stay square and transparent inside it.
    expect(CSS).not.toMatch(/circle at 10px 50%/)
    expect(CSS).not.toMatch(/body\[data-dsh-verdandi\] \[data-verdandi-header\] button\s*\{/)
    expect(CSS).not.toMatch(
      /\[data-dsh-verdandi\]\[data-ds-dark-theme\] \[data-verdandi-header\] button\s*\{/,
    )
    expect(CSS).toMatch(
      /\[data-dsh-verdandi\]\[data-ds-dark-theme\] \[data-verdandi-header\] button:hover\s*\{[^}]*color:\s*var\(--vd-gold-light\)/,
    )
    const splitRule = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-header\] :is\(div, span\):has\(> button \+ button\):not\(\[role='tablist'\]\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(splitRule).toContain('border-radius: 999px')
    expect(splitRule).toContain('overflow: hidden')
  })

  it('reserves the second-round artwork for low-frequency interface states', () => {
    expect(CSS).toMatch(/sidebar-rail-avatar'[\s\S]*?--vd-art-q-avatar-framed/)
    expect(CSS).toMatch(/data-verdandi-details-empty[\s\S]*?details-record'[\s\S]*?--vd-art-childhood-record/)
    expect(CSS).toMatch(/aria-label='发送消息'[\s\S]*?--vd-art-sequence-sword/)
  })

  it('keeps the trajectory compact without decorative artwork overlays', () => {
    // The panel is reached through both locale spellings of its aria-label.
    const timelineRule = CSS.match(
      /:is\(\s*\[aria-label='轨迹时间线'\],\s*\[aria-label='Trajectory timeline'\]\s*\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(timelineRule).toContain('min-height: 0')
    expect(timelineRule).not.toMatch(/28vh|320px/)
    expect(CSS).not.toMatch(/data-verdandi-trace-empty|SEQUENCE ARCHIVE/)
    expect(CSS).not.toMatch(/\[aria-label='Trajectory timeline'\]::(?:before|after)/)
  })

  it('anchors the earlier-history tab to the lane edge', () => {
    // 28px wide and 50px tall: a pill radius ate half of the top and bottom
    // edges, so the trailing rounding pulled the fill off the panel border and
    // left a hairline gap along both. Square on the lane edge, the trailing side
    // on the same 6px as the row chips, and no top/bottom rules, so the fill
    // meets the panel border instead of doubling it one pixel inside.
    const earlier = CSS.match(/\[class\*='earlierHistory'\]\s*\)\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(earlier).toContain('border-radius: 0 6px 6px 0')
    expect(earlier).toContain('border-top: 0')
    expect(earlier).toContain('border-bottom: 0')
  })

  it('lays the composer statistics out on one stock row', () => {
    // The strip is the dock itself, so the slot anchor and the host's context
    // meter share one sheet; the slot anchor keeps a single flex row, detailed
    // mode's two stat anchors and compact mode's one share the same line, and the
    // live tps element keeps its stock seat at the far end via margin-left: auto.
    expect(CSS).toMatch(/\[data-composer-dock\]\s*\{[\s\S]*?margin: 3px auto 0[\s\S]*?border-radius: 12px 12px 14px 14px/)
    expect(CSS).toMatch(/\[data-composer-dock\]::before[\s\S]*?--vd-art-ring-tag/)
    expect(CSS).toMatch(/\[data-composer-dock\]::after[\s\S]*?--vd-art-official-sacred-tree/)
    expect(CSS).toMatch(/\[data-slot='conversation\.composer\.dock'\]\s*\{[\s\S]*?display: flex !important[\s\S]*?align-items: center/)
    expect(CSS).not.toMatch(/display: grid !important/)
    expect(CSS).not.toMatch(/grid-template-columns/)
    expect(CSS).not.toMatch(/\[data-slot='conversation\.composer\.dock'\] > :first-child/)
    expect(CSS).toMatch(/\[data-slot='conversation\.composer\.dock'\] > \[data-dsh-live-tps\]\s*\{[^}]*margin-left: auto/)
    expect(CSS).toMatch(/\[data-slot='conversation\.composer\.dock'\] > :not\(\[role='tooltip'\]\)[\s\S]*?margin: 0 !important/)
    expect(CSS).toMatch(/\[data-slot='conversation\.composer\.dock'\] > :not\(\[role='tooltip'\]\)[\s\S]*?background: none !important/)
    expect(CSS).toMatch(/\[data-slot='conversation\.composer\.dock'\] > \[role='tooltip'\][\s\S]*?z-index: 30/)
    // the dock's other occupant joins the same sheet instead of floating beside it
    expect(CSS).toMatch(/\[data-composer-dock\] > \*:not\(\[data-slot\]\)/)
  })

  it('switches the empty details relic to the sequence sword on the trace view', () => {
    expect(CSS).toMatch(/data-verdandi-view='trace'[\s\S]*?details-record'[\s\S]*?--vd-art-sequence-sword/)
    expect(CSS).toMatch(/data-verdandi-view='trace'[\s\S]*?SEQUENCE RELIC/)
  })

  it('does not replace xterm foreground, background, or ANSI colors', () => {
    const xtermRule = CSS.match(/:global\(\.xterm\)\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(xtermRule).toContain('border-radius')
    expect(xtermRule).not.toMatch(/(?:^|[;\s])color\s*:/)
    expect(xtermRule).not.toMatch(/background(?:-color)?\s*:/)
  })

  it('keeps host load errors readable over scenic backgrounds', () => {
    expect(CSS).toMatch(/data-verdandi-pane='conversation'[^{}]*class\*='_openError'[^{}]*\{[^}]*background:/)
    expect(CSS).toMatch(/class\*='_openError'[^{}]*\{[^}]*border-left:/)
    expect(CSS).toMatch(/data-verdandi-pane='sidebar'[^{}]*class~='cm-bal-err'[^{}]*\{[^}]*color:/)
  })

  it('does not pad the collapsed reasoning row out of its fixed host height', () => {
    // The host pins this one row to `24px + delta` under `contain: size layout`
    // while its DisclosureRow child is that same height, so any vertical padding
    // shrinks the content box below the row and pushes it 5px off centre with
    // its bottom edge outside the slip.
    const collapsed = CSS.match(
      /\[data-variant='think'\]:not\(\[data-expanded\]\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(collapsed).toContain('justify-content: center')
    expect(collapsed).toContain('padding-block: 0')

    // The expanded disclosure is content-sized and keeps its breathing room.
    const base = CSS.match(/\[data-variant='think'\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(base).toContain('padding: 5px 9px')
  })

  it('keeps the workspace-row controls bare with skin ink only', () => {
    // The stock shell draws chips nowhere on the workspace rows (its own chip on
    // the new-session row is the host's), so the slip capsule is gone: ink and
    // label aliases only, and the backdrop-filter fallback lost its subject.
    const chipRule = CSS.match(
      /\[class\*='_heroWorkspaceRow'\],\s*\[class\*='_workspaceRow'\]\s*\)\s*:is\(button, \[role='button'\]\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(chipRule).toContain('color: var(--vd-ink) !important')
    expect(chipRule).toContain('--dsw-alias-label-primary: var(--vd-ink)')
    expect(chipRule).not.toMatch(/border-radius: 999px/)
    expect(chipRule).not.toMatch(/background:/)
    expect(chipRule).not.toMatch(/backdrop-filter/)
    // Controls at any depth: the slot system wraps every seat in a
    // `display: contents` div, so a `> *` rule would paint an invisible box.
    expect(CSS).not.toMatch(/\[class\*='_heroWorkspaceRow'\][\s\S]{0,80}>\s*\*\s*\{/)
    expect(CSS).not.toMatch(/@supports not \(\(backdrop-filter[\s\S]*?_heroWorkspaceRow/)
  })

  it('re-tints the host running indicator instead of restating its copy', () => {
    // dsh 0.2.0 mounts the live status as a node of its own — `[data-chat-running]`,
    // with the whale tail and a TextShimmer sweep for the motion — and paints it
    // from two tokens, so the skin's whole contribution is those two colours.
    expect(CSS_NO_COMMENTS).not.toMatch(/_turnStatus/)

    const ink = CSS.match(/body\[data-dsh-verdandi\] \[data-chat-running\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(ink).toContain('--dsw-alias-label-deep-diving: var(--vd-bare-ink)')
    // The band is the soft crimson, not the deep one: deep crimson sits only
    // 1.52x away from the near-black ink and reads as one more shade of black on
    // the light artwork, while soft crimson steps 3.5x / 4.0x away.
    expect(ink).toContain('--dsw-alias-label-deep-diving-shimmer: var(--vd-crimson-soft)')

    // One token covers both palettes — `--vd-crimson-soft` already flips with them
    // — so a second dark rule would only be another place to drift.
    expect(CSS_NO_COMMENTS).not.toMatch(/\[data-ds-dark-theme\] \[data-chat-running\]/)

    // The copy swap and the hand-drawn hairline are gone: the sweep the user sees
    // is the host's own. Restating the copy under a marker the 0.2.0 shell never
    // grows is exactly what failed silently there.
    expect(CSS_NO_COMMENTS).not.toMatch(/薇儿烧烤中|Verdandi is grilling/)
    expect(CSS_NO_COMMENTS).not.toMatch(/verdandi-status-sweep/)

    // Nothing paints the old marker, so the hook must not project it either.
    expect(CSS_NO_COMMENTS).not.toMatch(/\[data-verdandi-running\]/)

    // The label itself only keeps the host's halo off.
    expect(CSS).toMatch(/\[data-turn-process\] \[class\*='_label'\]\s*\{[^}]*text-shadow:\s*none/)
    // The rejected halo was a multi-layer glow in the paper colour.
    expect(CSS).not.toMatch(/text-shadow:[^;]*var\(--vd-slip-solid\)/)
    expect(CSS).not.toMatch(/\[data-verdandi-pane='conversation'\]::(?:before|after)/)
    expect(CSS).not.toMatch(/-webkit-text-stroke/)
  })

  it('collapses only empty command views and restores the row when content arrives', () => {
    const style = document.createElement('style')
    style.textContent = CSS
    const row = document.createElement('div')
    row.dataset.chatFlowKind = 'command'
    row.innerHTML = `<div data-slot="conversation.chat.node"><div class="host_callRow">
      <div data-slot="conversation.chat.commandview" style="display:contents"></div>
    </div></div>`
    const view = row.querySelector('[data-slot="conversation.chat.commandview"]')!
    document.head.append(style)
    document.body.append(row)
    document.body.setAttribute('data-dsh-verdandi', '')
    try {
      expect(getComputedStyle(row).display).toBe('none')
      view.textContent = 'Command result'
      expect(getComputedStyle(row).display).not.toBe('none')
      view.replaceChildren(document.createElement('button'))
      expect(getComputedStyle(row).display).not.toBe('none')
      view.replaceChildren()
      row.dataset.chatFlowKind = 'tool'
      expect(getComputedStyle(row).display).not.toBe('none')
    } finally {
      row.remove()
      style.remove()
      document.body.removeAttribute('data-dsh-verdandi')
    }
  })

  it('stops the archive bar tokens at the collapsed header', () => {
    // Every tool card wraps its expanded body in `*_bodyWrap`, and that body
    // paints the host's (light) code surface. Leaving it with the bar's
    // light-on-dark tokens made the whole expanded card unreadable.
    const reset = CSS.match(
      /\[class\*='_callRow'\],\s*\[class\*='_retryRow'\]\s*\)\s*\[class\*='_bodyWrap'\]\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(reset).toContain('color: var(--vd-ink)')
    expect(reset).toContain('--dsw-alias-label-primary: var(--vd-ink)')
    expect(reset).toContain('--dsw-alias-label-tertiary: var(--vd-ink-meta)')

    // The bar itself keeps its light-on-dark palette for the header.
    const bar = CSS.match(
      /\[class\*='_callRow'\],[\s\S]{0,80}?\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(bar).toContain('--dsw-alias-label-primary: #fff8f4')
  })

  it('drops the dead produced-files label selector', () => {
    // `_producedLabel` and `_producedMore` appear nowhere in the shipped dsh
    // 0.1.7 host (checked against the app bundle), so the rule could only ever
    // paint nothing. It is gone rather than kept as a guess.
    expect(CSS_NO_COMMENTS).not.toMatch(/_producedLabel/)
    expect(CSS_NO_COMMENTS).not.toMatch(/_producedMore/)
  })

  it('carries every bare transcript row on a slip surface', () => {
    const slipRule = CSS.match(
      /\[data-verdandi-pane='conversation'\] :is\(\s*\[data-verdandi-slip\],[\s\S]*?\)\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(slipRule).toContain('background: var(--vd-slip)')
    expect(slipRule).toContain('--dsw-alias-label-tertiary: var(--vd-ink-meta)')
    expect(slipRule).toContain('backdrop-filter: blur(7px)')
    expect(slipRule).toContain('backdrop-filter')
    // The context / tool-change notice and the turn triggers are bare host rows
    // inside the same family: the notice is marked at runtime through
    // `[data-context-source]` / `[data-context-summary]`, the trigger carries its
    // own `data-turn-trigger`.
    // The trigger and the user-echo clock share the surface but not the furniture:
    // the hover-revealed rows must not carry a box the host has to re-flow.
    const paintOnly = CSS.match(/\[data-verdandi-pane='conversation'\] :is\(\s*\[data-clock='start'\],[\s\S]*?\)\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(paintOnly).toContain('background: var(--vd-slip)')
    expect(paintOnly).not.toMatch(/(margin|padding|width|height|border):/)
    expect(CSS).toMatch(/\[data-verdandi-pane='conversation'\] :is\(\s*\[data-verdandi-slip\],\s*\[class\*='_turnErrorRow'\]/)

    // Turn chrome the host draws without any surface must be covered too.
    expect(CSS).toMatch(/\[class\*='_turnErrorTitle'\]\s*\{\s*color: var\(--vd-danger\) !important/)
    expect(CSS).toMatch(/\[class\*='_maxTokensTitle'\]\s*\{\s*color: var\(--vd-warn\) !important/)
    expect(CSS).toMatch(/\[class\*='_turnErrorCode'\]\s*\{[\s\S]*?background: color-mix/)
    // The running status is a chapter rule, not a pill: no fill of its own, a gold
    // hairline under it, and the copy keeps a fading wash because bare ink over the
    // artwork's darkest band measures 1.14:1.
    // The process row is painted, never resized: the host owns its box, and a
    // margin, padding, width or height here re-flows the transcript and moves the
    // row under the pointer. The gold rule that marked the running row is gone
    // with the marker it rode (see the running-status test below), so a long
    // transcript is not cut into strips by a rule under every finished turn.
    const processRule = CSS.match(
      /body\[data-dsh-verdandi\] \[data-verdandi-pane='conversation'\] \[data-turn-process\]\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(processRule).toContain('background: none')
    expect(processRule).not.toMatch(/(margin|padding|width|height):/)
    expect(CSS_NO_COMMENTS).not.toMatch(/\[data-verdandi-running\]/)
    expect(CSS).toMatch(/\[data-turn-process\] \[class\*='_label'\]\s*\{[\s\S]*?background-image: linear-gradient/)
    // The tail row is painted, never resized: the host fades it in on hover, so a
    // changed box moves the buttons under the pointer and the two states fight.
    expect(CSS).toMatch(
      /\[data-turn-tail\] \[class\*='_actions'\]:has\(\s*\[class\*='_time'\]\s*\)\s*\{[\s\S]*?background: var\(--vd-slip\)/,
    )
    expect(CSS).not.toMatch(/\[data-turn-tail\] \[class\*='_actions'\]\s*\{[\s\S]{0,200}?padding:/)
    expect(CSS).not.toMatch(/\[data-turn-tail\] \[class\*='_actions'\]\s*\{[\s\S]{0,200}?width:/)

    // The user-echo clock row is the tail's twin on the other side of the turn,
    // and the reason it is painted, never resized, is the same one: the host
    // reveals it on hover, so a changed box slides the buttons under the pointer.
    const echoRule = CSS.match(/\[data-verdandi-pane='conversation'\] \[data-clock='start'\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(echoRule).toContain('background: var(--vd-slip)')
    expect(echoRule).toContain('border-radius: 999px')
    expect(echoRule).not.toMatch(/(margin|width|height|border):/)
    expect(echoRule).not.toMatch(/padding-(right|top|bottom):/)
    expect(echoRule.match(/padding-left:\s*[\d.]+px/g) ?? []).toHaveLength(1)
    expect(CSS).not.toMatch(/\[data-clock='start'\]\s*\{[^}]{0,200}?(margin|padding-right|padding-top|padding-bottom|width|height):/)

    // The trigger row's own hover must not fall back to the host's 7.5% tint:
    // that token replaces the host's opaque card fill, so the row would go
    // transparent exactly while the pointer is on it.
    const triggerRule = CSS.match(/\[data-verdandi-pane='conversation'\] \[data-turn-trigger\]\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(triggerRule).toContain('background: var(--vd-slip)')
    expect(triggerRule).not.toMatch(/(margin|padding|width|height|border):/)
    expect(CSS).toMatch(
      /\[data-verdandi-pane='conversation'\] \[data-turn-trigger\]:hover\s*\{[^}]*background: var\(--vd-slip-solid\)/,
    )

    // And the ratio has to survive without compositing help.
    expect(CSS).toMatch(
      /@supports not \(\(backdrop-filter: blur\(4px\)\) or \(-webkit-backdrop-filter: blur\(4px\)\)\)[\s\S]*?background: var\(--vd-slip-solid\)/,
    )
    expect(CSS).toMatch(
      /@supports not \(\(backdrop-filter: blur\(4px\)\) or \(-webkit-backdrop-filter: blur\(4px\)\)\)[\s\S]*?\[data-clock='start'\][\s\S]*?background: var\(--vd-slip-solid\)/,
    )
    expect(CSS).toMatch(/@media \(prefers-contrast: more\)[\s\S]*?--vd-stage-veil: rgba\(255, 253, 251, 0\.34\)/)
    expect(CSS).toMatch(/@media \(forced-colors: active\)[\s\S]*?background: Canvas/)
  })
})

/** Relative luminance of an opaque sRGB triple, per WCAG 2.1. */
function luminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const scaled = value / 255
    return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(foreground: [number, number, number], background: [number, number, number]): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

function hex(value: string): [number, number, number] {
  const digits = value.replace('#', '')
  return [0, 2, 4].map((offset) => Number.parseInt(digits.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ]
}

function rgba(value: string): { rgb: [number, number, number]; alpha: number } {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? []
  return { rgb: [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0], alpha: parts[3] ?? 1 }
}

/** Alpha-composite `top` over an opaque `bottom`. */
function over(
  top: { rgb: [number, number, number]; alpha: number },
  bottom: [number, number, number],
): [number, number, number] {
  return top.rgb.map((channel, index) =>
    Math.round(channel * top.alpha + (bottom[index] ?? 0) * (1 - top.alpha)),
  ) as [number, number, number]
}

/**
 * The workspace artwork contains near-black shelves and near-white window light
 * in the same frame, so the declared floor has to hold against both extremes.
 * A regression here means real text on the real background is unreadable.
 */
describe('verdandi legibility contrast floor', () => {
  const blocks: Array<[string, string]> = [
    ['light', CSS.match(/body\[data-dsh-verdandi\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''],
    ['dark', CSS.match(/body\[data-dsh-verdandi\]\[data-ds-dark-theme\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''],
  ]
  const EXTREMES: Array<[string, [number, number, number]]> = [
    ['darkest artwork pixel', [0, 0, 0]],
    ['brightest artwork pixel', [255, 255, 255]],
  ]

  const token = (block: string, name: string) =>
    block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim() ?? ''

  for (const [palette, block] of blocks) {
    it(`holds 4.5:1 for ${palette} slip text over both artwork extremes`, () => {
      expect(block).not.toBe('')
      const slip = rgba(token(block, '--vd-slip'))
      const slipSolid = hex(token(block, '--vd-slip-solid'))
      const inks: Array<[string, [number, number, number]]> = [
        ['ink', hex(token(block, '--vd-ink'))],
        ['ink-meta', hex(token(block, '--vd-ink-meta'))],
        ['danger', hex(token(block, '--vd-danger'))],
        ['warn', hex(token(block, '--vd-warn'))],
      ]

      for (const [label, background] of EXTREMES) {
        for (const [inkName, ink] of inks) {
          expect(
            contrast(ink, over(slip, background)),
            `${palette} ${inkName} on slip over ${label}`,
          ).toBeGreaterThanOrEqual(4.5)
          expect(
            contrast(ink, slipSolid),
            `${palette} ${inkName} on solid slip fallback`,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }

      // The running status sits on the artwork with no surface at all, so it is
      // checked against the band it actually floats in. Those extremes are
      // measured on the real scenes (design note §15.7), in linear luminance.
      // The skin paints that ink with `--vd-bare-ink` (the host's running-status
      // node reads it through `--dsw-alias-label-deep-diving`), so this is the
      // running status's own contract, not an unrelated token's.
      const [bandMin, bandMax] = STATUS_BAND[palette] ?? [0, 0]
      const ratioOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const statusInk = luminance(hex(token(block, '--vd-bare-ink')))
      const worst = statusInk <= bandMin
        ? ratioOf(statusInk, bandMin)
        : statusInk >= bandMax
          ? ratioOf(statusInk, bandMax)
          : Math.min(ratioOf(statusInk, bandMin), ratioOf(statusInk, bandMax))

      if (palette === 'light') {
        expect(worst, 'light status ink over the measured band').toBeGreaterThanOrEqual(4.5)
      } else {
        // Dark cannot reach AA here: over that band the best possible single ink
        // measures 2.05:1, so this pins the regression floor rather than a pass.
        expect(worst, 'dark status ink over the measured band').toBeGreaterThanOrEqual(1.9)
      }
    })
  }
})
