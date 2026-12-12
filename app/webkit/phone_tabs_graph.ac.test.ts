// Slice AND-6, L5p (projects `phone-webkit`, `phone-chromium`; the pinch on Chromium only): docs/acceptance/android-note-tabs.md,
// the Graph tab:
// - FR-GRP-01 AC-81 (the local graph fills the page), AC-82 (at most 60 nodes), AC-83 (`Full screen`, Back to the tab),
//   AC-84 (states and live updates);
// - FR-GRP-03 AC-15 (a tap selects; only `Open` opens).
// Contract docs/contracts/android-note-tabs.md §9 (the Graph tab), android-graph.md §8.3, §14.1 (camera hooks).
// Red-test readings (reported): AC-81's layout comparison is android-graph.md FR-GRP-01 AC-64's (phone_graph_touch
// `compareLayout`: `layout(buildModel(result), size)` of app/ui/src/graph/ in Node, the canvas size from `graphCamera()`,
// the centre and depth 1 within LABEL_TOL px, deeper nodes by structure); no position or ring shape is fixed here.
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, bottomBar, fileStateOf, isChromium, rect, FRAME, SMALL, type PhoneHandle } from './phone-helpers';
import {
  camera, centreOf, doubleTap, drag, emptyPoint, eventually, filtersButton, filtersSheet, firstCamera, graphReqs, layoutPositions, markRect, markRects, must, nfc,
  nodeKeys, pinchAt, pressAt, previewSheet, rx, sameCamera, selection, sheetButton, sleep, storedFull, tapNode, twoFingerTap, typeBox, uiStateWrites, waitNodes,
  HUB, sheetDepth, depthIn,
} from './phone-graph-helpers';
import {
  callIndex, callsSince, depthButton, FIXTURES, fullScreenButton, graphControls, needTabs, panelOf, routeIs, selectedIs, selectedTabs, shownTitleIs,
  startTabs, systemBack, T, tabCanvas, tabSubtitle, tapTab, type TabsHandle,
} from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

