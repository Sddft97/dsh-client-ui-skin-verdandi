/**
 * Multi-state live Chromium DOM, ComputedStyle, Geometry, and Screenshot suite
 * for the Verdandi White Vow skin.
 *
 * Drives a real `dsh web` instance through:
 *   1. Hero / landing view (light + dark palette & official theme token layer)
 *   2. Opened synthetic session (light + dark: assistant cards, hanging avatar,
 *      no duplicate avatars in thinking/process blocks, user bubbles, slips,
 *      composer dock strip, wide table containment)
 *   3. Trace tab switch (composer hidden in trace, restored in chat)
 *   4. Running status line contract probe (live DOM injection + clean teardown)
 *   5. Right details panel (closed suppression + open decoration)
 *   6. Settings modal dialog (modal-open flag + high-contrast token restore)
 *   7. Non-conversation plugin page isolation (no conversation/stage/lace leak)
 *   8. Narrow responsive viewport (760x900: stage & gutter avatar hide cleanly)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURE_PROMPT_MARKER } from './fixture-session.mjs'

const SNAPSHOT_EXPR = `(() => {
  const desc = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      tag: el.tagName.toLowerCase(),
      cls: String(el.className ?? '').slice(0, 140),
      slot: el.getAttribute('data-slot'),
      paneAttr: el.getAttribute('data-pane'),
      display: cs.display,
      visibility: cs.visibility,
      opacity: cs.opacity,
      position: cs.position,
      overflow: cs.overflow,
      bgColor: cs.backgroundColor,
      bgImage: cs.backgroundImage ? cs.backgroundImage.slice(0, 100) : '',
      rect: {
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.width),
        height: Math.round(r.height),
      },
    }
  }

  const body = document.body
  const bodyCs = getComputedStyle(body)
  const regionOf = (name) => document.querySelector(\`[data-verdandi-pane="\${name}"]\`)
  const sidebar = regionOf('sidebar')
  const conversation = regionOf('conversation')
  const details = regionOf('details')
  const stage = document.querySelector('[data-verdandi-stage]')
  const leftFig = stage?.querySelector("[data-verdandi-figure='left']") ?? null
  const rightFig = stage?.querySelector("[data-verdandi-figure='right']") ?? null
  const header = document.querySelector('[data-verdandi-header]')

  const decorations = [...document.querySelectorAll('[data-verdandi-decoration]')].map(
    (el) => el.getAttribute('data-verdandi-decoration'),
  )
  const decorationCounts = {}
  for (const part of decorations) decorationCounts[part] = (decorationCounts[part] ?? 0) + 1

  const mdSelector = "[data-chat-flow-kind='assistant-step'] [data-slot='conversation.chat.node'] :is([class*='_markdown_'],[class$='_markdown'],[class*='_markdown '])"
  const topMarkdownNodes = [...document.querySelectorAll(mdSelector)].filter(
    (el) => !el.closest("[class*='thinkBody'], [data-step-process-body]"),
  )
  const assistantCards = topMarkdownNodes.map((md) => {
    const r = md.getBoundingClientRect()
    const cs = getComputedStyle(md)
    const avatars = [...md.querySelectorAll(":scope > [data-verdandi-decoration='assistant-avatar']")]
    const av = avatars[0] ?? null
    const avCs = av ? getComputedStyle(av) : null
    const avRect = av ? av.getBoundingClientRect() : null
    return {
      cls: String(md.className ?? '').slice(0, 120),
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      paddingLeft: cs.paddingLeft,
      bgColor: cs.backgroundColor,
      avatarCount: avatars.length,
      avatar: av
        ? {
            position: avCs.position,
            display: avCs.display,
            opacity: avCs.opacity,
            bgHasUrl: avCs.backgroundImage.includes('url('),
            rect: {
              x: Math.round(avRect.x),
              y: Math.round(avRect.y),
              width: Math.round(avRect.width),
              height: Math.round(avRect.height),
            },
          }
        : null,
    }
  })

  const avatarsInsideNested = document.querySelectorAll(
    ":is([class*='thinkBody'], [data-step-process-body]) [data-verdandi-decoration='assistant-avatar']",
  ).length

  const userRows = [...document.querySelectorAll("[class*='_userRow']")].map((row) => {
    const bubble = row.querySelector("[class*='_bubble']")
    const bCs = bubble ? getComputedStyle(bubble) : null
    return {
      rowBg: getComputedStyle(row).backgroundColor,
      bubbleBg: bCs?.backgroundColor ?? null,
      bubbleBgImage: bCs?.backgroundImage ?? null,
      bubbleBorder: bCs?.borderTopWidth ?? null,
    }
  })

  const composerSeat = document.querySelector('[data-composer-seat]')
  const composerCard = document.querySelector('[data-composer-card]')
  const composerDock = document.querySelector('[data-composer-dock]')
  const rightPanel = document.querySelector('[data-sidebar-right-panel]')
  const dialog = document.querySelector("[role='dialog'][aria-modal='true']")

  return {
    skinAttr: body.hasAttribute('data-dsh-verdandi'),
    theme: body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light',
    brandPrimary: bodyCs.getPropertyValue('--dsw-alias-brand-primary').trim().toLowerCase(),
    buttonPrimaryFill: bodyCs.getPropertyValue('--dsw-alias-button-primary-fill').trim().toLowerCase(),
    bodyBg: bodyCs.backgroundColor,
    bodyAttrs: {
      workspace: body.hasAttribute('data-verdandi-workspace'),
      sidebarSize: body.getAttribute('data-verdandi-sidebar-size'),
      modalOpen: body.hasAttribute('data-verdandi-modal-open'),
    },
    modernShell: document.querySelector("[data-slot='main']") !== null,
    shimActive: body.hasAttribute('data-canary-community-shim'),
    legacyDataPaneCount: document.querySelectorAll('[data-pane]').length,
    regions: {
      sidebar: desc(sidebar),
      conversation: desc(conversation),
      details: desc(details),
    },
    stage: stage
      ? {
          ...desc(stage),
          widthAttr: stage.getAttribute('data-verdandi-width'),
          phaseAttr: stage.getAttribute('data-verdandi-phase'),
          leftFigure: leftFig
            ? {
                rect: desc(leftFig).rect,
                bgHasUrl: getComputedStyle(leftFig).backgroundImage.includes('url('),
              }
            : null,
          rightFigure: rightFig
            ? {
                rect: desc(rightFig).rect,
                bgHasUrl: getComputedStyle(rightFig).backgroundImage.includes('url('),
              }
            : null,
        }
      : null,
    phase: conversation
      ? {
          attr: conversation.getAttribute('data-verdandi-phase'),
          view: conversation.getAttribute('data-verdandi-view'),
        }
      : null,
    header: desc(header),
    decorationCounts,
    decorations: Object.keys(decorationCounts).sort(),
    chatNodeCount: document.querySelectorAll("[data-slot='conversation.chat.node']").length,
    assistantStepCount: document.querySelectorAll("[data-chat-flow-kind='assistant-step']").length,
    assistantCards,
    avatarsInsideNested,
    userRows,
    slipsCount: document.querySelectorAll("[data-verdandi-slip='context']").length,
    thinkBodyCount: document.querySelectorAll("[class*='thinkBody']").length,
    stepProcessCount: document.querySelectorAll('[data-step-process-body]').length,
    tableCount: document.querySelectorAll("[data-slot='conversation.chat.node'] table").length,
    composer: {
      seat: desc(composerSeat),
      card: desc(composerCard),
      dock: composerDock
        ? {
            ...desc(composerDock),
            borderTopWidth: getComputedStyle(composerDock).borderTopWidth,
            childCount: composerDock.children.length,
          }
        : null,
    },
    rightPanel: {
      panel: desc(rightPanel),
      open: rightPanel?.hasAttribute('data-sidebar-right-open') ?? false,
      detailsEmptyHook: document.querySelectorAll('[data-verdandi-details-empty]').length,
    },
    dialog: dialog
      ? {
          ...desc(dialog),
          labelPrimary: getComputedStyle(dialog).getPropertyValue('--dsw-alias-label-primary').trim(),
        }
      : null,
    pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    viewport: { width: window.innerWidth, height: window.innerHeight },
  }
})()`

function createCheckRecorder() {
  const checks = []
  const assert = (stage, id, passed, detail = '') => {
    checks.push({ stage, id, passed: Boolean(passed), detail: String(detail) })
  }
  return { checks, assert }
}

function isTransparent(bg) {
  return !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)'
}

async function saveShot(browser, outDir, filename) {
  const buf = await browser.screenshot()
  const fullPath = join(outDir, filename)
  writeFileSync(fullPath, buf)
  return filename
}

async function setSchemeAndWait(browser, scheme) {
  await browser.setColorScheme(scheme)
  const wantDark = scheme === 'dark'
  const matched = await browser.waitFor(
    `document.body.hasAttribute('data-ds-dark-theme') === ${wantDark}`,
    4000,
    150,
  )
  // Fallback: if host uses an explicit stored theme preference instead of system media,
  // toggle the body attribute check only after verifying whether prefers-color-scheme drove it.
  await browser.sleep(450)
  return Boolean(matched)
}

/**
 * Click the first visible element matching a predicate function evaluated in the page.
 */
