/**
 * Explicit host contract manifest and static package auditor.
 *
 * Scans an installed `@deepseek-ai/dsh` tree for every slot, semantic attribute,
 * CSS-module class stem, theme API, and running-status phrase the Verdandi skin
 * depends on. This gives instant package-level diffs before or alongside the
 * live Chromium canary.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Every host identifier the skin depends on, grouped by purpose.
 * `severity: 'required'` fails the contract audit if absent across all client bundles;
 * `severity: 'advisory'` flags a warning (e.g. legacy fallback kept for older hosts).
 */
export const HOST_CONTRACT = [
  // Slots & layout structure
  { id: 'slot:main', needle: 'main', kind: 'slot', severity: 'required', reason: 'Modern shell gate (MODERN_SHELL_SELECTOR)' },
  { id: 'slot:main.conversation', needle: 'main.conversation', kind: 'slot', severity: 'required', reason: 'Primary conversation pane resolution' },
  { id: 'slot:sidebar', needle: 'sidebar', kind: 'slot', severity: 'required', reason: 'Sidebar root decoration anchor' },
  { id: 'slot:sidebar.settings', needle: 'sidebar.settings', kind: 'slot', severity: 'required', reason: 'Settings dialog contrast and clipping rules' },
  { id: 'slot:rightbar', needle: 'rightbar', kind: 'slot', severity: 'required', reason: 'Fallback details region anchor' },
  { id: 'slot:conversation.header', needle: 'conversation.header', kind: 'slot', severity: 'required', reason: 'Conversation header bar resolution' },
  { id: 'slot:conversation.session.header', needle: 'conversation.session.header', kind: 'slot', severity: 'required', reason: 'Session header title/tab anchor' },
  { id: 'slot:conversation.chat.node', needle: 'conversation.chat.node', kind: 'slot', severity: 'required', reason: 'Chat node seat for assistant avatar and slips' },
  { id: 'slot:conversation.composer', needle: 'conversation.composer', kind: 'slot', severity: 'required', reason: 'Composer container fallback' },
  { id: 'slot:conversation.input.dock', needle: 'conversation.input.dock', kind: 'slot', severity: 'required', reason: 'Composer bottom measurement anchor' },

  // Semantic data-* attributes
  { id: 'attr:data-ds-dark-theme', needle: 'data-ds-dark-theme', kind: 'attr', severity: 'required', reason: 'Dark palette switch on body' },
  { id: 'attr:data-phase', needle: 'data-phase', kind: 'attr', severity: 'required', reason: 'Hero vs active conversation phase detection' },
  { id: 'attr:data-content-phase', needle: 'data-content-phase', kind: 'attr', severity: 'required', reason: 'Content phase fallback detection' },
  { id: 'attr:data-composer-seat', needle: 'data-composer-seat', kind: 'attr', severity: 'required', reason: 'Composer transparent seat & floor measurement' },
  { id: 'attr:data-composer-card', needle: 'data-composer-card', kind: 'attr', severity: 'required', reason: 'Composer bridal ornament anchor' },
  { id: 'attr:data-composer-dock', needle: 'data-composer-dock', kind: 'attr', severity: 'required', reason: '0.3 composer stats & usage paper strip' },
  { id: 'attr:data-chat-flow-kind', needle: 'data-chat-flow-kind', kind: 'attr', severity: 'required', reason: 'Assistant-step scoping for wedding avatar' },
  { id: 'attr:data-chat-flow-key', needle: 'data-chat-flow-key', kind: 'attr', severity: 'required', reason: 'Chat row fallback identity for legibility slips' },
  { id: 'attr:data-chat-running', needle: 'data-chat-running', kind: 'attr', severity: 'required', reason: 'Running status line takeover' },
  { id: 'attr:data-sidebar-right-panel', needle: 'data-sidebar-right-panel', kind: 'attr', severity: 'required', reason: 'Right details panel region anchor' },
  { id: 'attr:data-sidebar-right-open', needle: 'data-sidebar-right-open', kind: 'attr', severity: 'required', reason: 'Closed right panel suppression check' },
  { id: 'attr:data-dockkit-empty', needle: 'data-dockkit-empty', kind: 'attr', severity: 'required', reason: 'Empty details pane hook' },
  { id: 'attr:data-step-process-body', needle: 'data-step-process-body', kind: 'attr', severity: 'required', reason: 'Exclude folded tool/step blocks from assistant avatar' },
  { id: 'attr:data-system-prompt-body', needle: 'data-system-prompt-body', kind: 'attr', severity: 'required', reason: 'System prompt legibility slip marker' },
  { id: 'attr:data-context-source', needle: 'data-context-source', kind: 'attr', severity: 'required', reason: 'Context notice legibility slip marker' },
  { id: 'attr:data-context-summary', needle: 'data-context-summary', kind: 'attr', severity: 'required', reason: 'Context notice legibility slip marker' },
  { id: 'attr:data-turn-tail', needle: 'data-turn-tail', kind: 'attr', severity: 'required', reason: 'Turn tail legibility slip selector' },
  { id: 'attr:data-turn-trigger', needle: 'data-turn-trigger', kind: 'attr', severity: 'advisory', reason: 'Turn trigger styling hook' },
  { id: 'attr:data-process-activity', needle: 'data-process-activity', kind: 'attr', severity: 'advisory', reason: 'Process activity row styling' },

  // CSS-module stems
  { id: 'class:_sidebarCol', needle: '_sidebarCol', kind: 'class', severity: 'required', reason: 'Sidebar column region anchor' },
  { id: 'class:_markdown', needle: '_markdown', kind: 'class', severity: 'required', reason: 'Assistant markdown card & wedding avatar anchor' },
  { id: 'class:_userRow', needle: '_userRow', kind: 'class', severity: 'required', reason: 'User message transparent row rule' },
  { id: 'class:_bubble', needle: '_bubble', kind: 'class', severity: 'required', reason: 'User message bubble surface rule' },
  { id: 'class:thinkBody', needle: 'thinkBody', kind: 'class', severity: 'required', reason: 'Exclude reasoning blocks from assistant avatar' },
  { id: 'class:newSession', needle: 'newSession', kind: 'class', severity: 'required', reason: 'New session CTA styling hook' },
  { id: 'class:md-table-wide', needle: 'md-table-wide', kind: 'class', severity: 'advisory', reason: 'Wide markdown table overflow styling' },

  // Runtime service & phrases
  { id: 'service:overrideTokens', needle: 'overrideTokens', kind: 'api', severity: 'required', reason: 'Official theme token override layer' },
  { id: 'phrase:zh-running', needle: '深度求索中', kind: 'phrase', severity: 'required', reason: 'Chinese running-status replacement contract' },
  { id: 'phrase:en-running', needle: 'Deep diving', kind: 'phrase', severity: 'required', reason: 'English running-status replacement contract' },
]

