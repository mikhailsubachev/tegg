// Slice AND-5a, LA (the test APK on the arm64 emulator `tegg-and-35`; adb + CDP; contract
// docs/contracts/android-graph.md §14, §15.3): docs/acceptance/android-graph.md "Real-app tests": FR-UX-04 AC-13
// (system bars); FR-GRP-01 AC-57, AC-58 (cold start), AC-59 (deleted note), AC-61 (cold start), AC-63 (pinch and swipe
// once); FR-GRP-02 AC-42 (cold start), AC-43 (file check); FR-GRP-06 AC-15; FR-GRP-07 AC-7 (cold start); FR-NAV-03
// AC-20; FR-UX-08 AC-39 (`uiautomator dump`); AR-03 AC-17 (device part); FR-STO-07 AC-20.
// Each test pushes a fresh copy of the graph fixture (+ `new-empty/.tegg/`, the hub or a presets file where named) to
// shared storage (D-62) and starts the test APK with `test-env.json`. Every test starts with `ready()`
// (requireDevice): without an emulator it fails, never skips.
// Red-test readings (reported as RT points): controls are reached by their `data-command` (§11.2) through CDP clicks
// unless the criterion is about touch (then `input tap` / `input swipe` / the CDP pinch of D-3031); a cold start is
// `am force-stop` then `am start -W` with the same `test-env.json` (private files kept); the second vault is opened by
// a cold start with `TEGG_VAULT` set to it.
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, eventually, fileState, forceStop, install, pidOf, quote, requireDevice, sh, SHARED, sleep, start, TEST_APK, TEST_ID, uiDump, webview, writeTestEnv,
  type WebView,
} from './helpers/device.ts';
import { cssRect, edgeBack, FRAME, ipcLog, ipcLogPath, ipcWrites, launchPhone, systemFrames, tapEl, title, titleIs, toDevice, webViewRect } from './helpers/phone.ts';
import {
  centreOf, clickDepth, graphCamera, graphFirstCamera, HUB, lastNoteFile, markRects, nodeKeys, P, pinch, pressedDepth, pushGraphVault, pushSecond, subtitle,
  swipeOn, tapNode, uiState, uiStateGraph,
} from './helpers/graph.ts';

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

const GRAPH_BTN = `${FRAME} [data-command="phone.graph"]`;
const SHEET = 'aside[aria-label="Preview"][data-graph-sheet]';
const FILTERS = '[role="dialog"][aria-label="Depth and filters"]';
const EMPTY = 'Open a note to see its graph.';
const subtitleIs = (v: WebView, want: string, ms = 5000) => eventually(() => subtitle(v), (s) => s.normalize('NFC') === want.normalize('NFC'), ms, 150);
const mainText = (v: WebView) => v.eval<string>(`((document.querySelector('main,[role=main]')?.innerText ?? '').replace(/\\s+/g, ' ').trim())`);
const sheetTitle = (v: WebView) => v.eval<string | null>(`(document.querySelector(${JSON.stringify(SHEET)} + ' h2')?.textContent?.trim() ?? null)`);
const count = (cmd: string, from = 0) => ipcLog().slice(from).filter((x) => x.cmd === cmd).length;
/** A cold start with the same private files: `am force-stop`, then `am start -W`. */
async function coldStart(vault: string, route?: string): Promise<WebView> {
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath(), ...(route ? { TEGG_ROUTE: route } : {}) });
  start(TEST_ID, { cold: true, wait: true });
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens on the phone layout');
  return v;
}
async function openGraph(v: WebView, n: number) {
  await v.click(GRAPH_BTN);
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === n, 8000)).length, n, `the graph draws ${n} nodes`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-13

