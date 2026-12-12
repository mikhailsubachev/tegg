// Slice AND-5a, LA nightly (the test APK on the emulator with the generated vault `tools/gen-vault --seed 1
// --small-images` in shared storage; contract docs/contracts/android-graph.md §14.2, §15.3; CP-4 → D-3033):
// docs/acceptance/android-graph.md NFR-PERF-11 AC-5, report-only: 20 runs of depth 2 around the vault's object with the
// highest vault-wide degree (estimated by app/e2e/perf_graph.ts's `mostLinked`), each run `Graph` on the centre's note →
// `graph-ready` → system Back, after one warm-up, depth 2 stored beforehand; a run is `graph-request` → `graph-ready` of
// the route's first request. Fails only when p95 is above 1,500 ms (D-3011, D-2010). Synthetic data only (D-62).
// Written from the ACs and the contract only (D-61).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adb, eventually, install, perfMarks, quote, REPO, requireDevice, sh, SHARED, sleep, TEST_APK, TEST_ID, type WebView } from './helpers/device.ts';
import { FRAME, launchPhone, titleIs } from './helpers/phone.ts';
import { clickDepth, graphMarks, nodeKeys, openFullScreen } from './helpers/graph.ts';

const views: WebView[] = [];
let installed = false;
let local = '';
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
before(() => { local = mkdtempSync(join(tmpdir(), 'tegg-la-graph-gen-')); });
after(() => {
  for (const v of views) v.close();
  if (local) rmSync(local, { recursive: true, force: true });
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});
const p95 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };

test('nightly_nfr_perf_11_ac5_graph_on_the_emulator', async () => {
  ready();
  const out = join(local, 'vault');
  const g = spawnSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', '--out', out], { encoding: 'utf8', timeout: 900_000 });
  assert.equal(g.status, 0, `tools/gen-vault runs: ${g.stderr?.slice(-400)}`);
  const pg = (await import(join(REPO, 'app/e2e/perf_graph.ts'))) as { mostLinked: (vault: string) => string };
  const centre = pg.mostLinked(out);
  const remote = `${SHARED}/Documents/tegg-la-graph-gen/Generovaný`;
  sh(`mkdir -p ${quote(remote)}`);
  const p = adb(['push', `${out}/.`, remote]);
  assert.equal(p.status, 0, `adb push the generated vault: ${p.stderr}`);
  // Launched on the centre's note, so Back from the graph returns to it (D-3033).
  const { v } = await launchPhone(remote, { TEGG_ROUTE: `note/${centre}` }, views);
  await eventually(() => perfMarks(TEST_ID).some((m) => m.mark === 'index-idle'), (x) => x, 600_000, 1000);
  await openFullScreen(v);
  await eventually(() => nodeKeys(v), (k) => k.length > 0, 30_000);
  await clickDepth(v, 2);
  // Slice GT (D-3141): every object up to 1,000 is drawn: as many as the core answers for the view's own request.
  const res = await v.invoke<{ v?: { nodes?: unknown[] } }>('graph_neighbourhood', { req: { centre, depth: 2, hiddenTypes: [], cap: 1000, showAll: false } });
  const want = res.v?.nodes?.length ?? 0;
  assert.ok(want > 60 && want <= 1000, `graph_neighbourhood answers between 61 and 1,000 nodes (${want})`);
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === want, 60_000)).length, want, `depth 2 around the centre draws its ${want} nodes`);
  sh('input keyevent KEYCODE_BACK');
  await sleep(1000);
  const title = await v.eval<string>(`(document.querySelector('header[role="banner"] h1')?.innerText ?? '').trim()`);
  const runs: number[] = [];
  for (let i = 0; i < 21; i++) {
    const since = perfMarks(TEST_ID).length;
    await openFullScreen(v);
    await eventually(() => graphMarks(since).durations.length, (n) => n >= 1, 30_000, 200);
    const d = graphMarks(since).durations[0];
    if (i > 0) runs.push(d);
    sh('input keyevent KEYCODE_BACK');
    await titleIs(v, title, 10_000);
    await sleep(300);
  }
  assert.equal(runs.length, 20, '20 runs after one warm-up');
  const q95 = p95(runs);
  console.log(`NFR-PERF-11 AC-5 (report-only): graph-request → graph-ready, depth 2 around ${centre}: p95 ${q95} ms, runs ${runs.join(', ')}`);
  assert.ok(q95 <= 1500, `p95 ${q95} ms is at most 1,500 ms (a defect bound, D-2010)`);
});
