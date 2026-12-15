// Slice AND-5a, LA (the test APK on the emulator; contract docs/contracts/android-graph.md §2.3, §15.3):
// docs/acceptance/android-graph.md "Real-app tests": FR-SYN-06 AC-65 (a graph tour leaves the vault untouched, with the
// app sent to the background and back and a cold start; T1) and FR-SYN-03 AC-49 (changes made the way a sync app makes
// them redraw the graph; T2).
// Red-test readings (reported as RT points): the LA tour is a device-sized subset of the L5p tour (every surface once:
// depth, a type, All, None, Show all types, Size nodes by links, every preset and Default, taps, a swipe, the zoom
// buttons, Fit, every kind of node's sheet, Center graph here twice, Open, Back, the empty page), plus background,
// foreground and a cold start; a sync change is a temporary file beside the target, then `mv` (AND-2's `syncWrite`).
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, eventually, fileState, forceStop, home, install, quote, requireDevice, resume, sh, SHARED, sleep, start, TEST_APK, TEST_ID, webview, writeShared,
  writeTestEnv, type WebView,
} from './helpers/device.ts';
import { FRAME, ipcLog, ipcLogPath, ipcWrites, launchPhone, tapEl, titleIs } from './helpers/phone.ts';
import { clickDepth, nodeKeys, openFullScreen, P, pushGraphVault, subtitle, tapNode, uiStateGraph } from './helpers/graph.ts';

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

// Slice AND-6 (D-3041): no bottom-bar Graph; `openFullScreen` (helpers/graph.ts) opens the graph from the note's Graph tab
// (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
const SHEET = 'aside[aria-label="Preview"][data-graph-sheet]';
const FILTERS = '[role="dialog"][aria-label="Depth and filters"]';
function syncWrite(path: string, text: string) {
  const tmp = `${path.replace(/[^/]*$/, '')}.sync-${Math.random().toString(36).slice(2, 8)}.tmp`;
  writeShared(tmp, text);
  sh(`mv ${quote(tmp)} ${quote(path)}`);
}
const subtitleIs = (v: WebView, want: string, ms = 5000) => eventually(() => subtitle(v), (s) => s.normalize('NFC') === want.normalize('NFC'), ms, 150);
const mainText = (v: WebView) => v.eval<string>(`((document.querySelector('main,[role=main]')?.innerText ?? '').replace(/\\s+/g, ' ').trim())`);

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-65 (LA)

