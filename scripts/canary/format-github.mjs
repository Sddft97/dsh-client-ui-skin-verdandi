/**
 * Format canary `report.json` outputs into structured GitHub artifacts:
 *   - GitHub Actions Job Summary (`summary`)
 *   - Gate status outputs (`gate-status`, separates `compat_fail` from `infra_error`)
 *   - Deduplicated compatibility failure Issue body (`issue`, ready for OpenAI Dots)
 *   - Sticky PR verification comment (`pr-comment`, closes the Dots -> CI loop)
 *
 * Usage:
 *   node scripts/canary/format-github.mjs --input <dir> --mode summary
 *   node scripts/canary/format-github.mjs --input <dir> --mode gate-status --github-output "$GITHUB_OUTPUT"
 *   node scripts/canary/format-github.mjs --input <dir> --mode pr-comment --run-url <url> --run-id <id>
 *   node scripts/canary/format-github.mjs --input <dir> --mode issues-json --run-url <url> --run-id <id>
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PR_COMMENT_MARKER = '<!-- verdandi-canary-pr-report -->'

export function issueMarkerFor(dshVersion) {
  return `<!-- verdandi-canary:dsh=${dshVersion} -->`
}

/**
 * Normalize a canary report into one of three explicit outcomes:
 *   - `'pass'`        all static checks and live browser invariants passed
 *   - `'compat_fail'` confirmed skin/host compatibility regression
 *   - `'infra_error'` environment, registry, or host-boot fault (must NOT open a compat Issue)
 */
export function classifyReportStatus(report) {
  if (!report) return 'infra_error'
  if (report.status === 'pass' || report.status === 'compat_fail' || report.status === 'infra_error') {
    return report.status
  }
  if (report.ok) return 'pass'
  if (report.infraError) return 'infra_error'
  const contractFailed = report.contract && report.contract.ok === false
  if (contractFailed) return 'compat_fail'
  const presets = Array.isArray(report.presets) ? report.presets : []
  if (presets.some((p) => p.status === 'compat_fail' || (!p.ok && p.failureKind !== 'infra'))) {
    return 'compat_fail'
  }
  if (presets.some((p) => p.status === 'infra_error' || p.failureKind === 'infra')) {
    return 'infra_error'
  }
  return 'compat_fail'
}

function escapeCell(text) {
  return String(text ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .slice(0, 220)
}

/**
 * Recursively find all `report.json` files beneath `inputDir`.
 */
export function loadReports(inputDir) {
  const found = []
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      const st = statSync(full)
      if (st.isDirectory()) walk(full)
      else if (entry === 'report.json') {
        try {
          found.push(JSON.parse(readFileSync(full, 'utf8')))
        } catch {
          // ignore malformed file
        }
      }
    }
  }
  walk(inputDir)
  return found.sort((a, b) => String(a.dsh?.version ?? '').localeCompare(String(b.dsh?.version ?? '')))
}

function formatPresetStatus(presetRun) {
  if (!presetRun) return 'n/a'
  const status = presetRun.status ?? (presetRun.ok ? 'pass' : presetRun.failureKind === 'infra' ? 'infra_error' : 'compat_fail')
  if (status === 'pass') {
    const suffix = presetRun.recoveredOnRetry ? ', retry' : ''
    return `**PASS** (${presetRun.passed}/${presetRun.total}${suffix})`
  }
  if (status === 'infra_error') {
    return `**INFRA** (\`${presetRun.infraCode ?? 'env'}\`)`
  }
  return `**FAIL** (${presetRun.passed}/${presetRun.total})`
}

/**
 * Format a compact multi-version matrix summary table (used in both Job Summary
 * and sticky PR comments).
 */
