/**
 * Synthetic DSH v4 session fixture generator for headless canary verification.
 *
 * Produces a schema-valid, privacy-free `session.v4.jsonl.zstd` file using
 * Node 24's built-in Zstandard support. The conversation is intentionally
 * crafted to exercise every surface the Verdandi skin targets:
 *   - system prompt slip (`[data-system-prompt-body]`)
 *   - context notice slip (`[data-context-source]` / `[data-context-summary]`)
 *   - user message bubble (`[class*='_userRow'] [class*='_bubble']`)
 *   - reasoning / thinking block (`thinkBody`, must NOT gain an assistant avatar)
 *   - tool call + result (`[data-step-process-body]` and clickable details row)
 *   - multiple assistant Markdown steps (each gets exactly 1 `assistant-avatar`)
 *   - wide Markdown table (`md-table-wide` / horizontal containment)
 *   - token usage + contextWindow (drives composer dock stats & usage meter)
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { constants as zlibConstants, zstdCompressSync } from 'node:zlib'

const ZSTD_CHECKSUM_OPTS = {
  params: {
    [zlibConstants.ZSTD_c_checksumFlag]: 1,
  },
}

export const FIXTURE_SESSION_ID = 'verdandi-canary-session-0001'
export const FIXTURE_PROMPT_MARKER = 'Verdandi Canary Fixture'

/**
 * Mirror DSH's `encodeSegment` from `@deepseek-ai/dsh-session-persistence-jsonl`.
 */