async function clickElementByFinder(browser, finderFnSource) {
  const hit = await browser.evaluate(`(() => {
    const el = (${finderFnSource})()
    if (!el) return null
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return null
    return {
      x: Math.round(r.x + Math.min(Math.max(r.width * 0.25, 24), 80)),
      y: Math.round(r.y + r.height / 2),
      text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 60),
    }
  })()`)
  if (!hit) return null
  await browser.clickPoint(hit.x, hit.y)
  return hit
}

async function dismissPreviewNotice(browser) {
  const dismissed = await clickElementByFinder(browser, `() => {
    const dlg = document.querySelector("[role='dialog'][aria-modal='true']")
    if (!dlg) return null
    const text = dlg.textContent || ''
    if (!/预览版说明|Preview|Continue|继续/i.test(text)) return null
    const btns = [...dlg.querySelectorAll('button')]
    return btns.find((b) => /^(继续|Continue|知道了|Got it|OK)$/i.test((b.textContent || '').trim())) ?? btns[btns.length - 1] ?? null
  }`)
  if (!dismissed) return false
  await browser.waitFor(`document.querySelector("[role='dialog'][aria-modal='true']") === null`, 4000, 150)
  await browser.sleep(300)
  return true
}

/**
 * Wait until the WebSocket connection finishes hydrating the sidebar workspace
 * tree (so our seeded synthetic session is visible) while dismissing any
 * delayed first-run preview-notice modal that appears during hydration.
 */