test('fr_ux_04_ac13_graph_page_frame', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
  await openGraph(v, 10);
  const f = systemFrames();
  const wv = webViewRect();
  const d = await v.eval<number>('devicePixelRatio');
  const bar = await cssRect(v, 'header[role="banner"]');
  const nav = await cssRect(v, FRAME);
  assert.ok(bar && nav, 'the app bar and the bottom bar are drawn');
  if (f.status) assert.ok(wv.top + bar!.top * d >= f.status.bottom - 1, `the app bar sits below the status bar (${wv.top + bar!.top * d} vs ${f.status.bottom})`);
  if (f.nav) assert.ok(wv.top + nav!.bottom * d <= f.nav.top + 1, `the bottom bar sits above the navigation bar (${wv.top + nav!.bottom * d} vs ${f.nav.top})`);
  assert.equal(await title(v), 'Graph', 'the app bar\'s h1 is Graph');
  assert.equal(await subtitle(v), 'Plán čtvrtletí · 10 objects', 'the subtitle');
  const zoom = await cssRect(v, '[data-command="phone.graph.zoomIn"]');
  const canvas = await cssRect(v, '[data-graph-canvas]');
  assert.ok(zoom && canvas && zoom.left >= canvas.left + canvas.width / 2 && zoom.top >= canvas.top + canvas.height / 2, 'the zoom buttons sit in the canvas\'s bottom-right quarter');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-57

test('fr_grp_01_ac57_graph_opens_the_shown_objects_graph', async () => {
  ready();
  const vault = pushGraphVault();
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
  assert.equal(await titleIs(v, 'Plán čtvrtletí'), 'Plán čtvrtletí', 'Plán\'s note');
  await sleep(500);
  const from = ipcLog().length;
  await tapEl(v, GRAPH_BTN);
  assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 10 objects'), 'Plán čtvrtletí · 10 objects', 'Graph opens Plán\'s graph');
  assert.equal(count('graph_neighbourhood', from), 1, 'one graph_neighbourhood');
  assert.equal(count('nav_opened', from), 0, 'no nav_opened');
  sh('input keyevent KEYCODE_BACK');
  assert.equal(await titleIs(v, 'Plán čtvrtletí'), 'Plán čtvrtletí', 'Back returns to the note');
  assert.deepEqual(ipcWrites(), [], 'zero writes');
  assert.deepEqual(fileState(vault), before, 'the vault is untouched');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-58 (cold start)

test('fr_grp_01_ac58_graph_elsewhere_opens_the_last_note', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.rozpocet}` }, views);
  assert.equal(await titleIs(v, 'Rozpočet 2027'), 'Rozpočet 2027', 'Rozpočet\'s note');
  assert.deepEqual(await eventually(() => lastNoteFile(), (x) => x?.path === P.rozpocet, 3000), { path: P.rozpocet, id: '01JBGR0000000000000000R002' }, 'last-note.json holds Rozpočet with its id');
  const c = await coldStart(vault, 'inbox');
  await sleep(800);
  await c.click(GRAPH_BTN);
  assert.ok((await eventually(() => subtitle(c), (s) => s.startsWith('Rozpočet 2027'), 8000)).startsWith('Rozpočet 2027'), 'after a cold start on inbox, Graph opens Rozpočet\'s graph');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-59 (deleted note)

test('fr_grp_01_ac59_no_note_shows_the_empty_page', async () => {
  ready();
  for (const how of ['trash', 'delete'] as const) {
    const vault = pushGraphVault();
    const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.rozpocet}` }, views);
    assert.equal(await titleIs(v, 'Rozpočet 2027'), 'Rozpočet 2027', `${how}: Rozpočet's note`);
    await eventually(() => lastNoteFile(), (x) => x?.path === P.rozpocet, 3000);
    await v.click(`${FRAME} [data-command="goto.search"]`);
    await sleep(500);
    if (how === 'trash') sh(`mkdir -p ${quote(`${vault}/.trash/Projekty`)} && mv ${quote(`${vault}/${P.rozpocet}`)} ${quote(`${vault}/.trash/${P.rozpocet}`)}`);
    else sh(`rm ${quote(`${vault}/${P.rozpocet}`)}`);
    await sleep(2000);
    const before = fileState(vault);
    const from = ipcLog().length;
    await tapEl(v, GRAPH_BTN);
    assert.ok((await eventually(() => mainText(v), (t) => t.includes(EMPTY), 5000)).includes(EMPTY), `${how}: the empty page`);
    assert.equal(count('graph_neighbourhood', from), 0, `${how}: no graph_neighbourhood`);
    assert.deepEqual(fileState(vault), before, `${how}: no note, Daily Note or folder is created`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-61 (cold start)

test('fr_grp_01_ac61_depth_remembered_per_vault_on_the_phone', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
  await openGraph(v, 10);
  await clickDepth(v, 2);
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 19, 5000)).length, 19, 'depth 2 draws 19 nodes');
  assert.equal((await eventually(() => uiStateGraph(vault)?.full?.depth, (d) => d === 2, 3000)), 2, 'ui-state.json: graph.full.depth 2');
  const c = await coldStart(vault, `note/${P.rozpocet}`);
  assert.equal(await titleIs(c, 'Rozpočet 2027'), 'Rozpočet 2027', 'Rozpočet\'s note after a cold start');
  await c.click(GRAPH_BTN);
  assert.deepEqual(await eventually(() => pressedDepth(c), (p) => p.length === 3, 5000), ['false', 'true', 'false'], 'the next graph starts at depth 2');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-63 (pinch and swipe)

