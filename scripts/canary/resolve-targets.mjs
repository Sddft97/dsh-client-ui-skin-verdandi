/**
 * Resolve target `@deepseek-ai/dsh` versions, upstream compare URLs, and a
 * cache fingerprint for the GitHub Actions canary workflow.
 *
 * Queries the public npm registry and `deepseek-ai/deepseek-harness` GitHub
 * releases directly via Node 24's built-in `fetch` (zero external deps).
 *
 * Usage:
 *   node scripts/canary/resolve-targets.mjs --mode schedule
 *   node scripts/canary/resolve-targets.mjs --mode pr
 *   node scripts/canary/resolve-targets.mjs --mode dispatch --dsh 0.4.0-alpha.1
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const UPSTREAM_REPO = 'deepseek-ai/deepseek-harness'
const DSH_NPM_URL = 'https://registry.npmjs.org/-/package/@deepseek-ai%2Fdsh/dist-tags'
const ECOSYSTEM_NPM_URL = 'https://registry.npmjs.org/-/package/@linxin666%2Fdsh-web-all/dist-tags'
const UPSTREAM_RELEASES_URL = `https://api.github.com/repos/${UPSTREAM_REPO}/releases?per_page=20`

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
 * Compute a deterministic fingerprint over the skin source/bundle and resolved
 * upstream versions so scheduled runs can skip when nothing has changed.
 */
export function computeFingerprint({ repoRoot = REPO_ROOT, dshVersions, ecosystemVersion, presets }) {
  const hash = createHash('sha256')
  const pkgPath = join(repoRoot, 'package.json')
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    hash.update(`skin:${pkg.version}\n`)
  }
  for (const rel of ['src/client/index.ts', 'src/client/verdandi.module.css', 'cordis.patch.yml']) {
    const full = join(repoRoot, rel)
    if (existsSync(full)) {
      hash.update(`${rel}:\n`)
      hash.update(readFileSync(full))
    }
  }
  hash.update(`dsh:${dshVersions.join(',')}\n`)
  hash.update(`ecosystem:${ecosystemVersion ?? 'none'}\n`)
  hash.update(`presets:${presets.join(',')}\n`)
  return hash.digest('hex').slice(0, 20)
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': 'verdandi-canary-resolver',
      ...headers,
    },
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`)
  }
  return await res.json()
}

function parseArgs(argv) {
  const opts = {
    mode: 'schedule',
    dsh: 'auto',
    presets: 'clean,ecosystem',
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
    else if (arg === '--github-output') opts.githubOutput = argv[++i]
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

  const [dshDistTags, ecoDistTags] = await Promise.all([
    fetchJson(DSH_NPM_URL),
    fetchJson(ECOSYSTEM_NPM_URL).catch(() => ({})),
  ])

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

  let versions = []
  if (opts.mode === 'dispatch' && opts.dsh && opts.dsh !== 'auto') {
    const specs = opts.dsh.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)
    for (const spec of specs) {
      const resolved = dshDistTags[spec] ?? spec
      if (!versions.includes(resolved)) versions.push(resolved)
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
    versions = [...new Set([...explicit, ...selectChannelVersions(dshDistTags, baseChannels)])]
  } else {
    versions = selectChannelVersions(dshDistTags, ['latest', 'next', 'alpha'])
  }

  const compareMap = {}
  for (const ver of versions) {
    compareMap[ver] = buildUpstreamCompareUrl(ver, releaseTags)
  }

  const ecosystemVersion = ecoDistTags.latest ?? 'unknown'
  const fingerprint = computeFingerprint({
    repoRoot: REPO_ROOT,
    dshVersions: versions,
    ecosystemVersion,
    presets,
  })

  const payload = {
    mode: opts.mode,
    versions,
    distTags: dshDistTags,
    ecosystemVersion,
    presets,
    fingerprint,
    compareMap,
  }

  writeGithubOutputs(opts.githubOutput, {
    matrix: JSON.stringify(versions),
    versions_csv: versions.join(','),
    presets: presets.join(','),
    ecosystem_version: ecosystemVersion,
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
