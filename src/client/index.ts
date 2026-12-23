/**
 * Verdandi / White Vow presentation skin.
 *
 * The runtime owns only reversible data attributes, a decorative stage inside
 * the conversation pane, and layout measurements used by that stage. It does
 * not register services or participate in model requests.
 */
import type { Context } from '@deepseek-ai/cordis'
import {
  DETAILS_ART_DARK,
  DETAILS_ART_LIGHT,
  SWORD_CREST,
} from './art.js'
import {
  BRIDAL_AVATAR_FRAMED,
  BRIDAL_FLORAL_CORNER,
  BRIDAL_VEIL_CORNER,
  CHILDHOOD_RECORD,
  HERO_CHIBI_LEFT,
  HERO_CHIBI_RIGHT,
  OFFICIAL_SACRED_TREE,
  Q_AVATAR,
  Q_AVATAR_FRAMED,
  RING_TAG,
  SEQUENCE_SWORD,
  SIDEBAR_BRIDAL_CG,
  STAGE_FIGURE_LEFT,
  STAGE_FIGURE_RIGHT,
  VOW_AVATAR_FRAME,
  VOW_FOLDER_ICON,
  VOW_NAMECARD,
  VOW_RINGS,
  WEDDING_AVATAR,
  WORKSPACE_SCENE_DARK,
  WORKSPACE_SCENE_LIGHT,
} from './stage-art.generated.js'
import {
  COMPOSER_LACE,
  HEADER_VEIL,
  INVITATION_LACE,
  SIDEBAR_FRAME,
  VOW_SEAL,
} from './ornaments.js'
import css from './verdandi.module.css'

const SKIN_ATTR = 'data-dsh-verdandi'
const REGION_ATTR = 'data-verdandi-pane'
const WORKSPACE_ATTR = 'data-verdandi-workspace'
const MODAL_ATTR = 'data-verdandi-modal-open'
const SIDEBAR_SIZE_ATTR = 'data-verdandi-sidebar-size'
const CONVERSATION_PHASE_ATTR = 'data-verdandi-phase'
const CONVERSATION_VIEW_ATTR = 'data-verdandi-view'
const DETAILS_EMPTY_ATTR = 'data-verdandi-details-empty'
const SLIP_ATTR = 'data-verdandi-slip'
/**
 * The host mounts its running status as a node of its own and paints it from its
 * own pieces (a whale mark and a TextShimmer sweep). This skin takes that line
 * over completely — icon, copy and sweep — so every name below is the skin's; the
 * only host identifiers involved are its `data-chat-running` marker and the
 * running phrase itself.
 *
 * `RUNNING_PREFIX` is the whole contract: a phrase we know buys the replacement,
 * an unknown one (a locale nobody wrote a prefix for) leaves the host's own line
 * exactly as it is rather than half-replaced. The skin's phrase and the host's
 * live-region string are the same words, so assistive tech keeps hearing the
 * host's own localization while the paint is ours.
 */
const RUNNING_HOST_SELECTOR = '[data-chat-running]'
const RUNNING_BAR_ATTR = 'data-verdandi-running-bar'
const RUNNING_LINE_ATTR = 'data-verdandi-running-line'
const RUNNING_ICON_ATTR = 'data-verdandi-running-icon'
const RUNNING_COPY_ATTR = 'data-verdandi-running-copy'
const RUNNING_LIVE_ATTR = 'data-verdandi-running-a11y'
const RUNNING_PREFIX: Record<string, string> = {
  '深度求索中': '薇儿烧烤中',
  'Deep diving': 'Verdandi is grilling',
}
/**
 * The session header strip, in probe order. dsh 0.1.7 renders
 * `<div data-slot='conversation.header' style='display:contents'><header>` and
 * keeps `conversation.session.header` for the `display:contents` anchor that
 * holds the title row and the tabs inside that header, so the old
 * `[data-slot='conversation.session.header'] > header` child no longer exists.
 * The three candidates are probed one at a time rather than as one comma list:
 * a list resolves by document order, which picks the earlier anchor over its own
 * header, and the anchor carries neither its own paint nor a box.
 */
