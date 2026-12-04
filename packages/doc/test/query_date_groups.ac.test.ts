// Grouping by a date per day, week, month or year, L1 at @tegg/doc: a reference fence's `group_by: { <key>: day | week |
// month | year }` as read and written (docs/acceptance/views.md part six, R239; docs/contracts/v1-views.md part five
// §49.2, §50: `UsageGroup` gains `per`; §37 `fenceUsage`, `applyFenceUsage`; D-82 one text engine). FR-QRY-05 AC-57 (the
// fence bytes of Zobrazení block 3's `Group` › `Finished by` › `Year`, one autosave: only line 30 and `modified:`; ⌘Z
// restores the line; choosing the period the fence has writes nothing) and the fence shapes of AC-56 (the period words, a
// plain date key, other words and non-string values broken, NFD keys read as NFC). Inputs: the overlay
// tests/fixtures/vaults/views-display/; expected bytes tests/fixtures/queries-files/expected/views-date-groups/. A note
// write is `applyFenceUsage` followed by `touchModified(before, after, now)`, as the editor's autosave sets `modified:`
// (D-55). Written from the ACs and the contract only (D-61). The functions are read from the package's index at run time,
// so a missing export is an assertion failure (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import * as doc from '../src/index.js'

const REPO = resolve(import.meta.dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(REPO, rel), 'utf8')
const ZOB = read('tests/fixtures/vaults/views-display/Pages/Zobrazení knih.md')
const EXP = (rel: string) => read(`tests/fixtures/queries-files/expected/views-date-groups/${rel}`)
const NOW = '2026-11-19T10:00:00+01:00'
const D = doc as unknown as Record<string, any>
const NFD = (s: string) => s.normalize('NFD')

type Per = 'day' | 'week' | 'month' | 'year'
type Group = { none: true } | { none: false; key: string; period: boolean; per?: Per | null }
type Change = { group?: Group | null }
type Fence = { range: [number, number]; body: string; saved: string | null; nested: boolean; info: string }

function fn<T extends (...a: any[]) => any>(name: string): T {
  assert.equal(typeof D[name], 'function', `@tegg/doc exports ${name} (v1-views §37)`)
  return D[name] as T
}
const fences = (t: string) => fn<(t: string) => Fence[]>('queryFences')(t)
const fenceUsage = (body: string) => fn<(b: string) => Record<string, unknown>>('fenceUsage')(body)
/** `applyFenceUsage` on the n-th (1-based) fence of `text`; a thrown error is an assertion failure (TS-I1). */
function apply(text: string, n: number, c: Change): string | null {
  const f = fences(text)[n - 1]
  assert.ok(f, `setup: fence ${n} exists`)
  try {
    return fn<(t: string, r: [number, number], c: Change) => string | null>('applyFenceUsage')(text, f.range, c)
  } catch (e) {
    assert.fail(`applyFenceUsage(fence ${n}, ${JSON.stringify(c)}) threw ${String(e)}`)
  }
}
function write(text: string, n: number, c: Change): string {
  const after = apply(text, n, c)
  assert.ok(typeof after === 'string', `fence ${n}: ${JSON.stringify(c)} answers a change`)
  return fn<(b: string, a: string, now: string) => string>('touchModified')(text, after!, NOW)
}
function changedLines(a: string, b: string): number[] {
  const x = a.split('\n'), y = b.split('\n')
  const out: number[] = []
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) out.push(i + 1)
  return out
}
/** The grouping of a usage read, with `per` made explicit (a missing `per` reads as null, §49.2). */
function groupOf(body: string): unknown {
  const g = fenceUsage(body).group as Group | 'broken' | null | undefined
  if (g === undefined || g === null || g === 'broken') return g ?? null
  if (g.none) return { none: true }
  return { none: false, key: g.key, period: g.period, per: g.per ?? null }
}
const PER = (key: string, per: Per): Group => ({ none: false, key, period: false, per })
const SCHEDULE = (key: string): Group => ({ none: false, key, period: true, per: null })

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-57

