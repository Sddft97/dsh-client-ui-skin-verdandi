/**
 * Resolve target `@deepseek-ai/dsh` versions, upstream compare URLs, and a
 * deterministic cache fingerprint for the GitHub Actions canary workflow.
 *
 * Queries only the official `@deepseek-ai/dsh` npm packument and
 * `deepseek-ai/deepseek-harness` GitHub releases via Node 24's built-in
 * `fetch` (zero third-party package dependencies).
 *
 * Usage:
 *   node scripts/canary/resolve-targets.mjs --mode schedule --presets clean,shim --min-age-minutes 15
 *   node scripts/canary/resolve-targets.mjs --mode pr --presets clean,shim
 *   node scripts/canary/resolve-targets.mjs --mode dispatch --dsh 0.4.0-rc.1 --presets clean,shim
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const UPSTREAM_REPO = 'deepseek-ai/deepseek-harness'
const DSH_PACKUMENT_URL = 'https://registry.npmjs.org/@deepseek-ai%2Fdsh'
const UPSTREAM_RELEASES_URL = `https://api.github.com/repos/${UPSTREAM_REPO}/releases?per_page=20`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Extract explicit DSH semver mentions (e.g. `0.4.0-alpha.1`, `0.3.0-rc.5`)
 * from PR metadata (branch name, title, body).
 */
export function extractDshVersionsFromText(text) {
  if (!text) return []
  const matches = text.match(/\b\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?\b/g) ?? []
  return [...new Set(matches)]
}

/**
 * Deduplicate dist-tag versions while preserving channel order (`latest`, `next`, `alpha`).
 */
export function selectChannelVersions(distTags, channels = ['latest', 'next', 'alpha']) {
  const seen = new Set()
  const out = []
  for (const channel of channels) {
    const ver = distTags?.[channel]
    if (typeof ver === 'string' && ver.length > 0 && !seen.has(ver)) {
      seen.add(ver)
      out.push(ver)
    }
  }
  return out
}

/**
 * Filter out freshly published versions younger than `minAgeMinutes` so
 * scheduled runs avoid npm multi-package monorepo publish/CDN propagation races.
 */
export function filterMatureVersions(versions, publishTimes = {}, { nowMs = Date.now(), minAgeMinutes = 0 } = {}) {
  if (!minAgeMinutes || minAgeMinutes <= 0) {
    return { ready: [...versions], deferred: [] }
  }
  const ready = []
  const deferred = []
  for (const version of versions) {
    const publishedAt = publishTimes?.[version]
    const publishedMs = typeof publishedAt === 'string' ? Date.parse(publishedAt) : Number.NaN
    if (!Number.isFinite(publishedMs)) {
      ready.push(version)
      continue
    }
    const ageMinutes = Math.max(0, Math.floor((nowMs - publishedMs) / 60000))
    if (ageMinutes < minAgeMinutes) {
      deferred.push({ version, publishedAt, ageMinutes })
    } else {
      ready.push(version)
    }
  }
  return { ready, deferred }
}

/**
 * Given upstream release tag names (newest first, e.g. `dsh-v0.4.0-alpha.1`),
 * find the immediately preceding release tag for `version` and build a GitHub
 * compare URL.
 */
export function buildUpstreamCompareUrl(version, releaseTags = []) {
  const targetTag = `dsh-v${version}`
  const dshTags = releaseTags.filter((tag) => typeof tag === 'string' && tag.startsWith('dsh-v'))
  const idx = dshTags.indexOf(targetTag)
  const prevTag = idx !== -1 && idx + 1 < dshTags.length
    ? dshTags[idx + 1]
    : dshTags.find((tag) => tag !== targetTag) ?? null

  if (!prevTag) {
    return `https://github.com/${UPSTREAM_REPO}/releases/tag/${targetTag}`
  }
  return `https://github.com/${UPSTREAM_REPO}/compare/${prevTag}...${targetTag}`
}

/**
 * Compute a deterministic fingerprint over the skin source, local shim fixture,
 * and resolved official DSH versions so scheduled runs skip unchanged states
 * without being churned by third-party npm packages.
 */
export function computeFingerprint({ repoRoot = REPO_ROOT, dshVersions, presets }) {
  const hash = createHash('sha256')
  const pkgPath = join(repoRoot, 'package.json')
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    hash.update(`skin:${pkg.version}\n`)
  }
  for (const rel of [
    'src/client/index.ts',
    'src/client/verdandi.module.css',
    'cordis.patch.yml',
    'scripts/canary/fixtures/community-shim/lib/client.js',
  ]) {
    const full = join(repoRoot, rel)
    if (existsSync(full)) {
      hash.update(`${rel}:\n`)
      hash.update(readFileSync(full))
    }
  }
  hash.update(`dsh:${dshVersions.join(',')}\n`)
  hash.update(`presets:${presets.join(',')}\n`)
  return hash.digest('hex').slice(0, 20)
}

