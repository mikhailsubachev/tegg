// Slice GR-2, L1 at @tegg/doc: a reference fence's own `view: graph` (docs/acceptance/views.md part seven, R249;
// docs/contracts/v1-views.md §54.1 `UsageView` gains `'graph'`, §52.2 the block writes). FR-FMT-06 AC-9: `fenceUsage`
// reads `view: graph` as `'graph'` (not broken) and other spellings as broken; the block writes of AC-9 (3), (4) byte for
// byte against tests/fixtures/queries-files/expected/views-graph/notes/ (`applyFenceUsage`, then `touchModified` as the
// editor's autosave, D-55); a write that doesn't change `view` keeps the `view: graph` line (FR-FMT-07 AC-44). Input: the
// overlay note tests/fixtures/vaults/views-graph/Pages/Graf v poznámce.md. Written from the ACs and the contract only
// (D-61); the functions are read from the package's index at run time, so a missing export is an assertion failure (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as doc from '../src/index.js'

const REPO = resolve(import.meta.dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(REPO, rel), 'utf8')
const GRAF = read('tests/fixtures/vaults/views-graph/Pages/Graf v poznámce.md')
const EXP = (rel: string) => read(`tests/fixtures/queries-files/expected/views-graph/${rel}`)
const NOW = '2026-11-19T10:00:00+01:00'
const D = doc as unknown as Record<string, any>

type Fence = { range: [number, number]; body: string; saved: string | null; nested: boolean; info: string }
type Change = { view?: string | null; columns?: string[] | null; sort?: unknown }
function fn<T extends (...a: any[]) => any>(name: string): T {
  assert.equal(typeof D[name], 'function', `@tegg/doc exports ${name} (v1-views §37, §54.1)`)
  return D[name] as T
}
const fences = (t: string) => fn<(t: string) => Fence[]>('queryFences')(t)
const usage = (body: string) => fn<(b: string) => Record<string, unknown>>('fenceUsage')(body)
function write(text: string, n: number, c: Change): string {
  const f = fences(text)[n - 1]
  assert.ok(f, `setup: fence ${n}`)
  let after: string | null = null
  try { after = fn<(t: string, r: [number, number], c: Change) => string | null>('applyFenceUsage')(text, f.range, c) } catch (e) { assert.fail(`applyFenceUsage threw ${String((e as Error).message)}`) }
  assert.ok(typeof after === 'string', `fence ${n}: ${JSON.stringify(c)} answers a change`)
  return fn<(b: string, a: string, now: string) => string>('touchModified')(text, after!, NOW)
}

// ------------------------------------------------------------------------------------------------ FR-FMT-06 AC-9

test('fr_fmt_06_ac9_blocks_draw_graph_as_a_table', () => {
  const fs = fences(GRAF)
  assert.equal(fs.length, 2, 'setup: two blocks')
  assert.equal(usage(fs[0].body).view, null, '(1) block 1 has no own view (the query\'s graph)')
  assert.equal(usage(fs[1].body).view, 'graph', '(1) block 2\'s own view: graph is read as graph, not broken')
  for (const w of ['Graph', 'graf', 'GRAPH']) {
    assert.equal(usage(`saved: Rozečtené\nview: ${w}\n`).view, 'broken', `view: ${w} is broken (AR-07 AC-13)`)
  }
  assert.equal(write(GRAF, 2, { view: 'wall' }), EXP('notes/graf-v-poznamce-b2-view-wall.md'), '(3) Wall in block 2: line 18 only')
  assert.equal(write(GRAF, 1, { view: 'list' }), EXP('notes/graf-v-poznamce-b1-view-list.md'), '(3) List in block 1: view: list after line 11')
  assert.equal(write(GRAF, 2, { view: null }), EXP('notes/graf-v-poznamce-b2-use-query.md'), '(4) Use the query\'s display in block 2: line 18 removed')
  // A write that doesn't change view keeps `view: graph` byte for byte (FR-FMT-07 AC-44).
  const cols = write(GRAF, 2, { columns: ['author', 'status'] })
  assert.equal(cols.split('\n').filter((l) => l === 'view: graph').length, 1, 'a columns write keeps view: graph')
  assert.equal(usage(fences(cols)[1].body).view, 'graph', 'and it still reads as graph')
})
