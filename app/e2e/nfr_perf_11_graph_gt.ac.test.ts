// Slice GT: NFR-PERF-11 AC-8 (2) (docs/acceptance/graph.md part seven; D-3144): on the reference machine, with the graph
// fixture and its hub, Rozcestník at depth 3 (1,361 objects, 1,000 drawn) from `perfMark('graph-request')` to
// `perfMark('graph-ready')`: p95 of 20 runs under 1,500 ms in the full view and in the panel. Enforced on the reference
// machine (TEGG_PERF_REF=1), reported elsewhere. The state is checked too: the capped line shows, so 1,000 were drawn.
// Runs in the `app-perf` step, with the owner's OK, outside the push run (D-382). Interface docs/contracts/v1-graph.md
// §6, §15.7, §22.3, §22.7. Written from the AC and the contract only (D-61). Synthetic data only (D-62).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { EXE, lastRequestToReady, p95, readMarks } from './perf_graph.ts';
import { appiumDown, need, needInGroup, waitFor } from './helpers/capture.ts';
import { cleanupGraph, freshGraph, graphRoute, launchOn, noteRoute, textShown } from './helpers/graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const enforce = process.env.TEGG_PERF_REF === '1';
const TARGET_MS = 1500;
/** The capped line, with the thousands separator of this Mac's region (`1,000` in en-US, `1 000` in en-CZ). */
async function cappedShown(d: Parameters<typeof textShown>[0]): Promise<boolean> {
  for (const s of [',', '\u00a0', '\u202f', ' ', '.', '’']) if (await textShown(d, `Showing 1${s}000 of 1${s}361`, 1000)) return true;
  return false;
}
const ROZCESTNIK = 'Pages/Hub/Rozcestník.md';

for (const view of ['full view', 'panel'] as const) {
  test(`nfr_perf_11_ac8_a_thousand_objects_${view === 'panel' ? 'panel' : 'full'}`, { timeout: 30 * 60_000 }, async () => {
    assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
    const c = freshGraph(`ac8-${view === 'panel' ? 'panel' : 'full'}`, { hub: true, tab: 'graph', open: view === 'panel' });
    try {
      const d = await launchOn(c, view === 'panel' ? noteRoute(ROZCESTNIK) : graphRoute(ROZCESTNIK));
      assert.ok(await waitFor(() => readMarks(c.log).some((m) => m.mark === 'graph-ready'), 20_000), `${view}: the first graph is drawn`);
      const go = async (to: 2 | 3) => {
        const from = readMarks(c.log).length;
        await (view === 'panel' ? await need(d, to === 3 ? 'More depth' : 'Less depth', 5000) : await needInGroup(d, 'Depth', String(to))).click();
        assert.ok(await waitFor(() => lastRequestToReady(c.log, from) !== null, 20_000), `${view}: graph-request → graph-ready at depth ${to}`);
        return lastRequestToReady(c.log, from)!;
      };
      if (view === 'panel') { // the stepper goes one depth at a time
        const from = readMarks(c.log).length;
        await (await need(d, 'More depth', 5000)).click();
        assert.ok(await waitFor(() => lastRequestToReady(c.log, from) !== null, 20_000), 'the panel at depth 2');
      }
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        times.push(await go(3));
        if (i === 0) assert.ok(await cappedShown(d), `${view}: 1,000 of 1,361 are drawn`);
        await go(2);
      }
      const line = `NFR-PERF-11 AC-8 (2): ${view}, Rozcestník at depth 3, graph-request → graph-ready p95 ${p95(times).toFixed(0)} ms of 20 runs (${times.map((t) => t.toFixed(0)).join(', ')} ms)`;
      console.log(line);
      if (enforce) assert.ok(p95(times) < TARGET_MS, `${line}: under ${TARGET_MS} ms`);
      else console.log('NFR-PERF-11 AC-8 (2): reported only, not the reference machine (TEGG_PERF_REF=1)');
    } finally { await cleanupGraph(c); }
  });
}