test('fr_syn_06_ac65_graph_on_the_phone_writes_nothing', async () => {
  ready();
  const vault = pushGraphVault({ hub: true, presets: 'unknown-keys' });
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
  await titleIs(v, 'Plán čtvrtletí');
  const writesUi = () => ipcLog().filter((x) => x.cmd === 'ui_state_set').length;
  const u0 = writesUi();
  await openFullScreen(v);
  await eventually(() => nodeKeys(v), (k) => k.length > 0, 8000);
  await sleep(500);
  assert.equal(writesUi(), u0, 'opening the graph writes no ui-state.json');
  for (const d of [1, 2, 3, 1] as const) { await clickDepth(v, d); await sleep(500); }
  const full = uiStateGraph(vault)?.full;
  assert.ok(full && !('view' in full) && !('hiddenKinds' in full), `the first write drops view and hiddenKinds: ${JSON.stringify(full)}`);
  await v.click('[data-command="phone.graph.filters"]');
  await v.waitFor(FILTERS, 3000);
  for (const c of ['phone.graph.type:tag', 'phone.graph.type:tag', 'phone.graph.types.none', 'phone.graph.types.all', 'phone.graph.sizeByLinks', 'phone.graph.sizeByLinks']) { await v.click(`${FILTERS} [data-command="${c}"]`); await sleep(300); }
  // Slice GP (FR-SYN-06 AC-65 changed to AC-67; D-2913; AC-Test-Change approved by the owner): the preset steps go.
  assert.equal(await v.eval<number>(`document.querySelectorAll('${FILTERS} [data-command^="graph.preset"]').length`), 0, 'no preset control in the sheet');
  sh('input keyevent KEYCODE_BACK');
  await eventually(() => nodeKeys(v), (k) => k.length > 0, 5000);
  const u1 = writesUi();
  for (const k of [P.rozpocet, P.den, P.graf, 'tag:účty', P.ukol, P.plan]) { await tapNode(v, k); await sleep(400); }
  for (const z of ['phone.graph.zoomIn', 'phone.graph.zoomOut', 'phone.graph.fit']) { await tapEl(v, `[data-command="${z}"]`); await sleep(200); }
  await tapNode(v, P.rozpocet);
  await v.waitFor(SHEET, 3000);
  await tapEl(v, `${SHEET} [data-command="graph.recenter"]`);
  await subtitleIs(v, 'Rozpočet 2027 · 7 objects');
  await tapNode(v, P.jana);
  await v.waitFor(SHEET, 3000);
  await tapEl(v, `${SHEET} [data-command="graph.recenter"]`);
  await sleep(800);
  await tapNode(v, P.rozpocet);
  await v.waitFor(SHEET, 3000);
  await tapEl(v, `${SHEET} [data-command="phone.graph.open"]`);
  await titleIs(v, 'Rozpočet 2027');
  sh('input keyevent KEYCODE_BACK');
  await sleep(600);
  assert.equal(writesUi(), u1, 'taps, zooms, sheets, Center graph here and Open write no ui-state.json');
  // background and back, then a cold start on the note and its graph (slice AND-6: no last note's graph, D-3041)
  home();
  await sleep(1500);
  resume(TEST_ID);
  await sleep(1500);
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath(), TEGG_ROUTE: `note/${P.plan}` });
  start(TEST_ID, { cold: true, wait: true });
  const c = await webview(TEST_ID);
  views.push(c);
  await c.waitFor(FRAME, 30_000);
  await openFullScreen(c);
  await eventually(() => nodeKeys(c), (k) => k.length > 0, 8000);
  assert.deepEqual(ipcWrites(), [], 'zero writes');
  assert.equal(ipcLog().filter((x) => x.cmd === 'graph_presets_apply').length, 0, 'no graph_presets_apply');
  const now = fileState(vault);
  assert.deepEqual(now, before, 'the vault is untouched (graph.yml included, no Tags/nápad.md, no Daily/ file)');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-49

test('fr_syn_03_ac49_sync_app_changes_redraw_the_graph', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000)).length, 10, 'Plán\'s graph at depth 1');
  const w0 = ipcWrites().length;
  // Osamělá links Plán
  const osamela = `${vault}/${P.osamela}`;
  const text = sh(`cat ${quote(osamela)}`);
  syncWrite(osamela, `${text}${text.endsWith('\n') ? '' : '\n'}Viz [[Plán čtvrtletí]].\n`);
  assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 11 objects', 2000), 'Plán čtvrtletí · 11 objects', 'Osamělá is added within 2 s');
  // Slice GP (FR-SYN-03 AC-49 changed to AC-50; D-2913; AC-Test-Change approved by the owner): a graph.yml with a new
  // preset shows and redraws nothing.
  const yml = sh(`cat ${quote(`${vault}/.tegg/graph.yml`)}`);
  const keys = await nodeKeys(v);
  const sub = await subtitle(v);
  syncWrite(`${vault}/.tegg/graph.yml`, `${yml}${yml.endsWith('\n') ? '' : '\n'}  - name: Z jiného Macu\n    hidden-types: [page]\n`);
  await sleep(2000);
  assert.deepEqual(await nodeKeys(v), keys, 'the drawn nodes are unchanged');
  assert.equal(await subtitle(v), sub, 'the subtitle is unchanged');
  await v.click('[data-command="phone.graph.filters"]');
  await v.waitFor(FILTERS, 3000);
  const shown = await v.eval<string>(`document.querySelector('${FILTERS}')?.textContent ?? ''`);
  assert.ok(!shown.includes('Z jiného Macu') && !/Preset/.test(shown), `the sheet lists no preset: ${shown.slice(0, 200)}`);
  sh('input keyevent KEYCODE_BACK');
  // Plán moved to .trash/
  sh(`mkdir -p ${quote(`${vault}/.trash/Pages`)} && mv ${quote(`${vault}/${P.plan}`)} ${quote(`${vault}/.trash/${P.plan}`)}`);
  const want = '“Plán čtvrtletí” is in the trash, so there is no graph to show.';
  assert.ok((await eventually(() => mainText(v), (t) => t.includes(want), 2000)).includes(want), 'the trash text within 2 s');
  assert.equal(ipcWrites().length, w0, 'Tegg writes nothing');
});