test('fr_grp_01_ac63_pan_and_zoom_by_touch', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await clickDepth(v, 2);
  await eventually(() => nodeKeys(v), (k) => k.length === 19, 5000);
  await sleep(500);
  const canvas = await cssRect(v, '[data-graph-canvas]');
  assert.ok(canvas, 'the canvas');
  const before = await markRects(v);
  const c0 = await graphCamera(v);
  const start = { x: canvas!.left + 30, y: canvas!.top + 40 };
  await swipeOn(v, start, 120, 80, 500);
  await sleep(400);
  const after = await markRects(v);
  const moved = after.map((a, i) => ({ dx: a.left - before[i].left, dy: a.top - before[i].top }));
  assert.ok(moved.every((m) => Math.abs(m.dx - 120) <= 10 && Math.abs(m.dy - 80) <= 10), `an input swipe of (120, 80) moves every mark by it ± 10: ${JSON.stringify(moved.slice(0, 3))}`);
  const c1 = await graphCamera(v);
  assert.ok(c0 && c1 && c1.zoom === c0.zoom, 'the swipe keeps the zoom');
  const mid = { x: canvas!.left + canvas!.width / 2, y: canvas!.top + canvas!.height / 2 };
  await pinch(v, mid, 100, 200);
  await sleep(400);
  const c2 = await graphCamera(v);
  assert.ok(c2 && Math.abs(c2.zoom - Math.min(4, c1!.zoom * 2)) / c2.zoom <= 0.02, `the pinch doubles the scale (${c1?.zoom} → ${c2?.zoom})`);
  assert.equal(await v.eval<number>('visualViewport.scale'), 1, 'the page never zooms');
  assert.equal(uiStateGraph(vault)?.full?.zoom, undefined, 'no zoom stored');
  void toDevice;
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-42 (cold start)

test('fr_grp_02_ac42_depth_and_filters_sheet', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await tapEl(v, '[data-command="phone.graph.filters"]');
  assert.ok(await v.waitFor(FILTERS, 3000), 'the Depth and filters sheet opens');
  await v.click(`${FILTERS} [data-command="phone.graph.type:tag"]`);
  assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 8 objects · 2 hidden'), 'Plán čtvrtletí · 8 objects · 2 hidden', 'Tags hidden');
  assert.deepEqual(await eventually(() => uiStateGraph(vault)?.full?.hiddenTypes, (h) => Array.isArray(h), 3000), ['tag'], 'ui-state.json: hiddenTypes ["tag"]');
  const c = await coldStart(vault, `graph/${P.plan}`);
  assert.equal(await subtitleIs(c, 'Plán čtvrtletí · 8 objects · 2 hidden', 8000), 'Plán čtvrtletí · 8 objects · 2 hidden', 'after a cold start Tags stay hidden');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-43 (file check)

test('fr_grp_02_ac43_presets_choose_only_on_the_phone', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const yml = fileState(`${vault}/.tegg/graph.yml`);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await v.click('[data-command="phone.graph.filters"]');
  assert.ok(await v.waitFor(FILTERS, 3000), 'the sheet');
  await v.click(`${FILTERS} [data-command="graph.preset.apply"]`);
  assert.ok(await v.waitFor('[role="menu"][aria-label="Presets"]', 3000), 'the preset menu');
  const items = await v.eval<string[]>(`[...document.querySelectorAll('[role="menu"][aria-label="Presets"] [role="menuitemradio"]')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())`);
  assert.equal(items.length, 4, `four menuitemradios: ${items}`);
  await v.click('[role="menu"][aria-label="Presets"] [data-command="phone.graph.preset:2"]');
  assert.equal((await eventually(() => nodeKeys(v), (k) => k.length === 8, 5000)).length, 8, 'Bez štítků hides tags');
  assert.deepEqual(fileState(`${vault}/.tegg/graph.yml`), yml, 'graph.yml keeps its bytes, size, inode and mtime');
  assert.equal(count('graph_presets_apply'), 0, 'no graph_presets_apply');
  assert.deepEqual(ipcWrites(), [], 'zero writes');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-15

test('fr_grp_06_ac15_open_and_center_graph_here', async () => {
  ready();
  const vault = pushGraphVault();
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
  await titleIs(v, 'Plán čtvrtletí');
  await openGraph(v, 10);
  await tapNode(v, P.rozpocet);
  assert.equal(await eventually(() => sheetTitle(v), (t) => t === 'Rozpočet 2027', 3000), 'Rozpočet 2027', 'the sheet shows Rozpočet');
  await tapEl(v, `${SHEET} [data-command="phone.graph.open"]`);
  assert.equal(await titleIs(v, 'Rozpočet 2027'), 'Rozpočet 2027', 'Open opens Rozpočet');
  sh('input keyevent KEYCODE_BACK');
  assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 10 objects'), 'Plán čtvrtletí · 10 objects', 'Back shows Plán\'s graph');
  assert.deepEqual(await graphCamera(v).then((c) => c && [c.zoom, c.panX, c.panY]), await graphFirstCamera(v).then((c) => c && [c.zoom, c.panX, c.panY]), 'at its first paint');
  await tapNode(v, P.rozpocet);
  await eventually(() => sheetTitle(v), (t) => t === 'Rozpočet 2027', 3000);
  await tapEl(v, `${SHEET} [data-command="graph.recenter"]`);
  assert.equal(await subtitleIs(v, 'Rozpočet 2027 · 7 objects'), 'Rozpočet 2027 · 7 objects', 'Center graph here');
  sh('input keyevent KEYCODE_BACK');
  assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 10 objects'), 'Plán čtvrtletí · 10 objects', 'Back to Plán\'s graph');
  sh('input keyevent KEYCODE_BACK');
  assert.equal(await titleIs(v, 'Plán čtvrtletí'), 'Plán čtvrtletí', 'a second Back to Plán\'s note');
  assert.deepEqual(fileState(vault), before, 'the vault is untouched');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-7 (cold start)

test('fr_grp_07_ac7_size_by_links_on_the_phone', async () => {
  ready();
  const vault = pushGraphVault({ hub: true });
  const { v } = await launchPhone(vault, { TEGG_ROUTE: 'graph/Pages/Hub/Paprsek 01.md' }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 5, 10_000);
  const steps = () => v.eval<string[]>(`[...document.querySelectorAll('[data-graph-node]:not([data-centre="true"])')].map((g) => g.getAttribute('data-size-step') ?? '')`);
  assert.ok((await steps()).some((s) => s !== 'default'), 'size by links on by default');
  await v.click('[data-command="phone.graph.sizeByLinks"]');
  assert.equal(await eventually(() => uiStateGraph(vault)?.full?.sizeByLinks, (x) => x === false, 3000), false, 'ui-state.json: sizeByLinks false');
  const c = await coldStart(vault, 'graph/Pages/Hub/Paprsek 01.md');
  await eventually(() => nodeKeys(c), (k) => k.length === 5, 10_000);
  const s2 = await c.eval<string[]>(`[...document.querySelectorAll('[data-graph-node]:not([data-centre="true"])')].map((g) => g.getAttribute('data-size-step') ?? '')`);
  assert.ok(s2.length === 4 && s2.every((s) => s === 'default'), `after a cold start every non-centre node is default: ${s2}`);
  void HUB;
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-20

test('fr_nav_03_ac20_back_through_the_graph', async () => {
  ready();
  for (const backBy of ['key', 'edge'] as const) {
    const vault = pushGraphVault();
    const before = fileState(vault);
    const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${P.plan}` }, views);
    await titleIs(v, 'Plán čtvrtletí');
    const back = () => (backBy === 'key' ? sh('input keyevent KEYCODE_BACK') : edgeBack());
    await openGraph(v, 10);
    await tapNode(v, P.rozpocet);
    await eventually(() => sheetTitle(v), (t) => t === 'Rozpočet 2027', 3000);
    await tapEl(v, `${SHEET} [data-command="graph.recenter"]`);
    await subtitleIs(v, 'Rozpočet 2027 · 7 objects');
    // a horizontal drag over the canvas pans and never navigates
    const canvas = await cssRect(v, '[data-graph-canvas]');
    await swipeOn(v, { x: canvas!.left + 20, y: canvas!.top + canvas!.height / 2 }, 200, 0, 300);
    await sleep(400);
    assert.equal(await subtitle(v), 'Rozpočet 2027 · 7 objects', `${backBy}: a horizontal drag doesn't navigate`);
    await tapEl(v, '[data-command="phone.graph.filters"]');
    assert.ok(await v.waitFor(FILTERS, 3000), `${backBy}: Filters`);
    back();
    assert.equal(await eventually(() => v.eval<boolean>(`!!document.querySelector(${JSON.stringify(FILTERS)})`), (x) => !x, 2000), false, `${backBy}: (1) closes Depth and filters`);
    await tapNode(v, P.jana);
    assert.equal(await eventually(() => sheetTitle(v), (t) => t === 'Jana Nováková', 3000), 'Jana Nováková', `${backBy}: Jana's sheet`);
    back();
    assert.equal(await eventually(() => sheetTitle(v), (t) => t === null, 2000), null, `${backBy}: one Back closes her sheet`);
    assert.equal(await subtitle(v), 'Rozpočet 2027 · 7 objects', `${backBy}: without leaving the route`);
    back();
    assert.equal(await subtitleIs(v, 'Plán čtvrtletí · 10 objects'), 'Plán čtvrtletí · 10 objects', `${backBy}: (2) Plán's graph`);
    assert.equal(await v.eval<number>(`document.querySelectorAll('[data-graph-node][data-selected="true"]').length`), 0, `${backBy}: nothing selected`);
    back();
    assert.equal(await titleIs(v, 'Plán čtvrtletí'), 'Plán čtvrtletí', `${backBy}: (3) Plán's note`);
    assert.deepEqual(fileState(vault), before, `${backBy}: the vault is untouched`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-39

test('fr_ux_08_ac39_talkback_names_every_node', async () => {
  ready();
  const vault = pushGraphVault();
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await sleep(800);
  const xml = uiDump();
  const nodes = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]);
  const attr = (n: string, a: string) => (new RegExp(`${a}="([^"]*)"`).exec(n)?.[1] ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  const names = nodes.map((n) => ({ text: attr(n, 'text') || attr(n, 'content-desc'), clickable: attr(n, 'clickable'), focusable: attr(n, 'focusable') }));
  const graphNodes = names.filter((n) => /, \d+ connections?, (centre of the graph|\d+ steps? from the centre)$/.test(n.text));
  assert.equal(graphNodes.length, 10, `the dump lists the 10 node names: ${graphNodes.map((n) => n.text).join(' | ')}`);
  assert.equal(graphNodes[0].text, 'Plán čtvrtletí, Page, 9 connections, centre of the graph', 'Plán first');
  assert.equal(graphNodes[1].text, 'Rozpočet 2027, Projekt, 6 connections, 1 step from the centre', 'Rozpočet second');
  assert.equal(graphNodes[9].text, 'Zaplatit fakturu, Task, 1 connection, 1 step from the centre', 'Úkol tenth');
  assert.ok(graphNodes.every((n) => n.clickable === 'true' && n.focusable === 'true'), 'each clickable="true" and focusable="true"');
  for (const want of ['Menu', 'Search', 'New', 'Graph', 'Today', 'Depth', 'Filters', 'Zoom in', 'Zoom out', 'Fit to screen']) {
    assert.ok(names.some((n) => n.text === want), `the dump lists ${want}`);
  }
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-17 (device part)

test('ar_03_ac17_graph_commands_on_android', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const yml = fileState(`${vault}/.tegg/graph.yml`);
  const { v, pid } = await launchPhone(vault, { TEGG_ROUTE: 'inbox' }, views);
  await sleep(1500);
  const res = await v.invoke<{ nodes?: unknown[] }>('graph_neighbourhood', { req: { centre: P.plan, depth: 1, hiddenTypes: [], cap: 60, showAll: false } }).catch((e) => ({ error: String(e) }));
  assert.equal((res as { nodes?: unknown[] }).nodes?.length, 10, `graph_neighbourhood answers Plán's 10 nodes: ${JSON.stringify(res).slice(0, 200)}`);
  const pr = await v.invoke<{ presets?: unknown[] }>('graph_presets_get').catch((e) => ({ error: String(e) }));
  assert.ok(pr && !('error' in (pr as object)), `graph_presets_get answers: ${JSON.stringify(pr).slice(0, 200)}`);
  for (const [cmd, args] of [['graph_presets_apply', { op: { kind: 'save', name: 'X', state: { hiddenTypes: [] } } }], ['graph_among', { req: { paths: [P.plan] } }]] as const) {
    let failed = false;
    try { await v.invoke(cmd, args as Record<string, unknown>); } catch { failed = true; }
    assert.ok(failed, `${cmd} returns an error on Android`);
  }
  assert.deepEqual(fileState(`${vault}/.tegg/graph.yml`), yml, '.tegg/graph.yml untouched');
  assert.equal(pidOf(TEST_ID), pid, 'same pid');
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-20

test('fr_sto_07_ac20_graph_state_in_private_storage', async () => {
  ready();
  const vault = pushGraphVault({ presets: 'valid' });
  const second = pushSecond();
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `graph/${P.plan}` }, views);
  await eventually(() => nodeKeys(v), (k) => k.length === 10, 8000);
  await clickDepth(v, 2);
  await eventually(() => nodeKeys(v), (k) => k.length === 19, 5000);
  await v.click('[data-command="phone.graph.filters"]');
  await v.waitFor(FILTERS, 3000);
  await v.click(`${FILTERS} [data-command="graph.preset.apply"]`);
  await v.click('[role="menu"][aria-label="Presets"] [data-command="phone.graph.preset:2"]');
  await sleep(400);
  await v.click(`${FILTERS} [data-command="phone.graph.sizeByLinks"]`);
  await sleep(600);
  const full = uiStateGraph(vault)?.full;
  assert.deepEqual(full && Object.keys(full).sort(), ['depth', 'hiddenTypes', 'preset', 'sizeByLinks'], `exactly the four keys: ${JSON.stringify(full)}`);
  assert.deepEqual(full && [full.depth, full.hiddenTypes, full.sizeByLinks, full.preset], [2, ['tag', 'kniha'], false, 'Bez štítků'], 'the chosen values');
  assert.equal(uiStateGraph(vault)?.panel, undefined, 'graph.panel never written');
  const c = await coldStart(second, 'graph/Pages/Úvodní stránka.md');
  await eventually(() => nodeKeys(c), (k) => k.length > 0, 8000);
  await clickDepth(c, 3);
  await sleep(600);
  assert.equal(uiStateGraph(second)?.full?.depth, 3, 'the shell vault has its own entry');
  assert.equal(uiStateGraph(vault)?.full?.depth, 2, 'Graf keeps its own');
  assert.deepEqual(fileState(vault), before, 'no file under the vault holds any of it');
  assert.ok(Object.keys(uiState()).length > 0, 'ui-state.json is in the app\'s private storage');
  void centreOf;
});
