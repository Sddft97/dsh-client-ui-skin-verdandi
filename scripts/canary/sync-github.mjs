/**
 * Sync formatted canary results to GitHub Issues (on scheduled/manual main runs)
 * or a sticky Pull Request comment (on PR verification runs).
 *
 * Uses only Node 24's built-in `fetch` and the workflow's built-in `GITHUB_TOKEN`
 * (zero third-party API keys).
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatFailureIssue,
  formatMatrixTable,
  formatPrComment,
  issueMarkerFor,
  loadReports,
  PR_COMMENT_MARKER,
} from './format-github.mjs'

const LABEL_NAME = 'dsh-compat'

function parseArgs(argv) {
  const opts = {
    input: '',
    mode: '', // 'issues' | 'pr-comment'
    repo: process.env.GITHUB_REPOSITORY ?? '',
    token: process.env.GITHUB_TOKEN ?? '',
    prNumber: process.env.PR_NUMBER ? Number(process.env.PR_NUMBER) : null,
    compareMap: {},
    runUrl: process.env.RUN_URL ?? '',
    runId: process.env.RUN_ID ?? '',
    sha: process.env.GITHUB_SHA ?? '',
    dryRun: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--input') opts.input = resolve(argv[++i])
    else if (arg === '--mode') opts.mode = argv[++i]
    else if (arg === '--repo') opts.repo = argv[++i]
    else if (arg === '--pr') opts.prNumber = Number(argv[++i])
    else if (arg === '--compare-map') opts.compareMap = JSON.parse(argv[++i] || '{}')
    else if (arg === '--run-url') opts.runUrl = argv[++i]
    else if (arg === '--run-id') opts.runId = argv[++i]
    else if (arg === '--sha') opts.sha = argv[++i]
    else if (arg === '--dry-run') opts.dryRun = true
  }
  return opts
}

async function ghRequest(token, path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'user-agent': 'verdandi-canary-sync',
      'x-github-api-version': '2022-11-28',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  const json = text ? JSON.parse(text) : null
  if (!res.ok) {
    throw new Error(`GitHub API ${method} ${path} failed (${res.status}): ${text.slice(0, 400)}`)
  }
  return json
}

async function ensureCompatLabel(token, repo) {
  try {
    await ghRequest(token, `/repos/${repo}/labels/${encodeURIComponent(LABEL_NAME)}`)
  } catch {
    await ghRequest(token, `/repos/${repo}/labels`, {
      method: 'POST',
      body: {
        name: LABEL_NAME,
        color: 'd93f0b',
        description: 'Automated DeepSeek Harness upstream compatibility canary alert',
      },
    })
  }
}

async function syncIssues(opts, reports) {
  if (!opts.dryRun) await ensureCompatLabel(opts.token, opts.repo)

  const openIssues = opts.dryRun
    ? []
    : await ghRequest(
        opts.token,
        `/repos/${opts.repo}/issues?state=open&labels=${encodeURIComponent(LABEL_NAME)}&per_page=100`,
      )

  for (const report of reports) {
    const ver = report.dsh?.version ?? 'unknown'
    const marker = issueMarkerFor(ver)
    const existing = openIssues.find(
      (issue) => !issue.pull_request && typeof issue.body === 'string' && issue.body.includes(marker),
    )

    if (report.ok) {
      if (!existing) {
        console.log(`[sync-github] DSH ${ver}: PASS (no open compat issue)`)
        continue
      }
      const commentBody = [
        `Canary is now **PASS** on DeepSeek Harness \`${ver}\`${opts.sha ? ` at commit \`${opts.sha.slice(0, 7)}\`` : ''}.`,
        ...(opts.runUrl ? [`Workflow run: ${opts.runUrl}`] : []),
        '',
        formatMatrixTable([report], { compareMap: opts.compareMap, runId: opts.runId }),
        '',
        'Closing this issue automatically.',
      ].join('\n')
      if (opts.dryRun) {
        console.log(`[sync-github] [dry-run] Would resolve & close #${existing.number} for DSH ${ver}`)
      } else {
        await ghRequest(opts.token, `/repos/${opts.repo}/issues/${existing.number}/comments`, {
          method: 'POST',
          body: { body: commentBody },
        })
        await ghRequest(opts.token, `/repos/${opts.repo}/issues/${existing.number}`, {
          method: 'PATCH',
          body: { state: 'closed', state_reason: 'completed' },
        })
        console.log(`[sync-github] Closed resolved issue #${existing.number} for DSH ${ver}`)
      }
      continue
    }

    const issue = formatFailureIssue(report, {
      compareUrl: opts.compareMap[ver],
      runUrl: opts.runUrl,
      runId: opts.runId,
      sha: opts.sha,
    })

    if (existing) {
      if (opts.dryRun) {
        console.log(`[sync-github] [dry-run] Would update existing issue #${existing.number} for DSH ${ver}`)
      } else {
        await ghRequest(opts.token, `/repos/${opts.repo}/issues/${existing.number}`, {
          method: 'PATCH',
          body: { title: issue.title, body: issue.body },
        })
        console.log(`[sync-github] Updated existing issue #${existing.number} for DSH ${ver}`)
      }
    } else if (opts.dryRun) {
      console.log(`[sync-github] [dry-run] Would open new issue: ${issue.title}`)
    } else {
      const created = await ghRequest(opts.token, `/repos/${opts.repo}/issues`, {
        method: 'POST',
        body: {
          title: issue.title,
          body: issue.body,
          labels: [LABEL_NAME, 'bug'],
        },
      })
      console.log(`[sync-github] Opened issue #${created.number} for DSH ${ver}: ${created.html_url}`)
    }
  }
}

async function syncPrComment(opts, reports) {
  if (!opts.prNumber) throw new Error('--pr <number> (or PR_NUMBER) is required for mode=pr-comment')
  const body = formatPrComment(reports, {
    compareMap: opts.compareMap,
    runUrl: opts.runUrl,
    runId: opts.runId,
    sha: opts.sha,
  })

  if (opts.dryRun) {
    console.log(`[sync-github] [dry-run] Would post/update sticky comment on PR #${opts.prNumber}:\n${body}`)
    return
  }

  const comments = await ghRequest(
    opts.token,
    `/repos/${opts.repo}/issues/${opts.prNumber}/comments?per_page=100`,
  )
  const existing = comments.find((c) => typeof c.body === 'string' && c.body.includes(PR_COMMENT_MARKER))
  if (existing) {
    await ghRequest(opts.token, `/repos/${opts.repo}/issues/comments/${existing.id}`, {
      method: 'PATCH',
      body: { body },
    })
    console.log(`[sync-github] Updated sticky canary comment #${existing.id} on PR #${opts.prNumber}`)
  } else {
    const created = await ghRequest(opts.token, `/repos/${opts.repo}/issues/${opts.prNumber}/comments`, {
      method: 'POST',
      body: { body },
    })
    console.log(`[sync-github] Created sticky canary comment #${created.id} on PR #${opts.prNumber}`)
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.input) throw new Error('--input <dir> is required')
  if (!opts.dryRun && (!opts.token || !opts.repo)) {
    throw new Error('GITHUB_TOKEN and GITHUB_REPOSITORY are required (or pass --dry-run)')
  }

  const reports = loadReports(opts.input)
  if (reports.length === 0) {
    console.log('[sync-github] No report.json files found; skipping GitHub sync.')
    return
  }

  if (opts.mode === 'issues') await syncIssues(opts, reports)
  else if (opts.mode === 'pr-comment') await syncPrComment(opts, reports)
  else throw new Error(`Unsupported --mode "${opts.mode}". Expected "issues" or "pr-comment".`)
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntrypoint) {
  main().catch((error) => {
    console.error(`[sync-github] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}