export function formatMatrixTable(reports, { compareMap = {}, runId = '' } = {}) {
  const lines = [
    '| DSH Version | Static Contract | `clean` | `shim` | Upstream Diff | Artifact |',
    '| --- | --- | --- | --- | --- | --- |',
  ]

  for (const r of reports) {
    const ver = r.dsh?.version ?? 'unknown'
    const clean = r.presets?.find((p) => p.preset === 'clean')
    const shim = r.presets?.find((p) => p.preset === 'shim')
    const contractStr = !r.contract
      ? r.infraError
        ? `**INFRA** (\`${r.infraError.code ?? 'runtime'}\`)`
        : 'n/a'
      : r.contract.ok
        ? `PASS (${r.contract.scannedPackages} pkgs)`
        : `**FAIL** (${r.contract?.missingRequired?.length ?? '?'} missing)`
    const compareUrl = compareMap[ver] ?? `https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${ver}`
    const artifactCell = runId ? `\`canary-${ver}\`` : `\`output/canary-${ver}\``
    lines.push(
      `| \`${ver}\` | ${contractStr} | ${formatPresetStatus(clean)} | ${formatPresetStatus(shim)} | [diff](${compareUrl}) | ${artifactCell} |`,
    )
  }
  return lines.join('\n')
}

function formatFailureDetails(report) {
  const lines = []
  if (report.infraError) {
    lines.push('#### Infrastructure Error (Environment / Registry)')
    lines.push(`- Code: \`${report.infraError.code ?? 'infra_error'}\``)
    lines.push(`- Detail: \`${escapeCell(report.infraError.message)}\``)
    lines.push('')
  }

  if (report.contract && !report.contract.ok) {
    lines.push('#### Missing Required Host Contract Markers')
    for (const item of report.contract.missingRequired ?? []) {
      lines.push(`- \`${item.id}\` (\`${item.needle}\`) — ${item.reason}`)
    }
    lines.push('')
  }

  for (const preset of report.presets ?? []) {
    const status = preset.status ?? (preset.ok ? 'pass' : 'compat_fail')
    if (status === 'pass') continue
    const heading = status === 'infra_error'
      ? `#### Infrastructure Error — Preset \`${preset.preset}\` (not a skin bug)`
      : `#### Live Failures — Preset \`${preset.preset}\` (${preset.passed}/${preset.total})`
    lines.push(heading)
    if (preset.error) {
      lines.push(`- Fatal error: \`${escapeCell(preset.error)}\``)
    }
    if (preset.failedChecks?.length > 0) {
      lines.push('')
      lines.push('| Stage | Check | Detail |')
      lines.push('| --- | --- | --- |')
      for (const f of preset.failedChecks) {
        lines.push(`| \`${f.stage}\` | \`${f.id}\` | ${escapeCell(f.detail)} |`)
      }
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

/**
 * Format a GitHub Issue payload for one failing DSH version.
 * Tailored so both a human maintainer AND OpenAI Dots get every fact needed to
 * diagnose, patch, and verify without guessing.
 */
export function formatFailureIssue(report, { compareUrl, runUrl = '', runId = '', sha = '' } = {}) {
  const ver = report.dsh?.version ?? 'unknown'
  const effectiveCompare = compareUrl || `https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${ver}`
  const title = `[dsh-compat] Canary failed on DSH ${ver}`
  const lines = [
    issueMarkerFor(ver),
    `## Verdandi Canary Failure on DeepSeek Harness \`${ver}\``,
    '',
    `- **Target DSH version**: \`${ver}\``,
    `- **Skin version / commit**: \`${report.skinVersion ?? 'unknown'}\`${sha ? ` (\`${sha.slice(0, 7)}\`)` : ''}`,
    `- **Upstream diff / release**: ${effectiveCompare}`,
    ...(runUrl ? [`- **Workflow run**: ${runUrl}`] : []),
    ...(runId ? [`- **Download screenshots & full JSON**: \`gh run download ${runId} -n canary-${ver}\``] : []),
    `- **Local / sandbox reproduction**: \`pnpm build && pnpm canary -- --dsh ${ver} --preset clean,shim\``,
    '',
    '### Summary',
    '',
    formatMatrixTable([report], { compareMap: { [ver]: effectiveCompare }, runId }),
    '',
    '### Diagnostics',
    '',
    formatFailureDetails(report) || '_No granular check failures recorded; inspect workflow logs._',
    '',
    '### Discovered Host CSS Classes',
    '',
    `- Markdown: \`${report.contract?.discoveredClasses?.markdown?.join('`, `') || 'none'}\``,
    `- Sidebar column: \`${report.contract?.discoveredClasses?.sidebarCol?.join('`, `') || 'none'}\``,
    '',
    '---',
    '_Automated by `.github/workflows/dsh-canary.yml`. Open a Draft PR referencing this issue to trigger automatic real-browser re-verification on every push._',
  ]

  return {
    version: ver,
    marker: issueMarkerFor(ver),
    title,
    body: lines.join('\n'),
  }
}

/**
 * Plan GitHub Issue synchronization actions from a batch of canary reports.
 * Infrastructure errors are explicitly skipped so transient registry/env faults
 * never generate false-positive `[dsh-compat]` Issues.
 */
export function planIssueActions(reports, { compareMap = {}, runUrl = '', runId = '', sha = '' } = {}) {
  return reports.map((report) => {
    const ver = report.dsh?.version ?? 'unknown'
    const status = classifyReportStatus(report)
    if (status === 'pass') {
      return {
        action: 'resolve',
        version: ver,
        marker: issueMarkerFor(ver),
        comment: [
          `Canary is now **PASS** on DeepSeek Harness \`${ver}\`${sha ? ` at commit \`${sha.slice(0, 7)}\`` : ''}.`,
          ...(runUrl ? [`Workflow run: ${runUrl}`] : []),
          '',
          formatMatrixTable([report], { compareMap, runId }),
          '',
          'Closing this issue automatically.',
        ].join('\n'),
      }
    }
    if (status === 'infra_error') {
      const reason = report.infraError?.message
        ?? report.presets?.find((p) => p.status === 'infra_error' || p.failureKind === 'infra')?.error
        ?? 'Transient environment or registry failure'
      return {
        action: 'skip-infra',
        version: ver,
        marker: issueMarkerFor(ver),
        reason: escapeCell(reason),
      }
    }
    return {
      action: 'open-or-update',
      ...formatFailureIssue(report, {
        compareUrl: compareMap[ver],
        runUrl,
        runId,
        sha,
      }),
    }
  })
}

/**
 * Format the sticky PR verification comment posted after running the real
 * headless DSH canary on a Pull Request (including PRs opened by OpenAI Dots).
 */
export function formatPrComment(reports, { compareMap = {}, runUrl = '', runId = '', sha = '' } = {}) {
  const statuses = reports.map(classifyReportStatus)
  const hasCompatFail = statuses.includes('compat_fail')
  const hasInfraError = statuses.includes('infra_error')
  const allOk = reports.length > 0 && !hasCompatFail && !hasInfraError
  const badge = allOk ? 'PASS' : hasCompatFail ? 'FAIL' : 'INFRA ERROR'
  const lines = [
    PR_COMMENT_MARKER,
    `## Verdandi Real-Host Canary: **${badge}**`,
    '',
    ...(sha ? [`Tested commit: \`${sha.slice(0, 7)}\``] : []),
    ...(runUrl ? [`Workflow run: ${runUrl}`] : []),
    '',
    formatMatrixTable(reports, { compareMap, runId }),
    '',
  ]

  const nonPassing = reports.filter((r) => classifyReportStatus(r) !== 'pass')
  if (nonPassing.length > 0) {
    lines.push(hasCompatFail ? '### Failing Details' : '### Infrastructure Error Details')
    lines.push('')
    if (!hasCompatFail && hasInfraError) {
      lines.push(
        '> Environment/registry infrastructure error prevented full verification; no skin compatibility failure was detected. Re-run the workflow once npm/runner recovers.',
      )
      lines.push('')
    }
    for (const r of nonPassing) {
      lines.push(`### DSH \`${r.dsh?.version ?? 'unknown'}\``)
      lines.push(formatFailureDetails(r))
      lines.push('')
    }
    if (runId) {
      lines.push('Download failure screenshots & `report.json`:')
      lines.push('```bash')
      for (const r of nonPassing) {
        lines.push(`gh run download ${runId} -n canary-${r.dsh?.version ?? 'unknown'}`)
      }
      lines.push('```')
    }
  } else if (reports.length > 0) {
    lines.push('All static host contract checks and live Chromium invariants passed across tested DSH versions.')
    if (runId) {
      lines.push(`Screenshots are attached to this workflow run (\`gh run download ${runId}\`) for final visual review.`)
    }
  }

  return lines.join('\n')
}

function parseArgs(argv) {
  const opts = {
    input: '',
    mode: 'summary',
    compareMap: {},
    runUrl: process.env.RUN_URL ?? '',
    runId: process.env.RUN_ID ?? '',
    sha: process.env.GITHUB_SHA ?? '',
    githubOutput: process.env.GITHUB_OUTPUT || null,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--input') opts.input = resolve(argv[++i])
    else if (arg === '--mode') opts.mode = argv[++i]
    else if (arg === '--compare-map') opts.compareMap = JSON.parse(argv[++i] || '{}')
    else if (arg === '--run-url') opts.runUrl = argv[++i]
    else if (arg === '--run-id') opts.runId = argv[++i]
    else if (arg === '--sha') opts.sha = argv[++i]
    else if (arg === '--github-output') opts.githubOutput = argv[++i]
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.input) throw new Error('--input <dir> is required')
  const reports = loadReports(opts.input)

  if (opts.mode === 'gate-status') {
    const statuses = reports.map(classifyReportStatus)
    const hasCompatFail = statuses.includes('compat_fail')
    const hasInfraError = statuses.includes('infra_error')
    const allPassed = reports.length > 0 && !hasCompatFail && !hasInfraError
    const payload = {
      total: reports.length,
      allPassed,
      hasCompatFail,
      hasInfraError,
    }
    if (opts.githubOutput) {
      appendFileSync(
        opts.githubOutput,
        [
          `total=${payload.total}`,
          `all_passed=${payload.allPassed}`,
          `has_compat_fail=${payload.hasCompatFail}`,
          `has_infra_error=${payload.hasInfraError}`,
          '',
        ].join('\n'),
      )
    }
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n')
    return
  }

  if (opts.mode === 'pr-comment') {
    process.stdout.write(
      formatPrComment(reports, {
        compareMap: opts.compareMap,
        runUrl: opts.runUrl,
        runId: opts.runId,
        sha: opts.sha,
      }) + '\n',
    )
    return
  }

  if (opts.mode === 'issues-json') {
    const actions = planIssueActions(reports, {
      compareMap: opts.compareMap,
      runUrl: opts.runUrl,
      runId: opts.runId,
      sha: opts.sha,
    })
    const allOk = reports.length > 0 && reports.every((r) => classifyReportStatus(r) === 'pass')
    process.stdout.write(JSON.stringify({ allOk, actions }, null, 2) + '\n')
    return
  }

  // Default: GitHub Actions Job Summary markdown
  const statuses = reports.map(classifyReportStatus)
  const overallBadge =
    reports.length === 0
      ? 'NO REPORTS'
      : statuses.includes('compat_fail')
        ? 'FAIL'
        : statuses.includes('infra_error')
          ? 'INFRA ERROR (NO COMPAT ISSUE OPENED)'
          : 'PASS'
  const summaryLines = [
    `## Verdandi Real-Host Canary Summary (${overallBadge})`,
    '',
    formatMatrixTable(reports, { compareMap: opts.compareMap, runId: opts.runId }),
    '',
  ]
  for (const r of reports.filter((x) => classifyReportStatus(x) !== 'pass')) {
    const kind = classifyReportStatus(r) === 'infra_error' ? 'Infrastructure Error' : 'Failures'
    summaryLines.push(`### ${kind} on DSH \`${r.dsh?.version ?? 'unknown'}\``)
    summaryLines.push(formatFailureDetails(r))
    summaryLines.push('')
  }
  process.stdout.write(summaryLines.join('\n') + '\n')
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntrypoint) {
  try {
    main()
  } catch (error) {
    console.error(`[format-github] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
