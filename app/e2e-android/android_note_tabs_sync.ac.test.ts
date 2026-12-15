// Slice AND-6, LA (the test APK on the emulator; the sync app's temp file then `mv`, android-edit.md §17.2
// `pushReplace`): docs/acceptance/android-note-tabs.md "Real-app tests": FR-SYN-06 AC-68 (the tab tour, background and
// cold start), AC-69 (HOME and `am kill` after a switch); FR-SYN-03 AC-51 (each tab follows the sync app).
// Every test starts with `ready()` (requireDevice): without an emulator it fails, never skips.
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { adb, eventually, fileState, forceStop, home, install, requireDevice, resume, sh, SHARED, sleep, start, TEST_APK, TEST_ID, webview, writeTestEnv, type WebView } from './helpers/device.ts';
import { amKill, caretIn, FRAME, imeShown, tapEl, tapWord, ipcLog, ipcLogPath, ipcWrites, launchPhone, pushEdit, pushReplace, rotate } from './helpers/phone.ts';
import { clickDepth, nodeKeys, P, pushGraphVault, uiState } from './helpers/graph.ts';
import { imeCommit, imeRestore, imeUse } from './helpers/ime.ts';
import { badge, clickTab, needTabs, panelSel, pushLinks, pushOutline, pushRelated, pushTypes, selectedIs, subTabSel, TAB_KEYS } from './helpers/tabs.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
  imeUse();
}
after(() => {
  for (const v of views) v.close();
  imeRestore();
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});
const read = (path: string) => sh(`cat '${path.replace(/'/g, `'\\''`)}'`, false);
async function openRoute(vault: string, route: string): Promise<WebView> {
  const { v } = await launchPhone(vault, { TEGG_ROUTE: route }, views);
  return v;
}
async function coldStart(vault: string): Promise<WebView> {
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath() });
  start(TEST_ID, { cold: true, wait: true });
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens');
  return v;
}

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-68 (LA)

/** UiState fields whose missing value reads as a default (ipc/types.ts UiStateDto): a state written in full carries them,
 *  which is no change (D-3065). */
const uiNorm = (s: unknown) => JSON.stringify(s == null ? s : { typeSort: {}, otherPropertiesOpen: false, propertiesOpen: true, ...(s as object) }, (_k, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);

test('fr_syn_06_ac68_tab_tour_writes_nothing', async () => {
  ready();
  for (const [push, route] of [[pushLinks, 'note/Pages/Cíl.md'], [pushOutline, 'note/Pages/Plán offsitu 2026.md'], [pushRelated, 'note/Pages/Souhvězdí.md'], [() => pushGraphVault({ hub: true }), `note/${P.plan}`]] as const) {
    const vault = push();
    const before = fileState(vault);
    let v = await openRoute(vault, route);
    await needTabs(v, route);
    const ui0 = uiNorm(uiState());
    for (let round = 0; round < 2; round++) {
      for (const k of TAB_KEYS) {
        await clickTab(v, k);
        if (k === 'links') { await v.click(subTabSel('related')); await sleep(300); await v.click(subTabSel('backlinks')); }
      }
    }
    rotate(1); await sleep(1000); rotate(0); await sleep(1000);
    home(); await sleep(1000); resume(TEST_ID); await sleep(1000);
    v = await coldStart(vault);
    await sleep(1500);
    assert.deepEqual(fileState(vault), before, `${route}: the vault is untouched`);
    assert.deepEqual(ipcWrites(), [], `${route}: the IPC log records no write command`);
    assert.equal(uiNorm(uiState()), ui0, `${route}: switching tabs writes no ui-state.json`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-69 (LA)

test('fr_syn_06_ac69_switching_tabs_never_loses_an_edit', async () => {
  ready();
  const vault = pushEdit();
  const v = await openRoute(vault, 'note/Pages/Psaní.md');
  await needTabs(v, 'Psaní');
  // Without a tap the keyboard has no connection to the editor and the text goes nowhere (as FR-EDT-08 AC-16).
  await tapWord(v, 'Konec');
  assert.ok(await eventually(() => imeShown(), (s) => s, 1500), 'the keyboard');
  await sleep(300);
  await caretIn(v, 'Konec.', 'end');
  imeCommit(' Zachováno');
  // A real touch stays behind the typed text in Android's input queue; a scripted click can overtake it.
  await tapEl(v, '[role="tab"][data-note-tab="outline"]');
  assert.ok(await selectedIs(v, 'outline'), 'Outline is selected');
  home();
  await sleep(150);
  amKill(TEST_ID);
  await sleep(1000);
  const v2 = await coldStart(vault);
  assert.equal(read(`${vault}/Pages/Psaní.md`).split(' Zachováno').length - 1, 1, 'after a new start the file holds the text once');
  await needTabs(v2, 'Psaní after the new start');
  assert.ok(await selectedIs(v2, 'note'), 'the app lands on the note with Note selected');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-51

test('fr_syn_03_ac51_sync_app_changes_in_the_shown_tab', async () => {
  ready();
  // Porada's Properties tab
  let vault = pushTypes();
  let v = await openRoute(vault, 'note/Schůzky/2026-10-07 Porada.md');
  await needTabs(v, 'Porada');
  await clickTab(v, 'properties');
  let path = `${vault}/Schůzky/2026-10-07 Porada.md`;
  pushReplace(path, read(path).replace(/^místo:.*$/m, 'místo: Brno'));
  // the row's value is its field's (an input's value is not its innerText; D-3065)
  const row = await eventually(() => v.eval<string>(`(() => { const r = document.querySelector('${panelSel('properties')} li[data-row="místo"]'); return r ? (r.innerText ?? '') + ' ' + [...r.querySelectorAll('input, textarea')].map((i) => i.value).join(' ') : ''; })()`), (t) => /Brno/.test(t ?? ''), 3000, 150);
  assert.match(row ?? '', /Brno/, 'Properties: Brno shows within 2 s');
  assert.deepEqual(ipcWrites(), [], 'Properties: no write');
  // Plán's Outline tab
  vault = pushOutline();
  v = await openRoute(vault, 'note/Pages/Plán offsitu 2026.md');
  await needTabs(v, 'Plán');
  await clickTab(v, 'outline');
  path = `${vault}/Pages/Plán offsitu 2026.md`;
  pushReplace(path, read(path) + '\n## Rezervy\n\nText.\n');
  assert.equal(await eventually(() => v.eval<string>(`([...document.querySelectorAll('${panelSel('outline')} [role="treeitem"]')].at(-1)?.innerText ?? '').trim()`), (t) => t === 'Rezervy', 3000, 150), 'Rezervy', 'Outline: Rezervy within 2 s');
  // Cíl's Links › Backlinks
  vault = pushLinks();
  v = await openRoute(vault, 'note/Pages/Cíl.md');
  await needTabs(v, 'Cíl');
  await clickTab(v, 'links');
  path = `${vault}/Pages/Osamělá.md`;
  pushReplace(path, read(path) + '\nViz [[Cíl]].\n');
  assert.equal(await eventually(() => badge(v), (b) => b === '10', 3000, 150), '10', 'Backlinks: the badge reads 10 within 2 s');
  // Včelstvo's Links › Related
  vault = pushRelated();
  v = await openRoute(vault, 'note/Pages/Včelstvo na zimu.md');
  await needTabs(v, 'Včelstvo');
  await clickTab(v, 'links');
  await v.click(subTabSel('related'));
  await sleep(1000);
  const listed = await v.eval<string>(`(document.querySelector('${panelSel('links')}')?.innerText ?? '')`);
  const prohlidka = /Jarní prohlídka úlu/.test(listed ?? '');
  assert.ok(prohlidka, 'Related: Prohlídka is listed first (positive control)');
  const from = sh(`ls '${vault}/Pages' | grep -i prohl`, false).trim();
  sh(`mkdir -p '${vault}/.trash/Pages' && mv '${vault}/Pages/${from}' '${vault}/.trash/Pages/${from}'`);
  assert.ok(await eventually(() => v.eval<boolean>(`(document.querySelector('${panelSel('links')}')?.innerText ?? '').includes('No related notes')`), (b) => !!b, 3000, 150), 'Related: No related notes within 2 s');
  // Plán čtvrtletí's Graph tab
  vault = pushGraphVault();
  v = await openRoute(vault, `note/${P.plan}`);
  await needTabs(v, 'Plán čtvrtletí');
  await clickTab(v, 'graph');
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  path = `${vault}/${P.osamela}`;
  pushReplace(path, read(path) + '\nViz [[Plán čtvrtletí]].\n');
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 11, 3000)).length, 11, 'Graph: Osamělá is added within 2 s');
  assert.deepEqual(ipcWrites(), [], 'Tegg writes nothing');
  void clickDepth; void ipcLog; void eventually;
});