const HEADER_SELECTORS = [
  "[data-slot='conversation.header'] > header",
  "[data-slot='conversation.session.header'] > header",
  "[data-slot='conversation.session.header']:has(> header)",
] as const
const STAGE_SELECTOR = '[data-verdandi-stage]'
const DECORATION_SELECTOR = '[data-verdandi-decoration]'
const LEGACY_SELECTOR = '[data-verdandi-sidebar-card], [data-verdandi-wedding], [data-verdandi-chrome]'
const THEME_SOURCE = '@hjbztlbr/dsh-client-ui-skin-verdandi'
const OWNED_HOOKS = [
  'data-verdandi-header',
  'data-verdandi-new-session',
  'data-verdandi-nav-entry',
  'data-verdandi-sidebar-action',
  RUNNING_BAR_ATTR,
  DETAILS_EMPTY_ATTR,
] as const

/**
 * Markers for transcript rows the host renders as bare metadata over the scenic
 * workspace. The context/tool-change notice keeps its own class hash on the row
 * root, so it is hooked through the disclosure's two semantic attributes; the
 * system prompt only exposes its body, which is why every marker is resolved
 * through the node seat below.
 */
const SLIP_MARKER_SELECTOR = "[data-system-prompt-body], [data-context-source], [data-context-summary]"

type ThemeTokenPair = {
  light: string
  dark: string
}

type ThemeRuntimeLike = {
  overrideTokens(source: string, tokens: Record<string, ThemeTokenPair>): () => void
}

const THEME_TOKENS: Record<string, ThemeTokenPair> = {
  '--dsw-alias-brand-primary': { light: '#8e2438', dark: '#e4cfa0' },
  '--dsw-alias-button-primary-fill': { light: '#8e2438', dark: '#e4cfa0' },
  '--dsw-alias-button-primary-fill-active': { light: '#651a2b', dark: '#c6a767' },
  '--dsw-alias-button-primary-fill-hover': { light: '#752033', dark: '#f0ddb1' },
  '--dsw-alias-label-primary-inverted': { light: '#fffdfb', dark: '#25151b' },
}

const ASSET_PROPERTIES = {
  '--vd-art-sidebar-bridal': SIDEBAR_BRIDAL_CG,
  '--vd-art-workspace-light': WORKSPACE_SCENE_LIGHT,
  '--vd-art-workspace-dark': WORKSPACE_SCENE_DARK,
  '--vd-art-sword-crest': SWORD_CREST,
  '--vd-art-header-veil': HEADER_VEIL,
  '--vd-art-sidebar-frame': SIDEBAR_FRAME,
  '--vd-art-invitation-lace': INVITATION_LACE,
  '--vd-art-vow-seal': VOW_SEAL,
  '--vd-art-composer-lace': COMPOSER_LACE,
  '--vd-art-character-left': STAGE_FIGURE_LEFT,
  '--vd-art-character-right': STAGE_FIGURE_RIGHT,
  '--vd-art-official-sacred-tree': OFFICIAL_SACRED_TREE,
  '--vd-art-vow-avatar-frame': VOW_AVATAR_FRAME,
  '--vd-art-wedding-avatar': WEDDING_AVATAR,
  '--vd-art-bridal-avatar-framed': BRIDAL_AVATAR_FRAMED,
  '--vd-art-vow-rings': VOW_RINGS,
  '--vd-art-ring-tag': RING_TAG,
  '--vd-art-vow-namecard': VOW_NAMECARD,
  '--vd-art-hero-chibi-left': HERO_CHIBI_LEFT,
  '--vd-art-hero-chibi-right': HERO_CHIBI_RIGHT,
  '--vd-art-childhood-record': CHILDHOOD_RECORD,
  '--vd-art-sequence-sword': SEQUENCE_SWORD,
  '--vd-art-q-avatar': Q_AVATAR,
  '--vd-art-q-avatar-framed': Q_AVATAR_FRAMED,
  '--vd-art-bridal-floral-corner': BRIDAL_FLORAL_CORNER,
  '--vd-art-bridal-veil-corner': BRIDAL_VEIL_CORNER,
  '--vd-art-vow-folder': VOW_FOLDER_ICON,
  '--vd-art-details-light': DETAILS_ART_LIGHT,
  '--vd-art-details-dark': DETAILS_ART_DARK,
} as const

const layoutProperties = [
  '--vd-character-floor',
  '--vd-conversation-header-height',
] as const

