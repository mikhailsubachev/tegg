// Slice GL, L1 benchmark: NFR-PERF-11 AC-6 (1) (docs/acceptance/graph.md part six; plan §6; D-2952, D-2953, D-2940,
// D-2968; contract docs/contracts/v1-graph.md §21.9): `layout()` alone (no query, no paint) on a 900 × 640 canvas with
// the full view's options, 3 warm-up runs and 20 timed runs for Rozcestník at depth 2 (150 nodes, the hub, no heavy
// node), Souhvězdí at depth 2 (150 nodes, ten heavy, the hub ring) and Souhvězdí at depth 2 with the fallback forced
// (`fallback: 'always'`, the fill step and `settle` run twice). Each p95 ≤ 60 ms; it fails the gate (D-2968). Run alone
// with one worker in the push step `app-ui-perf` (CP-4, D-2972), outside `app-ui-test`. The three numbers are printed
// with NFR-PERF-11 AC-2's report line. Written from the AC and the contract only (D-61); modules load inside the test
// (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, graphFiles, souhvezdiFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
/** Nearest-rank p95 of the timed runs. */
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1];

const SIZE = { width: 900, height: 640 };
const BUDGET_MS = 60;

test('nfr_perf_11_ac6_layout_time_in_hub_mode', async () => {
  const fg = await load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');
  const gm = await load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
  const lay = await load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts');
  assert.equal(typeof lay.layoutWithInfo, 'function', 'layout.ts exports layoutWithInfo (§21.4.1)');
  const files = { ...graphFiles(), ...hubFiles(), ...souhvezdiFiles() };
  const walk = (centre: string): GraphResultDto => call(`graphNeighbourhood(${centre})`, () => fg.graphNeighbourhood(files, { centre: centre.normalize('NFC'), depth: 2, hiddenTypes: [], cap: 150, showAll: false } as GraphRequestDto, BIN));
  const rozcestnik = gm.buildModel(walk('Pages/Hub/Rozcestník.md'), { sizeByLinks: true, scale: 'full' });
  const souhvezdi = gm.buildModel(walk('Pages/Souhvězdí/Souhvězdí.md'), { sizeByLinks: true, scale: 'full' });
  assert.equal(rozcestnik.nodes.length, 150, 'setup: Rozcestník d2 draws 150 nodes');
  assert.equal(souhvezdi.nodes.length, 150, 'setup: Souhvězdí d2 draws 150 nodes');
  // The cases must be what they say: no heavy node, the hub ring, the fallback forced.
  const r0 = call('layoutWithInfo(Rozcestník)', () => lay.layoutWithInfo(rozcestnik, SIZE, undefined, {}));
  assert.equal(r0.info.hubMode, false, 'Rozcestník d2: hub mode off (no heavy node)');
  const s0 = call('layoutWithInfo(Souhvězdí)', () => lay.layoutWithInfo(souhvezdi, SIZE, undefined, {}));
  assert.equal(s0.info.hubMode, true, 'Souhvězdí d2: hub mode on (ten heavy)');
  assert.ok(s0.info.hubRing && s0.info.hubRing.slots.length === 10, `Souhvězdí d2: the hub ring of ten (got ${JSON.stringify(s0.info.hubRing)})`);
  const f0 = call('layoutWithInfo(Souhvězdí, always)', () => lay.layoutWithInfo(souhvezdi, SIZE, undefined, { fallback: 'always' }));
  assert.equal(f0.info.fill, 'room', 'Souhvězdí d2 with fallback \'always\': the fill step ran twice (info.fill \'room\')');

  const time = (f: () => unknown) => {
    for (let i = 0; i < 3; i++) f();
    const xs: number[] = [];
    for (let i = 0; i < 20; i++) { const t = performance.now(); f(); xs.push(performance.now() - t); }
    return xs;
  };
  const a = time(() => lay.layout(rozcestnik, SIZE, undefined, {}));
  const b = time(() => lay.layout(souhvezdi, SIZE, undefined, {}));
  const c = time(() => lay.layout(souhvezdi, SIZE, undefined, { fallback: 'always' }));
  const line = `NFR-PERF-11 AC-6 (with AC-2's report): layout() alone, 900 × 640, p95 of 20 runs: Rozcestník d2 ${p95(a).toFixed(1)} ms, Souhvězdí d2 ${p95(b).toFixed(1)} ms, Souhvězdí d2 with the fallback forced ${p95(c).toFixed(1)} ms (budget ${BUDGET_MS} ms)`;
  console.log(line);
  assert.ok(p95(a) <= BUDGET_MS, `Rozcestník d2: p95 ${p95(a).toFixed(1)} ms ≤ ${BUDGET_MS} ms`);
  assert.ok(p95(b) <= BUDGET_MS, `Souhvězdí d2: p95 ${p95(b).toFixed(1)} ms ≤ ${BUDGET_MS} ms`);
  assert.ok(p95(c) <= BUDGET_MS, `Souhvězdí d2 with the fallback forced: p95 ${p95(c).toFixed(1)} ms ≤ ${BUDGET_MS} ms`);
}, 300_000);
