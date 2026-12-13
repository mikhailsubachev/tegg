// Slice GT, L1 benchmark: NFR-PERF-11 AC-8 (1) (docs/acceptance/graph.md part seven, R263; D-3144; contract
// docs/contracts/v1-graph.md §22.4): `layout()` alone on the drawing area of 1,000 drawn nodes (Rozcestník at depth 3 of
// the hub) with the full view's options on 900 × 640 and the panel's on 320 × 700: p95 of 20 timed runs after 3 warm-ups
// at most 1,000 ms on the reference Mac. Run alone with one worker in the push step `app-ui-perf`, with graph_gl_perf.
// The area must be R263's (a canvas-sized one is the slow layout this criterion ends). Written from the AC and the
// contract only (D-61); modules load inside the test (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { GraphRequestDto } from '../ui/src/graph/types';
import { BIN, graphFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads`);
  return m!;
}
/** Nearest-rank p95 of the timed runs. */
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];
const BUDGET_MS = 1000;

test('nfr_perf_11_ac8_a_thousand_objects', async () => {
  const fg = await load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');
  const gm = await load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
  const lay = await load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts');
  const room = await load('../ui/src/graph/room.ts', 'ui/src/graph/room.ts');
  assert.equal(typeof room.drawingArea, 'function', 'room.ts exports drawingArea (§22.4)');
  const res = fg.graphNeighbourhood({ ...graphFiles(), ...hubFiles() }, { centre: 'Pages/Hub/Rozcestník.md'.normalize('NFC'), depth: 3, hiddenTypes: [], cap: 1000, showAll: false } as GraphRequestDto, BIN);
  const CASES = [
    { name: 'full view 900 × 640', size: { width: 900, height: 640 }, area: { width: 1452, height: 1033 }, scale: 'full', opts: {} },
    { name: 'panel 320 × 700', size: { width: 320, height: 700 }, area: { width: 828, height: 1811 }, scale: 'panel', opts: { distance: 72, charge: -150, scale: 'panel' } },
  ] as const;
  for (const c of CASES) assert.deepEqual(room.drawingArea(1000, c.size), c.area, `${c.name}: R263's area for 1,000 nodes`);
  const got: [string, number][] = [];
  for (const c of CASES) {
    const vm = gm.buildModel(res, { sizeByLinks: true, scale: c.scale });
    assert.equal(vm.nodes.length, 1000, 'setup: 1,000 nodes');
    for (let i = 0; i < 3; i++) lay.layout(vm, c.area, undefined, { ...c.opts });
    const xs: number[] = [];
    for (let i = 0; i < 20; i++) { const t = performance.now(); lay.layout(vm, c.area, undefined, { ...c.opts }); xs.push(performance.now() - t); }
    got.push([c.name, p95(xs)]);
  }
  console.log(`NFR-PERF-11 AC-8 (1): layout() alone, 1,000 nodes, p95 of 20 runs: ${got.map(([n, v]) => `${n} ${v.toFixed(0)} ms`).join(', ')} (budget ${BUDGET_MS} ms)`);
  for (const [n, v] of got) assert.ok(v <= BUDGET_MS, `${n}: p95 ${v.toFixed(0)} ms ≤ ${BUDGET_MS} ms`);
}, 600_000);
