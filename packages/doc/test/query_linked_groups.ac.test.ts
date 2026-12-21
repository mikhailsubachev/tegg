// Grouping by a linked type, L1 at @tegg/doc: a reference fence's `group_by: { linked: <type key> }` as read and written
// (docs/acceptance/views.md part eight R278; docs/contracts/v1-views.md part seven §62.3: `UsageGroup` gains
// `{ none: false; key; period: false; linked: true }`, `groupLines` writes `group_by: { linked: <key> }`, `fenceUsage`
// reads it with §62.2's shape rules; D-82 one text engine). FR-QRY-05 AC-71 (a block's `Group` › `Linked object` ›
// `Daily Note`: one autosave that changes only the fence's `group_by` line and `modified:`, or adds the line to a fence
// without one; ⌘Z restores the fence's bytes; the checked choice writes nothing) and the fence shapes of AC-72 (the
// broken forms, NFD keys read as NFC, D-3489's `{ linked: month }`). Inputs: expected bytes
// tests/fixtures/queries-files/expected/linked-grouping/notes/. A note write is `applyFenceUsage` followed by
// `touchModified(before, after, now)`, as the editor's autosave sets `modified:` (D-55). Written from the ACs and the
// contract only (D-61). The functions are read from the package's index at run time, so a missing export is an assertion
// failure (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import * as doc from '../src/index.js'

const REPO = resolve(import.meta.dirname, '../../..')
const EXP = (rel: string) => readFileSync(resolve(REPO, 'tests/fixtures/queries-files/expected/linked-grouping', rel), 'utf8')
const NOW = '2026-12-21T10:00:00+01:00'
const D = doc as unknown as Record<string, any>

type Group = { none: true } | { none: false; key: string; period: boolean; per?: string | null; linked?: boolean }
type Fence = { range: [number, number]; body: string; saved: string | null; nested: boolean; info: string }

function fn<T extends (...a: any[]) => any>(name: string): T {
  assert.equal(typeof D[name], 'function', `@tegg/doc exports ${name} (v1-views §37)`)
  return D[name] as T
}
const fences = (t: string) => fn<(t: string) => Fence[]>('queryFences')(t)
const fenceUsage = (body: string) => fn<(b: string) => Record<string, unknown>>('fenceUsage')(body)
function apply(text: string, n: number, group: Group): string | null {
  const f = fences(text)[n - 1]
  assert.ok(f, `setup: fence ${n} exists`)
  try {
    return fn<(t: string, r: [number, number], c: { group: Group }) => string | null>('applyFenceUsage')(text, f.range, { group })
  } catch (e) {
    assert.fail(`applyFenceUsage(fence ${n}, ${JSON.stringify(group)}) threw ${String(e)}`)
  }
}
function write(text: string, n: number, group: Group): string {
  const after = apply(text, n, group)
  assert.ok(typeof after === 'string', `fence ${n}: ${JSON.stringify(group)} answers a change`)
  return fn<(b: string, a: string, now: string) => string>('touchModified')(text, after!, NOW)
}
const LINKED = (key: string): Group => ({ none: false, key, period: false, linked: true })
/** The grouping of a usage read, normalised: `linked` false when absent. */
function groupOf(body: string): unknown {
  const g = fenceUsage(body).group as Group | 'broken' | null | undefined
  if (g === undefined || g === null || g === 'broken') return g ?? null
  if (g.none) return { none: true }
  return { none: false, key: g.key, period: g.period, linked: g.linked === true }
}
const noModified = (t: string | null | undefined) => (t ?? '').replace(/^modified: .*$/m, '')

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-71

test('fr_qry_05_ac71_linked_grouping_in_a_block', () => {
  const before = EXP('notes/blok-projektu.md')
  const f = fences(before)[0]
  assert.ok(f && f.saved === 'Podle projektu', 'setup: the block uses Podle projektu')
  const t = write(before, 1, LINKED('daily-note'))
  assert.equal(t, EXP('notes/blok-projektu-daily-note.md'), '`Linked object` › `Daily Note`: only the fence\'s group_by line and modified: change')
  assert.deepEqual(parseYaml(fences(t)[0].body), { saved: 'Podle projektu', view: 'list', group_by: { linked: 'daily-note' } }, 'the fence parses as YAML with the flow mapping')
  assert.deepEqual(groupOf(fences(t)[0].body), { none: false, key: 'daily-note', period: false, linked: true }, 'and reads back as Linked: Daily Note')
  assert.equal(apply(t, 1, LINKED('daily-note')), null, 'the checked choice writes nothing')
  assert.equal(noModified(apply(t, 1, { none: false, key: 'tags', period: false })), noModified(before), '⌘Z (the reverse change) restores the fence\'s bytes')
  // A fence without its own group_by: one line is added inside the fence, nothing else changes.
  const bare = before.replace('group_by: tags\n', '')
  const added = apply(bare, 1, LINKED('daily-note'))
  assert.ok(typeof added === 'string', 'a fence without group_by gets the line')
  const lines = (added ?? '').split('\n')
  const at = lines.indexOf('group_by: { linked: daily-note }')
  assert.ok(at > 0, 'the added line is `group_by: { linked: daily-note }`')
  const open = lines.indexOf('```query'), close = lines.indexOf('```', open + 1)
  assert.ok(at > open && at < close, 'inside the fence')
  assert.equal([...lines.slice(0, at), ...lines.slice(at + 1)].join('\n'), bare, 'every other byte stays')
})

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-72 (fence shapes)

test('fr_qry_05_ac72_broken_linked_group_by', () => {
  const shapes: [string, unknown][] = [
    ['saved: Podle projektu\ngroup_by: { linked: projekt }', { none: false, key: 'projekt', period: false, linked: true }],
    ['saved: Podle projektu\ngroup_by: { linked: zpráva }', { none: false, key: 'zpráva', period: false, linked: true }],
    [`saved: Podle projektu\ngroup_by: { linked: ${'zpráva'.normalize('NFD')} }`, { none: false, key: 'zpráva', period: false, linked: true }],
    ['saved: Podle projektu\ngroup_by: { linked: month }', { none: false, key: 'month', period: false, linked: true }],
    ['saved: Podle projektu\ngroup_by: { linked: [projekt] }', 'broken'],
    ['saved: Podle projektu\ngroup_by: { linked: }', 'broken'],
    ['saved: Podle projektu\ngroup_by: { linked: projekt, per: month }', 'broken'],
    ['saved: Podle projektu\ngroup_by: { finished: month }', { none: false, key: 'finished', period: false, linked: false }],
  ]
  const bad = shapes.map(([body, want]) => [body, JSON.stringify(groupOf(body)), JSON.stringify(want)]).filter(([, g, w]) => g !== w)
  assert.deepEqual(bad, [], 'linked forms, NFD keys as NFC, `{ linked: month }` is linked (D-3489), the broken forms')
})
