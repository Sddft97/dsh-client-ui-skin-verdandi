/**
 * Format canary `report.json` outputs into structured GitHub artifacts:
 *   - GitHub Actions Job Summary (`summary`)
 *   - Deduplicated compatibility failure Issue body (`issue`, ready for OpenAI Dots)
 *   - Sticky PR verification comment (`pr-comment`, closes the Dots -> CI loop)
 *
 * Usage:
 *   node scripts/canary/format-github.mjs --input <dir> --mode summary
 *   node scripts/canary/format-github.mjs --input <dir> --mode pr-comment --run-url <url> --run-id <id>
 *   node scripts/canary/format-github.mjs --input <dir> --mode issues-json --run-url <url> --run-id <id>
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PR_COMMENT_MARKER = '<!-- verdandi-canary-pr-report -->'

export function issueMarkerFor(dshVersion) {
  return `<!-- verdandi-canary:dsh=${dshVersion} -->`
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
  const icon = presetRun.ok ? 'PASS' : 'FAIL'
  return `**${icon}** (${presetRun.passed}/${presetRun.total})`
}

/**
 * Format a compact multi-version matrix summary table (used in both Job Summary
 * and sticky PR comments).
 */
export function formatMatrixTable(reports, { compareMap = {}, runId = '' } = {}) {
  const lines = [
    '| DSH Version | Static Contract | `clean` | `ecosystem` | Upstream Diff | Artifact |',
    '| --- | --- | --- | --- | --- | --- |',
  ]

  for (const r of reports) {
    const ver = r.dsh?.version ?? 'unknown'
    const clean = r.presets?.find((p) => p.preset === 'clean')
    const eco = r.presets?.find((p) => p.preset === 'ecosystem')
    const contractStr = r.contract?.ok
      ? `PASS (${r.contract.scannedPackages} pkgs)`
      : `**FAIL** (${r.contract?.missingRequired?.length ?? '?'} missing)`
    const compareUrl = compareMap[ver] ?? `https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${ver}`
    const artifactCell = runId ? `\`canary-${ver}\`` : `\`output/canary-${ver}\``
    lines.push(
      `| \`${ver}\` | ${contractStr} | ${formatPresetStatus(clean)} | ${formatPresetStatus(eco)} | [diff](${compareUrl}) | ${artifactCell} |`,
    )
  }
  return lines.join('\n')
}

function formatFailureDetails(report) {
  const lines = []
  if (report.contract && !report.contract.ok) {
    lines.push('#### Missing Required Host Contract Markers')
    for (const item of report.contract.missingRequired ?? []) {
      lines.push(`- \`${item.id}\` (\`${item.needle}\`) — ${item.reason}`)
    }
    lines.push('')
  }

  for (const preset of report.presets ?? []) {
    if (preset.ok) continue
    lines.push(`#### Live Failures — Preset \`${preset.preset}\` (${preset.passed}/${preset.total})`)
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
    `- **Local / sandbox reproduction**: \`pnpm build && pnpm canary -- --dsh ${ver} --preset clean,ecosystem\``,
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
 * Format the sticky PR verification comment posted after running the real
 * headless DSH canary on a Pull Request (including PRs opened by OpenAI Dots).
 */
export function formatPrComment(reports, { compareMap = {}, runUrl = '', runId = '', sha = '' } = {}) {
  const allOk = reports.length > 0 && reports.every((r) => r.ok)
  const badge = allOk ? 'PASS' : 'FAIL'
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

  const failing = reports.filter((r) => !r.ok)
  if (failing.length > 0) {
    lines.push('### Failing Details')
    lines.push('')
    for (const r of failing) {
      lines.push(`### DSH \`${r.dsh?.version ?? 'unknown'}\``)
      lines.push(formatFailureDetails(r))
      lines.push('')
    }
    if (runId) {
      lines.push(`Download failure screenshots & \`report.json\`:`)
      lines.push('```bash')
      for (const r of failing) {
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
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--input') opts.input = resolve(argv[++i])
    else if (arg === '--mode') opts.mode = argv[++i]
    else if (arg === '--compare-map') opts.compareMap = JSON.parse(argv[++i] || '{}')
    else if (arg === '--run-url') opts.runUrl = argv[++i]
    else if (arg === '--run-id') opts.runId = argv[++i]
    else if (arg === '--sha') opts.sha = argv[++i]
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.input) throw new Error('--input <dir> is required')
  const reports = loadReports(opts.input)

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
    const actions = reports.map((report) => {
      const ver = report.dsh?.version ?? 'unknown'
      if (report.ok) {
        return {
          action: 'resolve',
          version: ver,
          marker: issueMarkerFor(ver),
          comment: [
            `Canary is now **PASS** on DSH \`${ver}\`${opts.sha ? ` at commit \`${opts.sha.slice(0, 7)}\`` : ''}.`,
            ...(opts.runUrl ? [`Workflow run: ${opts.runUrl}`] : []),
            '',
            formatMatrixTable([report], { compareMap: opts.compareMap, runId: opts.runId }),
          ].join('\n'),
        }
      }
      return {
        action: 'open-or-update',
        ...formatFailureIssue(report, {
          compareUrl: opts.compareMap[ver],
          runUrl: opts.runUrl,
          runId: opts.runId,
          sha: opts.sha,
        }),
      }
    })
    process.stdout.write(JSON.stringify({ allOk: reports.length > 0 && reports.every((r) => r.ok), actions }, null, 2) + '\n')
    return
  }

  // Default: GitHub Actions Job Summary markdown
  const summaryLines = [
    `## Verdandi Real-Host Canary Summary (${reports.every((r) => r.ok) ? 'PASS' : 'FAIL'})`,
    '',
    formatMatrixTable(reports, { compareMap: opts.compareMap, runId: opts.runId }),
    '',
  ]
  for (const r of reports.filter((x) => !x.ok)) {
    summaryLines.push(`### Failures on DSH \`${r.dsh?.version ?? 'unknown'}\``)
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