/**
 * Region candidates, most specific first.
 *
 * The legacy `data-pane` attributes come last on purpose. They are not the
 * host's own: community shims stamp them onto the modern shell's layout columns
 * (`[class*="centerCol"] → data-pane="conversation"` and friends), so on a
 * 0.2+ shell they name the whole column rather than the conversation root or
 * the right panel. Resolving through them painted the workspace treatment over
 * plugin pages and decorated a collapsed right column. They stay as the
 * fallback for pre-0.2 shells, the only layout they actually describe.
 */
const REGION_SELECTORS = {
  sidebar: ["[class*='_sidebarCol']", ":has(> [data-slot='sidebar'])", "[data-pane='sidebar']"],
  conversation: ["[data-slot='main.conversation'] > *", ":has(> [data-slot='conversation.header'])", "[data-pane='conversation']"],
  details: ['[data-sidebar-right-panel]', "[data-slot='rightbar'] > *", "[data-pane='details']"],
} as const
const LEGACY_PANE_SELECTOR = /^\[data-pane='/
/** A shell that mounts its panes under slot anchors; the legacy attributes are shim artefacts there. */
const MODERN_SHELL_SELECTOR = "[data-slot='main']"
type RegionName = keyof typeof REGION_SELECTORS
type Regions = Record<RegionName, HTMLElement | null>

function resolveRegions(): Regions {
  const modernShell = document.querySelector(MODERN_SHELL_SELECTOR) !== null
  const regions = {} as Regions
  for (const name of Object.keys(REGION_SELECTORS) as RegionName[]) {
    let found: HTMLElement | null = null
    for (const selector of REGION_SELECTORS[name]) {
      if (modernShell && LEGACY_PANE_SELECTOR.test(selector)) continue
      found = Array.from(document.querySelectorAll<HTMLElement>(selector))
        .find((element) => window.getComputedStyle(element).display !== 'contents') ?? null
      if (found) break
    }
    // The right panel stays mounted as a transparent overlay while closed, and a
    // fallback region may be the column that holds it rather than the panel.
    if (name === 'details') {
      const panel = found === null
        ? null
        : found.matches('[data-sidebar-right-panel]')
          ? found
          : found.querySelector<HTMLElement>('[data-sidebar-right-panel]')
      if (!isRendered(found) || (panel !== null && !panel.hasAttribute('data-sidebar-right-open'))) {
        found = null
      }
    }
    regions[name] = found
  }
  return regions
}

function headerElement(root: ParentNode | null): HTMLElement | null {
  if (!root) return null
  for (const selector of HEADER_SELECTORS) {
    const header = root.querySelector<HTMLElement>(selector)
    if (header) return header
  }
  return null
}

function isRendered(element: HTMLElement | null): element is HTMLElement {
  if (!element || element.hidden || element.getAttribute('aria-hidden') === 'true') return false
  const style = window.getComputedStyle(element)
  return style.display !== 'none' && style.visibility !== 'hidden'
}

/**
 * The host's own running phrase, read off the deepest element that carries it.
 * Text, not a class name: the host's CSS-module names are build hashes and its
 * markup is an implementation detail, while the phrase is the one thing the
 * replacement has to recognise anyway.
 */
function runningPhraseNode(host: Element): { node: Element; phrase: string } | null {
  let found: Element | null = null
  let phrase = ''
  for (const node of host.querySelectorAll('*')) {
    // our own line carries the phrase too (its live region repeats it verbatim),
    // so it must never be mistaken for the host's label
    if (node.closest(`[${RUNNING_LINE_ATTR}]`) !== null) continue
    if (node.children.length !== 0) continue
    const text = (node.textContent ?? '').trim()
    for (const candidate of Object.keys(RUNNING_PREFIX)) {
      // the host's live region carries the bare phrase and its label carries the
      // phrase plus the live timer, so the longest match is the label
      const longest = found === null ? 0 : ((found.textContent ?? '').trim().length)
      if (text.startsWith(candidate) && text.length > longest) {
        found = node
        phrase = candidate
      }
    }
  }
  return found === null ? null : { node: found, phrase }
}

function removeLegacyNodes(): void {
  for (const node of document.querySelectorAll<HTMLElement>(LEGACY_SELECTOR)) node.remove()
}

/**
 * True when the shell's own top bar is a native window-drag region. Chromium reports
 * `drag` where the host enables it (macOS today) and the initial `none` where it does
 * not -- the host's own rules are gated on `[data-platform="darwin"]`, so a platform
 * whose window has a native title bar never gets one. A value the environment cannot
 * report at all (jsdom in the tests computes no such property) counts as "assume drag"
 * so fixtures keep describing the macOS shape.
 */
function shellUsesDragRegion(header: HTMLElement | null): boolean {
  if (!header) return false
  const region = (getComputedStyle(header) as CSSStyleDeclaration & { webkitAppRegion?: string }).webkitAppRegion
  return region === 'drag' || region === '' || region == null
}

function ensureDecoration(parent: HTMLElement | null, part: string): HTMLElement | null {
  if (!parent) return null
  let decoration = parent.querySelector<HTMLElement>(`:scope > [data-verdandi-decoration='${part}']`)
  if (decoration) return decoration

  decoration = document.createElement('div')
  decoration.dataset.verdandiDecoration = part
  decoration.setAttribute('aria-hidden', 'true')
  parent.append(decoration)
  return decoration
}

function ensureWeddingDecorations(
  sidebar: HTMLElement | null,
  conversation: HTMLElement | null,
  details: HTMLElement | null,
): void {
  const sidebarRoot = sidebar?.querySelector<HTMLElement>("[data-slot='sidebar']") ?? sidebar
  ensureDecoration(sidebarRoot, 'sidebar-portrait')
  ensureDecoration(sidebarRoot, 'sidebar-sacred-tree')
  ensureDecoration(sidebarRoot, 'sidebar-rail-avatar')
  ensureDecoration(sidebarRoot, 'sidebar-veil-corners-top')
  ensureDecoration(sidebarRoot, 'sidebar-veil-corners-bottom')
  ensureDecoration(conversation, 'workspace-lace')
  const header = headerElement(conversation)
  ensureDecoration(header, 'header-veil')
  ensureDecoration(header, 'header-namecard')
  ensureDecoration(header, 'header-bridal-corners')
  ensureDecoration(header, 'header-veil-corners')
  ensureDecoration(header, 'header-vow-crest')
  // The shell's top bar is an Electron window-drag region and `-webkit-app-region` is
  // inherited, so every layer above inherits `drag` (which is what swallowed real
  // clicks on the controls) and, once they opt out with `no-drag`, they carve the
  // whole band out of the shell's own drag region. This strip gives dragging back
  // where the skin is decoration only: the empty middle of the bar, centred on the
  // crest, clear of every control.
  //
  // Only where the shell actually uses that mechanism, though: its own drag-region
  // rules are platform-gated (`[data-platform="darwin"]`), and a platform whose window
  // has a native title bar leaves `-webkit-app-region` unused. Inventing a drag band
  // there could swallow clicks in an area the host never reserved.
  if (shellUsesDragRegion(header)) {
    ensureDecoration(header, 'header-drag-strip')
  } else {
    header?.querySelector(`:scope > [data-verdandi-decoration='header-drag-strip']`)?.remove()
  }

  const composer = conversation?.querySelector<HTMLElement>('[data-composer-card]') ?? null
  ensureDecoration(composer, 'composer-seal')
  ensureDecoration(composer, 'composer-bridal-corners')
  ensureDecoration(composer, 'composer-veil-inner')
  ensureDecoration(composer, 'hero-chibi-left')
  ensureDecoration(composer, 'hero-chibi-right')
  ensureDecoration(details, 'details-record')

  // One avatar per assistant node, on the node's own body only. dsh 0.1.7 renders
  // the reasoning block (`[class*='thinkBody']`) and the folded work-steps group
  // (`[data-step-process-body]`) inside the transcript as well, and both contain
  // markdown of their own; decorating those puts a second and third avatar inside
  // the expanded blocks, where the skin never meant to draw one.
  for (const markdown of conversation?.querySelectorAll<HTMLElement>(
    "[data-chat-flow-kind='assistant-step'] [data-slot='conversation.chat.node'] :is([class*='_markdown_'],[class$='_markdown'],[class*='_markdown '])",
  ) ?? []) {
    if (markdown.closest("[class*='thinkBody'], [data-step-process-body]")) continue
    ensureDecoration(markdown, 'assistant-avatar')
  }
}

function ensureCharacterStage(conversation: HTMLElement): HTMLElement {
  let stage = conversation.querySelector<HTMLElement>(`:scope > ${STAGE_SELECTOR}`)
  if (
    stage
    && stage.querySelector("[data-verdandi-figure='left']")
    && stage.querySelector("[data-verdandi-figure='right']")
  ) {
    return stage
  }

  stage?.remove()

  for (const stale of document.querySelectorAll<HTMLElement>(STAGE_SELECTOR)) stale.remove()

  stage = document.createElement('div')
  stage.dataset.verdandiStage = ''
  stage.className = css.characterStage ?? 'verdandiCharacterStage'
  stage.setAttribute('aria-hidden', 'true')

  const leftFigure = document.createElement('div')
  leftFigure.dataset.verdandiFigure = 'left'
  leftFigure.className = `${css.characterFigure ?? 'verdandiCharacterFigure'} ${css.figureLeft ?? 'verdandiFigureLeft'}`

  const rightFigure = document.createElement('div')
  rightFigure.dataset.verdandiFigure = 'right'
  rightFigure.className = `${css.characterFigure ?? 'verdandiCharacterFigure'} ${css.figureRight ?? 'verdandiFigureRight'}`

  stage.append(leftFigure, rightFigure)
  conversation.prepend(stage)
  return stage
}

function clearOwnedHooks(root: Document | HTMLElement = document): void {
  for (const attribute of OWNED_HOOKS) {
    if (root instanceof HTMLElement) root.removeAttribute(attribute)
    for (const element of root.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
      element.removeAttribute(attribute)
    }
  }
}

function releaseRegion(region: HTMLElement): void {
  clearOwnedHooks(region)
  region.removeAttribute(REGION_ATTR)
  region.removeAttribute(CONVERSATION_PHASE_ATTR)
  region.removeAttribute(CONVERSATION_VIEW_ATTR)
  for (const property of layoutProperties) region.style.removeProperty(property)
  for (const node of region.querySelectorAll<HTMLElement>(`${DECORATION_SELECTOR}, ${STAGE_SELECTOR}, [${RUNNING_LINE_ATTR}]`)) {
    node.remove()
  }
  for (const node of region.querySelectorAll<HTMLElement>(`[${SLIP_ATTR}]`)) node.removeAttribute(SLIP_ATTR)
}

/**
 * Resolve the row element that should carry a slip for `marker`.
 *
 * The host wraps every chat node in a stable seat, and the seat is the
 * innermost element guaranteed to contain the marker, so the slip never spans
 * more than one row. `data-slot` is preferred over `data-chat-flow-key`
 * because the seat is nested inside the flow item.
 * @param marker - Element that identifies the row, e.g. a system-prompt body.
 * @returns The nearest containing row element, or null outside the chat seat.
 */
function slipRowFor(marker: HTMLElement): HTMLElement | null {
  const seat = marker.closest<HTMLElement>("[data-slot='conversation.chat.node']")
  if (seat) {
    const root = seat.firstElementChild
    if (root instanceof HTMLElement && root.contains(marker)) return root
    return seat
  }
  return marker.closest<HTMLElement>('[data-chat-flow-key]')
}

/**
 * Tag the transcript rows that have no CSS-stable hook with the slip attribute.
 * Rows the stylesheet can target directly (turn error, compaction, process,
 * tail) are left untouched, so only this marker list needs runtime work.
 * @param conversation - Visible conversation pane, or null when unrendered.
 */
function decorateLegibilityRows(conversation: HTMLElement | null): void {
  const rows = new Set<HTMLElement>()
  for (const marker of conversation?.querySelectorAll<HTMLElement>(SLIP_MARKER_SELECTOR) ?? []) {
    const row = slipRowFor(marker)
    if (row) rows.add(row)
  }

  for (const tagged of conversation?.querySelectorAll<HTMLElement>(`[${SLIP_ATTR}]`) ?? []) {
    if (!rows.has(tagged)) tagged.removeAttribute(SLIP_ATTR)
  }
  for (const row of rows) {
    if (row.getAttribute(SLIP_ATTR) !== 'context') row.setAttribute(SLIP_ATTR, 'context')
  }
}

function decorateStableRegions(regions: Regions): void {
  clearOwnedHooks()

  const header = headerElement(regions.conversation)
  header?.setAttribute('data-verdandi-header', '')

  const details = regions.details
  const detailsText = (details?.textContent ?? '').replace(/\s+/g, ' ').trim()
  if (details?.querySelector('[data-dockkit-empty]')
    || /点击消息流中的工具行查看详情|select.+tool.+row.+details|^空面板$|^Empty pane$/i.test(detailsText)) {
    details?.setAttribute(DETAILS_EMPTY_ATTR, '')
  }

  const sidebar = regions.sidebar
  if (!sidebar) return

  for (const button of sidebar.querySelectorAll<HTMLButtonElement>('button')) {
    const label = `${button.getAttribute('aria-label') ?? ''} ${button.textContent ?? ''}`.trim()
    const text = (button.textContent ?? '').trim()

    // dsh 0.1.7 wraps the label in `newSessionLabel` / `newSessionContent` and
    // appends a shortcut hint, so the button text is no longer the bare label.
    // Match the stable class suffix first and keep the text rule for older shells.
    if (/newSession/i.test(button.className) || /^(新会话|New session)$/i.test(text)) {
      button.dataset.verdandiNewSession = ''
    }
    if (/^(任务看板|Task board|SSH|技能中心|Skill center)$/i.test(text)) button.dataset.verdandiNavEntry = ''
    if (/搜索会话|Search sessions|视图选项|View options|添加工作区|Add workspace/i.test(label)) {
      button.dataset.verdandiSidebarAction = ''
    }
  }
}

function setSidebarSize(body: HTMLElement, sidebar: HTMLElement | null): void {
  const width = sidebar?.getBoundingClientRect().width || sidebar?.offsetWidth || 0
  if (width > 0 && width < 96) body.setAttribute(SIDEBAR_SIZE_ATTR, 'rail')
  else if (width > 0 && width < 260) body.setAttribute(SIDEBAR_SIZE_ATTR, 'narrow')
  else body.setAttribute(SIDEBAR_SIZE_ATTR, 'wide')
}

function measureConversation(conversation: HTMLElement): void {
  const conversationRect = conversation.getBoundingClientRect()
  const header = headerElement(conversation)
  const composer = conversation.querySelector<HTMLElement>(
    "[data-composer-seat], [data-slot='conversation.input.dock'], [data-slot='conversation.composer']",
  )

  const headerRect = header?.getBoundingClientRect()
  const composerRect = composer?.getBoundingClientRect()
  const headerHeight = headerRect && headerRect.height > 0
    ? Math.max(0, headerRect.bottom - conversationRect.top)
    : 76
  const floor = composerRect && composerRect.height > 0
    ? Math.max(18, conversationRect.bottom - composerRect.top + 8)
    : 154

  conversation.style.setProperty('--vd-conversation-header-height', `${Math.round(headerHeight)}px`)
  conversation.style.setProperty('--vd-character-floor', `${Math.round(floor)}px`)
}

function setStageWidth(stage: HTMLElement, conversation: HTMLElement): void {
  const width = conversation.getBoundingClientRect().width || conversation.offsetWidth || 0
  stage.dataset.verdandiWidth = width >= 1360 ? 'wide' : width >= 840 ? 'medium' : 'compact'
  // The host's alternate work surfaces apply an important aria-hidden rule to
  // decorative children. This is our own node, so an owned inline declaration
  // is the narrowest reliable way to keep it visible on usable widths.
  stage.style.setProperty('display', width >= 840 ? 'block' : 'none', 'important')
}

function setConversationView(conversation: HTMLElement): 'chat' | 'trace' {
  const selectedTab = conversation.querySelector<HTMLElement>(
    "[data-verdandi-header] [role='tab'][aria-selected='true']",
  )
  const label = (selectedTab?.textContent ?? '').trim()
  const view = /^(轨迹|Trace)$/i.test(label) ? 'trace' : 'chat'
  conversation.setAttribute(CONVERSATION_VIEW_ATTR, view)
  return view
}

function conversationPhase(conversation: HTMLElement): string {
  return conversation.getAttribute('data-phase')
    || conversation.querySelector('[data-content-phase]')?.getAttribute('data-content-phase')
    || conversation.querySelector('[data-phase]')?.getAttribute('data-phase')
    || 'active'
}

function restoreAttribute(element: HTMLElement, name: string, previous: string | null): void {
  if (previous === null) element.removeAttribute(name)
  else element.setAttribute(name, previous)
}

export function apply(ctx: Context): void {
  const body = document.body
  // The theme service is provided by a client plugin that may activate after
  // this one, so a one-shot `ctx.get('theme')` here silently misses it and the
  // skin renders on the host's stock brand tokens. `ctx.inject` parks the layer
  // until the service exists and re-runs it if the provider is replaced, while
  // keeping the override optional: a host without the theme plugin never runs
  // the callback.
  ctx.inject(['theme'], (themeCtx) => {
    const theme = themeCtx.get('theme') as ThemeRuntimeLike | undefined
    if (typeof theme?.overrideTokens !== 'function') return
    themeCtx.effect(
      () => theme.overrideTokens(THEME_SOURCE, THEME_TOKENS),
      'ui-skin-verdandi: official theme token layer',
    )
  })
  const previousAttributes = new Map<string, string | null>([
    [SKIN_ATTR, body.getAttribute(SKIN_ATTR)],
    [WORKSPACE_ATTR, body.getAttribute(WORKSPACE_ATTR)],
    [MODAL_ATTR, body.getAttribute(MODAL_ATTR)],
    [SIDEBAR_SIZE_ATTR, body.getAttribute(SIDEBAR_SIZE_ATTR)],
  ])
  const previousAssetProperties = new Map<string, { value: string; priority: string }>()

  for (const [property, asset] of Object.entries(ASSET_PROPERTIES)) {
    previousAssetProperties.set(property, {
      value: body.style.getPropertyValue(property),
      priority: body.style.getPropertyPriority(property),
    })
    body.style.setProperty(property, `url(${JSON.stringify(asset)})`)
  }
  body.setAttribute(SKIN_ATTR, '')
  removeLegacyNodes()

  let resizeObserver: ResizeObserver | null = null
  let observed = new Set<Element>()
  let animationFrame = 0
  let regions: Regions = { sidebar: null, conversation: null, details: null }
  const requestFrame = typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame.bind(window)
    : (callback: FrameRequestCallback) => window.setTimeout(() => callback(Date.now()), 0)
  const cancelFrame = typeof window.cancelAnimationFrame === 'function'
    ? window.cancelAnimationFrame.bind(window)
    : window.clearTimeout.bind(window)

  let runningObserver: MutationObserver | null = null
  let runningObservedNode: Element | null = null
  let runningFrame = 0

  /**
   * Paint the running line. Idempotent and cheap: called from the main sync and
   * from the line's own observer, which is what keeps the host's live timer
   * (", 用时 20 秒 ···") ticking through the replacement. Fail closed — with no
   * known phrase nothing is painted and the host's own line stands.
   */
  const renderRunningLine = (): void => {
    const host = regions.conversation?.querySelector<HTMLElement>(RUNNING_HOST_SELECTOR) ?? null
    if (host === null) return
    const found = runningPhraseNode(host)
    if (found === null) return
    const text = (found.node.textContent ?? '').trim()
    const copy = RUNNING_PREFIX[found.phrase] + text.slice(found.phrase.length)

    let line = host.querySelector<HTMLElement>(`:scope > [${RUNNING_LINE_ATTR}]`)
    if (line === null) {
      line = document.createElement('span')
      line.setAttribute(RUNNING_LINE_ATTR, '')
      const icon = document.createElement('span')
      icon.setAttribute(RUNNING_ICON_ATTR, '')
      const body = document.createElement('span')
      body.setAttribute(RUNNING_COPY_ATTR, '')
      const live = document.createElement('span')
      live.setAttribute(RUNNING_LIVE_ATTR, '')
      live.setAttribute('role', 'status')
      live.setAttribute('aria-live', 'polite')
      live.setAttribute('aria-atomic', 'true')
      live.textContent = found.phrase
      line.append(icon, body, live)
      host.append(line)
    }
    // `clearOwnedHooks()` sweeps every owned attribute on each pass, so the marker
    // is re-asserted here rather than only when the line is created
    host.setAttribute(RUNNING_BAR_ATTR, '')

    const body = line.querySelector<HTMLElement>(`[${RUNNING_COPY_ATTR}]`)
    if (body !== null && body.textContent !== copy) body.textContent = copy
    const live = line.querySelector<HTMLElement>(`[${RUNNING_LIVE_ATTR}]`)
    if (live !== null && live.textContent !== found.phrase) live.textContent = found.phrase

    if (runningObservedNode !== found.node) {
      runningObserver?.disconnect()
      runningObservedNode = found.node
      runningObserver = new MutationObserver(scheduleRunningLine)
      runningObserver.observe(found.node, { characterData: true, childList: true, subtree: true })
    }
  }

  const scheduleRunningLine = (): void => {
    if (runningFrame) return
    runningFrame = requestFrame(() => {
      runningFrame = 0
      renderRunningLine()
    })
  }

  const syncResizeTargets = (targets: Array<HTMLElement | null>) => {
    if (!resizeObserver) return
    const next = new Set<Element>(targets.filter((target): target is HTMLElement => Boolean(target)))
    next.add(body)
    for (const element of observed) if (!next.has(element)) resizeObserver.unobserve(element)
    for (const element of next) if (!observed.has(element)) resizeObserver.observe(element)
    observed = next
  }

  const sync = () => {
    animationFrame = 0
    removeLegacyNodes()
    const nextRegions = resolveRegions()
    for (const name of Object.keys(nextRegions) as RegionName[]) {
      const previous = regions[name]
      if (previous && previous !== nextRegions[name]) releaseRegion(previous)
      nextRegions[name]?.setAttribute(REGION_ATTR, name)
    }
    regions = nextRegions
    decorateStableRegions(regions)

    const { sidebar, conversation, details } = regions
    const workspaceVisible = isRendered(conversation)

    body.toggleAttribute(WORKSPACE_ATTR, workspaceVisible)
    body.toggleAttribute(MODAL_ATTR, Boolean(document.querySelector("[role='dialog'][aria-modal='true']")))
    setSidebarSize(body, sidebar)
    ensureWeddingDecorations(sidebar, workspaceVisible ? conversation : null, details)
    decorateLegibilityRows(workspaceVisible ? conversation : null)
    renderRunningLine()

    if (workspaceVisible) {
      const stage = ensureCharacterStage(conversation)
      const phase = conversationPhase(conversation)
      setConversationView(conversation)
      stage.dataset.verdandiPhase = phase
      conversation.setAttribute(CONVERSATION_PHASE_ATTR, phase)
      measureConversation(conversation)
      setStageWidth(stage, conversation)
    } else {
      for (const stage of document.querySelectorAll<HTMLElement>(STAGE_SELECTOR)) stage.remove()
      for (const pane of document.querySelectorAll<HTMLElement>(`[${REGION_ATTR}='conversation']`)) {
        pane.removeAttribute(CONVERSATION_PHASE_ATTR)
        pane.removeAttribute(CONVERSATION_VIEW_ATTR)
      }
    }

    syncResizeTargets([
      sidebar,
      conversation,
      details,
      headerElement(conversation),
      conversation?.querySelector<HTMLElement>("[data-composer-seat], [data-slot='conversation.input.dock']") ?? null,
    ])
  }

  const scheduleSync = () => {
    if (animationFrame) return
    animationFrame = requestFrame(sync)
  }

  resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleSync)
  const mutationObserver = new MutationObserver(scheduleSync)
  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-expanded', 'aria-selected', 'aria-hidden', 'data-phase', 'data-content-phase', 'hidden', 'data-sidebar-right-open'],
  })
  window.addEventListener('resize', scheduleSync)
  window.visualViewport?.addEventListener('resize', scheduleSync)
  sync()

  ctx.effect(() => () => {
    mutationObserver.disconnect()
    resizeObserver?.disconnect()
    runningObserver?.disconnect()
    runningObserver = null
    runningObservedNode = null
    if (runningFrame) cancelFrame(runningFrame)
    runningFrame = 0
    for (const line of document.querySelectorAll<HTMLElement>(`[${RUNNING_LINE_ATTR}]`)) line.remove()
    if (animationFrame) cancelFrame(animationFrame)
    window.removeEventListener('resize', scheduleSync)
    window.visualViewport?.removeEventListener('resize', scheduleSync)

    clearOwnedHooks()
    for (const decoration of document.querySelectorAll<HTMLElement>(DECORATION_SELECTOR)) decoration.remove()
    for (const slip of document.querySelectorAll<HTMLElement>(`[${SLIP_ATTR}]`)) slip.removeAttribute(SLIP_ATTR)
    for (const stage of document.querySelectorAll<HTMLElement>(STAGE_SELECTOR)) stage.remove()
    for (const region of Object.values(regions)) if (region) releaseRegion(region)

    for (const [property, previous] of previousAssetProperties) {
      if (previous.value) body.style.setProperty(property, previous.value, previous.priority)
      else body.style.removeProperty(property)
    }
    for (const [attribute, previous] of previousAttributes) restoreAttribute(body, attribute, previous)
  }, 'ui-skin-verdandi: white-vow presentation')
}