test('fr_qry_05_ac57_a_blocks_period_and_the_fence', () => {
  const f3 = fences(ZOB)[2]
  assert.ok(f3 && f3.saved === 'Seskupeno podle data', 'setup: block 3 is Seskupeno podle data')
  assert.deepEqual(groupOf(f3.body), { none: false, key: 'finished', period: true, per: null }, 'block 3 reads `{ finished: period }` (Schedule)')
  const t = write(ZOB, 3, { group: PER('finished', 'year') })
  assert.equal(t, EXP('notes/zobrazeni-b3-group-finished-year.md'), '`Finished by` › `Year`: line 30 → `group_by: { finished: year }`, and modified:')
  assert.deepEqual(changedLines(ZOB, t), [6, 30], 'one autosave: only modified: and fence line 30 change')
  assert.deepEqual(parseYaml(fences(t)[2].body), { saved: 'Seskupeno podle data', view: 'list', group_by: { finished: 'year' } }, 'the fence still parses as YAML with the map form (D-2679)')
  assert.deepEqual(groupOf(fences(t)[2].body), { none: false, key: 'finished', period: false, per: 'year' }, 'and reads back as per year')
  // ⌘Z: the editor's undo step is the reverse change, back to Schedule.
  assert.equal(apply(t, 3, { group: SCHEDULE('finished') })?.replace(/^modified: .*$/m, ''), ZOB.replace(/^modified: .*$/m, ''), '⌘Z restores line 30')
  // The period the fence already has: no write (R239, one write per change, T1).
  assert.equal(apply(t, 3, { group: PER('finished', 'year') }), null, 'choosing the checked Year again: no write')
  assert.equal(apply(ZOB, 3, { group: SCHEDULE('finished') }), null, 'choosing the checked Schedule: no write')
  // Every other period writes its word on the same line.
  for (const per of ['day', 'week', 'month'] as const) {
    const x = apply(ZOB, 3, { group: PER('finished', per) })
    assert.equal(x, ZOB.replace('group_by: { finished: period }\n', `group_by: { finished: ${per} }\n`), `${per}: only line 30`)
  }
})

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-56 (fence shapes)

test('fr_qry_05_ac56_reading_the_period', () => {
  const shapes: [string, unknown][] = [
    ['saved: Výborné knihy\ngroup_by: { finished: day }', { none: false, key: 'finished', period: false, per: 'day' }],
    ['saved: Výborné knihy\ngroup_by: { finished: week }', { none: false, key: 'finished', period: false, per: 'week' }],
    ['saved: Výborné knihy\ngroup_by: { finished: month }', { none: false, key: 'finished', period: false, per: 'month' }],
    ['saved: Výborné knihy\ngroup_by: { finished: year }', { none: false, key: 'finished', period: false, per: 'year' }],
    ['saved: Výborné knihy\ngroup_by: { modified: day }', { none: false, key: 'modified', period: false, per: 'day' }],
    // A plain key is a key (its run-time kind is the core's: a date groups per month, D-2679); no `per`.
    ['saved: Výborné knihy\ngroup_by: finished', { none: false, key: 'finished', period: false, per: null }],
    ['saved: Výborné knihy\ngroup_by: { finished: period }', { none: false, key: 'finished', period: true, per: null }],
    // `{ due: month }` is a valid shape now (D-2678 amends D-2180); whether `due` is a date of the type is the core's check.
    ['saved: Výborné knihy\ngroup_by: { due: month }', { none: false, key: 'due', period: false, per: 'month' }],
    ['saved: Výborné knihy\ngroup_by: { finished: quarter }', 'broken'],
    ['saved: Výborné knihy\ngroup_by: { finished: [month] }', 'broken'],
    ['saved: Výborné knihy\ngroup_by: { finished: Month }', 'broken'],
    ['saved: Výborné knihy\ngroup_by: { finished: month, created: week }', 'broken'],
    [`saved: Výborné knihy\ngroup_by: { ${NFD('dočteno')}: week }`, { none: false, key: 'dočteno', period: false, per: 'week' }],
  ]
  const bad = shapes.map(([body, want]) => [body, JSON.stringify(groupOf(body)), JSON.stringify(want)]).filter(([, g, w]) => g !== w)
  assert.deepEqual(bad, [], 'the period words, a plain key, broken words and values, NFD keys as NFC')
  // A broken value is never rewritten by reading; a write replaces only the group_by line.
  const body = '```query\nsaved: Výborné knihy\ngroup_by: { finished: quarter }\nlane_order: [2026-08-01]\n```\n'
  const out = apply(`---\ntitle: T\n---\n${body}`, 1, { group: PER('finished', 'month') })
  assert.equal(out, `---\ntitle: T\n---\n${body.replace('group_by: { finished: quarter }', 'group_by: { finished: month }')}`, 'a write replaces only the group_by line and keeps the lane_order line (AP-2137)')
})
