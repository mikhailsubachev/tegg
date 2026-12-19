// Slice GT, L1 benchmark: NFR-PERF-11 AC-8 (1) (docs/acceptance/graph.md part seven; D-3144), on slice GC's layout
// (docs/contracts/v1-graph.md §27; D-3425, D-3426): the layout alone of 1,000 drawn nodes (Rozcestník at depth 3 of the
// hub) on 900 × 640 and 320 × 700, quick part and final pass reported apart. R263's drawing area is gone and the limits are
// AC-11's: the first picture under 3 s, the final one under 15 s on the reference Mac. Run alone with one worker in the
// push step `app-ui-perf`. One warm-up and 5 timed runs, the slowest counts, as graph_gc_perf. Written from the AC and the
// contract only (D-61); modules load inside the test (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { walk } from './graph-clusters-fixtures';
import { call, inputOf, load } from './graph-clusters-run';

/** Nearest-rank p95 of the timed runs. */
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];
const FIRST_MS = 3000, FINAL_MS = 15_000; // D-3425, NFR-PERF-11 AC-11

test('nfr_perf_11_ac8_a_thousand_objects', async () => {
  const c = await load('clusters', ['quickLayout', 'finalLayout']);
  const res = await walk('Pages/Hub/Rozcestník.md', 3);
  const bad: string[] = [];
  for (const [name, size, scale] of [['full view 900 × 640', { width: 900, height: 640 }, 'full'], ['panel 320 × 700', { width: 320, height: 700 }, 'panel']] as const) {
    const input = await inputOf(res, size, scale);
    assert.equal(input.nodes.length, 1000, 'setup: 1,000 nodes');
    const quick: number[] = [], pass: number[] = [], both: number[] = [];
    for (let i = -1; i < 5; i++) {
      const t0 = performance.now();
      const q = call('quickLayout', () => c.quickLayout(input));
      const t1 = performance.now();
      const f = call('finalLayout', () => c.finalLayout(input, q)) as Map<string, unknown>;
      const t2 = performance.now();
      assert.equal(f.size, 1000, `${name}: every node laid out`);
      if (i >= 0) { quick.push(t1 - t0); pass.push(t2 - t1); both.push(t2 - t0); }
    }
    console.log(`NFR-PERF-11 AC-8 (1): the layout alone, 1,000 nodes, ${name}: quick part p95 ${p95(quick).toFixed(0)} ms, final pass p95 ${p95(pass).toFixed(0)} ms, both p95 ${p95(both).toFixed(0)} ms of 5 runs`);
    if (!(p95(quick) < FIRST_MS)) bad.push(`${name}: the quick part ${p95(quick).toFixed(0)} ms, under ${FIRST_MS} ms`);
    if (!(p95(both) < FINAL_MS)) bad.push(`${name}: both parts ${p95(both).toFixed(0)} ms, under ${FINAL_MS} ms`);
  }
  assert.deepEqual(bad, [], 'the layout alone takes less than D-3425\'s limits');
}, 600_000);