export function encodeSegment(raw) {
  if (!raw) throw new Error('cannot encode empty segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) out += ch
    else out += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

/**
 * Mirror DSH's `projectKey` from `@deepseek-ai/dsh-session-persistence-jsonl`.
 */
export function projectKey(cwd) {
  if (!cwd) throw new Error('cannot encode empty project path')
  let readable = ''
  let separatorRun = false
  for (let i = 0; i < cwd.length; i += 1) {
    const code = cwd.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-'
      separatorRun = true
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch
      separatorRun = false
    } else {
      readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
      separatorRun = false
    }
  }
  return `--${(readable.replace(/^-+/, '') || 'root').slice(0, 251)}--`
}

/**
 * Build the complete JSONL lines (header + events) for the synthetic fixture.
 */
export function buildFixtureParts({ workspaceDir, sessionId = FIXTURE_SESSION_ID, baseTime = 1798000000000 }) {
  const header = {
    type: 'session',
    version: 4,
    id: sessionId,
    createdAt: baseTime,
    cwd: workspaceDir,
    isSeeded: false,
    delegationDepth: 0,
  }

  let seq = 0
  let time = baseTime
  const nextEvent = (type, data, extra = {}) => {
    time += 250
    return {
      type,
      seq: seq++,
      time,
      data,
      ...extra,
    }
  }

  const systemPromptText = 'You are DeepSeek Harness running a synthetic Verdandi skin canary verification.'
  const userTurn1Text = `${FIXTURE_PROMPT_MARKER}: verify assistant cards, thinking blocks, tool details, and wide tables.`
  const reasoningText = [
    'Checking the Verdandi skin invariants in a reasoning block.',
    'This block renders markdown inside `thinkBody`, which MUST NOT receive a duplicate assistant avatar.',
  ].join('\n\n')
  const toolCallId = 'call_verdandi_canary_1'
  const toolArgs = JSON.stringify({ path: 'skin.json' })
  const toolResultText = JSON.stringify({
    name: 'verdandi-white-vow',
    status: 'ok',
    checked: ['regions', 'decorations', 'tokens', 'composer-dock'],
  }, null, 2)

  const assistantTurn1Text = [
    '## Verdandi White Vow Canary Report',
    '',
    'This synthetic response verifies **assistant paper cards**, the hanging wedding avatar gutter, syntax blocks, and wide table containment.',
    '',
    '```ts',
    "export const skinAttr = 'data-dsh-verdandi'",
    '```',
    '',
    '| Surface | Host Anchor | Skin Hook | Light Token | Dark Token | Viewport Behavior | Status |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| Sidebar | `[data-slot="sidebar"]` | `data-verdandi-pane="sidebar"` | `#8e2438` | `#e4cfa0` | Collapses cleanly to rail mode | Verified |',
    '| Conversation | `[data-slot="main.conversation"] > *` | `data-verdandi-pane="conversation"` | `#f8f2ed` | `#171015` | Stage scales between hero and active | Verified |',
    '| Assistant Card | `:is([class*="_markdown_"],[class$="_markdown"])` | `assistant-avatar` | `#fffdfb` | `#25151b` | Gutter portrait hides below 840px | Verified |',
    '| Details Pane | `[data-sidebar-right-panel]` | `data-verdandi-pane="details"` | `details-light` | `details-dark` | Detached whenever right panel is closed | Verified |',
  ].join('\n')

  const userTurn2Text = 'Run a second assistant turn so multiple assistant cards and composer stats are rendered.'
  const assistantTurn2Text = [
    'Second assistant turn confirmed.',
    '',
    '- Multiple `assistant-step` markdown nodes should each receive **exactly one** `assistant-avatar`.',
    '- The composer dock strip should group turn stats and context usage in a single paper bar.',
  ].join('\n')

  const events = [
    nextEvent('session/title', {
      title: FIXTURE_PROMPT_MARKER,
      messageSeqs: [],
      source: { kind: 'user' },
    }),
    nextEvent('turn/start', { turn: 1 }),
    nextEvent('step/start', { turn: 1, step: 1 }),
    nextEvent(
      'system/message',
      {
        turn: 1,
        step: 1,
        message: {
          id: 'msg_sys_1',
          role: 'system',
          content: [{ type: 'text', text: systemPromptText }],
          source: {
            kind: 'system-prompt',
            complete: true,
            reset: true,
            sections: [{ name: 'canary', state: 'active', order: 0, contentIndex: 0 }],
          },
        },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent('request/context', {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      contextWindow: 128000,
    }),
    nextEvent('request/header', {
      reason: 'initial',
      startsSeries: true,
      header: {
        config: {
          provider: 'deepseek',
          model: 'deepseek-reasoner',
        },
      },
    }),
    nextEvent(
      'user/message',
      {
        id: 'msg_user_1',
        role: 'user',
        content: [{ type: 'text', text: userTurn1Text }],
        source: { kind: 'user' },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent(
      'assistant/message',
      {
        turn: 1,
        step: 1,
        message: {
          id: 'msg_asst_1_step1',
          role: 'assistant',
          content: [
            { type: 'reasoning', text: reasoningText },
            { type: 'tool-call', id: toolCallId, name: 'read_file', arguments: toolArgs },
          ],
          source: { kind: 'model', provider: 'deepseek', model: 'deepseek-reasoner' },
        },
        stream: [
          { type: 'reasoning-chunks', time0: time + 10, index: 0, dt: [0], texts: [reasoningText] },
          {
            type: 'tool-call-chunks',
            time0: time + 40,
            index: 1,
            dt: [0],
            id: toolCallId,
            name: 'read_file',
            args: [toolArgs],
          },
        ],
        usage: { inputTokens: 1240, outputTokens: 180, reasoningTokens: 96, totalTokens: 1420 },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent('tool/call', {
      turn: 1,
      step: 1,
      callId: toolCallId,
      name: 'read_file',
      arguments: toolArgs,
    }),
    nextEvent(
      'tool/result',
      {
        turn: 1,
        step: 1,
        message: {
          id: 'msg_tool_1',
          role: 'tool',
          toolCallId,
          content: [{ type: 'text', text: toolResultText }],
          source: { kind: 'tool', callId: toolCallId },
        },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent('step/end', { turn: 1, step: 1 }),

    nextEvent('step/start', { turn: 1, step: 2 }),
    nextEvent(
      'assistant/message',
      {
        turn: 1,
        step: 2,
        message: {
          id: 'msg_asst_1_step2',
          role: 'assistant',
          content: [{ type: 'text', text: assistantTurn1Text }],
          source: { kind: 'model', provider: 'deepseek', model: 'deepseek-reasoner' },
        },
        stream: [
          { type: 'text-chunks', time0: time + 20, index: 0, dt: [0], texts: [assistantTurn1Text] },
        ],
        usage: { inputTokens: 1960, outputTokens: 420, totalTokens: 2380 },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent('step/end', { turn: 1, step: 2 }),
    nextEvent('turn/end', { turn: 1, reason: { kind: 'completed' } }),

    nextEvent('turn/start', { turn: 2 }),
    nextEvent('step/start', { turn: 2, step: 1 }),
    nextEvent(
      'user/message',
      {
        id: 'msg_ctx_notice_1',
        role: 'user',
        content: [{ type: 'text', text: 'Synthetic workspace context update for legibility slip verification.' }],
        source: {
          kind: 'time-context',
          form: 'notice',
          summary: 'Canary workspace context updated',
        },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent(
      'user/message',
      {
        id: 'msg_user_2',
        role: 'user',
        content: [{ type: 'text', text: userTurn2Text }],
        source: { kind: 'user' },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent(
      'assistant/message',
      {
        turn: 2,
        step: 1,
        message: {
          id: 'msg_asst_2_step1',
          role: 'assistant',
          content: [{ type: 'text', text: assistantTurn2Text }],
          source: { kind: 'model', provider: 'deepseek', model: 'deepseek-reasoner' },
        },
        stream: [
          { type: 'text-chunks', time0: time + 20, index: 0, dt: [0], texts: [assistantTurn2Text] },
        ],
        usage: { inputTokens: 2560, outputTokens: 160, totalTokens: 2720 },
      },
      { surfaceOp: 'append' },
    ),
    nextEvent('step/end', { turn: 2, step: 1 }),
    nextEvent('turn/end', { turn: 2, reason: { kind: 'completed' } }),
  ]

  return {
    headerLine: `${JSON.stringify(header)}\n`,
    eventsBlock: `${events.map((record) => JSON.stringify(record)).join('\n')}\n`,
  }
}

/**
 * Build the complete JSONL text (header + events) for inspection and tests.
 */
export function buildFixtureJsonl(options) {
  const { headerLine, eventsBlock } = buildFixtureParts(options)
  return headerLine + eventsBlock
}

/**
 * Write the synthetic session into an isolated `DSH_HOME` directory.
 *
 * DSH's Zstandard JSONL reader (`@deepseek-ai/dsh-session-persistence-jsonl`)
 * requires the session header line to occupy its own standalone Zstd frame
 * (with checksum enabled) so header scans decompress only the first frame,
 * followed by event frame(s) concatenated immediately after.
 */
export function writeFixtureSession({ dshHome, workspaceDir, sessionId = FIXTURE_SESSION_ID }) {
  mkdirSync(workspaceDir, { recursive: true })
  const canonicalWorkspace = realpathSync(workspaceDir)
  const targetDir = join(dshHome, 'sessions', projectKey(canonicalWorkspace), encodeSegment(sessionId))
  mkdirSync(targetDir, { recursive: true })
  const { headerLine, eventsBlock } = buildFixtureParts({ workspaceDir: canonicalWorkspace, sessionId })
  const headerFrame = zstdCompressSync(Buffer.from(headerLine, 'utf8'), ZSTD_CHECKSUM_OPTS)
  const eventsFrame = zstdCompressSync(Buffer.from(eventsBlock, 'utf8'), ZSTD_CHECKSUM_OPTS)
  const filePath = join(targetDir, 'session.v4.jsonl.zstd')
  writeFileSync(filePath, Buffer.concat([headerFrame, eventsFrame]))
  return { filePath, sessionId, workspaceDir: canonicalWorkspace, promptMarker: FIXTURE_PROMPT_MARKER }
}
