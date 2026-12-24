/**
 * Isolated DSH runtime resolver, profile builder, and `dsh web` launcher.
 *
 * Keeps every run completely isolated from the developer's `~/.dsh` directory:
 *   - `@deepseek-ai/dsh@<version>` is installed once into `.canary-cache/dsh/<version>`
 *     (or resolved from PATH when `--dsh local` is requested).
 *   - A fresh temporary `DSH_HOME` is created per preset run, seeded with the
 *     synthetic v4 session fixture, and linked to this repository's local build.
 *   - `dsh --profile web --no-open --port 0` boots headlessly with zero API keys
 *     or user credentials, and its entire process tree is torn down on close.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { writeFixtureSession } from './fixture-session.mjs'

const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const PNPM_CMD = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const DSH_CMD = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'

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

/**
 * Resolve a DSH version spec (`local`, semver, or npm dist-tag like `next` / `alpha`)
 * to a runnable `{ version, binPath, packageDir }` descriptor.
 */
export function ensureDshRuntime({ spec = 'local', cacheRoot }) {
  if (spec === 'local') {
    const whereTool = process.platform === 'win32' ? 'where' : 'which'
    const found = spawnSync(whereTool, [process.platform === 'win32' ? 'dsh.cmd' : 'dsh'], {
      encoding: 'utf8',
    })
    const binPath = (found.stdout ?? '').split(/\r?\n/).map((line) => line.trim()).find(Boolean)
    if (!binPath || !existsSync(binPath)) {
      throw new Error('`--dsh local` requested, but `dsh` was not found on PATH.')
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
      throw new Error('Could not locate installed `@deepseek-ai/dsh` package directory for `--dsh local`.')
    }
    return {
      spec,
      version,
      entryScript: join(packageDir, 'lib', 'bin.js'),
      packageDir,
    }
  }

  const resolvedVersion = execChecked(
    NPM_CMD,
    ['view', `@deepseek-ai/dsh@${spec}`, 'version'],
    { label: `npm view @deepseek-ai/dsh@${spec}` },
  ).split(/\r?\n/).pop().trim()

  if (!resolvedVersion) {
    throw new Error(`Could not resolve npm version for @deepseek-ai/dsh@${spec}`)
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
      'nodeLinker: hoisted\nminimumReleaseAge: 0\n',
    )
    execChecked(
      PNPM_CMD,
      ['install', '--no-frozen-lockfile', '--ignore-scripts', '--prefer-offline'],
      { cwd: installDir, label: `pnpm install @deepseek-ai/dsh@${resolvedVersion}`, timeoutMs: 360000 },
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
 * Supports `@scope/pkg`, `@scope/pkg@1.2.3`, `pkg`, `pkg@latest`.
 */
function parsePluginSpec(spec) {
  const at = spec.startsWith('@') ? spec.indexOf('@', 1) : spec.indexOf('@')
  if (at === -1) return { name: spec, range: 'latest' }
  return { name: spec.slice(0, at), range: spec.slice(at + 1) || 'latest' }
}

/**
 * Boot an isolated `dsh web` instance with this repository's skin linked and
 * optional extra community plugins installed.
 */
export async function bootIsolatedHost({
  runtime,
  repoRoot,
  extraPlugins = [],
  keepHome = false,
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

  // Build the profile manifest directly so local linking and ecosystem plugins
  // install cleanly without interactive prompts or minimumReleaseAge blocks.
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

  // Exempt canary profile from pnpm release-age gates or build prompts.
  writeFileSync(
    join(profileDir, 'pnpm-workspace.yaml'),
    'minimumReleaseAge: 0\n',
  )

  execChecked(
    PNPM_CMD,
    ['install', '--no-frozen-lockfile', '--ignore-scripts', '--prefer-offline'],
    {
      cwd: profileDir,
      label: `pnpm install (profile web, plugins: ${installedPlugins.join(', ') || 'clean'})`,
      timeoutMs: 240000,
    },
  )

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
        rejectUrl(
          new Error(
            `Timed out waiting for dsh web URL after 120s.\nstdout:\n${stdoutLines.join('').slice(-4000)}\nstderr:\n${stderrLines.join('').slice(-4000)}`,
          ),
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
        rejectUrl(
          new Error(
            `dsh web exited prematurely with code ${code}.\nstdout:\n${stdoutLines.join('')}\nstderr:\n${stderrLines.join('')}`,
          ),
        )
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
