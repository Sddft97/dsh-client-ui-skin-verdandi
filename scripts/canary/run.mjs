/**
 * Verdandi real-host canary CLI (`pnpm canary`).
 *
 * Usage:
 *   pnpm canary -- --dsh 0.3.0-rc.5
 *   pnpm canary -- --dsh 0.4.0-rc.1 --preset clean,shim
 *   pnpm canary -- --dsh local --out output/canary-local
 *   pnpm canary -- --dsh next --extra-plugin @some-scope/custom-plugin
 *
 * Exit codes:
 *   0  all static host-contract checks and live browser invariants passed
 *   1  confirmed compatibility regression (`status: "compat_fail"`)
 *   2  usage error or environment/infrastructure fault (`status: "infra_error"`,
 *      never converted into a `[dsh-compat]` GitHub Issue)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchHeadlessBrowser } from './cdp.mjs'
import { auditHostContract } from './host-contract.mjs'
import { bootIsolatedHost, CanaryInfraError, ensureDshRuntime } from './host-runner.mjs'
import { runLiveProbe } from './probe.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHIM_PLUGIN_DIR = join(REPO_ROOT, 'scripts', 'canary', 'fixtures', 'community-shim')

const PRESET_PLUGINS = {
  clean: [],
  shim: [`@verdandi-canary/community-shim@link:${SHIM_PLUGIN_DIR.replace(/\\/g, '/')}`],
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseArgs(argv) {
  const opts = {
    dsh: 'local',
    presets: ['clean'],
    extraPlugins: [],
    outDir: null,
    cacheRoot: join(REPO_ROOT, '.canary-cache'),
    keepHome: false,
    auditOnly: false,
    retries: 1,
  }

  const parsedPresets = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg === '--help' || arg === '-h') {
      console.log([
        'Usage: pnpm canary -- [options]',
        '',
        'Options:',
        '  --dsh <spec>             local | semver | dist-tag (latest, next, alpha). Default: local',
        '  --preset <list>          Comma-separated or repeatable presets: clean, shim. Default: clean',
        '  --extra-plugin <pkg>     Additional community plugin to include manually (repeatable)',
        '  --retries <n>            In-run retry count per failing preset (default: 1)',
        '  --out <dir>              Output directory for report.json, summary.md, screenshots',
        '  --cache <dir>            Cache directory for downloaded DSH runtimes (default: .canary-cache)',
        '  --audit-only             Run static host-contract audit only (no browser)',
        '  --keep-home              Preserve temporary DSH_HOME directories for inspection',
      ].join('\n'))
      process.exit(0)
    }
    if (arg === '--dsh') {
      opts.dsh = argv[++i]
    } else if (arg.startsWith('--dsh=')) {
      opts.dsh = arg.slice(6)
    } else if (arg === '--preset') {
      parsedPresets.push(...argv[++i].split(/[,\s]+/).map((s) => s.trim()).filter(Boolean))
    } else if (arg.startsWith('--preset=')) {
      parsedPresets.push(...arg.slice(9).split(/[,\s]+/).map((s) => s.trim()).filter(Boolean))
    } else if (arg === '--extra-plugin') {
      opts.extraPlugins.push(argv[++i])
    } else if (arg.startsWith('--extra-plugin=')) {
      opts.extraPlugins.push(arg.slice(15))
    } else if (arg === '--retries') {
      opts.retries = Math.max(0, Number(argv[++i]))
    } else if (arg.startsWith('--retries=')) {
      opts.retries = Math.max(0, Number(arg.slice(10)))
    } else if (arg === '--out') {
      opts.outDir = resolve(argv[++i])
    } else if (arg.startsWith('--out=')) {
      opts.outDir = resolve(arg.slice(6))
    } else if (arg === '--cache') {
      opts.cacheRoot = resolve(argv[++i])
    } else if (arg.startsWith('--cache=')) {
      opts.cacheRoot = resolve(arg.slice(8))
    } else if (arg === '--keep-home') {
      opts.keepHome = true
    } else if (arg === '--audit-only') {
      opts.auditOnly = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (parsedPresets.length > 0) opts.presets = [...new Set(parsedPresets)]

  for (const preset of opts.presets) {
    if (preset === 'ecosystem') {
      throw new Error(
        'Preset "ecosystem" was removed to eliminate external npm dependency false positives. Use `--preset clean,shim` (zero-dependency local community shim) or pass `--extra-plugin <pkg>` manually.',
      )
    }
    if (!Object.hasOwn(PRESET_PLUGINS, preset)) {
      throw new Error(`Unknown preset "${preset}". Supported: ${Object.keys(PRESET_PLUGINS).join(', ')}`)
    }
  }
  return opts
}

function buildMarkdownSummary(report) {
  const lines = []
  const statusBadge =
    report.status === 'pass'
      ? 'PASS'
      : report.status === 'infra_error'
        ? 'INFRA ERROR'
        : 'FAIL'
  lines.push(`# Verdandi Canary Report — DSH \`${report.dsh.version}\` (${statusBadge})`)
  lines.push('')
  lines.push(`- **Skin version**: \`${report.skinVersion}\``)
  lines.push(`- **DSH spec / version**: \`${report.dsh.spec}\` → \`${report.dsh.version}\``)
  lines.push(`- **Status**: \`${report.status}\``)
  lines.push(`- **Timestamp**: \`${report.timestamp}\``)
  lines.push(`- **Upstream release**: https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${report.dsh.version}`)
  lines.push('')

  if (report.infraError) {
    lines.push('## Infrastructure Error')
    lines.push('')
    lines.push(`- **Code**: \`${report.infraError.code}\``)
    lines.push(`- **Detail**: \`${report.infraError.message.replace(/\r?\n/g, ' ').slice(0, 400)}\``)
    lines.push('')
  }

  if (report.contract) {
    lines.push('## 1. Static Host Contract Audit')
    lines.push('')
    lines.push(
      `- Scanned **${report.contract.scannedPackages}** client packages (${report.contract.scannedFiles} JS files): **${report.contract.ok ? 'PASS' : 'FAIL'}**`,
    )
    lines.push(`- Discovered markdown CSS classes: \`${report.contract.discoveredClasses.markdown.join('`, `') || 'none'}\``)
    lines.push(`- Discovered sidebarCol CSS classes: \`${report.contract.discoveredClasses.sidebarCol.join('`, `') || 'none'}\``)
    if (report.contract.missingRequired.length > 0) {
      lines.push('- **Missing REQUIRED markers**:')
      for (const item of report.contract.missingRequired) {
        lines.push(`  - \`${item.id}\` (\`${item.needle}\`) — ${item.reason}`)
      }
    }
    if (report.contract.missingAdvisory.length > 0) {
      lines.push('- Missing advisory markers:')
      for (const item of report.contract.missingAdvisory) {
        lines.push(`  - \`${item.id}\` (\`${item.needle}\`) — ${item.reason}`)
      }
    }
    lines.push('')
  }

  if (report.presets.length > 0) {
    lines.push('## 2. Live Browser Canary Runs')
    lines.push('')
    for (const run of report.presets) {
      const pluginsLabel = Object.keys(run.extraPlugins).length > 0
        ? Object.entries(run.extraPlugins).map(([k, v]) => `${k}@${v}`).join(', ')
        : 'none (clean official DSH)'
      const runBadge =
        run.status === 'pass'
          ? run.recoveredOnRetry ? 'PASS (recovered on retry)' : 'PASS'
          : run.status === 'infra_error'
            ? 'INFRA ERROR'
            : 'FAIL'
      lines.push(`### Preset: \`${run.preset}\` — **${runBadge}** (${run.passed}/${run.total})`)
      lines.push(`- Extra plugins: ${pluginsLabel}`)
      lines.push(`- Attempts: ${run.attempts ?? 1}`)
      if (run.error) {
        lines.push(`- **Fatal error**: \`${run.error}\``)
      }
      if (run.failedChecks.length > 0) {
        lines.push('')
        lines.push('| Stage | Check | Detail |')
        lines.push('| --- | --- | --- |')
        for (const f of run.failedChecks) {
          const safeDetail = f.detail.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').slice(0, 260)
          lines.push(`| \`${f.stage}\` | \`${f.id}\` | ${safeDetail} |`)
        }
      }
      if (run.screenshots.length > 0) {
        lines.push(`- Screenshots (\`${run.preset}/\`): ${run.screenshots.map((s) => `\`${s}\``).join(', ')}`)
      }
      if (run.notes.length > 0) {
        lines.push(`- Notes: ${run.notes.join('; ')}`)
      }
      lines.push('')
    }
  }

  return lines.join('\n')
}

async function runPresetOnce({ runtime, preset, extraPlugins, presetOut, keepHome }) {
  let host = null
  let browser = null
  try {
    console.log('[canary] Booting isolated dsh web instance...')
    host = await bootIsolatedHost({
      runtime,
      repoRoot: REPO_ROOT,
      extraPlugins,
      keepHome,
    })
    console.log(`[canary] dsh web ready (port bound, isolated home: ${host.dshHome})`)

    try {
      browser = await launchHeadlessBrowser({ width: 1600, height: 1000 })
    } catch (error) {
      throw new CanaryInfraError(
        `Headless Chromium launch failed: ${error instanceof Error ? error.message : String(error)}`,
        { code: 'browser_launch', cause: error },
      )
    }
    console.log(`[canary] Headless Chromium ready (${browser.executablePath})`)

    const result = await runLiveProbe({
      browser,
      url: host.url,
      outDir: presetOut,
      presetName: preset,
    })

    return {
      ...result,
      status: result.ok ? 'pass' : 'compat_fail',
      failureKind: result.ok ? null : 'compat',
      infraCode: null,
      extraPlugins: host.resolvedExtraPlugins,
      error: null,
      hostLogs: result.ok ? null : host.getLogs(),
    }
  } catch (error) {
    const isInfra = error instanceof CanaryInfraError
    const message = error instanceof Error ? error.message : String(error)
    return {
      preset,
      ok: false,
      status: isInfra ? 'infra_error' : 'compat_fail',
      failureKind: isInfra ? 'infra' : 'compat',
      infraCode: isInfra ? error.code : null,
      passed: 0,
      total: 1,
      failedChecks: [{ stage: isInfra ? 'infra' : 'boot', id: isInfra ? error.code : 'fatal', passed: false, detail: message }],
      checks: [{ stage: isInfra ? 'infra' : 'boot', id: isInfra ? error.code : 'fatal', passed: false, detail: message }],
      screenshots: [],
      notes: [],
      extraPlugins: host?.resolvedExtraPlugins ?? {},
      error: message,
      hostLogs: host?.getLogs?.() ?? null,
    }
  } finally {
    if (browser) await browser.close()
    if (host) await host.close()
  }
}

function writeReportFiles(outDir, report) {
  mkdirSync(outDir, { recursive: true })
  const reportJsonPath = join(outDir, 'report.json')
  const summaryMdPath = join(outDir, 'summary.md')
  writeFileSync(reportJsonPath, JSON.stringify(report, null, 2) + '\n')
  writeFileSync(summaryMdPath, buildMarkdownSummary(report) + '\n')
  return { reportJsonPath, summaryMdPath }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (!existsSync(join(REPO_ROOT, 'lib', 'client.js'))) {
    throw new Error('Built bundle `lib/client.js` not found. Run `pnpm build` before `pnpm canary`.')
  }

  const skinPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

  console.log(`[canary] Resolving DSH runtime (${opts.dsh})...`)
  let runtime
  try {
    runtime = await ensureDshRuntime({ spec: opts.dsh, cacheRoot: opts.cacheRoot })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const code = error instanceof CanaryInfraError ? error.code : 'runtime_resolve'
    const fallbackOut = opts.outDir ?? join(REPO_ROOT, 'output', 'canary', `${stamp}-${opts.dsh.replace(/[^a-z0-9.-]/gi, '-')}`)
    const infraReport = {
      ok: false,
      status: 'infra_error',
      timestamp: new Date().toISOString(),
      skinVersion: skinPkg.version,
      dsh: { spec: opts.dsh, version: opts.dsh },
      infraError: { code, message },
      contract: null,
      presets: [],
    }
    const { reportJsonPath, summaryMdPath } = writeReportFiles(fallbackOut, infraReport)
    console.error(`[canary] Infrastructure error (${code}): ${message}`)
    console.log(`[canary] Overall: INFRA ERROR`)
    console.log(`[canary] Report:  ${reportJsonPath}`)
    console.log(`[canary] Summary: ${summaryMdPath}`)
    process.exit(2)
  }

  console.log(`[canary] Target DSH: ${runtime.version} (${runtime.packageDir})`)

  const outDir = opts.outDir ?? join(REPO_ROOT, 'output', 'canary', `${stamp}-${runtime.version}`)
  mkdirSync(outDir, { recursive: true })

  // Step 1: Static Host Contract Audit (100% deterministic)
  console.log('[canary] Running static host contract audit...')
  const contract = auditHostContract(runtime.packageDir)
  console.log(
    `[canary] Contract audit: ${contract.ok ? 'PASS' : 'FAIL'} (${contract.scannedPackages} packages, missing required: ${contract.missingRequired.length}, advisory: ${contract.missingAdvisory.length})`,
  )
  if (contract.discoveredClasses.markdown.length > 0) {
    console.log(`[canary]   markdown classes: ${contract.discoveredClasses.markdown.join(', ')}`)
  }

  const presetRuns = []
  const maxAttempts = 1 + opts.retries

  if (!opts.auditOnly) {
    for (const preset of opts.presets) {
      const extraPlugins = [...new Set([...PRESET_PLUGINS[preset], ...opts.extraPlugins])]
      const presetOut = join(outDir, preset)
      mkdirSync(presetOut, { recursive: true })

      console.log(`\n[canary] === Preset "${preset}" (extra plugins: ${extraPlugins.join(', ') || 'none'}) ===`)

      let finalRun = null
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (attempt > 1) {
          console.log(`[canary] Retry attempt ${attempt}/${maxAttempts} for preset "${preset}" in a fresh isolated DSH_HOME...`)
        }
        const run = await runPresetOnce({
          runtime,
          preset,
          extraPlugins,
          presetOut,
          keepHome: opts.keepHome,
        })
        finalRun = {
          ...run,
          attempts: attempt,
          recoveredOnRetry: attempt > 1 && run.status === 'pass',
        }
        if (run.status === 'pass') break
        if (attempt < maxAttempts) {
          const delayMs = run.status === 'infra_error' ? 8000 : 3000
          console.warn(
            `[canary] Preset "${preset}" returned ${run.status} on attempt ${attempt}/${maxAttempts}; retrying in ${delayMs / 1000}s...`,
          )
          await sleep(delayMs)
        }
      }

      presetRuns.push(finalRun)

      if (finalRun.error) {
        console.error(`[canary] Preset "${preset}" ${finalRun.status}: ${finalRun.error}`)
      } else {
        for (const check of finalRun.checks) {
          const mark = check.passed ? 'PASS' : 'FAIL'
          console.log(`  [${mark}] ${check.stage}/${check.id}${check.passed ? '' : ` -> ${check.detail}`}`)
        }
      }
      const label = finalRun.recoveredOnRetry ? 'PASS (recovered on retry)' : finalRun.status.toUpperCase()
      console.log(`[canary] Preset "${preset}" result: ${label} (${finalRun.passed}/${finalRun.total})`)
    }
  }

  const compatFailed = !contract.ok || presetRuns.some((run) => run.status === 'compat_fail')
  const infraFailed = !compatFailed && presetRuns.some((run) => run.status === 'infra_error')
  const status = compatFailed ? 'compat_fail' : infraFailed ? 'infra_error' : 'pass'

  const report = {
    ok: status === 'pass',
    status,
    timestamp: new Date().toISOString(),
    skinVersion: skinPkg.version,
    dsh: {
      spec: runtime.spec,
      version: runtime.version,
    },
    infraError: null,
    contract,
    presets: presetRuns,
  }

  const { reportJsonPath, summaryMdPath } = writeReportFiles(outDir, report)

  console.log(`\n[canary] Overall: ${status.toUpperCase()}`)
  console.log(`[canary] Report:  ${reportJsonPath}`)
  console.log(`[canary] Summary: ${summaryMdPath}`)

  process.exit(status === 'pass' ? 0 : status === 'compat_fail' ? 1 : 2)
}

main().catch((error) => {
  console.error(`[canary] Error: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
})
