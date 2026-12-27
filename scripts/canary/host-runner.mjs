/**
 * Isolated DSH runtime resolver, profile builder, and `dsh web` launcher.
 *
 * Keeps every run completely isolated from the developer's `~/.dsh` directory:
 *   - `@deepseek-ai/dsh@<version>` is installed once into `.canary-cache/dsh/<version>`
 *     with transient-registry backoff retries (or resolved from PATH for `--dsh local`).
 *   - A fresh temporary `DSH_HOME` is created per preset run, seeded with the
 *     synthetic v4 session fixture, and linked to this repository's local build.
 *   - Profile `pnpm-workspace.yaml` mirrors real DSH (`nodeLinker: hoisted`,
 *     `autoInstallPeers: false`) so peerDependencies never trigger unintended
 *     npm downloads; when all profile plugins are local `link:` packages (as in
 *     `clean` and `shim`), profile setup runs 100% `--offline`.
 *   - Environment / registry / boot faults throw `CanaryInfraError` so callers
 *     never misreport infrastructure issues as skin compatibility regressions.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { writeFixtureSession } from './fixture-session.mjs'

const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const PNPM_CMD = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const DSH_CMD = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'

const DEFAULT_RETRY_DELAYS_MS = [15000, 30000]

const TRANSIENT_ERROR_PATTERNS = [
  /ERR_PNPM_NO_MATCHING_VERSION/i,
  /ERR_PNPM_FETCH_/i,
  /ERR_PNPM_META_FETCH_FAIL/i,
  /ERR_PNPM_TARBALL_/i,
  /ERR_PNPM_REGISTRY_/i,
  /ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|EPIPE|EACCES/i,
  /socket hang up|network timeout|fetch failed/i,
  /\b(?:HTTP\s*)?(?:429|500|502|503|504)\b/i,
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Error raised for environment, registry, network, or host-infrastructure faults
 * that must NOT be misclassified as a Verdandi skin compatibility regression.
 */
export class CanaryInfraError extends Error {
  constructor(message, { code = 'infra_error', cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'CanaryInfraError'
    this.code = code
  }
}

/**
 * True when an error message reflects a transient registry, CDN propagation,
 * or network failure worth retrying with backoff.
 */
export function isTransientRegistryError(errorOrMessage) {
  const text = errorOrMessage instanceof Error ? errorOrMessage.message : String(errorOrMessage ?? '')
  return TRANSIENT_ERROR_PATTERNS.some((pattern) => pattern.test(text))
}

function execChecked(cmd, args, { cwd, env, label = cmd, timeoutMs = 300000 } = {}) {
  const useCmdShim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)
  const bin = useCmdShim ? (process.env.ComSpec || 'cmd.exe') : cmd
  const finalArgs = useCmdShim ? ['/d', '/s', '/c', cmd, ...args] : args
  const res = spawnSync(bin, finalArgs, {
    cwd,
    env: env ? { ...process.env, ...env } : process.env,
    encoding: 'utf8',
    timeout: timeoutMs,
  })
  if (res.error) throw new Error(`${label} failed to launch: ${res.error.message}`)
  if (res.status !== 0) {
    const tail = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim().slice(-2000)
    throw new Error(`${label} exited with code ${res.status}:\n${tail}`)
  }
  return (res.stdout ?? '').trim()
}

async function execCheckedWithRetry(
  cmd,
  args,
  { cwd, env, label = cmd, timeoutMs = 300000, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS, infraCode = 'npm_install' } = {},
) {
  const maxAttempts = retryDelaysMs.length + 1
  let lastError = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return execChecked(cmd, args, { cwd, env, label, timeoutMs })
    } catch (error) {
      lastError = error
      const canRetry = attempt < maxAttempts && isTransientRegistryError(error)
      if (!canRetry) break
      const delayMs = retryDelaysMs[attempt - 1]
      console.warn(
        `[canary] Transient error in "${label}" (attempt ${attempt}/${maxAttempts}); retrying in ${Math.round(delayMs / 1000)}s...`,
      )
      await sleep(delayMs)
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError)
  throw new CanaryInfraError(message, { code: infraCode, cause: lastError })
}

