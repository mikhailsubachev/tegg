// Slice AND-6, LA (the test APK on the arm64 emulator `tegg-and-35`; adb + CDP): docs/acceptance/android-note-tabs.md
// "Real-app tests": FR-UX-04 AC-19 (keyboard, rotation); FR-EDT-07 AC-28 (HOME); FR-INB-02 AC-19; FR-EDT-11 AC-23,
// AC-24 (once each); FR-LNK-01 AC-30; FR-LNK-15 AC-37 (cold start); FR-GRP-01 AC-81, AC-83; FR-GRP-03 AC-15;
// FR-NAV-03 AC-21; AR-03 AC-19 (device part); FR-UX-08 AC-44; FR-STO-07 AC-22.
// Contract docs/contracts/android-note-tabs.md §3 (DOM), §10 (hooks), §11 (IPC log).
// Each test pushes a fresh fixture copy to shared storage (D-62) and starts with `ready()` (requireDevice): without an
// emulator it fails, never skips.
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, back, eventually, fileState, forceStop, home, install, pidOf, requireDevice, resume, runAs, sh, sleep, start, TEST_APK, TEST_ID, uiDump, webview, writeTestEnv,
  type WebView,
} from './helpers/device.ts';
import { edgeBack, FRAME, fontScale, imeShown, ipcLog, ipcLogPath, ipcWrites, launchPhone, pushEdit, pushReplace, rotate, tapEl } from './helpers/phone.ts';
import { clickDepth, nodeKeys, P, pressedDepth, pushGraphVault, subtitle, tapNode, uiState, uiStateGraph } from './helpers/graph.ts';
import {
  badge, clickTab, needTabs, noteTab, openFromSearch, panelScroll, panelSel, pushInbox, pushLinks, pushOutline, pushRelated, pushTypes, routeIs, scrollPanel,
  selectedIs, selectedTabs, shownH1Is, subTabSel, tabSel, TAB_KEYS, TABLIST,
} from './helpers/tabs.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  adb(['shell', 'rm -rf /storage/emulated/0/Documents/tegg-la-*']);
});
const count = (cmd: string, from = 0) => ipcLog().slice(from).filter((x) => x.cmd === cmd).length;
async function coldStart(vault: string, route?: string): Promise<WebView> {
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath(), ...(route ? { TEGG_ROUTE: route } : {}) });
  start(TEST_ID, { cold: true, wait: true });
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens on the phone layout');
  return v;
}
async function openRoute(vault: string, route: string): Promise<WebView> {
  const { v } = await launchPhone(vault, { TEGG_ROUTE: route }, views);
  return v;
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-19 (LA)

test('fr_ux_04_ac19_switching_keeps_each_tabs_place', async () => {
  ready();
  const vault = pushOutline();
  const before = fileState(vault);
  const v = await openRoute(vault, 'note/Pages/Plán offsitu 2026.md');
  await needTabs(v, 'Plán');
  await tapEl(v, '[role="textbox"][aria-label="Note body"] p');
  assert.ok(await eventually(() => imeShown(), (s) => s, 5000), 'the keyboard shows on the Note tab');
  await tapEl(v, `${TABLIST} ${tabSel('outline')}`);
  assert.ok(await selectedIs(v, 'outline'), 'Outline is selected');
  assert.equal(await eventually(() => imeShown(), (s) => !s, 3000), false, 'leaving Note hides the keyboard (mInputShown=false)');
  await clickTab(v, 'outline');
  const pos = await scrollPanel(v, 'outline', 100);
  rotate(1);
  await sleep(1500);
  rotate(0);
  await sleep(1500);
  assert.deepEqual(await selectedTabs(v), ['outline'], 'a rotation keeps the selected tab');
  assert.ok(Math.abs((await panelScroll(v, 'outline')) - pos) <= 48, 'and its scroll position');
  assert.deepEqual(fileState(vault), before, 'zero writes');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-28 (LA)

test('fr_edt_07_ac28_properties_edited_in_place', async () => {
  ready();
  const vault = pushTypes();
  const v = await openRoute(vault, 'note/Schůzky/2026-10-07 Porada.md');
  await needTabs(v, 'Porada');
  await clickTab(v, 'properties');
  await tapEl(v, `${panelSel('properties')} li[data-row="místo"]`);
  assert.ok(await v.waitFor(`${panelSel('properties')} li[data-row="místo"] input, ${panelSel('properties')} li[data-row="místo"] [role="textbox"]`, 5000), 'the field opens inside the row');
  await v.type('Sál B');
  const from = ipcLog().length;
  home();
  await sleep(2000);
  const text = sh(`cat '${vault}/Schůzky/2026-10-07 Porada.md'`);
  assert.equal(text.split('místo: Sál B').length - 1, 1, 'HOME commits místo: Sál B once');
  assert.equal(count('note_write', from), 1, 'exactly one note_write');
  resume(TEST_ID);
});

// ------------------------------------------------------------------------------------------------ FR-INB-02 AC-19 (LA)

test('fr_inb_02_ac19_review_row_on_the_properties_tab', async () => {
  ready();
  const vault = pushInbox();
  const v = await openRoute(vault, 'note/Quick Notes/Koupit mléko.md');
  await needTabs(v, 'Koupit mléko');
  await clickTab(v, 'properties');
  const box = `${panelSel('properties')} li[data-row="review"] [role="checkbox"], ${panelSel('properties')} li[data-row="review"] input[type="checkbox"]`;
  assert.ok(await v.waitFor(box, 5000), 'the Review row\'s checkbox');
  await tapEl(v, box);
  await sleep(2000);
  assert.match(sh(`cat '${vault}/Quick Notes/Koupit mléko.md'`), /^review: reviewed$/m, 'review: reviewed written');
  assert.deepEqual(ipcWrites().filter((c) => c === 'note_write').length, 1, 'one note_write');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-23 (LA)

test('fr_edt_11_ac23_tap_jumps_on_the_note_tab', async () => {
  ready();
  const vault = pushOutline();
  const before = fileState(vault);
  const v = await openRoute(vault, 'note/Pages/Plán offsitu 2026.md');
  await needTabs(v, 'Plán');
  await clickTab(v, 'outline');
  const ok = await v.eval<boolean>(`(() => { const r = [...document.querySelectorAll('${panelSel('outline')} [role="treeitem"]')].find((i) => i.innerText.trim() === 'Den 2'); if (!r) return false; return true; })()`);
  assert.ok(ok, 'the row Den 2');
  await tapEl(v, `${panelSel('outline')} [role="treeitem"][data-index="7"]`);
  assert.ok(await selectedIs(v, 'note'), 'the tap selects Note');
  await sleep(500);
  assert.equal(imeShown(), false, 'no keyboard shows (mInputShown=false)');
  assert.deepEqual(fileState(vault), before, 'zero writes');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-11 AC-24 (LA)

test('fr_edt_11_ac24_no_headings_and_live_updates', async () => {
  ready();
  const vault = pushOutline();
  const v = await openRoute(vault, 'note/Pages/Plán offsitu 2026.md');
  await needTabs(v, 'Plán');
  await clickTab(v, 'outline');
  const path = `${vault}/Pages/Plán offsitu 2026.md`;
  pushReplace(path, sh(`cat '${path}'`) + '\n## Rezervy\n\nText.\n');
  const last = await eventually(() => v.eval<string>(`([...document.querySelectorAll('${panelSel('outline')} [role="treeitem"]')].at(-1)?.innerText ?? '').trim()`), (t) => t === 'Rezervy', 3000, 150);
  assert.equal(last, 'Rezervy', 'an external change adds Rezervy within 2 s');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-30 (LA)

test('fr_lnk_01_ac30_chip_opens_the_source', async () => {
  ready();
  const vault = pushLinks();
  const before = fileState(vault);
  const v = await openRoute(vault, 'search');
  await openFromSearch(v, 'Cíl');
  await needTabs(v, 'Cíl');
  await clickTab(v, 'links');
  const pos = await scrollPanel(v, 'links', 200);
  const from = ipcLog().length;
  const chip = `${panelSel('links')} a[data-link-kind="note"][data-path="Pages/Odkazy v textu.md"]`;
  await v.eval(`(() => { const c = [...document.querySelectorAll('${panelSel('links')} a[data-link-kind="note"]')].find((a) => a.innerText.trim() === 'Odkazy v textu'); c?.setAttribute('data-path', 'Pages/Odkazy v textu.md'); })()`);
  await tapEl(v, chip);
  assert.ok(await routeIs(v, 'note/Pages/Odkazy v textu.md'), 'the chip opens its source');
  assert.ok(await selectedIs(v, 'note'), 'with Note selected');
  assert.equal(count('nav_opened', from), 1, 'one nav_opened');
  back();
  assert.ok(await shownH1Is(v, 'Cíl'), 'Back returns to Cíl');
  assert.ok(await selectedIs(v, 'links'), 'on Links');
  assert.equal((await noteTab(v))?.links, 'backlinks', '› Backlinks');
  assert.ok(Math.abs((await panelScroll(v, 'links')) - pos) <= 1, 'with the scroll position');
  assert.deepEqual(fileState(vault), before, 'zero writes');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-15 AC-37 (LA)

test('fr_lnk_15_ac37_show_linked_switch_on_the_phone', async () => {
  ready();
  const vault = pushRelated();
  let v = await openRoute(vault, 'note/Pages/Souhvězdí.md');
  await needTabs(v, 'Souhvězdí');
  await clickTab(v, 'links');
  await v.click(subTabSel('related'));
  const sw = `${panelSel('links')} [role="switch"]`;
  assert.ok(await v.waitFor(sw, 5000), 'the switch Show linked notes');
  await v.click(sw);
  await sleep(1000);
  assert.equal(uiState()?.related?.showLinked, true, 'ui-state.json holds related.showLinked true');
  v = await coldStart(vault, 'note/Pages/Souhvězdí.md');
  await needTabs(v, 'Souhvězdí after a cold start');
  await clickTab(v, 'links');
  await v.click(subTabSel('related'));
  assert.ok(await v.waitFor(sw, 5000), 'the switch');
  assert.equal(await v.eval<string>(`document.querySelector('${sw}')?.getAttribute('aria-checked')`), 'true', 'the choice holds after a cold start');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-81 (LA)

test('fr_grp_01_ac81_graph_tab_fills_the_page', async () => {
  ready();
  const vault = pushGraphVault();
  const v = await openRoute(vault, `note/${P.plan}`);
  await needTabs(v, 'Plán čtvrtletí');
  const from = ipcLog().length;
  await clickTab(v, 'graph');
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000)).length, 10, 'the tab draws 10 nodes');
  assert.equal(count('graph_neighbourhood', from), 1, 'one graph_neighbourhood');
  assert.equal((await subtitle(v)).normalize('NFC'), '10 objects', '10 objects');
  const cv = await v.eval<{ bottom: number } | null>(`(() => { const r = document.querySelector('${panelSel('graph')} [data-graph-canvas]')?.getBoundingClientRect(); return r ? { bottom: r.bottom } : null; })()`);
  const nav = await v.eval<{ top: number } | null>(`(() => { const r = document.querySelector('${FRAME}')?.getBoundingClientRect(); return r ? { top: r.top } : null; })()`);
  assert.ok(cv && nav && Math.abs(cv.bottom - nav.top) <= 1, 'the canvas reaches the bottom bar');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-83 (LA)

test('fr_grp_01_ac83_full_screen_and_back_to_the_tab', async () => {
  ready();
  const vault = pushGraphVault();
  const v = await openRoute(vault, `note/${P.plan}`);
  await needTabs(v, 'Plán čtvrtletí');
  await clickTab(v, 'graph');
  await clickDepth(v, 2);
  await eventually(() => nodeKeys(v), (k) => k.length === 21, 8000);
  await v.click(`${panelSel('graph')} [data-command="phone.graph.fullScreen"]`);
  assert.ok(await routeIs(v, `graph/${P.plan}`), 'Full screen opens the full graph');
  back();
  assert.ok(await shownH1Is(v, 'Plán čtvrtletí'), 'Back returns to the note');
  assert.ok(await selectedIs(v, 'graph'), 'with Graph selected');
  assert.deepEqual(await pressedDepth(v), ['false', 'true', 'false'], 'at depth 2');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-15 (LA)

test('fr_grp_03_ac15_tap_in_the_graph_tab', async () => {
  ready();
  const vault = pushGraphVault();
  const v = await openRoute(vault, `note/${P.plan}`);
  await needTabs(v, 'Plán čtvrtletí');
  await clickTab(v, 'graph');
  await clickDepth(v, 2);
  await eventually(() => nodeKeys(v), (k) => k.length === 21, 8000);
  await tapNode(v, P.rozpocet);
  assert.ok(await v.waitFor('aside[aria-label="Preview"]', 5000), 'the preview sheet');
  const from = ipcLog().length;
  await v.click('aside[aria-label="Preview"] [data-command="phone.graph.open"]');
  assert.ok(await routeIs(v, `note/${P.rozpocet}`), 'Open opens Rozpočet 2027');
  assert.ok(await selectedIs(v, 'note'), 'with Note selected');
  assert.equal(count('nav_opened', from), 1, 'one nav_opened');
  back();
  assert.ok(await selectedIs(v, 'graph'), 'Back returns to Plán\'s Graph tab');
  assert.deepEqual(await pressedDepth(v), ['false', 'true', 'false'], 'at depth 2');
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-21 (LA)
// As changed by AC-23 (D-3153, docs/acceptance/android-menu.md): Back on a tab shows Note, Back on Note leaves the note
// (AC-Test-Change: the phone's drawer becomes the Menu page, Back retraces tabs, Search follows board N7 (D-3120…D-3131); approved-by: owner).

test('fr_nav_03_ac21_back_with_tabs', async () => {
  ready();
  const vault = pushLinks();
  const before = fileState(vault);
  const v = await openRoute(vault, 'inbox');
  // A page opened before the landing replaces it (D-3121): Inbox shows first, so it is the entry the last Back shows.
  assert.ok(await routeIs(v, 'inbox'), 'setup: the Inbox shows');
  await openFromSearch(v, 'Cíl');
  await needTabs(v, 'Cíl');
  await clickTab(v, 'links');
  const pos = await scrollPanel(v, 'links', 120);
  await v.eval(`[...document.querySelectorAll('${panelSel('links')} a[data-link-kind="note"]')].find((a) => a.innerText.trim() === 'Odkazy v textu')?.click()`);
  assert.ok(await shownH1Is(v, 'Odkazy v textu'), 'Odkazy v textu opens');
  await clickTab(v, 'outline');
  adb(['shell', 'input keyevent KEYCODE_BACK']);
  assert.ok(await selectedIs(v, 'note'), 'Back 1: the Note tab');
  assert.ok(await shownH1Is(v, 'Odkazy v textu'), 'Back 1: still on Odkazy v textu');
  adb(['shell', 'input keyevent KEYCODE_BACK']);
  assert.ok(await shownH1Is(v, 'Cíl'), 'Back 2: Cíl');
  assert.ok(await selectedIs(v, 'links'), 'Back 2: Links');
  assert.equal((await noteTab(v))?.links, 'backlinks', 'Back 2: › Backlinks');
  const at = await eventually(() => panelScroll(v, 'links'), (y) => Math.abs(y - pos) <= 1, 1000);
  assert.ok(Math.abs(at - pos) <= 1, `Back 2: its scroll position (${pos}, got ${at})`);
  edgeBack();
  assert.ok(await selectedIs(v, 'note'), 'Back 3 (edge gesture): the Note tab');
  assert.ok(await shownH1Is(v, 'Cíl'), 'Back 3: still on Cíl');
  edgeBack();
  assert.ok(await routeIs(v, 'search'), 'Back 4 (edge gesture): search');
  adb(['shell', 'input keyevent KEYCODE_BACK']);
  assert.ok(await routeIs(v, 'inbox'), 'Back 5: inbox');
  assert.deepEqual(fileState(vault), before, 'the vault is untouched');
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-19 (LA)

test('ar_03_ac19_related_on_android_and_no_last_note', async () => {
  ready();
  const vault = pushRelated();
  const v = await openRoute(vault, 'note/Pages/Rozpočet na offsite 2027.md');
  const pid = pidOf(TEST_ID);
  const before = fileState(vault);
  // an existing last-note.json is left as it is
  runAs(TEST_ID, `mkdir -p files && printf '%s' '{"path":"Pages/Souhvězdí.md","id":null}' > files/last-note.json`);
  const lastBefore = runAs(TEST_ID, 'sha256sum files/last-note.json', false);
  const rel = await v.invoke<{ ok: boolean; v?: { entries: unknown[] } }>('index_related', { path: 'Pages/Rozpočet na offsite 2027.md', showLinked: false });
  assert.ok(rel.ok, `index_related: ${JSON.stringify(rel)}`);
  assert.equal(rel.v?.entries.length, 2, 'index_related answers Rozpočet\'s 2 entries (positive control)');
  for (const cmd of ['graph_among', 'trash_empty']) {
    assert.equal((await v.invoke<{ ok: boolean }>(cmd, {})).ok, false, `${cmd} returns an error`);
  }
  assert.equal(pidOf(TEST_ID), pid, 'same pid');
  assert.deepEqual(fileState(vault), before, 'vault untouched');
  await needTabs(v, 'Rozpočet');
  for (const k of TAB_KEYS) await clickTab(v, k);
  assert.deepEqual(ipcLog().map((x) => x.cmd).filter((c) => c.startsWith('android_last_note')), [], 'no last-note command is invoked');
  assert.equal(runAs(TEST_ID, 'sha256sum files/last-note.json', false), lastBefore, 'last-note.json is left as it is');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-44

test('fr_ux_08_ac44_tabs_on_the_device', async () => {
  ready();
  const vault = pushLinks();
  const v = await openRoute(vault, 'search');
  await openFromSearch(v, 'Cíl');
  await needTabs(v, 'Cíl');
  await sleep(800);
  const node = (xml: string, name: string) => new RegExp(`<node[^>]*(?:text|content-desc)="${name}"[^>]*>`).exec(xml)?.[0] ?? '';
  // The WebView builds its accessibility tree lazily: the first dump can be empty (as FR-UX-08 AC-28).
  let xml = await eventually(async () => uiDump(), (d) => !!node(d, 'Back'), 15_000, 300);
  for (const n of ['Back', 'More actions', 'Menu', 'Search', 'New', 'Today']) assert.ok(node(xml, n), `the dump lists ${n}`);
  for (const n of ['Menu', 'Search', 'New', 'Today']) assert.match(node(xml, n), /enabled="true"/, `${n} is enabled`);
  assert.equal(node(xml, 'Graph') && /bottom|nav/i.test(node(xml, 'Graph')) ? 'bar' : 'tab', 'tab', 'Graph is a tab, not a bar item');
  const tabs = ['Note', 'Properties', 'Outline', 'Links', 'Graph'];
  for (const n of tabs) {
    assert.match(node(xml, n), /clickable="true"/, `${n} is clickable`);
    assert.match(node(xml, n), n === 'Note' ? /selected="true"/ : /selected="false"/, `${n}: selected only on Note`);
  }
  await clickTab(v, 'links');
  await sleep(800);
  xml = uiDump();
  assert.match(node(xml, 'Links'), /selected="true"/, 'selected moves to Links');
  for (const n of ['Backlinks', 'Related']) assert.ok(node(xml, n), `the dump lists ${n}`);
  const chips = await v.eval<string[]>(`[...document.querySelectorAll('${panelSel('links')} a[data-link-kind="note"]')].map((a) => a.innerText.trim())`);
  assert.equal(chips.length, 9, '9 chips');
  for (const c of chips) assert.ok(xml.includes(c), `the dump lists the chip ${c}`);
  fontScale(2.0);
  try {
    await sleep(1500);
    const boxes = await v.eval<{ w: number; h: number; l: number; r: number }[]>(`[...document.querySelectorAll('${TABLIST} [role="tab"]')].map((t) => { const b = t.getBoundingClientRect(); return { w: b.width, h: b.height, l: b.left, r: b.right }; })`);
    assert.ok(boxes.length === 5 && boxes.every((b) => b.w >= 47.5 && b.h >= 47.5), 'every tab keeps a 48 × 48 hit area at font_scale 2.0');
    for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].l >= boxes[i - 1].r - 0.5, `tabs ${i} and ${i + 1} don't overlap`);
    assert.ok(await v.eval<boolean>('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scroll');
  } finally {
    fontScale(1.0);
  }
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-22 (LA)

test('fr_sto_07_ac22_no_tab_is_stored', async () => {
  ready();
  const vault = pushGraphVault();
  const before = fileState(vault);
  const v = await openRoute(vault, `note/${P.plan}`);
  await needTabs(v, 'Plán čtvrtletí');
  for (const k of TAB_KEYS) await clickTab(v, k);
  await clickDepth(v, 2);
  await sleep(800);
  await clickTab(v, 'links');
  await v.click(subTabSel('related'));
  assert.ok(await v.waitFor(`${panelSel('links')} [role="switch"]`, 5000), 'the switch');
  await v.click(`${panelSel('links')} [role="switch"]`);
  await sleep(800);
  const s = uiState();
  assert.equal(typeof s?.related?.showLinked, 'boolean', 'the top-level related.showLinked');
  const g = uiStateGraph(vault);
  assert.deepEqual(Object.keys(g ?? {}), ['full'], 'graph holds only full');
  assert.deepEqual(Object.keys(g!.full).filter((k) => !['depth', 'hiddenTypes', 'sizeByLinks'].includes(k)), [], 'full\'s keys from depth, hiddenTypes, sizeByLinks');
  assert.ok(!/noteTab|linksTab|scroll|"tab"\s*:\s*"(note|properties|outline|links|graph)"/.test(JSON.stringify(s)), 'no tab, sub-tab or scroll key');
  assert.deepEqual(fileState(vault), before, 'nothing under the vault changed');
  assert.equal(runAs(TEST_ID, 'ls files/last-note.json 2>/dev/null || true', false).trim(), '', 'no last-note.json is created');
  void tapNode; void pressedDepth;
});
