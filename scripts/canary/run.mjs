/**
 * Verdandi real-host canary CLI (`pnpm canary`).
 *
 * Usage:
 *   pnpm canary -- --dsh 0.3.0-rc.5
 *   pnpm canary -- --dsh 0.4.0-alpha.1 --preset clean,ecosystem
 *   pnpm canary -- --dsh local --out output/canary-local
 *   pnpm canary -- --dsh next --extra-plugin @linxin666/dsh-web-all
 *
 * Exit codes:
 *   0  all host-contract and live browser invariants passed
 *   1  one or more invariants failed (structured report written to <out>)
 *   2  usage / setup error
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchHeadlessBrowser } from './cdp.mjs'
import { auditHostContract } from './host-contract.mjs'
import { bootIsolatedHost, ensureDshRuntime } from './host-runner.mjs'
import { runLiveProbe } from './probe.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const PRESET_PLUGINS = {
  clean: [],
  ecosystem: ['@linxin666/dsh-web-all'],
}

function parseArgs(argv) {
  const opts = {
    dsh: 'local',
    presets: ['clean'],
    extraPlugins: [],
    outDir: null,
    cacheRoot: join(REPO_ROOT, '.canary-cache'),
    keepHome: false,
    auditOnly: false,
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
        '  --preset <list>          Comma-separated or repeatable presets: clean, ecosystem. Default: clean',
        '  --extra-plugin <pkg>     Additional community plugin to include (repeatable)',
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
    if (!Object.hasOwn(PRESET_PLUGINS, preset)) {
      throw new Error(`Unknown preset "${preset}". Supported: ${Object.keys(PRESET_PLUGINS).join(', ')}`)
    }
  }
  return opts
}

function buildMarkdownSummary(report) {
  const lines = []
  const statusBadge = report.ok ? 'PASS' : 'FAIL'
  lines.push(`# Verdandi Canary Report — DSH \`${report.dsh.version}\` (${statusBadge})`)
  lines.push('')
  lines.push(`- **Skin version**: \`${report.skinVersion}\``)
  lines.push(`- **DSH spec / version**: \`${report.dsh.spec}\` → \`${report.dsh.version}\``)
  lines.push(`- **Timestamp**: \`${report.timestamp}\``)
  lines.push(`- **Upstream release**: https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v${report.dsh.version}`)
  lines.push('')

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

  if (report.presets.length > 0) {
    lines.push('## 2. Live Browser Canary Runs')
    lines.push('')
    for (const run of report.presets) {
      const pluginsLabel = Object.keys(run.extraPlugins).length > 0
        ? Object.entries(run.extraPlugins).map(([k, v]) => `${k}@${v}`).join(', ')
        : 'none (clean official DSH)'
      lines.push(`### Preset: \`${run.preset}\` — **${run.ok ? 'PASS' : 'FAIL'}** (${run.passed}/${run.total})`)
      lines.push(`- Extra plugins: ${pluginsLabel}`)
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

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (!existsSync(join(REPO_ROOT, 'lib', 'client.js'))) {
    throw new Error('Built bundle `lib/client.js` not found. Run `pnpm build` before `pnpm canary`.')
  }

  const skinPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))

  console.log(`[canary] Resolving DSH runtime (${opts.dsh})...`)
  const runtime = ensureDshRuntime({ spec: opts.dsh, cacheRoot: opts.cacheRoot })
  console.log(`[canary] Target DSH: ${runtime.version} (${runtime.packageDir})`)

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const outDir = opts.outDir ?? join(REPO_ROOT, 'output', 'canary', `${stamp}-${runtime.version}`)
  mkdirSync(outDir, { recursive: true })

  // Step 1: Static Host Contract Audit
  console.log('[canary] Running static host contract audit...')
  const contract = auditHostContract(runtime.packageDir)
  console.log(
    `[canary] Contract audit: ${contract.ok ? 'PASS' : 'FAIL'} (${contract.scannedPackages} packages, missing required: ${contract.missingRequired.length}, advisory: ${contract.missingAdvisory.length})`,
  )
  if (contract.discoveredClasses.markdown.length > 0) {
    console.log(`[canary]   markdown classes: ${contract.discoveredClasses.markdown.join(', ')}`)
  }

  const presetRuns = []

  if (!opts.auditOnly) {
    for (const preset of opts.presets) {
      const extraPlugins = [...new Set([...PRESET_PLUGINS[preset], ...opts.extraPlugins])]
      const presetOut = join(outDir, preset)
      mkdirSync(presetOut, { recursive: true })

      console.log(`\n[canary] === Preset "${preset}" (extra plugins: ${extraPlugins.join(', ') || 'none'}) ===`)
      let host = null
      let browser = null
      try {
        console.log('[canary] Booting isolated dsh web instance...')
        host = await bootIsolatedHost({
          runtime,
          repoRoot: REPO_ROOT,
          extraPlugins,
          keepHome: opts.keepHome,
        })
        console.log(`[canary] dsh web ready (port bound, isolated home: ${host.dshHome})`)

        browser = await launchHeadlessBrowser({ width: 1600, height: 1000 })
        console.log(`[canary] Headless Chromium ready (${browser.executablePath})`)

        const result = await runLiveProbe({
          browser,
          url: host.url,
          outDir: presetOut,
          presetName: preset,
        })

        presetRuns.push({
          ...result,
          extraPlugins: host.resolvedExtraPlugins,
          error: null,
          hostLogs: result.ok ? null : host.getLogs(),
        })

        for (const check of result.checks) {
          const mark = check.passed ? 'PASS' : 'FAIL'
          console.log(`  [${mark}] ${check.stage}/${check.id}${check.passed ? '' : ` -> ${check.detail}`}`)
        }
        console.log(`[canary] Preset "${preset}" result: ${result.ok ? 'PASS' : 'FAIL'} (${result.passed}/${result.total})`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[canary] Preset "${preset}" fatal error: ${message}`)
        presetRuns.push({
          preset,
          ok: false,
          passed: 0,
          total: 1,
          failedChecks: [{ stage: 'boot', id: 'fatal', passed: false, detail: message }],
          checks: [{ stage: 'boot', id: 'fatal', passed: false, detail: message }],
          screenshots: [],
          notes: [],
          extraPlugins: host?.resolvedExtraPlugins ?? {},
          error: message,
          hostLogs: host?.getLogs?.() ?? null,
        })
      } finally {
        if (browser) await browser.close()
        if (host) await host.close()
      }
    }
  }

  const allOk = contract.ok && presetRuns.every((run) => run.ok)
  const report = {
    ok: allOk,
    timestamp: new Date().toISOString(),
    skinVersion: skinPkg.version,
    dsh: {
      spec: runtime.spec,
      version: runtime.version,
    },
    contract,
    presets: presetRuns,
  }

  const reportJsonPath = join(outDir, 'report.json')
  const summaryMdPath = join(outDir, 'summary.md')
  writeFileSync(reportJsonPath, JSON.stringify(report, null, 2) + '\n')
  writeFileSync(summaryMdPath, buildMarkdownSummary(report) + '\n')

  console.log(`\n[canary] Overall: ${allOk ? 'PASS' : 'FAIL'}`)
  console.log(`[canary] Report:  ${reportJsonPath}`)
  console.log(`[canary] Summary: ${summaryMdPath}`)

  process.exit(allOk ? 0 : 1)
}

main().catch((error) => {
  console.error(`[canary] Error: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
})