/**
 * Resolve a DSH version spec (`local`, semver, or npm dist-tag like `next` / `alpha`)
 * to a runnable `{ version, entryScript, packageDir }` descriptor.
 */
export async function ensureDshRuntime({ spec = 'local', cacheRoot, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS }) {
  if (spec === 'local') {
    const whereTool = process.platform === 'win32' ? 'where' : 'which'
    const found = spawnSync(whereTool, [process.platform === 'win32' ? 'dsh.cmd' : 'dsh'], {
      encoding: 'utf8',
    })
    const binPath = (found.stdout ?? '').split(/\r?\n/).map((line) => line.trim()).find(Boolean)
    if (!binPath || !existsSync(binPath)) {
      throw new CanaryInfraError('`--dsh local` requested, but `dsh` was not found on PATH.', {
        code: 'local_dsh_missing',
      })
    }
    const version = execChecked(DSH_CMD, ['--version'], { label: 'dsh --version' }).split(/\r?\n/).pop().trim()
    // Locate global @deepseek-ai/dsh package directory via npm root -g
    let packageDir = null
    try {
      const globalRoot = execChecked(NPM_CMD, ['root', '-g'], { label: 'npm root -g' })
      const candidate = join(globalRoot, '@deepseek-ai', 'dsh')
      if (existsSync(join(candidate, 'package.json'))) packageDir = candidate
    } catch {
      // fall back to sibling lookup from binPath
    }
    if (!packageDir) {
      const guess = resolve(dirname(binPath), 'node_modules', '@deepseek-ai', 'dsh')
      if (existsSync(join(guess, 'package.json'))) packageDir = guess
    }
    if (!packageDir) {
      throw new CanaryInfraError(
        'Could not locate installed `@deepseek-ai/dsh` package directory for `--dsh local`.',
        { code: 'local_dsh_missing' },
      )
    }
    return {
      spec,
      version,
      entryScript: join(packageDir, 'lib', 'bin.js'),
      packageDir,
    }
  }

  // Exact semver skips an extra `npm view` round-trip.
  const isExactSemver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(spec)
  const resolvedVersion = isExactSemver
    ? spec
    : (
        await execCheckedWithRetry(
          NPM_CMD,
          ['view', `@deepseek-ai/dsh@${spec}`, 'version'],
          {
            label: `npm view @deepseek-ai/dsh@${spec}`,
            retryDelaysMs,
            infraCode: 'npm_resolve',
          },
        )
      )
        .split(/\r?\n/)
        .pop()
        .trim()

  if (!resolvedVersion) {
    throw new CanaryInfraError(`Could not resolve npm version for @deepseek-ai/dsh@${spec}`, {
      code: 'npm_resolve',
    })
  }

  const installDir = join(cacheRoot, 'dsh', resolvedVersion)
  const packageDir = join(installDir, 'node_modules', '@deepseek-ai', 'dsh')
  const entryScript = join(packageDir, 'lib', 'bin.js')
  const readyMarker = join(installDir, '.canary-ready')

  let installedVersion = null
  if (existsSync(readyMarker) && existsSync(join(packageDir, 'package.json'))) {
    try {
      installedVersion = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')).version
    } catch {
      installedVersion = null
    }
  }

  if (installedVersion !== resolvedVersion || !existsSync(entryScript)) {
    rmSync(installDir, { recursive: true, force: true })
    mkdirSync(installDir, { recursive: true })
    writeFileSync(
      join(installDir, 'package.json'),
      JSON.stringify(
        {
          name: `dsh-canary-runtime-${resolvedVersion.replace(/[^a-z0-9-]/gi, '-')}`,
          private: true,
          dependencies: {
            '@deepseek-ai/dsh': resolvedVersion,
          },
        },
        null,
        2,
      ) + '\n',
    )
    writeFileSync(
      join(installDir, 'pnpm-workspace.yaml'),
      [
        'packages:',
        '  - .',
        '',
        'nodeLinker: hoisted',
        'strictPeerDependencies: false',
        'minimumReleaseAge: 0',
        '',
      ].join('\n'),
    )
    await execCheckedWithRetry(
      PNPM_CMD,
      ['install', '--no-frozen-lockfile', '--ignore-scripts', '--prefer-offline'],
      {
        cwd: installDir,
        label: `pnpm install @deepseek-ai/dsh@${resolvedVersion}`,
        timeoutMs: 360000,
        retryDelaysMs,
        infraCode: 'dsh_runtime_install',
      },
    )
    writeFileSync(readyMarker, `${resolvedVersion}\n`)
  }

  return {
    spec,
    version: resolvedVersion,
    entryScript,
    packageDir,
  }
}

