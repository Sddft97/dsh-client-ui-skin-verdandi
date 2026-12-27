import { describe, expect, it } from 'vitest'
import { zstdDecompressSync } from 'node:zlib'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  buildFixtureJsonl,
  encodeSegment,
  FIXTURE_PROMPT_MARKER,
  projectKey,
  writeFixtureSession,
} from '../scripts/canary/fixture-session.mjs'
import { HOST_CONTRACT } from '../scripts/canary/host-contract.mjs'
import {
  CanaryInfraError,
  isTransientRegistryError,
  parsePluginSpec,
} from '../scripts/canary/host-runner.mjs'
import {
  buildUpstreamCompareUrl,
  computeFingerprint,
  extractDshVersionsFromText,
  filterMatureVersions,
  selectChannelVersions,
} from '../scripts/canary/resolve-targets.mjs'
import {
  classifyReportStatus,
  formatFailureIssue,
  formatMatrixTable,
  formatPrComment,
  issueMarkerFor,
  planIssueActions,
  PR_COMMENT_MARKER,
} from '../scripts/canary/format-github.mjs'

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

/** Split a buffer containing concatenated standard Zstd frames by magic bytes. */
function splitZstdFrames(buf: Buffer): Buffer[] {
  const offsets: number[] = []
  let pos = 0
  while (pos < buf.length) {
    const idx = buf.indexOf(ZSTD_MAGIC, pos)
    if (idx === -1) break
    offsets.push(idx)
    pos = idx + 4
  }
  return offsets.map((start, i) => buf.subarray(start, offsets[i + 1] ?? buf.length))
}

