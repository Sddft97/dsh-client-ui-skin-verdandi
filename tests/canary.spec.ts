import { describe, expect, it } from 'vitest'
import { zstdDecompressSync } from 'node:zlib'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildFixtureJsonl,
  encodeSegment,
  FIXTURE_PROMPT_MARKER,
  projectKey,
  writeFixtureSession,
} from '../scripts/canary/fixture-session.mjs'
import { HOST_CONTRACT } from '../scripts/canary/host-contract.mjs'
import {
  buildUpstreamCompareUrl,
  computeFingerprint,
  extractDshVersionsFromText,
  selectChannelVersions,
} from '../scripts/canary/resolve-targets.mjs'
import {
  formatFailureIssue,
  formatPrComment,
  issueMarkerFor,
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

  it('resolves unique channel versions, PR version mentions, and upstream compare links', () => {
    expect(
      selectChannelVersions({ latest: '0.3.0-rc.4', next: '0.3.0-rc.5', alpha: '0.4.0-alpha.1' }),
    ).toEqual(['0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1'])

    expect(
      selectChannelVersions({ latest: '0.3.0-rc.5', next: '0.3.0-rc.5', alpha: '0.4.0-alpha.1' }),
    ).toEqual(['0.3.0-rc.5', '0.4.0-alpha.1'])

    expect(extractDshVersionsFromText('fix/dsh-0.4.0-alpha.2: adapt to 0.4.0-alpha.2 and 0.3.0-rc.5')).toEqual([
      '0.4.0-alpha.2',
      '0.3.0-rc.5',
    ])

    expect(
      buildUpstreamCompareUrl('0.4.0-alpha.1', ['dsh-v0.4.0-alpha.1', 'dsh-v0.3.0-rc.5', 'dsh-v0.3.0-rc.4']),
    ).toBe('https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.3.0-rc.5...dsh-v0.4.0-alpha.1')

    const fpA = computeFingerprint({
      dshVersions: ['0.3.0-rc.5', '0.4.0-alpha.1'],
      ecosystemVersion: '0.4.34',
      presets: ['clean', 'ecosystem'],
    })
    const fpB = computeFingerprint({
      dshVersions: ['0.3.0-rc.5', '0.4.0-alpha.2'],
      ecosystemVersion: '0.4.34',
      presets: ['clean', 'ecosystem'],
    })
    expect(fpA).toHaveLength(20)
    expect(fpA).not.toBe(fpB)
  })

  it('formats deduplicated failure Issues and sticky PR comments with diagnostics', () => {
    const mockFailReport = {
      ok: false,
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
          ok: false,
          passed: 27,
          total: 28,
          failedChecks: [{ stage: 'session-light', id: 'composer-dock-present', detail: 'null' }],
        },
        {
          preset: 'ecosystem',
          ok: true,
          passed: 28,
          total: 28,
          failedChecks: [],
        },
      ],
    }

    const issue = formatFailureIssue(mockFailReport, {
      compareUrl: 'https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.4.0-alpha.1...dsh-v0.4.0-alpha.2',
      runUrl: 'https://github.com/Sddft97/dsh-client-ui-skin-verdandi/actions/runs/999',
      runId: '999',
      sha: 'abcdef1234567',
    })
    expect(issue.title).toBe('[dsh-compat] Canary failed on DSH 0.4.0-alpha.2')
    expect(issue.body).toContain(issueMarkerFor('0.4.0-alpha.2'))
    expect(issue.body).toContain('compare/dsh-v0.4.0-alpha.1...dsh-v0.4.0-alpha.2')
    expect(issue.body).toContain('gh run download 999 -n canary-0.4.0-alpha.2')
    expect(issue.body).toContain('composer-dock-present')
    expect(issue.body).toContain('attr:data-composer-dock')

    const prComment = formatPrComment([mockFailReport], {
      compareMap: { '0.4.0-alpha.2': 'https://example.invalid/diff' },
      runId: '999',
      sha: 'abcdef1234567',
    })
    expect(prComment).toContain(PR_COMMENT_MARKER)
    expect(prComment).toContain('**FAIL**')
    expect(prComment).toContain('composer-dock-present')
  })
})
