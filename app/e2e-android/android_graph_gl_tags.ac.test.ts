// Slice GL, tags as nodes, LA (the test APK on the arm64 emulator; adb + CDP): docs/acceptance/graph.md part six,
// sub-section "Tags as nodes": FR-GRP-08 AC-11 (5), once on the `pixel_7` AVD: over CDP, Plán's graph at depth 1 has
// `[data-tag-key="účty"][data-shape="tile"]` holding a shown `[data-graph-label]` that reads `#Účty`. A new file, not a
// case in android_graph.ac.test.ts (CP-7, D-2994). The graph fixture (+ `new-empty/.tegg/`) goes to shared storage
// (D-62); the test starts with `ready()` (requireDevice): without an emulator it fails, never skips.
// Written from the ACs and the contracts only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARED, TEST_APK, adb, eventually, install, requireDevice, sleep, type WebView } from './helpers/device.ts';
import { launchPhone } from './helpers/phone.ts';
import { P, pushGraphVault } from './helpers/graph.ts';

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

type TagProbe = { shape: string | null; label: string | null; shown: string | null } | null;
const probe = (v: WebView) => v.eval<TagProbe>(`(() => {
  const g = document.querySelector('[data-graph-node][data-tag-key="${'účty'.normalize('NFC')}"]');
  if (!g) return null;
  const l = g.querySelector('[data-graph-label]');
  return { shape: g.getAttribute('data-shape'), label: l ? (l.querySelector('text')?.textContent ?? '').normalize('NFC') : null, shown: l ? l.getAttribute('data-label-shown') : null };
})()`);

// ------------------------------------------------------------------------------------------------ FR-GRP-08 AC-11 (5)

test('fr_grp_08_ac11_tags_as_nodes_on_the_phone', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan.normalize('NFC')}` }, views);
  const got = await eventually(() => probe(v), (p) => !!p && p.shape !== null, 15_000);
  await sleep(500);
  const now = (await probe(v)) ?? got;
  assert.deepEqual(now, { shape: 'tile', label: '#Účty', shown: 'true' }, 'Plán d1 on the AVD: #účty a tile holding a shown [data-graph-label] that reads #Účty (R260)');
});