function collectClientFiles(dshPackageDir) {
  const candidates = []
  let resolvedPkgDir = dshPackageDir
  try {
    resolvedPkgDir = realpathSync(dshPackageDir)
  } catch {
    // keep original path
  }
  const scopes = [
    join(dshPackageDir, 'node_modules', '@deepseek-ai'),
    join(dshPackageDir, '..'),
    join(resolvedPkgDir, 'node_modules', '@deepseek-ai'),
    join(resolvedPkgDir, '..'),
  ]

  const seenDirs = new Set()
  for (const scopeDir of scopes) {
    if (!existsSync(scopeDir)) continue
    let entries
    try {
      entries = readdirSync(scopeDir)
    } catch {
      continue
    }
    for (const name of entries) {
      if (!/^dsh-(client-ui-|web-frontend)/.test(name)) continue
      const pkgDir = join(scopeDir, name)
      if (seenDirs.has(pkgDir)) continue
      seenDirs.add(pkgDir)

      const scanRoots = [join(pkgDir, 'lib'), join(pkgDir, 'dist')]
      for (const root of scanRoots) {
        if (!existsSync(root)) continue
        walkJsFiles(root, name, candidates)
      }
    }
  }
  return candidates
}

function walkJsFiles(dir, pkgName, out) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      walkJsFiles(full, pkgName, out)
    } else if (entry.endsWith('.js') || entry.endsWith('.mjs')) {
      out.push({ pkg: pkgName, file: full })
    }
  }
}

/**
 * Audit a resolved `@deepseek-ai/dsh` installation directory against `HOST_CONTRACT`.
 */
export function auditHostContract(dshPackageDir) {
  const files = collectClientFiles(dshPackageDir)
  const corpus = files.map((entry) => ({
    ...entry,
    content: readFileSync(entry.file, 'utf8'),
  }))

  const results = []
  const markdownClasses = new Set()
  const sidebarColClasses = new Set()

  for (const item of corpus) {
    for (const match of item.content.matchAll(/[A-Za-z0-9_-]{3,12}_markdown(?:_[A-Za-z0-9_-]+)?\b/g)) {
      markdownClasses.add(match[0])
    }
    for (const match of item.content.matchAll(/[A-Za-z0-9_-]{3,12}_sidebarCol(?:_[A-Za-z0-9_-]+)?\b/g)) {
      sidebarColClasses.add(match[0])
    }
  }

  for (const rule of HOST_CONTRACT) {
    const matchedPackages = [...new Set(
      corpus.filter((item) => item.content.includes(rule.needle)).map((item) => item.pkg),
    )].sort()
    results.push({
      ...rule,
      present: matchedPackages.length > 0,
      matchedPackages,
    })
  }

  const missingRequired = results.filter((r) => r.severity === 'required' && !r.present)
  const missingAdvisory = results.filter((r) => r.severity === 'advisory' && !r.present)

  return {
    scannedPackages: [...new Set(files.map((f) => f.pkg))].sort().length,
    scannedFiles: files.length,
    ok: missingRequired.length === 0,
    missingRequired,
    missingAdvisory,
    discoveredClasses: {
      markdown: [...markdownClasses].sort().slice(0, 12),
      sidebarCol: [...sidebarColClasses].sort().slice(0, 12),
    },
    checks: results,
  }
}
