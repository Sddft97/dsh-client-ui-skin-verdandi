/**
 * Guard against anchoring on host attributes the shell does not emit.
 *
 * The skin used to ship a second, asset form ported into the skin center, and a
 * parity check kept both forms on the same `data-*` anchors. That port had
 * drifted before: the asset copy anchored the turn tail on `data-dsh-part="turn-tail"`,
 * an attribute the shell never emits, so its tail rules were dead in the real
 * app while this form worked — invisible to the A/B renders because the harness
 * carried neither attribute at the time.
 *
 * From 0.2.0 only the standalone plugin is maintained, so there is no second
 * form left to compare against. What remains is the half that protects this
 * form from the same class of drift.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// vitest runs from the package root, and `import.meta.url` is not a file URL once
// the runner has transformed the module, so the root comes from the process.
const repoRoot = process.cwd()
const cssPath = join(repoRoot, 'src', 'client', 'verdandi.module.css')

/** Attributes the shell, the semantic adapter or this skin do not emit. */
const DEAD_ANCHORS = ['data-dsh-part']

/** Comments may narrate host attributes (e.g. a selector the 0.2 adaptation
 * retired) without anchoring on them, so they are stripped before scanning. */
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

const anchors = (css: string): string[] =>
  [...new Set([...stripComments(css).matchAll(/\[(data-[a-z0-9-]+)/g)].map((m) => m[1]))].sort()

const css = readFileSync(cssPath, 'utf8')

describe('skin anchors', () => {
  it('never anchors on an attribute the shell does not emit', () => {
    const used = anchors(css).filter((a) => DEAD_ANCHORS.includes(a))
    expect(used, `dead anchors in verdandi.module.css: ${used.join(', ')}`).toEqual([])
  })
})
