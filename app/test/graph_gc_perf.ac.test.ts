// Slice GC, L1 benchmarks: the layout alone, without query and paint (docs/acceptance/graph-clusters.md NFR-PERF-11
// AC-10: printed for K8 and Souhvězdí d2, quick part and pass apart; AC-11: K56 and K8i under 3 s and 15 s, D-3425).
// Contract docs/contracts/v1-graph.md §27.1. Meant to run alone with one worker, as graph_gt_perf (`app-ui-perf`).
// Written from the ACs and the contract only (D-61); modules load inside the tests (TS-I1).
//
// Reading: AC-11's layouts take seconds, so each is run 5 times after one warm-up and the slowest run counts (the p95 of
// 5 by nearest rank); the final picture's time is the quick part plus the pass.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { ClusterInput } from '../ui/src/graph/clusters';
import { CANVAS, k56, k8, k8i, toInput } from './graph-clusters-data';
import { fixture } from './graph-clusters-fixtures';
import { call, inputOf, load } from './graph-clusters-run';

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];
async function time(what: string, input: ClusterInput, warm: number, runs: number) {
  const c = await load('clusters', ['quickLayout', 'finalLayout']);
  const quick: number[] = [], pass: number[] = [], both: number[] = [];
  for (let i = -warm; i < runs; i++) {
    const t0 = performance.now();
    const q = call(`quickLayout(${what})`, () => c.quickLayout(input));
    const t1 = performance.now();
    const f = call(`finalLayout(${what})`, () => c.finalLayout(input, q)) as Map<string, unknown>;
    const t2 = performance.now();
    assert.equal(f.size, input.nodes.length, `${what}: every node laid out`);
    if (i >= 0) { quick.push(t1 - t0); pass.push(t2 - t1); both.push(t2 - t0); }
  }
  const r = { quick: p95(quick), pass: p95(pass), both: p95(both) };
  console.log(`${what} (${input.nodes.length} nodes, ${input.edges.length} links): quick part p95 ${r.quick.toFixed(0)} ms, pass p95 ${r.pass.toFixed(0)} ms, both p95 ${r.both.toFixed(0)} ms of ${runs} runs`);
  return r;
}

test('nfr_perf_11_ac10_local_first_300_ms_final_1500_ms', async () => {
  await time('NFR-PERF-11 AC-10, layout alone: K8', toInput(k8(), CANVAS.full), 3, 20);
  await time('NFR-PERF-11 AC-10, layout alone: Souhvězdí d2', await inputOf(await fixture('Souhvězdí d2'), CANVAS.full), 3, 20);
}, 600_000);

test('nfr_perf_11_ac11_a_thousand_objects_first_3_s_final_15_s', async () => {
  const bad: string[] = [];
  for (const [name, g] of [['K56', k56()], ['K8i', k8i()]] as const) {
    const t = await time(`NFR-PERF-11 AC-11, layout alone: ${name}`, toInput(g, CANVAS.full), 1, 5);
    if (!(t.quick < 3000)) bad.push(`${name}: the quick part ${t.quick.toFixed(0)} ms, under 3,000 ms`);
    if (!(t.both < 15_000)) bad.push(`${name}: both parts ${t.both.toFixed(0)} ms, under 15,000 ms`);
  }
  assert.deepEqual(bad, [], 'the layout alone takes less than D-3425\'s limits');
}, 600_000);
