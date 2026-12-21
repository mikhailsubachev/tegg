// Slice GL, LA (the test APK on the arm64 emulator; adb + CDP; docs/acceptance/graph.md part six "Real-app tests";
// contract docs/contracts/v1-graph.md §21.6, §21.7; docs/contracts/android-graph.md §8.3, §14.1): FR-GRP-01 AC-80 once on
// the AVD. GL's LA run goes with AND-5a's first emulator run (plan §4). A new file rather than a case appended to
// android_graph.ac.test.ts, which the commit gate counts as a change to an existing AC test (TS-I3).
// The graph fixture (+ `new-empty/.tegg/`) and the overlay graph-hubs with Přístav go to shared storage (D-62); every
// test starts with `ready()` (requireDevice): without an emulator it fails, never skips.
// Written from the ACs and the contracts only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARED, TEST_APK, adb, eventually, install, requireDevice, sleep, type WebView } from './helpers/device.ts';
import { launchPhone } from './helpers/phone.ts';
import { P, clickDepth, graphCamera, graphFirstCamera, graphSettled, pushGraphVault } from './helpers/graph.ts';
import { drawnPositions, layoutAttrs, pushHubs, runnerLib } from './helpers/graph_gl.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-80 (slice GL)

// graph.md part six, AC-80 (LA once on the AVD): the positions read over CDP equal `layoutWithInfo(buildModel(result,
// { sizeByLinks: true, scale: 'full' }), size)` run in the test runner for the canvas size `graphCamera()` reports, with
// no phone-only option (D-2947). RT reading: Node measures labels at 0.55 em and the WebView with its font, so the
// centre and depth 1 are compared within D-2937 BP-18's 12 px, deeper nodes by structure (drawn, the same keys); Tři
// sousedé's radius is `ringMin` (its labels need less), compared ± 1 px; the svg reports the layout's fill and hub mode.
// Slice GC (D-3423, D-3430): Domácnost and Plán at depth 2 (47 and 21 nodes) are the shared layout's final picture, which
// measures no label, so every node is compared within FR-GRP-01 AC-91's 0.6 px.
test('fr_grp_01_ac80_phone_draws_the_new_layout', async () => {
  ready();
  const lib = await runnerLib();
  const vault = pushGraphVault();
  await pushHubs(vault);
  const TOL = 12;
  const bad: string[] = [];
  const cases: [string, 1 | 2][] = [['Pages/Tři sousedé/Tři sousedé.md', 1], ['Pages/Domácnost/Domácnost.md', 1], ['Pages/Domácnost/Domácnost.md', 2], [P.plan, 1], [P.plan, 2], ['Pages/Přístav/Přístav.md', 1]];
  for (const [centre, depth] of cases) {
    const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${centre.normalize('NFC')}` }, views);
    if (depth !== 1) await clickDepth(v, depth);
    const what = `${centre} d${depth}`;
    const cam = await eventually(() => graphCamera(v), (c) => !!c && !!c.width && !!c.height, 10_000);
    if (!cam || !cam.width || !cam.height) { bad.push(`${what}: graphCamera() gives the canvas size`); continue; }
    const want = lib.lay(centre, depth, { width: cam.width, height: cam.height });
    if (want.error || (!want.clusters && !want.info)) { bad.push(`${what}: layoutWithInfo in the runner (${want.error})`); continue; }
    const n = Object.keys(want.positions).length;
    const got = await eventually(() => drawnPositions(v), (p) => Object.keys(p).length === n, 10_000);
    await graphSettled(v);
    await sleep(500);
    const now = await drawnPositions(v);
    const keys = Object.keys(want.positions).sort();
    if (JSON.stringify(Object.keys(now).sort()) !== JSON.stringify(keys)) bad.push(`${what}: the drawn nodes are the layout's ${n} (got ${Object.keys(got).length})`);
    const tol = want.clusters ? 0.6 : TOL;
    const off = keys.filter((k) => (want.clusters || (want.depth[k] ?? 0) <= 1) && !(now[k] && Math.abs(now[k].x - want.positions[k].x) <= tol && Math.abs(now[k].y - want.positions[k].y) <= tol));
    if (off.length) bad.push(`${what}: ${want.clusters ? 'every node' : 'the centre and depth 1'} at the runner's layout (± ${tol}): ${off.slice(0, 3).map((k) => `${k} ${JSON.stringify(now[k])} vs ${JSON.stringify(want.positions[k])}`).join('; ')}`);
    const attrs = await layoutAttrs(v);
    if (want.info && (attrs.fill !== want.info.fill || attrs.hubMode !== (want.info.hubMode ? 'on' : 'off'))) bad.push(`${what}: svg reports fill "${want.info.fill}", hub mode "${want.info.hubMode ? 'on' : 'off'}" (got ${JSON.stringify(attrs)})`);
    if (centre.endsWith('Tři sousedé.md')) {
      const ringMin = Math.min(140, Math.max(90, 0.25 * Math.min(cam.width, cam.height)));
      const c = now[centre.normalize('NFC')];
      const radii = ['Balkon', 'Půda', 'Sklep'].map((t) => { const p = now[`Pages/Tři sousedé/${t}.md`.normalize('NFC')]; return p && c ? Math.hypot(p.x - c.x, p.y - c.y) : NaN; });
      if (radii.some((r) => !(Math.abs(r - ringMin) <= 1))) bad.push(`${what}: Balkon, Půda, Sklep at radius ringMin ${ringMin} (± 1; got ${radii.map((r) => r.toFixed(1)).join(', ')})`);
    }
    const first = await graphFirstCamera(v);
    if (!first || first.zoom > 1 + 1e-9) bad.push(`${what}: the first paint at most 100 % (${first?.zoom})`);
  }
  assert.deepEqual(bad, [], 'AC-80: the phone draws the Mac\'s new layout (positions over CDP, layout() in the runner)');
});
