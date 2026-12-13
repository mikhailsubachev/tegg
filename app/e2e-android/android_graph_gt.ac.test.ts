// Slice GT, LA (the test APK on the emulator): NFR-PERF-11 AC-8 (3) (docs/acceptance/graph.md part seven; D-3144): the
// time of Rozcestník at depth 3 (1,361 objects, 1,000 drawn) from `graph-request` to `graph-ready` on the phone's
// full-screen graph is reported, with no limit. What is asserted is that 1,000 nodes are drawn and 5 runs were measured.
// Interface docs/contracts/v1-graph.md §22, docs/contracts/android-graph.md §14.2, §15.3. The graph fixture with its hub
// (synthetic, D-62) goes to shared storage. Written from the AC and the contracts only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { adb, eventually, install, perfMarks, requireDevice, SHARED, sleep, TEST_APK, TEST_ID, type WebView } from './helpers/device.ts';
import { launchPhone } from './helpers/phone.ts';
import { clickDepth, graphMarks, HUB, nodeKeys, pushGraphVault } from './helpers/graph.ts';

const views: WebView[] = [];
after(() => {
  for (const v of views) v.close();
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});

test('nfr_perf_11_ac8_a_thousand_objects', async () => {
  requireDevice();
  install(TEST_APK);
  const vault = pushGraphVault({ hub: true });
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${HUB.rozcestnik}` }, views);
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 41, 60_000)).length, 41, 'Rozcestník at depth 1');
  const runs: number[] = [];
  for (let i = 0; i < 5; i++) {
    const since = perfMarks(TEST_ID).length;
    await clickDepth(v, 3);
    await eventually(() => graphMarks(since).durations.length, (n) => n >= 1, 120_000, 200);
    runs.push(graphMarks(since).durations[0]);
    assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 1000, 60_000)).length, 1000, 'depth 3 draws 1,000 nodes');
    await clickDepth(v, 1);
    await eventually(() => nodeKeys(v), (k) => k.length === 41, 60_000);
    await sleep(300);
  }
  assert.ok(runs.length === 5 && runs.every((x) => Number.isFinite(x)), `5 runs measured: ${runs.join(', ')}`);
  console.log(`NFR-PERF-11 AC-8 (3) (report-only, no limit): Rozcestník at depth 3, 1,000 nodes, graph-request → graph-ready on the phone: ${runs.map((x) => Math.round(x)).join(', ')} ms`);
});