describe('canary harness invariants', () => {
  it('encodes workspace project keys and session segments safely', () => {
    expect(encodeSegment('.')).toBe('~002E')
    expect(encodeSegment('..')).toBe('~002E~002E')
    expect(encodeSegment('verdandi-canary-01')).toBe('verdandi-canary-01')
    expect(projectKey('C:\\Users\\test\\workspace')).toBe('--C-Users-test-workspace--')
    expect(projectKey('/tmp/verdandi/workspace')).toBe('--tmp-verdandi-workspace--')
  })

  it('writes a two-frame Zstd v4 session log with header isolated in frame 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'verdandi-canary-unit-'))
    try {
      const workspaceDir = join(dir, 'workspace')
      const { filePath, workspaceDir: canonicalWs } = writeFixtureSession({ dshHome: dir, workspaceDir })
      const frames = splitZstdFrames(readFileSync(filePath))
      expect(frames).toHaveLength(2)

      // Frame 1 MUST hold only the single newline-terminated header line (DSH header-scan contract)
      const headerText = zstdDecompressSync(frames[0]).toString('utf8')
      expect(headerText.endsWith('\n')).toBe(true)
      expect(headerText.indexOf('\n')).toBe(headerText.length - 1)
      const header = JSON.parse(headerText)
      expect(header.type).toBe('session')
      expect(header.version).toBe(4)
      expect(header.cwd).toBe(canonicalWs)
      expect(header.isSeeded).toBe(false)

      // Frame 2 holds all events with contiguous monotonic sequence numbers
      const eventsText = zstdDecompressSync(frames[1]).toString('utf8')
      const events = eventsText.trim().split('\n').map((line) => JSON.parse(line))
      expect(events.map((e) => e.seq)).toEqual(events.map((_, idx) => idx))

      const types = new Set(events.map((e) => e.type))
      expect(types.has('session/title')).toBe(true)
      expect(types.has('system/message')).toBe(true)
      expect(types.has('request/context')).toBe(true)
      expect(types.has('request/header')).toBe(true)
      expect(types.has('user/message')).toBe(true)
      expect(types.has('assistant/message')).toBe(true)
      expect(types.has('tool/call')).toBe(true)
      expect(types.has('tool/result')).toBe(true)

      const raw = buildFixtureJsonl({ workspaceDir: canonicalWs })
      expect(raw).toContain(FIXTURE_PROMPT_MARKER)
      expect(raw).toContain('thinkBody')
      expect(raw).toContain('| Surface | Host Anchor |')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('declares unique host contract rule ids with clear rationales', () => {
    const ids = HOST_CONTRACT.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of HOST_CONTRACT) {
      expect(entry.needle.length).toBeGreaterThan(0)
      expect(entry.reason.length).toBeGreaterThan(0)
      expect(['required', 'advisory']).toContain(entry.severity)
    }
  })

  it('parses local link specs and classifies transient registry/infra errors', () => {
    expect(parsePluginSpec('@verdandi-canary/community-shim@link:C:\\repo\\shim')).toEqual({
      name: '@verdandi-canary/community-shim',
      range: 'link:C:/repo/shim',
    })
    expect(parsePluginSpec('@scope/pkg@1.2.3')).toEqual({ name: '@scope/pkg', range: '1.2.3' })
    expect(parsePluginSpec('plain-pkg')).toEqual({ name: 'plain-pkg', range: 'latest' })

    expect(isTransientRegistryError('ERR_PNPM_NO_MATCHING_VERSION No matching version found')).toBe(true)
    expect(isTransientRegistryError(new Error('HTTP 503 fetching registry'))).toBe(true)
    expect(isTransientRegistryError('ECONNRESET socket hang up')).toBe(true)
    expect(isTransientRegistryError('Assertion failed: assistant-avatar missing')).toBe(false)

    const infraErr = new CanaryInfraError('registry down', { code: 'dsh_runtime_install' })
    expect(infraErr).toBeInstanceOf(Error)
    expect(infraErr.name).toBe('CanaryInfraError')
    expect(infraErr.code).toBe('dsh_runtime_install')
  })

  it('ships a self-contained zero-dependency community-shim fixture that stamps and cleans up data-pane', () => {
    const shimRoot = resolve(process.cwd(), 'scripts/canary/fixtures/community-shim')
    const shimPkg = JSON.parse(readFileSync(join(shimRoot, 'package.json'), 'utf8'))
    expect(shimPkg.name).toBe('@verdandi-canary/community-shim')
    expect(shimPkg.dependencies).toBeUndefined()
    expect(shimPkg.peerDependencies).toBeUndefined()
    expect(shimPkg.dsh?.bundle?.patch).toBe('./cordis.patch.yml')

    document.body.innerHTML = `
      <div class="pI_x6G_sidebarCol"></div>
      <div class="pI_x6G_centerCol"></div>
      <div class="pI_x6G_rightbarCol"></div>
    `
    type ShimLoadSpec = { id: string; factory: (req: unknown) => { apply: (ctx: unknown) => void } }
    const loaded: ShimLoadSpec[] = []
    const win = window as unknown as { __ModuleLoader__?: { load: (spec: ShimLoadSpec) => void } }
    const prevLoader = win.__ModuleLoader__
    win.__ModuleLoader__ = {
      load(spec) {
        loaded.push(spec)
      },
    }
    try {
      const source = readFileSync(join(shimRoot, 'lib/client.js'), 'utf8')
      new Function(source)()
      expect(loaded).toHaveLength(1)
      expect(loaded[0].id).toBe('@verdandi-canary/community-shim')

      const disposers: Array<() => void> = []
      const mod = loaded[0].factory(() => ({}))
      mod.apply({
        effect(fn: () => () => void) {
          disposers.push(fn())
        },
      })

      expect(document.body.getAttribute('data-canary-community-shim')).toBe('1')
      expect(document.querySelector('.pI_x6G_sidebarCol')?.getAttribute('data-pane')).toBe('sidebar')
      expect(document.querySelector('.pI_x6G_centerCol')?.getAttribute('data-pane')).toBe('conversation')
      expect(document.querySelector('.pI_x6G_rightbarCol')?.getAttribute('data-pane')).toBe('details')

      for (const dispose of disposers) dispose()
      expect(document.body.hasAttribute('data-canary-community-shim')).toBe(false)
      expect(document.querySelector('.pI_x6G_centerCol')?.hasAttribute('data-pane')).toBe(false)
    } finally {
      win.__ModuleLoader__ = prevLoader
      document.body.innerHTML = ''
    }
  })

  it('resolves unique channel versions, applies publish cool-down, and hashes without external ecosystem drift', () => {
    expect(
      selectChannelVersions({ latest: '0.3.0-rc.4', next: '0.3.0-rc.5', alpha: '0.4.0-alpha.1' }),
    ).toEqual(['0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1'])

    expect(
      selectChannelVersions({ latest: '0.3.0-rc.5', next: '0.3.0-rc.5', alpha: '0.4.0-alpha.1' }),
    ).toEqual(['0.3.0-rc.5', '0.4.0-alpha.1'])

    const nowMs = Date.parse('2026-12-27T06:15:00.000Z')
    const filtered = filterMatureVersions(
      ['0.3.0-rc.5', '0.4.0-rc.1', '0.4.0-alpha.4'],
      {
        '0.3.0-rc.5': '2026-12-23T08:53:49.000Z',
        '0.4.0-rc.1': '2026-12-27T06:05:00.000Z', // 10m old (< 15m)
        '0.4.0-alpha.4': '2026-12-27T05:55:00.000Z', // 20m old (>= 15m)
      },
      { nowMs, minAgeMinutes: 15 },
    )
    expect(filtered.ready).toEqual(['0.3.0-rc.5', '0.4.0-alpha.4'])
    expect(filtered.deferred).toHaveLength(1)
    expect(filtered.deferred[0].version).toBe('0.4.0-rc.1')
    expect(filtered.deferred[0].ageMinutes).toBe(10)

    expect(
      filterMatureVersions(['0.4.0-rc.1'], { '0.4.0-rc.1': '2026-12-27T06:14:50.000Z' }, { nowMs, minAgeMinutes: 0 }).ready,
    ).toEqual(['0.4.0-rc.1'])

    expect(extractDshVersionsFromText('fix/dsh-0.4.0-alpha.2: adapt to 0.4.0-alpha.2 and 0.3.0-rc.5')).toEqual([
      '0.4.0-alpha.2',
      '0.3.0-rc.5',
    ])

    expect(
      buildUpstreamCompareUrl('0.4.0-alpha.1', ['dsh-v0.4.0-alpha.1', 'dsh-v0.3.0-rc.5', 'dsh-v0.3.0-rc.4']),
    ).toBe('https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.3.0-rc.5...dsh-v0.4.0-alpha.1')

    const fpA = computeFingerprint({
      dshVersions: ['0.3.0-rc.5', '0.4.0-rc.1'],
      presets: ['clean', 'shim'],
    })
    const fpB = computeFingerprint({
      dshVersions: ['0.3.0-rc.5', '0.4.0-rc.2'],
      presets: ['clean', 'shim'],
    })
    expect(fpA).toHaveLength(20)
    expect(fpA).not.toBe(fpB)
  })

  it('separates compat failures from infra errors so environment faults never open dsh-compat Issues', () => {
    const compatFailReport = {
      ok: false,
      status: 'compat_fail',
      skinVersion: '0.2.0',
      dsh: { spec: 'alpha', version: '0.4.0-alpha.2' },
      contract: {
        ok: false,
        scannedPackages: 76,
        missingRequired: [{ id: 'attr:data-composer-dock', needle: 'data-composer-dock', reason: '0.3 composer strip' }],
        discoveredClasses: { markdown: ['XYZ_markdown'], sidebarCol: ['ABC_sidebarCol'] },
      },
      presets: [
        {
          preset: 'clean',
          status: 'compat_fail',
          ok: false,
          passed: 25,
          total: 26,
          failedChecks: [{ stage: 'session-light', id: 'composer-dock-present', detail: 'null' }],
        },
        {
          preset: 'shim',
          status: 'pass',
          ok: true,
          passed: 27,
          total: 27,
          failedChecks: [],
        },
      ],
    }

    const infraErrorReport = {
      ok: false,
      status: 'infra_error',
      skinVersion: '0.2.0',
      dsh: { spec: 'next', version: '0.4.0-rc.1' },
      infraError: { code: 'dsh_runtime_install', message: 'ERR_PNPM_FETCH_503 registry unavailable' },
      contract: null,
      presets: [],
    }

    const passReport = {
      ok: true,
      status: 'pass',
      skinVersion: '0.2.0',
      dsh: { spec: 'latest', version: '0.3.0-rc.5' },
      contract: { ok: true, scannedPackages: 75, missingRequired: [], discoveredClasses: { markdown: [], sidebarCol: [] } },
      presets: [
        { preset: 'clean', status: 'pass', ok: true, passed: 26, total: 26, failedChecks: [] },
        { preset: 'shim', status: 'pass', ok: true, passed: 27, total: 27, recoveredOnRetry: true, failedChecks: [] },
      ],
    }

    expect(classifyReportStatus(compatFailReport)).toBe('compat_fail')
    expect(classifyReportStatus(infraErrorReport)).toBe('infra_error')
    expect(classifyReportStatus(passReport)).toBe('pass')

    const actions = planIssueActions([compatFailReport, infraErrorReport, passReport], {
      compareMap: {
        '0.4.0-alpha.2': 'https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.4.0-alpha.1...dsh-v0.4.0-alpha.2',
      },
      runUrl: 'https://github.com/Sddft97/dsh-client-ui-skin-verdandi/actions/runs/999',
      runId: '999',
      sha: 'abcdef1234567',
    })

    expect(actions.map((a) => [a.version, a.action])).toEqual([
      ['0.4.0-alpha.2', 'open-or-update'],
      ['0.4.0-rc.1', 'skip-infra'],
      ['0.3.0-rc.5', 'resolve'],
    ])

    const issue = formatFailureIssue(compatFailReport, {
      compareUrl: 'https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.4.0-alpha.1...dsh-v0.4.0-alpha.2',
      runUrl: 'https://github.com/Sddft97/dsh-client-ui-skin-verdandi/actions/runs/999',
      runId: '999',
      sha: 'abcdef1234567',
    })
    expect(issue.title).toBe('[dsh-compat] Canary failed on DSH 0.4.0-alpha.2')
    expect(issue.body).toContain(issueMarkerFor('0.4.0-alpha.2'))
    expect(issue.body).toContain('--preset clean,shim')
    expect(issue.body).toContain('composer-dock-present')
    expect(issue.body).toContain('attr:data-composer-dock')

    const table = formatMatrixTable([passReport, infraErrorReport], { runId: '999' })
    expect(table).toContain('| `clean` | `shim` |')
    expect(table).toContain('**PASS** (27/27, retry)')
    expect(table).toContain('**INFRA** (`dsh_runtime_install`)')

    const prCommentFail = formatPrComment([compatFailReport], { runId: '999', sha: 'abcdef1234567' })
    expect(prCommentFail).toContain(PR_COMMENT_MARKER)
    expect(prCommentFail).toContain('**FAIL**')
    expect(prCommentFail).toContain('composer-dock-present')

    const prCommentInfra = formatPrComment([infraErrorReport], { runId: '999', sha: 'abcdef1234567' })
    expect(prCommentInfra).toContain('**INFRA ERROR**')
    expect(prCommentInfra).toContain('no skin compatibility failure was detected')
  })
})