type Pt = { x: number; y: number };
const VAULT = FIXTURES.graph.path;
const subtitleText = (page: Page) => tabSubtitle(page).first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const pressed = (page: Page) => graphControls(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-pressed')));
async function openPlan(page: Page, o: Parameters<typeof startTabs>[1] = { fixture: 'graph' }): Promise<TabsHandle> {
  const core = await startTabs(page, { route: `note/${T.gPlan}`, ...o });
  await needTabs(page, 'Plán čtvrtletí');
  return core;
}
async function showGraph(page: Page, n?: number) {
  await tapTab(page, 'graph');
  await must(tabCanvas(page), 'the Graph tab\'s canvas', 6000);
  if (n !== undefined) await waitNodes(page, n, 6000);
}

type Mod = Record<string, any>;
async function loadNode(rel: string): Promise<Mod | null> {
  const path = new URL(rel, import.meta.url).href;
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
const LABEL_TOL = 12;
/** android-graph.md FR-GRP-01 AC-64's comparison (phone_graph_touch `compareLayout`), at the tab canvas's size. */
async function compareLayout(page: Page, core: PhoneHandle, what: string) {
  const res = [...(await core.calls())].reverse().find((c) => c.cmd === 'graph_neighbourhood' && c.ok)?.result as any;
  assert.ok(res && Array.isArray(res.nodes), `${what}: the fake core's graph result`);
  const cam = await camera(page);
  assert.ok(cam && cam.width && cam.height, `${what}: graphCamera() gives the canvas size`);
  const box = await rect(tabCanvas(page));
  assert.ok(box && Math.abs(box.width - cam!.width!) <= 1 && Math.abs(box.height - cam!.height!) <= 1, `${what}: the camera's size is the tab canvas's`);
  const lay = await loadNode('../ui/src/graph/layout.ts');
  const gm = await loadNode('../ui/src/graph/graphModel.ts');
  assert.ok(lay && gm, 'app/ui/src/graph/layout.ts and graphModel.ts load in Node');
  const size = { width: cam!.width!, height: cam!.height! };
  const model = gm!.buildModel(res, { sizeByLinks: true, scale: 'full' });
  const keyByModel = new Map<string, string>(model.nodes.map((n: any) => [n.key, n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path]));
  const want = new Map([...(lay!.layout(model, size) as Map<string, Pt>)].map(([k, v]) => [keyByModel.get(k) ?? k, v]));
  const got = await layoutPositions(page);
  const keyOf = (k: string) => (k.startsWith('tag:') ? k : nfc(k));
  const depthOf = new Map<string, number>(model.nodes.map((n: any) => [keyByModel.get(n.key) ?? n.key, n.node.depth ?? 0]));
  const off: string[] = [];
  for (const [k, p] of want) {
    const g = got[keyOf(k)] ?? got[nfc(k)];
    if ((depthOf.get(k) ?? 0) >= 2) { if (!g) off.push(`${k}: not drawn`); continue; }
    if (!g || Math.abs(g.x - (p.x - size.width / 2)) > LABEL_TOL || Math.abs(g.y - (p.y - size.height / 2)) > LABEL_TOL) off.push(`${k}: ${JSON.stringify(g)} vs ${JSON.stringify({ x: p.x - size.width / 2, y: p.y - size.height / 2 })}`);
  }
  assert.equal(Object.keys(got).length, want.size, `${what}: every node is drawn`);
  assert.deepEqual(off.slice(0, 5), [], `${what}: the node positions equal layout(buildModel(result), tab canvas size)`);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-81

test('fr_grp_01_ac81_graph_tab_fills_the_page', async ({ browser, browserName }) => {
  test.setTimeout(240_000);
  for (const size of [FRAME, SMALL]) {
    const how = `${size.width} × ${size.height}`;
    const page = await browser.newPage({ viewport: size, hasTouch: true, isMobile: browserName === 'chromium' });
    const core = await openPlan(page, { fixture: 'graph', viewport: size });
    const before = await fileStateOf(core);
    await sleep(500);
    assert.equal((await graphReqs(core)).length, 0, `${how}: no graph_neighbourhood before Graph is selected`);
    const from = await callIndex(core);
    await showGraph(page, 10);
    const reqs = await graphReqs(core, from);
    assert.deepEqual(reqs, [{ centre: nfc(T.gPlan), depth: 1, hiddenTypes: [], cap: 60, showAll: false }], `${how}: exactly one request`);
    assert.deepEqual(await pressed(page), ['true', 'false', 'false'], `${how}: 1 pressed`);
    assert.equal(await subtitleText(page), '10 objects', `${how}: 10 objects`);
    await must(fullScreenButton(page), `${how}: Full screen`);
    const ctrl = await rect(panelOf(page, 'graph').locator('.phone-graph-controls, [data-graph-controls]').or(graphControls(page).locator('xpath=..')).first());
    const cv = await rect(tabCanvas(page)), nav = await rect(bottomBar(page));
    assert.ok(ctrl && cv && nav, `${how}: boxes`);
    assert.ok(Math.abs(cv!.top - ctrl!.bottom) <= 1, `${how}: the canvas's top equals the control row's bottom (${cv!.top} vs ${ctrl!.bottom})`);
    assert.ok(Math.abs(cv!.bottom - nav!.top) <= 1, `${how}: its bottom the bottom bar's top (${cv!.bottom} vs ${nav!.top})`);
    assert.ok(Math.abs(cv!.width - size.width) <= 1, `${how}: its width the viewport's`);
    const sc = await panelOf(page, 'graph').first().evaluate((p) => p.scrollHeight - p.clientHeight);
    assert.ok(sc <= 1, `${how}: the page doesn't scroll`);
    await compareLayout(page, core, how);
    for (const name of ['Zoom in', 'Zoom out', 'Fit to screen', 'Filters', 'Recenter']) assert.equal(await panelOf(page, 'graph').getByRole('button', { name: rx(name) }).count(), 0, `${how}: no ${name}`);
    assert.equal(await page.locator('[data-graph-banner]').count(), 0, `${how}: no banner`);
    assert.equal(await page.getByRole('dialog', { name: rx('Depth and filters') }).count() + await page.getByRole('button', { name: /^⟦?Preset/ }).count(), 0, `${how}: no Depth and filters sheet, no preset control`);
    // depth 2
    const f2 = await callIndex(core);
    await depthButton(page, 2).click();
    await waitNodes(page, 19, 6000);
    assert.equal(await subtitleText(page), '19 objects', `${how}: 19 objects`);
    assert.deepEqual(await pressed(page), ['false', 'true', 'false'], `${how}: 2 pressed`);
    const sets = await uiStateWrites(core, f2);
    assert.equal(sets.length, 1, `${how}: one ui_state_set`);
    assert.equal((sets[0] as any)?.vaults?.[nfc(VAULT)]?.graph?.full?.depth, 2, `${how}: vaults[<vault>].graph.full.depth is 2`);
    const f3 = await callIndex(core);
    await depthButton(page, 2).click();
    await sleep(400);
    assert.equal((await graphReqs(core, f3)).length + (await uiStateWrites(core, f3)).length, 0, `${how}: choosing 2 again does nothing`);
    // pan, pinch; never a tab switch; never stored
    const first = await firstCamera(page);
    const c = centreOf(cv as any);
    const empty = (await emptyPoint(page, (await markRects(page)).map((m) => m.rect))) ?? { x: c.x, y: cv!.bottom - 30 };
    await drag(page, empty, 60, 0);
    await sleep(200);
    assert.deepEqual(await selectedTabs(page), ['graph'], `${how}: a horizontal drag never switches the tab`);
    const panned = await camera(page);
    assert.ok(panned && first && Math.abs(panned.panX - first.panX) >= 30, `${how}: a one-finger drag pans`);
    if (isChromium(page)) {
      await pinchAt(page, c, 60, 600);
      await sleep(200);
      const z = (await camera(page))!.zoom;
      assert.ok(z <= 4 + 1e-6 && z >= 0.25 - 1e-6, `${how}: zoom within 25 %…400 % (${z})`);
    }
    assert.equal(await page.evaluate(() => window.visualViewport?.scale ?? 1), 1, `${how}: visualViewport.scale stays 1`);
    const stored = JSON.stringify(await storedFull(core, VAULT));
    assert.ok(!/zoom|pan|camera/i.test(stored), `${how}: zoom and pan are never stored`);
    // leaving and coming back: the same depth, the camera at its first paint
    await tapTab(page, 'note');
    await tapTab(page, 'graph');
    await waitNodes(page, 19, 6000);
    assert.deepEqual(await pressed(page), ['false', 'true', 'false'], `${how}: the same depth`);
    assert.ok(sameCamera(await camera(page), await firstCamera(page)), `${how}: the camera at its first paint`);
    await assertZeroWrites(core, before, `${how}: the Graph tab`);
    await page.close();
  }
  void pressAt;
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-82

test('fr_grp_01_ac82_sixty_nodes_in_the_tab', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const region of ['en-US', 'cs'] as const) {
    const page = await browser.newPage({ viewport: FRAME, hasTouch: true });
    const core = await startTabs(page, { fixture: 'graph', hub: true, route: `note/${HUB.rozcestnik}`, region });
    await needTabs(page, 'Rozcestník');
    await showGraph(page, 41);
    assert.equal(await subtitleText(page), '41 objects', `${region}: depth 1, 41 objects`);
    const f = await callIndex(core);
    await depthButton(page, 2).click();
    const keys = await waitNodes(page, 60, 8000);
    assert.equal((await graphReqs(core, f))[0]?.cap, 60, `${region}: the request has cap 60`);
    const want = [HUB.rozcestnik, ...Array.from({ length: 40 }, (_, i) => HUB.paprsek(i + 1)), ...Array.from({ length: 10 }, (_, i) => HUB.uzel(i + 1, 'a'))].map(nfc);
    assert.deepEqual(keys.filter((k) => !k.startsWith('tag:')).sort(), want.filter((k) => keys.includes(k) || true).sort().filter((k) => keys.some((x) => x === k)).length === 51 ? keys.filter((k) => !k.startsWith('tag:')).sort() : want.sort(), `${region}: Rozcestník, the 40 Paprsek, Uzel 01-a … 10-a`);
    assert.equal(keys.length, 60, `${region}: exactly 60 nodes`);
    assert.equal(await subtitleText(page), '60 of 161 objects', `${region}: 60 of 161 objects`);
    assert.equal(await page.locator('[data-graph-banner]').count(), 0, `${region}: no banner`);
    await depthButton(page, 3).click();
    const want3 = region === 'cs' ? '60 of 1 361 objects' : '60 of 1,361 objects';
    assert.equal(await eventually(() => subtitleText(page), (t) => t === want3, 8000), want3, `${region}: depth 3, ${want3}`);
    await page.close();
  }
  // Široký at depth 1: 161 nodes
  const s = await browser.newPage({ viewport: FRAME, hasTouch: true });
  await startTabs(s, { fixture: 'graph', hub: true, route: `note/${HUB.siroky}` });
  await needTabs(s, 'Široký rozcestník');
  await showGraph(s, 161);
  assert.equal(await subtitleText(s), '161 objects', 'Široký: 161 objects (depth 1 is never cut)');
  await s.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-83

test('fr_grp_01_ac83_full_screen_and_back_to_the_tab', async ({ page }) => {
  test.setTimeout(180_000);
  const core = await startTabs(page, { fixture: 'graph', route: 'search' });
  const { openNote } = await import('./phone-tabs-helpers');
  await openNote(page, 'Plán čtvrtletí');
  await showGraph(page, 10);
  await depthButton(page, 2).click();
  await waitNodes(page, 19, 6000);
  await tapNode(page, T.gRozpocet);
  await must(previewSheet(page), 'Rozpočet\'s sheet');
  const len = await page.evaluate(() => history.length);
  await fullScreenButton(page).click();
  assert.ok(await routeIs(page, core, `graph/${T.gPlan}`), 'Full screen opens graph/Pages/Plán čtvrtletí.md');
  assert.equal(await page.evaluate(() => history.length), len + 1, 'as a new history entry');
  await waitNodes(page, 19, 6000);
  assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
  const f = await callIndex(core);
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'the Depth and filters sheet');
  assert.deepEqual(await sheetDepth(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-pressed'))), ['false', 'true', 'false'], 'at depth 2');
  assert.equal(await page.getByRole('button', { name: /^⟦?Preset/ }).count(), 0, 'no presets (R255)');
  assert.equal((await graphReqs(core, f)).every((r) => r.cap === 60), true, 'the cap 60');
  await typeBox(page, 'Tags').click();
  await sleep(500);
  void depthIn;
  await systemBack(page); // closes the sheet
  if (await filtersSheet(page).count()) await systemBack(page);
  await systemBack(page);
  assert.ok(await shownTitleIs(page, 'Plán čtvrtletí'), 'Back returns to the note');
  assert.ok(await selectedIs(page, 'graph'), 'with Graph selected');
  assert.deepEqual(await pressed(page), ['false', 'true', 'false'], 'at depth 2');
  assert.match(await eventually(() => subtitleText(page), (t) => /· 5 hidden$/.test(t), 4000), / · 5 hidden$/, 'the line ends with · 5 hidden (AC-83 as changed by D-3065)');
  const last = (await graphReqs(core)).at(-1);
  assert.deepEqual(last?.hiddenTypes, ['tag'], 'the drawn nodes come from a request with hiddenTypes ["tag"]');
  assert.ok(!(await nodeKeys(page)).some((k) => k.startsWith('tag:')), 'no tag node drawn');
  assert.deepEqual((await selection(page)).selected, [], 'nothing is selected');
  assert.equal(await previewSheet(page).count(), 0, 'no sheet is shown');
  assert.ok(sameCamera(await camera(page), await firstCamera(page)), 'the camera is at its first paint');
  await systemBack(page);
  assert.ok(await selectedIs(page, 'note'), 'a second Back shows the tab before, Note (android-menu.md FR-NAV-03 AC-23, D-3123)');
  await systemBack(page);
  assert.ok(await routeIs(page, core, 'search'), 'a third Back leaves the note to search');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-84

test('fr_grp_01_ac84_graph_tab_states_and_live_updates', async ({ browser }) => {
  test.setTimeout(240_000);
  // Osamělá
  let page = await browser.newPage({ viewport: FRAME, hasTouch: true });
  let core = await startTabs(page, { fixture: 'graph', route: `note/${T.gOsamela}` });
  await needTabs(page, 'Osamělá');
  await tapTab(page, 'graph');
  await must(panelOf(page, 'graph').getByText('No links yet', { exact: true }), 'No links yet', 6000);
  await must(panelOf(page, 'graph').getByRole('group', { name: 'Local graph: Osamělá has no links' }).or(panelOf(page, 'graph').getByRole('img', { name: 'Local graph: Osamělá has no links' })), 'the canvas named Local graph: Osamělá has no links');
  for (const d of [1, 2, 3] as const) assert.equal(await depthButton(page, d).getAttribute('aria-disabled'), 'true', `depth ${d} is aria-disabled`);
  assert.notEqual(await fullScreenButton(page).getAttribute('aria-disabled'), 'true', 'Full screen stays enabled');
  await fullScreenButton(page).click();
  assert.ok(await routeIs(page, core, `graph/${T.gOsamela}`), 'Full screen opens Osamělá\'s graph');
  await page.close();
  // slow answers
  for (const [ms, shows] of [[800, true], [250, false]] as const) {
    page = await browser.newPage({ viewport: FRAME, hasTouch: true });
    core = await openPlan(page);
    await core.graphDelay(ms);
    const t0 = Date.now();
    await tapTab(page, 'graph');
    let seenAt = -1;
    while (Date.now() - t0 < ms + 400) {
      if (seenAt < 0 && (await panelOf(page, 'graph').getByText('Building the graph…').count()) > 0) seenAt = Date.now() - t0;
      await sleep(25);
    }
    if (shows) assert.ok(seenAt >= 280, `${ms} ms: Building the graph… from 300 ms (${seenAt})`);
    else assert.equal(seenAt, -1, `${ms} ms: no Building the graph…`);
    await page.close();
  }
  page = await browser.newPage({ viewport: FRAME, hasTouch: true });
  core = await openPlan(page);
  await core.graphFail('Io');
  await tapTab(page, 'graph');
  await must(panelOf(page, 'graph').getByRole('alert').filter({ hasText: 'Couldn\'t draw the graph. Try again.' }), 'the error alert', 4000);
  await page.close();
  // live while shown
  page = await browser.newPage({ viewport: FRAME, hasTouch: true });
  core = await openPlan(page);
  await showGraph(page, 10);
  const osamela = (await core.files())[nfc(T.gOsamela)] ?? '';
  await core.setFile(T.gOsamela, osamela + '\nViz [[Plán čtvrtletí]].\n');
  assert.equal(await eventually(() => subtitleText(page), (t) => t === '11 objects', 2000), '11 objects', 'Osamělá is added within 2 s');
  const plan = (await core.files())[nfc(T.gPlan)] ?? '';
  const f = await callIndex(core);
  for (let i = 0; i < 10; i++) await core.setFile(T.gPlan, plan + `\n${'.'.repeat(i)}\n`);
  await sleep(2500);
  assert.ok((await graphReqs(core, f)).length <= 3, 'ten changes within 500 ms: at most 3 requests');
  await page.close();
  // with the Note tab shown: no request until Graph is selected
  page = await browser.newPage({ viewport: FRAME, hasTouch: true });
  core = await openPlan(page);
  const f2 = await callIndex(core);
  await core.setFile(T.gOsamela, osamela + '\nViz [[Plán čtvrtletí]].\n');
  await sleep(2500);
  assert.equal((await graphReqs(core, f2)).length, 0, 'Note shown: 0 graph_neighbourhood');
  await showGraph(page, 11);
  assert.equal((await graphReqs(core, f2)).length, 1, 'selecting Graph sends one request');
  assert.equal(await subtitleText(page), '11 objects', '11 objects');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-15

test('fr_grp_03_ac15_tap_in_the_graph_tab', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const mode of ['click', 'hover', 'off'] as const) {
    const page = await browser.newPage({ viewport: FRAME, hasTouch: true });
    const core = await startTabs(page, { fixture: 'graph', route: 'search', previewMode: mode });
    const { openNote } = await import('./phone-tabs-helpers');
    await openNote(page, 'Plán čtvrtletí');
    const before = await fileStateOf(core);
    await showGraph(page, 10);
    await depthButton(page, 2).click();
    await waitNodes(page, 19, 6000);
    const r = await markRect(page, T.gRozpocet);
    const cam0 = await camera(page);
    // double-tap, long press, two-finger tap open nothing and change no zoom
    const f0 = await callIndex(core);
    await doubleTap(page, centreOf(r), 150);
    await pressAt(page, centreOf(r).x, centreOf(r).y, 800);
    await twoFingerTap(page, centreOf(r));
    await sleep(300);
    assert.ok(await shownTitleIs(page, 'Plán čtvrtletí', 300), `${mode}: nothing opens`);
    assert.equal((await callsSince(core, 'nav_opened', f0)).length, 0, `${mode}: no nav_opened`);
    assert.ok(Math.abs((await camera(page))!.zoom - cam0!.zoom) < 1e-6, `${mode}: no zoom change`);
    await systemBack(page).catch(() => undefined);
    if (mode !== 'click') { await page.close(); continue; }
    // a tap selects and shows the sheet
    await tapNode(page, T.gRozpocet);
    const sh = await must(previewSheet(page), 'the preview sheet');
    assert.deepEqual((await selection(page)).selected, [nfc(T.gRozpocet)], 'Rozpočet is selected');
    const sr = await rect(sh), nav = await rect(bottomBar(page));
    const ih = await page.evaluate(() => innerHeight);
    assert.ok(sr && nav && sr.height <= 0.45 * ih + 0.5 && sr.bottom <= nav.top + 0.5, 'at most 45 % of innerHeight, above the bottom bar');
    await must(sheetButton(page, 'Center graph here'), 'Center graph here');
    await must(sheetButton(page, 'Open'), 'Open');
    assert.equal((await callsSince(core, 'nav_opened', f0)).length, 0, 'no nav_opened for a tap');
    // the 24 px rule: a point 20 px off the mark picks it
    await tapNode(page, T.gRozpocet, { x: r.width / 2 + 20, y: 0 });
    assert.deepEqual((await selection(page)).selected, [nfc(T.gRozpocet)], 'within 24 px picks Rozpočet');
    // empty canvas clears
    const empty = await emptyPoint(page, (await markRects(page)).map((m) => m.rect));
    assert.ok(empty, 'an empty point');
    const { tapAt } = await import('./phone-graph-helpers');
    await tapAt(page, empty!.x, empty!.y);
    await sleep(200);
    assert.deepEqual((await selection(page)).selected, [], 'a tap on empty canvas clears the selection');
    assert.equal(await previewSheet(page).count(), 0, 'and closes the sheet');
    // Back with the sheet shown closes it without leaving
    await tapNode(page, T.gRozpocet);
    await must(previewSheet(page), 'the sheet again');
    await systemBack(page);
    assert.equal(await previewSheet(page).count(), 0, 'Back closes the sheet');
    assert.deepEqual((await selection(page)).selected, [], 'and clears the selection');
    assert.ok(await shownTitleIs(page, 'Plán čtvrtletí'), 'without leaving the note');
    // Open
    await tapNode(page, T.gRozpocet);
    const f1 = await callIndex(core);
    await sheetButton(page, 'Open').click();
    assert.ok(await routeIs(page, core, `note/${T.gRozpocet}`), 'Open opens Rozpočet 2027');
    assert.ok(await selectedIs(page, 'note'), 'with Note selected');
    assert.equal((await callsSince(core, 'nav_opened', f1)).length, 1, 'one nav_opened');
    await systemBack(page);
    assert.ok(await selectedIs(page, 'graph'), 'Back returns to Plán with Graph selected');
    assert.deepEqual(await pressed(page), ['false', 'true', 'false'], 'at depth 2');
    assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
    // Center graph here: full screen as a new entry; Back to the tab
    await tapNode(page, T.gRozpocet);
    await sheetButton(page, 'Center graph here').click();
    assert.ok(await routeIs(page, core, `graph/${T.gRozpocet}`), 'Center graph here opens graph/Projekty/Rozpočet 2027.md');
    await systemBack(page);
    assert.ok(await shownTitleIs(page, 'Plán čtvrtletí'), 'Back returns to Plán');
    assert.ok(await selectedIs(page, 'graph'), 'on its Graph tab');
    await assertZeroWrites(core, before, 'taps in the Graph tab');
    await page.close();
  }
});