async function fetchJson(url, headers = {}, { retryDelaysMs = [2000, 5000], timeoutMs = 20000 } = {}) {
  const maxAttempts = retryDelaysMs.length + 1
  let lastError = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: {
          accept: 'application/json',
          'user-agent': 'verdandi-canary-resolver',
          ...headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) {
        const retryable = res.status === 429 || res.status >= 500
        const err = new Error(`HTTP ${res.status} fetching ${url}`)
        if (retryable && attempt < maxAttempts) {
          lastError = err
          await sleep(retryDelaysMs[attempt - 1])
          continue
        }
        throw err
      }
      return await res.json()
    } catch (error) {
      lastError = error
      if (attempt >= maxAttempts) break
      await sleep(retryDelaysMs[attempt - 1])
    }
  }
  throw lastError
}

function parseArgs(argv) {
  const opts = {
    mode: 'schedule',
    dsh: 'auto',
    presets: 'clean,shim',
    minAgeMinutes: null,
    githubOutput: process.env.GITHUB_OUTPUT || null,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--mode') opts.mode = argv[++i]
    else if (arg.startsWith('--mode=')) opts.mode = arg.slice(7)
    else if (arg === '--dsh') opts.dsh = argv[++i]
    else if (arg.startsWith('--dsh=')) opts.dsh = arg.slice(6)
    else if (arg === '--presets') opts.presets = argv[++i]
    else if (arg.startsWith('--presets=')) opts.presets = arg.slice(10)
    else if (arg === '--min-age-minutes') opts.minAgeMinutes = Number(argv[++i])
    else if (arg.startsWith('--min-age-minutes=')) opts.minAgeMinutes = Number(arg.slice(18))
    else if (arg === '--github-output') opts.githubOutput = argv[++i]
  }
  if (opts.minAgeMinutes === null || Number.isNaN(opts.minAgeMinutes)) {
    opts.minAgeMinutes = opts.mode === 'schedule' ? 15 : 0
  }
  return opts
}

function writeGithubOutputs(outputFile, map) {
  if (!outputFile) return
  const lines = []
  for (const [key, value] of Object.entries(map)) {
    const str = String(value)
    if (str.includes('\n')) {
      const delim = `EOF_${key.toUpperCase()}_${Date.now()}`
      lines.push(`${key}<<${delim}\n${str}\n${delim}\n`)
    } else {
      lines.push(`${key}=${str}\n`)
    }
  }
  appendFileSync(outputFile, lines.join(''))
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const presets = opts.presets.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)

  const packument = await fetchJson(DSH_PACKUMENT_URL)
  const dshDistTags = packument?.['dist-tags'] ?? {}
  const publishTimes = packument?.time ?? {}

  let releaseTags = []
  try {
    const ghHeaders = process.env.GITHUB_TOKEN
      ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
      : {}
    const releases = await fetchJson(UPSTREAM_RELEASES_URL, ghHeaders)
    if (Array.isArray(releases)) {
      releaseTags = releases.map((r) => r.tag_name).filter(Boolean)
    }
  } catch {
    // Non-fatal: fall back to direct release tag URLs.
  }

  let candidateVersions = []
  if (opts.mode === 'dispatch' && opts.dsh && opts.dsh !== 'auto') {
    const specs = opts.dsh.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)
    for (const spec of specs) {
      const resolved = dshDistTags[spec] ?? spec
      if (!candidateVersions.includes(resolved)) candidateVersions.push(resolved)
    }
  } else if (opts.mode === 'pr') {
    const prText = [
      process.env.PR_BRANCH ?? '',
      process.env.PR_TITLE ?? '',
      process.env.PR_BODY ?? '',
    ].join('\n')
    const prLabels = (process.env.PR_LABELS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    const explicit = extractDshVersionsFromText(prText).filter((v) => {
      // Ignore our own skin version (e.g. 0.2.0) when scanning PR text unless it matches a DSH dist-tag
      const skinPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))
      return v !== skinPkg.version || Object.values(dshDistTags).includes(v)
    })
    const baseChannels = prLabels.includes('dsh-compat')
      ? ['latest', 'next', 'alpha']
      : ['latest', 'next']
    candidateVersions = [...new Set([...explicit, ...selectChannelVersions(dshDistTags, baseChannels)])]
  } else {
    candidateVersions = selectChannelVersions(dshDistTags, ['latest', 'next', 'alpha'])
  }

  const { ready: versions, deferred } = filterMatureVersions(candidateVersions, publishTimes, {
    minAgeMinutes: opts.minAgeMinutes,
  })

  const compareMap = {}
  for (const ver of versions) {
    compareMap[ver] = buildUpstreamCompareUrl(ver, releaseTags)
  }

  const fingerprint = computeFingerprint({
    repoRoot: REPO_ROOT,
    dshVersions: versions,
    presets,
  })

  const deferredCsv = deferred.map((d) => `${d.version} (${d.ageMinutes}m old)`).join(', ')

  const payload = {
    mode: opts.mode,
    versions,
    deferred,
    distTags: dshDistTags,
    presets,
    minAgeMinutes: opts.minAgeMinutes,
    fingerprint,
    compareMap,
  }

  writeGithubOutputs(opts.githubOutput, {
    matrix: JSON.stringify(versions),
    versions_csv: versions.join(','),
    deferred_csv: deferredCsv,
    has_targets: versions.length > 0 ? 'true' : 'false',
    presets: presets.join(','),
    fingerprint,
    compare_map: JSON.stringify(compareMap),
  })

  console.log(JSON.stringify(payload, null, 2))
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntrypoint) {
  main().catch((error) => {
    console.error(`[resolve-targets] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}