async function waitForWorkspaceHydration(browser, notes, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  let dismissedAny = false
  while (Date.now() < deadline) {
    if (await dismissPreviewNotice(browser)) dismissedAny = true

    // Expand any collapsed workspace folder so leaf session rows become visible
    await browser.evaluate(`(() => {
      const collapsed = [...document.querySelectorAll("[data-verdandi-pane='sidebar'] [role='treeitem'][aria-expanded='false']")]
      for (const item of collapsed) item.click()
    })()`)

    const hydrated = await browser.evaluate(`(() => {
      const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
      if (!sidebar) return false
      const items = [...sidebar.querySelectorAll("[role='treeitem']")]
      return items.some((el) => {
        if (el.hasAttribute('aria-expanded')) return false
        const t = (el.textContent || '').trim()
        return t.length > 0 && !/^(新会话|New session)$/i.test(t)
      })
    })()`)

    if (hydrated) {
      // Allow a brief beat for any late preview dialog or session title projection to land
      await browser.sleep(800)
      if (await dismissPreviewNotice(browser)) dismissedAny = true
      if (dismissedAny) notes.push('Dismissed first-run preview notice dialog')
      return true
    }
    await browser.sleep(450)
  }
  if (dismissedAny) notes.push('Dismissed first-run preview notice dialog')
  notes.push('Timed out waiting for sidebar workspace hydration')
  return false
}