/**
 * Parse a plugin specifier into `{ name, range }` for `package.json`.
 * Supports `@scope/pkg`, `@scope/pkg@1.2.3`, `@scope/pkg@link:/abs/path`,
 * `pkg`, `pkg@latest`.
 */
export function parsePluginSpec(spec) {
  const at = spec.startsWith('@') ? spec.indexOf('@', 1) : spec.indexOf('@')
  if (at === -1) return { name: spec, range: 'latest' }
  let range = spec.slice(at + 1) || 'latest'
  if (range.startsWith('link:')) {
    range = `link:${range.slice(5).replace(/\\/g, '/')}`
  }
  return { name: spec.slice(0, at), range }
}

/**
 * Boot an isolated `dsh web` instance with this repository's skin linked and
 * optional extra plugins (local `link:` fixtures or manual npm specs) installed.
 */
export async function bootIsolatedHost({
  runtime,
  repoRoot,
  extraPlugins = [],
  keepHome = false,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
}) {
  const skinPkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
  const skinName = skinPkg.name

  const runRoot = join(tmpdir(), `verdandi-canary-home-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`)
  const dshHome = join(runRoot, 'dsh-home')
  const workspaceDir = join(runRoot, 'workspace')
  const profileDir = join(dshHome, 'profiles', 'web')
  mkdirSync(profileDir, { recursive: true })
  mkdirSync(workspaceDir, { recursive: true })
  writeFileSync(join(workspaceDir, 'README.md'), '# Verdandi Canary Workspace\n')

  // Seed a schema-valid v4 session before booting so DSH indexes it immediately.
  const fixture = writeFixtureSession({ dshHome, workspaceDir })

  // Build the profile manifest directly so local linking and optional plugins
  // install cleanly without interactive prompts or peer auto-install drift.
  const dependencies = {
    [skinName]: `link:${repoRoot.replace(/\\/g, '/')}`,
  }
  const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']
  const installedPlugins = []

  for (const rawSpec of extraPlugins) {
    const { name, range } = parsePluginSpec(rawSpec)
    dependencies[name] = range
    bundles.push(name)
    installedPlugins.push(`${name}@${range}`)
  }
  bundles.push(skinName)

  writeFileSync(
    join(profileDir, 'package.json'),
    JSON.stringify(
      {
        name: 'dsh-profile-web',
        private: true,
        dependencies,
        dsh: {
          profile: {
            bundles,
          },
        },
      },
      null,
      2,
    ) + '\n',
  )

  // Mirror real DSH profile settings (`~/.dsh/profiles/web/pnpm-workspace.yaml`):
  // `autoInstallPeers: false` prevents pnpm from downloading host packages like
  // `@deepseek-ai/dsh` or `react` into the profile when installing plugins.
  writeFileSync(
    join(profileDir, 'pnpm-workspace.yaml'),
    [
      'packages:',
      '  - .',
      '',
      'nodeLinker: hoisted',
      'autoInstallPeers: false',
      'strictPeerDependencies: false',
      'minimumReleaseAge: 0',
      '',
    ].join('\n'),
  )

  const allLocal = Object.values(dependencies).every((range) => range.startsWith('link:'))
  const installArgs = allLocal
    ? ['install', '--no-frozen-lockfile', '--ignore-scripts', '--offline']
    : ['install', '--no-frozen-lockfile', '--ignore-scripts', '--prefer-offline']

  await execCheckedWithRetry(PNPM_CMD, installArgs, {
    cwd: profileDir,
    label: `pnpm install (profile web, plugins: ${installedPlugins.join(', ') || 'clean'})`,
    timeoutMs: 240000,
    retryDelaysMs: allLocal ? [] : retryDelaysMs,
    infraCode: 'profile_install',
  })

  // Resolve exact installed versions of any extra plugins for the report.
  const resolvedExtraPlugins = {}
  for (const rawSpec of extraPlugins) {
    const { name } = parsePluginSpec(rawSpec)
    const pkgPath = join(profileDir, 'node_modules', ...name.split('/'), 'package.json')
    if (existsSync(pkgPath)) {
      resolvedExtraPlugins[name] = JSON.parse(readFileSync(pkgPath, 'utf8')).version
    }
  }

  const child = spawn(
    process.execPath,
    [runtime.entryScript, '--profile', 'web', '--no-open', '--port', '0'],
    {
      cwd: workspaceDir,
      env: {
        ...process.env,
        DSH_HOME: dshHome,
        DSH_TELEMETRY_DISABLED: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  const stdoutLines = []
  const stderrLines = []

  const close = async () => {
    try {
      if (child.pid && !child.killed) {
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        } else {
          child.kill('SIGTERM')
          await new Promise((r) => setTimeout(r, 400))
          if (!child.killed) child.kill('SIGKILL')
        }
      }
    } catch {
      // ignore
    }
    if (!keepHome) {
      await new Promise((r) => setTimeout(r, 250))
      try {
        rmSync(runRoot, { recursive: true, force: true })
      } catch {
        // ignore transient Windows file locks
      }
    }
  }

  try {
    const url = await new Promise((resolveUrl, rejectUrl) => {
      const timer = setTimeout(() => {
        const logs = `stdout:\n${stdoutLines.join('').slice(-4000)}\nstderr:\n${stderrLines.join('').slice(-4000)}`
        rejectUrl(
          new CanaryInfraError(`Timed out waiting for dsh web URL after 120s.\n${logs}`, {
            code: 'dsh_boot_timeout',
          }),
        )
      }, 120000)

      const inspectChunk = (chunk) => {
        const text = chunk.toString('utf8')
        stdoutLines.push(text)
        const match = text.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)
        if (match) {
          clearTimeout(timer)
          resolveUrl(match[0])
        }
      }

      child.stdout.on('data', inspectChunk)
      child.stderr.on('data', (chunk) => {
        const text = chunk.toString('utf8')
        stderrLines.push(text)
        const match = text.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)
        if (match) {
          clearTimeout(timer)
          resolveUrl(match[0])
        }
      })
      child.once('exit', (code) => {
        clearTimeout(timer)
        const combinedLogs = `${stdoutLines.join('')}\n${stderrLines.join('')}`
        const message = `dsh web exited prematurely with code ${code}.\nstdout:\n${stdoutLines.join('')}\nstderr:\n${stderrLines.join('')}`
        // If our own skin package caused the boot crash, treat it as a real
        // compatibility failure; otherwise classify as a host/infra boot fault.
        if (/verdandi|ui-skin-verdandi/i.test(combinedLogs)) {
          rejectUrl(new Error(message))
        } else {
          rejectUrl(new CanaryInfraError(message, { code: 'dsh_boot_exit' }))
        }
      })
    })

    return {
      url,
      dshHome,
      workspaceDir,
      fixture,
      resolvedExtraPlugins,
      getLogs: () => ({
        stdout: stdoutLines.join('').slice(-4000),
        stderr: stderrLines.join('').slice(-4000),
      }),
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}