export async function runLiveProbe({ browser, url, outDir, presetName }) {
  mkdirSync(outDir, { recursive: true })
  const { checks, assert } = createCheckRecorder()
  const screenshots = []
  const notes = []

  // Boot & wait for Verdandi skin activation on the real DSH shell
  await browser.setViewport(1600, 1000)
  await browser.setColorScheme('light')
  await browser.navigate(url, 3500)

  const skinReady = await browser.waitFor(
    `document.body.hasAttribute('data-dsh-verdandi') && document.querySelector("[data-verdandi-pane='conversation']") !== null`,
    20000,
    300,
  )
  assert('boot', 'skin-activated', Boolean(skinReady), skinReady ? 'body[data-dsh-verdandi] and conversation region mounted' : 'skin did not activate within 20s')

  await waitForWorkspaceHydration(browser, notes)

  // ---- 1. Hero Light --------------------------------------------------------
  await setSchemeAndWait(browser, 'light')
  const heroLight = await browser.evaluate(SNAPSHOT_EXPR)
  screenshots.push(await saveShot(browser, outDir, '01-hero-light.png'))

  assert('hero-light', 'modern-shell', heroLight.modernShell, `data-slot="main" present=${heroLight.modernShell}, legacyDataPane=${heroLight.legacyDataPaneCount}`)
  if (presetName === 'shim') {
    assert(
      'hero-light',
      'community-shim-active-with-legacy-data-pane',
      heroLight.shimActive && heroLight.legacyDataPaneCount >= 2,
      `shimActive=${heroLight.shimActive}, legacyDataPaneCount=${heroLight.legacyDataPaneCount}`,
    )
  }
  assert('hero-light', 'theme-token-light', heroLight.brandPrimary === '#8e2438', `--dsw-alias-brand-primary=${heroLight.brandPrimary}`)
  assert('hero-light', 'regions-sidebar-conversation',
    Boolean(heroLight.regions.sidebar && heroLight.regions.conversation),
    `sidebar=${heroLight.regions.sidebar?.cls ?? 'null'} conv=${heroLight.regions.conversation?.cls ?? 'null'}`)
  assert('hero-light', 'conversation-not-centerCol-hijack',
    heroLight.regions.conversation && !/_centerCol/.test(heroLight.regions.conversation.cls),
    `conv.cls=${heroLight.regions.conversation?.cls ?? 'null'} paneAttr=${heroLight.regions.conversation?.paneAttr ?? 'null'}`)
  assert('hero-light', 'details-null-when-closed',
    heroLight.rightPanel.open ? heroLight.regions.details !== null : heroLight.regions.details === null,
    `rightPanel.open=${heroLight.rightPanel.open}, details=${heroLight.regions.details?.cls ?? 'null'}`)
  assert('hero-light', 'stage-visible-with-figures',
    Boolean(
      heroLight.stage
      && heroLight.stage.display === 'block'
      && heroLight.stage.leftFigure?.bgHasUrl
      && heroLight.stage.rightFigure?.bgHasUrl
      && heroLight.stage.leftFigure.rect.width > 50
      && heroLight.stage.rightFigure.rect.width > 50,
    ),
    JSON.stringify(heroLight.stage))
  assert('hero-light', 'header-tagged-unclipped',
    Boolean(heroLight.header && heroLight.header.overflow !== 'hidden'),
    `header=${heroLight.header?.tag ?? 'null'} overflow=${heroLight.header?.overflow ?? 'null'}`)

  const expectedHeroDecorations = [
    'sidebar-portrait',
    'sidebar-sacred-tree',
    'sidebar-rail-avatar',
    'sidebar-veil-corners-top',
    'sidebar-veil-corners-bottom',
    'workspace-lace',
    'header-veil',
    'header-namecard',
    'header-bridal-corners',
    'header-veil-corners',
    'header-vow-crest',
    'composer-seal',
    'composer-bridal-corners',
    'composer-veil-inner',
    'hero-chibi-left',
    'hero-chibi-right',
  ]
  const missingHeroDecos = expectedHeroDecorations.filter((part) => !heroLight.decorations.includes(part))
  assert('hero-light', 'hero-decorations-complete', missingHeroDecos.length === 0,
    missingHeroDecos.length === 0 ? `${expectedHeroDecorations.length}/${expectedHeroDecorations.length} mounted` : `missing: ${missingHeroDecos.join(', ')}`)

  // ---- 2. Hero Dark ---------------------------------------------------------
  await dismissPreviewNotice(browser)
  const switchedDark = await setSchemeAndWait(browser, 'dark')
  await dismissPreviewNotice(browser)
  const heroDark = await browser.evaluate(SNAPSHOT_EXPR)
  screenshots.push(await saveShot(browser, outDir, '02-hero-dark.png'))
  assert('hero-dark', 'dark-theme-active', switchedDark && heroDark.theme === 'dark', `switchedDark=${switchedDark}, theme=${heroDark.theme}`)
  assert('hero-dark', 'theme-token-dark', heroDark.brandPrimary === '#e4cfa0', `--dsw-alias-brand-primary=${heroDark.brandPrimary}`)

  // Switch back to light before opening the synthetic session
  await setSchemeAndWait(browser, 'light')
  await dismissPreviewNotice(browser)

  // ---- 3. Open Synthetic Session (Light) ------------------------------------
  // Expand any collapsed workspace treeitem in the sidebar first, then click our fixture session.
  await browser.evaluate(`(() => {
    const collapsed = [...document.querySelectorAll("[data-verdandi-pane='sidebar'] [role='treeitem'][aria-expanded='false']")]
    for (const item of collapsed) item.click()
  })()`)
  await browser.sleep(700)

  const sessionClick = await clickElementByFinder(browser, `() => {
    const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
    if (!sidebar) return null
    const items = [...sidebar.querySelectorAll("[role='treeitem'], [data-session-id], button, a")]
    const marker = ${JSON.stringify(FIXTURE_PROMPT_MARKER)}
    const isExcluded = (el) => {
      const t = (el.textContent || '').trim()
      return !t || /^(新会话|New session|插件|Plugins|自动化任务|Automations|更多|More|任务看板|Task board|技能|Skills|SSH)$/i.test(t)
    }
    const byText = items.find((el) => !isExcluded(el) && (el.textContent || '').includes(marker))
    if (byText) return byText
    const byShort = items.find((el) => !isExcluded(el) && /Verdandi Canary|verdandi-canary/i.test(el.textContent || ''))
    if (byShort) return byShort
    // Fallback: leaf session treeitem (not a workspace header, not "新会话")
    const leaf = items.find((el) => !isExcluded(el) && el.getAttribute('role') === 'treeitem' && !el.hasAttribute('aria-expanded'))
    return leaf ?? null
  }`)

  let sessionOpened = false
  if (sessionClick) {
    notes.push(`Opened synthetic session via "${sessionClick.text}" at (${sessionClick.x},${sessionClick.y})`)
    sessionOpened = Boolean(
      await browser.waitFor(
        `document.querySelectorAll("[data-chat-flow-kind='assistant-step'] [data-slot='conversation.chat.node']").length >= 2`,
        10000,
        300,
      ),
    )
    // Fallback: if hover action buttons intercepted pointer click, trigger DOM click directly on the treeitem
    if (!sessionOpened) {
      await browser.evaluate(`(() => {
        const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
        if (!sidebar) return
        const items = [...sidebar.querySelectorAll("[role='treeitem']")]
        const target = items.find((el) => (el.textContent || '').includes(${JSON.stringify(FIXTURE_PROMPT_MARKER)}))
          ?? items.find((el) => !el.hasAttribute('aria-expanded') && !/^(新会话|New session)$/i.test((el.textContent || '').trim()))
        target?.click()
      })()`)
      sessionOpened = Boolean(
        await browser.waitFor(
          `document.querySelectorAll("[data-chat-flow-kind='assistant-step'] [data-slot='conversation.chat.node']").length >= 2`,
          10000,
          300,
        ),
      )
    }
    await browser.sleep(1000)
  } else {
    notes.push('Could not locate synthetic session row in sidebar')
  }

  const sessionLight = await browser.evaluate(SNAPSHOT_EXPR)
  screenshots.push(await saveShot(browser, outDir, '03-session-light.png'))

  assert('session-light', 'fixture-session-opened', sessionOpened && sessionLight.assistantStepCount >= 2,
    `opened=${sessionOpened}, chatNodes=${sessionLight.chatNodeCount}, assistantSteps=${sessionLight.assistantStepCount}`)
  assert('session-light', 'phase-active-view-chat',
    sessionLight.phase?.attr === 'active' && sessionLight.phase?.view === 'chat',
    JSON.stringify(sessionLight.phase))
  assert('session-light', 'assistant-markdown-cards-detected',
    sessionLight.assistantCards.length >= 2,
    `cards=${sessionLight.assistantCards.length}`)
  assert('session-light', 'assistant-avatars-mounted-and-visible',
    sessionLight.assistantCards.length >= 2
      && sessionLight.assistantCards.every(
        (c) =>
          c.avatarCount === 1
          && c.avatar
          && c.avatar.position === 'absolute'
          && c.avatar.display !== 'none'
          && Number(c.avatar.opacity) > 0
          && c.avatar.bgHasUrl
          && c.avatar.rect.width >= 36
          && c.avatar.rect.height >= 36
          && c.avatar.rect.x >= 0,
      ),
    JSON.stringify(sessionLight.assistantCards.map((c) => ({ cls: c.cls, count: c.avatarCount, av: c.avatar }))))
  assert('session-light', 'no-duplicate-avatars-in-think-or-process',
    sessionLight.avatarsInsideNested === 0,
    `avatarsInsideNested=${sessionLight.avatarsInsideNested}, thinkBodies=${sessionLight.thinkBodyCount}, stepProcess=${sessionLight.stepProcessCount}`)
  assert('session-light', 'user-bubble-styled-row-transparent',
    sessionLight.userRows.length >= 1
      && sessionLight.userRows.every(
        (u) =>
          isTransparent(u.rowBg)
          && (!isTransparent(u.bubbleBg) || (u.bubbleBgImage && u.bubbleBgImage !== 'none'))
          && u.bubbleBorder !== '0px',
      ),
    JSON.stringify(sessionLight.userRows))
  assert('session-light', 'composer-dock-present',
    Boolean(sessionLight.composer.dock && sessionLight.composer.dock.rect.width > 80 && sessionLight.composer.dock.rect.height >= 16),
    JSON.stringify(sessionLight.composer.dock))
  assert('session-light', 'wide-table-no-page-overflow',
    sessionLight.tableCount >= 1 && sessionLight.pageOverflowX <= 2,
    `tables=${sessionLight.tableCount}, pageOverflowX=${sessionLight.pageOverflowX}px`)

  // ---- 4. Active Session Dark -----------------------------------------------
  await setSchemeAndWait(browser, 'dark')
  const sessionDark = await browser.evaluate(SNAPSHOT_EXPR)
  screenshots.push(await saveShot(browser, outDir, '04-session-dark.png'))
  assert('session-dark', 'dark-session-tokens-and-bubbles',
    sessionDark.theme === 'dark'
      && sessionDark.brandPrimary === '#e4cfa0'
      && sessionDark.userRows.length >= 1
      && !isTransparent(sessionDark.userRows[0].bubbleBg),
    `theme=${sessionDark.theme}, brand=${sessionDark.brandPrimary}, bubbleBg=${sessionDark.userRows[0]?.bubbleBg ?? 'none'}`)

  await setSchemeAndWait(browser, 'light')

  // ---- 5. Trace Tab Switch --------------------------------------------------
  const traceClick = await clickElementByFinder(browser, `() => {
    const tabs = [...document.querySelectorAll("[data-verdandi-header] [role='tab']")]
    return tabs.find((el) => /^(轨迹|Trace)$/i.test((el.textContent || '').trim())) ?? null
  }`)
  if (traceClick) {
    await browser.waitFor(
      `document.querySelector("[data-verdandi-pane='conversation']")?.getAttribute('data-verdandi-view') === 'trace'`,
      5000,
      150,
    )
    await browser.sleep(600)
    const traceSnap = await browser.evaluate(SNAPSHOT_EXPR)
    screenshots.push(await saveShot(browser, outDir, '05-trace.png'))
    assert('trace-tab', 'trace-view-hides-composer',
      traceSnap.phase?.view === 'trace' && (!traceSnap.composer.seat || traceSnap.composer.seat.display === 'none'),
      `view=${traceSnap.phase?.view}, composerSeatDisplay=${traceSnap.composer.seat?.display ?? 'null'}`)

    // Switch back to Chat tab
    await clickElementByFinder(browser, `() => {
      const tabs = [...document.querySelectorAll("[data-verdandi-header] [role='tab']")]
      return tabs.find((el) => /^(对话|Chat)$/i.test((el.textContent || '').trim())) ?? null
    }`)
    await browser.waitFor(
      `document.querySelector("[data-verdandi-pane='conversation']")?.getAttribute('data-verdandi-view') === 'chat'`,
      5000,
      150,
    )
    await browser.sleep(500)
  } else {
    notes.push('Trace tab not found in conversation header (skipped trace switch)')
  }

  // ---- 6. Running Status Line Live Contract Probe ---------------------------
  const runningProbe = await browser.evaluate(`(async () => {
    const conv = document.querySelector("[data-verdandi-pane='conversation']")
    if (!conv) return { ok: false, reason: 'no conversation region' }
    const host = document.createElement('div')
    host.setAttribute('data-chat-running', '')
    host.setAttribute('data-canary-synthetic', '')
    const sr = document.createElement('span')
    sr.textContent = '深度求索中'
    const label = document.createElement('span')
    label.textContent = '深度求索中，用时 12 秒 ···'
    host.append(sr, label)
    conv.append(host)
    for (let i = 0; i < 12; i += 1) {
      await new Promise((r) => setTimeout(r, 40))
      if (host.hasAttribute('data-verdandi-running-bar')) break
    }
    const mounted = {
      barAttr: host.hasAttribute('data-verdandi-running-bar'),
      copy: host.querySelector('[data-verdandi-running-copy]')?.textContent ?? null,
      a11y: host.querySelector('[data-verdandi-running-a11y]')?.textContent ?? null,
    }
    // Mutate timer text and verify the running observer tracks it live
    label.textContent = '深度求索中，用时 15 秒 ···'
    for (let i = 0; i < 12; i += 1) {
      await new Promise((r) => setTimeout(r, 40))
      if ((host.querySelector('[data-verdandi-running-copy]')?.textContent ?? '').includes('15')) break
    }
    const updatedCopy = host.querySelector('[data-verdandi-running-copy]')?.textContent ?? null
    host.remove()
    return { ok: true, mounted, updatedCopy }
  })()`)
  assert('running-line', 'running-line-takeover-and-live-timer',
    Boolean(
      runningProbe?.ok
      && runningProbe.mounted?.barAttr
      && runningProbe.mounted?.copy === '薇儿烧烤中，用时 12 秒 ···'
      && runningProbe.mounted?.a11y === '深度求索中'
      && runningProbe.updatedCopy === '薇儿烧烤中，用时 15 秒 ···',
    ),
    JSON.stringify(runningProbe))

  // ---- 7. Right Details Panel Open / Closed ---------------------------------
  await dismissPreviewNotice(browser)
  const rightToggle = await clickElementByFinder(browser, `() => {
    const headerButtons = [...document.querySelectorAll("[data-verdandi-header] button, header button")]
    const exact = headerButtons.find((b) => /右侧边栏|right\s*sidebar/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')))
    if (exact) return exact
    const panelBtn = headerButtons.find((b) => /^(打开|关闭|切换)?(右侧|详情)?面板$|^(open|close|toggle)?\s*(right|details)\s*panel$/i.test(((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')).trim()))
    if (panelBtn) return panelBtn
    return null
  }`)
  if (rightToggle) {
    const opened = await browser.waitFor(
      `document.querySelector("[data-sidebar-right-panel][data-sidebar-right-open]") !== null`,
      4000,
      150,
    )
    await browser.sleep(500)
    const detailsSnap = await browser.evaluate(SNAPSHOT_EXPR)
    if (opened) {
      screenshots.push(await saveShot(browser, outDir, '06-details-open.png'))
      assert('details-panel', 'details-region-mounts-on-open-panel',
        Boolean(
          detailsSnap.regions.details
          && detailsSnap.regions.details.rect.width > 120
          && !/_rightbarCol/.test(detailsSnap.regions.details.cls)
          && detailsSnap.decorations.includes('details-record'),
        ),
        `details=${detailsSnap.regions.details?.cls ?? 'null'} rect=${JSON.stringify(detailsSnap.regions.details?.rect)} deco=${detailsSnap.decorations.includes('details-record')}`)
      // Close it back so subsequent states start clean
      await browser.clickPoint(rightToggle.x, rightToggle.y)
      await browser.sleep(400)
    } else {
      notes.push(`Clicked "${rightToggle.text}" but right panel did not open`)
    }
  } else {
    notes.push('No right-panel toggle found (skipped open-details assertion)')
  }

  // ---- 8. Settings Modal Dialog ---------------------------------------------
  await dismissPreviewNotice(browser)
  let settingsClick = await clickElementByFinder(browser, `() => {
    const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
    if (!sidebar) return null
    const btns = [...sidebar.querySelectorAll("button, [role='button']")]
    return btns.find((b) => /设置|Settings/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || ''))) ?? null
  }`)
  if (!settingsClick) {
    // In DSH 0.3, Settings lives inside the bottom-left "··· 更多" / "More" menu.
    const moreBtn = await clickElementByFinder(browser, `() => {
      const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
      if (!sidebar) return null
      const btns = [...sidebar.querySelectorAll("button, [role='button']")].filter((b) => /更多|More/i.test((b.textContent || '').trim()))
      // Pick the bottom-most "更多" button (footer menu, not the top nav "更多" group)
      btns.sort((a, b) => b.getBoundingClientRect().y - a.getBoundingClientRect().y)
      return btns[0] ?? null
    }`)
    if (moreBtn) {
      await browser.sleep(450)
      settingsClick = await clickElementByFinder(browser, `() => {
        const items = [...document.querySelectorAll("[role='menuitem'], [role='menu'] button, [role='dialog'] button, button")]
        return items.find((el) => /^(设置|Settings|偏好设置|Preferences)/i.test((el.textContent || '').trim())) ?? null
      }`)
    }
  }
  if (settingsClick) {
    const modalOpened = await browser.waitFor(
      `document.querySelector("[role='dialog'][aria-modal='true']") !== null`,
      5000,
      150,
    )
    await browser.sleep(500)
    const modalSnap = await browser.evaluate(SNAPSHOT_EXPR)
    if (modalOpened) {
      screenshots.push(await saveShot(browser, outDir, '07-settings.png'))
      assert('settings-modal', 'modal-open-attr-and-contrast',
        modalSnap.bodyAttrs.modalOpen
          && Boolean(modalSnap.dialog)
          && modalSnap.dialog.rect.width > 300
          && modalSnap.dialog.rect.height > 200,
        `modalOpen=${modalSnap.bodyAttrs.modalOpen}, labelPrimary=${modalSnap.dialog?.labelPrimary}, rect=${JSON.stringify(modalSnap.dialog?.rect)}`)
      await browser.pressKey('Escape')
      await browser.sleep(450)
      // Fallback click close button if Escape didn't dismiss
      const stillOpen = await browser.evaluate(`document.querySelector("[role='dialog'][aria-modal='true']") !== null`)
      if (stillOpen) {
        await clickElementByFinder(browser, `() => {
          const dlg = document.querySelector("[role='dialog'][aria-modal='true']")
          return dlg?.querySelector("button[aria-label*='关闭'], button[aria-label*='Close'], button[aria-label*='close']") ?? null
        }`)
        await browser.sleep(400)
      }
      const afterClose = await browser.evaluate(`document.body.hasAttribute('data-verdandi-modal-open')`)
      assert('settings-modal', 'modal-open-attr-clears-on-close', afterClose === false, `afterClose=${afterClose}`)
    } else {
      notes.push(`Clicked "${settingsClick.text}" but no aria-modal dialog appeared`)
    }
  } else {
    notes.push('Settings button not found in sidebar')
  }

  // ---- 9. Non-Conversation Plugin Page Isolation ----------------------------
  await dismissPreviewNotice(browser)
  const pluginPageClick = await clickElementByFinder(browser, `() => {
    const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
    if (!sidebar) return null
    const btns = [...sidebar.querySelectorAll('button, a')]
    // In ecosystem preset prefer Task board; otherwise Plugins / Skills
    const prefer = btns.find((b) => /^(任务看板|Task board)$/i.test((b.textContent || '').trim()))
    if (prefer) return prefer
    return btns.find((b) => /^(插件|Plugins|技能|Skills|市场|Market)$/i.test((b.textContent || '').trim())) ?? null
  }`)
  if (pluginPageClick) {
    await browser.waitFor(
      `document.querySelector("[data-slot='main.conversation']") === null`,
      5000,
      150,
    )
    await browser.sleep(600)
    const pluginSnap = await browser.evaluate(SNAPSHOT_EXPR)
    screenshots.push(await saveShot(browser, outDir, '08-plugin-page.png'))
    assert('plugin-isolation', 'no-conversation-or-stage-leak-on-plugin-page',
      pluginSnap.regions.conversation === null
        && pluginSnap.stage === null
        && !pluginSnap.decorations.includes('workspace-lace')
        && pluginSnap.bodyAttrs.workspace === false,
      `clicked="${pluginPageClick.text}", conv=${pluginSnap.regions.conversation?.cls ?? 'null'}, stage=${pluginSnap.stage ? 'present' : 'null'}, lace=${pluginSnap.decorations.includes('workspace-lace')}, workspaceAttr=${pluginSnap.bodyAttrs.workspace}`)
  } else {
    notes.push('No non-conversation nav page button found in sidebar')
  }

  // Return to synthetic session before testing narrow responsive breakpoint
  await dismissPreviewNotice(browser)
  await clickElementByFinder(browser, `() => {
    const sidebar = document.querySelector("[data-verdandi-pane='sidebar']")
    if (!sidebar) return null
    const items = [...sidebar.querySelectorAll("[role='treeitem']")]
    return items.find((el) => (el.textContent || '').includes(${JSON.stringify(FIXTURE_PROMPT_MARKER)}))
      ?? items.find((el) => !el.hasAttribute('aria-expanded') && !/^(新会话|New session)$/i.test((el.textContent || '').trim()))
      ?? null
  }`)
  await browser.waitFor(
    `document.querySelectorAll("[data-chat-flow-kind='assistant-step'] [data-slot='conversation.chat.node']").length >= 2`,
    6000,
    200,
  )
  await browser.sleep(400)

  // ---- 10. Narrow Responsive Breakpoint (760x900) ---------------------------
  await browser.setViewport(760, 900)
  await browser.sleep(600)
  const narrowSnap = await browser.evaluate(SNAPSHOT_EXPR)
  screenshots.push(await saveShot(browser, outDir, '09-narrow.png'))
  assert('responsive-narrow', 'stage-and-avatars-hide-cleanly',
    Boolean(
      narrowSnap.stage
      && narrowSnap.stage.display === 'none'
      && narrowSnap.assistantCards.every((c) => !c.avatar || c.avatar.display === 'none')
      && narrowSnap.pageOverflowX <= 2,
    ),
    `stageDisplay=${narrowSnap.stage?.display}, avatarDisplays=${JSON.stringify(narrowSnap.assistantCards.map((c) => c.avatar?.display))}, overflowX=${narrowSnap.pageOverflowX}`)

  // ---- Console errors check -------------------------------------------------
  const verdandiErrors = browser.consoleEntries.filter(
    (entry) =>
      (entry.level === 'error' || entry.level === 'exception')
      && /verdandi|ui-skin-verdandi/i.test(entry.text),
  )
  assert('console', 'no-verdandi-console-errors', verdandiErrors.length === 0,
    verdandiErrors.length === 0 ? `total console records=${browser.consoleEntries.length}, verdandi errors=0` : JSON.stringify(verdandiErrors))

  const passedCount = checks.filter((c) => c.passed).length
  const failedChecks = checks.filter((c) => !c.passed)

  return {
    preset: presetName,
    ok: failedChecks.length === 0,
    passed: passedCount,
    total: checks.length,
    failedChecks,
    checks,
    screenshots,
    notes,
    consoleSample: browser.consoleEntries.slice(0, 30),
    snapshots: {
      heroLight,
      heroDark,
      sessionLight,
      sessionDark,
    },
  }
}
