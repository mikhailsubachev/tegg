// Slice VG, L5p (projects `phone-webkit`, `phone-chromium`): the graph of the vault on the phone
// (docs/acceptance/graph-vault.md R274): FR-GRP-04 AC-11, FR-NAV-04 AC-18 (phone), FR-NAV-03 AC-24 (phone),
// FR-STO-07 AC-23 (L5p), FR-UX-04 AC-27, FR-SYN-06 AC-70 (L5p), FR-UX-08 AC-46, FR-UX-05 AC-40 (phone), NFR-OTH-02 AC-37
// (L5p). Contract docs/contracts/v1-graph.md §24.6 (the route `graph`, `PhoneGraphPage` with `path: null`, app bar Back
// and `Filters`, the subtitle, the sheet with `Local graph` and `Open`, `graph.vault` in private storage).
// Red-test readings: the Types sheet is named `Filters` (AC-11 (4)); the sheet's buttons `Local graph`, `Open`.
// Written from the ACs and the contract only (D-61); every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { colourLeaks } from './read-helpers';
import { appBar, backButton, bottomBar, fileStateOf, hitArea, menuEntry, menuPage, openMenu, sheet, systemBack, unwrappedTexts, writesSeen, FRAME, LANDSCAPE, SMALL, type PhoneHandle } from './phone-helpers';
import { graphLabels } from './graph-helpers';
import {
  GRAPH_VAULT_PATH, P, callCount, callIndex, camera, canvasBox, centreOf, doubleTap, drag, edgeCount, emptyPoint, eventually, firstCamera, layoutPositions,
  main, markRect, markRects, must, nfc, nodeNames, pinchAt, pressAt, previewSheet, routeIs, rx, sameCamera, selection, sheetShows, sleep,
  startPhoneGraph, subtitleText, tapAt, tapNode, uiStateWrites, waitNodes, zoomButton,
} from './phone-graph-helpers';
import { isChromium } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const ALL25_N = 25;
const TYPE_ROWS = ['Pages 8', 'Tasks 1', 'Quick Notes 1', 'Daily Notes 1', 'Cesty 0', 'Osoby 2', 'Projekty 2', 'Schůzky 1', 'Images 1', 'PDFs 1', 'Tags 6', 'recept 1'];
const filtersBtn = (page: Page) => appBar(page).getByRole('button', { name: rx('Filters') });
const filtersSheet = (page: Page) => sheet(page, 'Filters');
const typeBox = (page: Page, plural: string) => filtersSheet(page).getByRole('group', { name: rx('Types') }).getByRole('checkbox', { name: new RegExp(`^⟦?${plural}⟧?\\s+\\d`) });
const sheetBtn = (page: Page, name: 'Local graph' | 'Open') => previewSheet(page).getByRole('button', { name: rx(name) });
const title = (page: Page) => appBar(page).getByText(rx('Graph of the vault'));
const shownLabels = async (page: Page) => (await graphLabels(page, canvasBox(page))).filter((l) => l.shown === 'true').map((l) => l.k).sort();
const vaultReqs = async (core: PhoneHandle, from = 0) => (await core.calls()).slice(from).filter((c) => c.cmd === 'graph_vault').map((c) => ((c.args as any)?.req ?? c.args));
/** Starts on Plán's note and opens the vault graph from the Menu page's `Graph`. */
async function fromMenu(page: Page, o: Parameters<typeof startPhoneGraph>[1] = {}): Promise<PhoneHandle> {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, ...o });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  await menuEntry(page, 'Graph');
  return core;
}
async function openVaultPhone(page: Page, o: Parameters<typeof startPhoneGraph>[1] = {}): Promise<PhoneHandle> {
  const core = await startPhoneGraph(page, { route: 'graph', ...o });
  await must(canvasBox(page).or(main(page).getByRole('status')), 'the phone\'s vault graph', 8000);
  return core;
}
/** The shared layout of the last `graph_vault` answer for the phone canvas's size (FR-GRP-01 AC-64's method). */
async function sharedLayout(page: Page, core: PhoneHandle): Promise<{ positions: Record<string, { x: number; y: number }>; error: string | null }> {
  const c = [...(await core.calls())].reverse().find((x) => x.cmd === 'graph_vault' && x.ok);
  assert.ok(c, 'the fake core answered graph_vault');
  const box = (await canvasBox(page).boundingBox())!;
  const size = await canvasBox(page).locator('svg').first().getAttribute('data-layout-size').catch(() => null);
  const m = size ? /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(size) : null;
  const s = m ? { width: Number(m[1]), height: Number(m[2]) } : { width: box.width, height: box.height };
  return page.evaluate(async ({ result, size }) => {
    try {
      const gm = await import('/src/graph/graphModel.ts' as string);
      const lay = await import('/src/graph/layout.ts' as string);
      const vm = gm.buildModel(result, { sizeByLinks: true, scale: 'full' });
      const out = lay.layoutOnArea(vm, size, undefined, { scale: 'full' });
      const positions: Record<string, { x: number; y: number }> = {};
      for (const n of vm.nodes as any[]) { const p = out.positions.get(n.key); if (p) positions[(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path).normalize('NFC')] = { x: p.x - size.width / 2, y: p.y - size.height / 2 }; }
      return { positions, error: null };
    } catch (e) { return { positions: {}, error: String((e as Error)?.message ?? e) }; }
  }, { result: c!.result, size: s });
}
const off = (a: Record<string, { x: number; y: number }>, b: Record<string, { x: number; y: number }>, tol: number) =>
  Object.keys(a).filter((k) => !b[k] || Math.abs(a[k].x - b[k].x) > tol || Math.abs(a[k].y - b[k].y) > tol);

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-11

test('fr_grp_04_ac11_vault_graph_on_the_phone', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const size of [FRAME, SMALL]) {
    const page = await browser.newPage();
    await page.setViewportSize(size);
    const core = await fromMenu(page, { viewport: size });
    const what = `${size.width} × ${size.height}`;
    // (1)
    assert.ok(await routeIs(page, core, 'graph'), `${what} (1): the route graph`);
    await must(backButton(page), `${what} (1): Back`);
    await must(title(page), `${what} (1): the title Graph of the vault`);
    assert.equal(await eventually(() => subtitleText(page), (t) => t === '25 objects · 27 links', 3000), '25 objects · 27 links', `${what} (1): the subtitle`);
    await must(filtersBtn(page), `${what} (1): Filters`);
    assert.equal((await waitNodes(page, ALL25_N)).length, 25, `${what} (1): 25 dots`);
    assert.equal(await edgeCount(page), 27, `${what} (1): 27 edges`);
    assert.deepEqual(await shownLabels(page), [], `${what} (1): no label at rest`);
    const cb = (await canvasBox(page).boundingBox())!;
    const outside = (await markRects(page)).filter((m) => m.rect.left < cb.x - 0.5 || m.rect.top < cb.y - 0.5 || m.rect.right > cb.x + cb.width + 0.5 || m.rect.bottom > cb.y + cb.height + 0.5).map((m) => m.key);
    assert.deepEqual(outside, [], `${what} (1): every mark inside the canvas`);
    const ref = await sharedLayout(page, core);
    assert.equal(ref.error, null, `${what} (1): the shared layout runs`);
    assert.deepEqual(off(ref.positions, await layoutPositions(page), 0.01), [], `${what} (1): positions equal the shared layout (± 0.01)`);
    // (2) a tap on Rozpočet
    await tapNode(page, P.rozpocet);
    assert.ok(await sheetShows(page, 'Rozpočet 2027'), `${what} (2): the sheet`);
    const st = nfc((await previewSheet(page).innerText()).replace(/\s+/g, ' '));
    assert.ok(st.includes('Projekt · 6 connections'), `${what} (2): Projekt · 6 connections`);
    await must(sheetBtn(page, 'Local graph'), `${what} (2): Local graph`);
    await must(sheetBtn(page, 'Open'), `${what} (2): Open`);
    assert.equal(await previewSheet(page).getByRole('button', { name: rx('Center graph here') }).count(), 0, `${what} (2): no Center`);
    assert.deepEqual((await selection(page)).selected, [nfc(P.rozpocet)], `${what} (2): Rozpočet selected`);
    assert.equal((await selection(page)).highlightedEdges, 6, `${what} (2): its 6 edges in the accent`);
    assert.ok((await shownLabels(page)).includes(nfc(P.rozpocet)), `${what} (2): its label`);
    const e = await emptyPoint(page);
    assert.ok(e, `${what} (2): an empty point`);
    await tapAt(page, e!.x, e!.y);
    await sleep(300);
    assert.deepEqual((await selection(page)).selected, [], `${what} (2): a tap on empty canvas clears`);
    assert.deepEqual(await shownLabels(page), [], `${what} (2): no label`);
    if (isChromium(page)) {
      await pinchAt(page, e!, 60, 240);
      await sleep(300);
      assert.deepEqual(await shownLabels(page), [], `${what} (2): pinched in at rest, no label`);
      // D-3375: the pinch takes Rozpočet off the canvas; fit again so step (3) can tap it.
      await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
      await sleep(400);
    }
    // (3) Local graph and Back
    const cam0 = await camera(page);
    const i0 = await callIndex(core);
    await tapNode(page, P.rozpocet);
    await (await must(sheetBtn(page, 'Local graph'), 'Local graph')).click();
    assert.ok(await routeIs(page, core, `graph/${P.rozpocet}`), `${what} (3): Rozpočet's local graph`);
    await systemBack(page);
    assert.ok(await routeIs(page, core, 'graph'), `${what} (3): Back returns to graph`);
    await waitNodes(page, 25);
    assert.ok(sameCamera(cam0, await camera(page), 0.01, 0.5), `${what} (3): with its camera`);
    assert.equal((await vaultReqs(core, i0)).length, 0, `${what} (3): no new request`);
    // (4) Filters
    await (await must(filtersBtn(page), 'Filters')).click();
    const fs = await must(filtersSheet(page), `${what} (4): the Filters sheet`);
    const rows = await fs.getByRole('group', { name: rx('Types') }).getByRole('checkbox').evaluateAll((es) => es.map((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC')));
    assert.deepEqual(rows, TYPE_ROWS, `${what} (4): Types with the counts`);
    await must(fs.getByRole('checkbox', { name: rx('Size nodes by links') }), `${what} (4): Size nodes by links`);
    assert.equal(await fs.getByRole('group', { name: rx('Depth') }).count(), 0, `${what} (4): no Depth`);
    assert.equal(await page.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, `${what} (4): no preset`);
    await (await must(typeBox(page, 'Tags'), 'Tags')).click();
    assert.equal((await waitNodes(page, 19)).length, 19, `${what} (4): 19 nodes`);
    assert.equal(await eventually(() => subtitleText(page), (t) => t === '25 objects · 27 links · 6 hidden', 3000), '25 objects · 27 links · 6 hidden', `${what} (4): the subtitle gains · 6 hidden`);
    await systemBack(page);
    assert.equal(await filtersSheet(page).count(), 0, `${what} (4): Back closes the sheet`);
    await page.close();
  }
  // (5) the hub
  const page = await browser.newPage();
  await page.setViewportSize(FRAME);
  await openVaultPhone(page, { hub: true });
  assert.equal((await waitNodes(page, 1387, 20_000)).length, 1387, '(5) 1,387 dots');
  assert.equal(await eventually(() => subtitleText(page), (t) => t === '1,387 objects · 1,547 links', 3000), '1,387 objects · 1,547 links', '(5) the subtitle');
  assert.ok(sameCamera(await firstCamera(page), await camera(page), 0.01, 0.5), '(5) the first camera fits them');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-04 AC-18 (phone)

test('fr_nav_04_ac18_graph_entry_after_queries', async ({ page }) => {
  await page.setViewportSize(FRAME);
  const core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const m = await openMenu(page);
  const names = await m.getByRole('link').or(m.getByRole('button')).evaluateAll((es) => es.map((e) => ((e as HTMLElement).innerText ?? '').split('\n')[0].replace(/\s+\d[\d,  ]*$/, '').trim()));
  const g = names.indexOf('Graph');
  assert.ok(g > 0 && names[g - 1] === 'Queries' && names[g + 1] === 'Settings', `Graph after Queries and before Settings: ${JSON.stringify(names)}`);
  await menuEntry(page, 'Graph');
  assert.ok(await routeIs(page, core, 'graph'), 'a tap opens graph');
  await must(canvasBox(page), 'the vault graph page');
  const p2 = await page.context().newPage();
  await startPhoneGraph(p2, { vault: null as any, wait: 'chooser' });
  await sleep(800);
  assert.equal(await menuPage(p2).getByRole('link', { name: rx('Graph') }).count(), 0, 'with no vault no entry');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-24 (phone)

test('fr_nav_03_ac24_back_returns_to_the_vault_graph', async ({ page }) => {
  await page.setViewportSize(FRAME);
  const core = await fromMenu(page);
  await waitNodes(page, 25);
  for (let i = 0; i < 2; i++) await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click();
  const e = await emptyPoint(page);
  assert.ok(e, 'an empty point');
  // The pan goes towards the canvas's centre from Rozpočet, so its mark stays on the canvas (D-2926 clears a selection
  // whose mark leaves it); since slice GS the dots spread to the canvas's sides (D-3401).
  const cv = (await canvasBox(page).first().boundingBox())!, rz = centreOf(await markRect(page, P.rozpocet));
  await drag(page, e!, rz.x > cv.x + cv.width / 2 ? -50 : 50, rz.y > cv.y + cv.height / 2 ? -30 : 30);
  await sleep(300);
  await tapNode(page, P.rozpocet);
  const cam = await camera(page);
  const i0 = await callIndex(core);
  await (await must(sheetBtn(page, 'Local graph'), 'Local graph')).click();
  assert.ok(await routeIs(page, core, `graph/${P.rozpocet}`), 'Rozpočet\'s local graph');
  await systemBack(page);
  assert.ok(await routeIs(page, core, 'graph'), 'system Back: graph');
  await waitNodes(page, 25);
  assert.ok(sameCamera(cam, await camera(page), 0.01, 0.5), 'the camera as before');
  assert.equal((await vaultReqs(core, i0)).length, 0, 'no new graph_vault');
  await systemBack(page);
  assert.ok(await routeIs(page, core, 'menu') || await routeIs(page, core, `note/${P.plan}`), 'Back again leaves the graph');
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-23 (L5p)

test('fr_sto_07_ac23_vault_graph_state_is_machine_local', async ({ page }) => {
  const full = { depth: 2, hiddenTypes: ['osoba'], sizeByLinks: false };
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, graph: full });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const before = await fileStateOf(core);
  const f0 = await callIndex(core);
  await menuEntry(page, 'Graph');
  assert.equal((await waitNodes(page, 25)).length, 25, 'every type shown (graph.full doesn\'t apply)');
  await sleep(500);
  assert.equal(await callCount(core, 'ui_state_set', f0), 0, 'opening writes nothing');
  const f1 = await callIndex(core);
  await (await must(filtersBtn(page), 'Filters')).click();
  await (await must(typeBox(page, 'Tags'), 'Tags')).click();
  await waitNodes(page, 19);
  await sleep(800);
  const w = await uiStateWrites(core, f1);
  assert.equal(w.length, 1, 'exactly one ui_state_set');
  const g = w[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph;
  assert.deepEqual(g?.vault, { hiddenTypes: ['tag'], sizeByLinks: true }, 'graph.vault');
  assert.deepEqual(g?.full, full, 'graph.full unchanged');
  await systemBack(page);
  const f2 = await callIndex(core);
  await tapNode(page, P.rozpocet);
  await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click();
  await sleep(800);
  assert.equal(await callCount(core, 'ui_state_set', f2), 0, 'zoom and selection are never stored');
  assert.deepEqual(await writesSeen(core), [], 'no vault file changes');
  const now = await core.files();
  assert.deepEqual(Object.keys(now).filter((k) => before.files[k] !== now[k]), [], 'every file unchanged');
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-27

test('fr_ux_04_ac27_vault_graph_page_layout', async ({ browser }) => {
  for (const size of [FRAME, SMALL, LANDSCAPE]) {
    const page = await browser.newPage();
    await page.setViewportSize(size);
    await openVaultPhone(page, { viewport: size });
    await waitNodes(page, 25);
    const what = `${size.width} × ${size.height}`;
    const bar = (await (await must(appBar(page), 'the app bar')).boundingBox())!, cv = (await (await must(canvasBox(page), 'the canvas')).boundingBox())!, bottom = (await (await must(bottomBar(page), 'the bottom bar')).boundingBox())!;
    assert.ok(cv.y >= bar.y + bar.height - 1, `${what}: the canvas below the app bar`);
    assert.ok(Math.abs(cv.y + cv.height - bottom.y) <= 1, `${what}: the canvas reaches the bottom bar's top (± 1 px)`);
    assert.ok(Math.abs(cv.width - size.width) <= 1, `${what}: at the viewport's width`);
    assert.equal(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight), true, `${what}: no page scroll`);
    for (const [n, l] of [['Back', backButton(page)], ['Filters', filtersBtn(page)], ['Zoom in', zoomButton(page, 'Zoom in')], ['Zoom out', zoomButton(page, 'Zoom out')], ['Fit to screen', zoomButton(page, 'Fit to screen')]] as const) {
      const h = await hitArea(await must(l, n));
      assert.ok(h.width >= 48 && h.height >= 48, `${what}: ${n} ≥ 48 × 48 (${h.width} × ${h.height})`);
    }
    await page.close();
  }
  // a rotation lays out again and fits
  const page = await browser.newPage();
  await page.setViewportSize(FRAME);
  await openVaultPhone(page);
  await waitNodes(page, 25);
  await page.setViewportSize(LANDSCAPE);
  await sleep(800);
  const cb = (await canvasBox(page).boundingBox())!;
  const outside = (await markRects(page)).filter((m) => m.rect.left < cb.x - 0.5 || m.rect.right > cb.x + cb.width + 0.5 || m.rect.top < cb.y - 0.5 || m.rect.bottom > cb.y + cb.height + 0.5);
  assert.deepEqual(outside.map((m) => m.key), [], 'after the rotation every mark fits');
  const size = await canvasBox(page).locator('svg').first().getAttribute('data-layout-size');
  assert.equal(size, `${Math.round(cb.width)}x${Math.round(cb.height)}`, 'laid out again for the landscape canvas');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-70 (L5p)

test('fr_syn_06_ac70_vault_graph_tour_writes_nothing', async ({ page }) => {
  test.setTimeout(300_000);
  const core = await fromMenu(page, { hub: true });
  const before = await fileStateOf(core);
  await waitNodes(page, 1387, 20_000);
  const f0 = await callIndex(core);
  await tapNode(page, P.rozpocet);
  await sleep(200);
  await systemBack(page);
  await doubleTap(page, centreOf(await markRect(page, P.zapis)), 150);
  if (!(await routeIs(page, core, 'graph', 500))) { await systemBack(page); await waitNodes(page, 1387, 20_000); }
  const z = centreOf(await markRect(page, P.plan));
  await pressAt(page, z.x, z.y, 800);
  const e = await emptyPoint(page);
  if (e) { await drag(page, e, 60, 40); if (isChromium(page)) await pinchAt(page, e, 100, 180); }
  await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click();
  await (await must(zoomButton(page, 'Fit to screen'), 'Fit')).click();
  assert.equal(await callCount(core, 'ui_state_set', f0), 0, 'touches, previews and zoom write no ui-state');
  await (await must(filtersBtn(page), 'Filters')).click();
  const boxes = filtersSheet(page).getByRole('group', { name: rx('Types') }).getByRole('checkbox');
  for (let i = 0; i < (await boxes.count()); i++) { await boxes.nth(i).click(); await sleep(150); await boxes.nth(i).click(); await sleep(150); }
  const size = filtersSheet(page).getByRole('checkbox', { name: rx('Size nodes by links') });
  await size.click(); await sleep(150); await size.click();
  await systemBack(page);
  await waitNodes(page, 1387, 20_000);
  await tapNode(page, P.rozpocet);
  await (await must(sheetBtn(page, 'Local graph'), 'Local graph')).click();
  await routeIs(page, core, `graph/${P.rozpocet}`);
  await systemBack(page);
  await page.setViewportSize(LANDSCAPE);
  await sleep(600);
  const ws = await uiStateWrites(core, f0);
  assert.ok(ws.length > 0, 'the filter changes wrote ui-state');
  assert.deepEqual(ws.filter((s) => { const g = s?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph; return !g?.vault; }).length, 0, 'every ui-state write carries graph.vault');
  assert.deepEqual(await writesSeen(core), [], 'no write command');
  const now = await core.files();
  assert.deepEqual([...new Set([...Object.keys(before.files), ...Object.keys(now)])].filter((k) => before.files[k] !== now[k]), [], 'every vault file keeps its bytes');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-46

test('fr_ux_08_ac46_vault_graph_for_talkback', async ({ page }) => {
  await page.setViewportSize(FRAME);
  await openVaultPhone(page);
  await waitNodes(page, 25);
  const by = Object.fromEntries((await nodeNames(page)).map((n) => [n.key, n]));
  assert.equal(by[nfc(P.plan)]?.name, 'Plán čtvrtletí, Page, 9 connections', 'Plán\'s name');
  assert.equal(by[nfc(P.rozpocet)]?.name, 'Rozpočet 2027, Projekt, 6 connections', 'Rozpočet\'s name');
  assert.equal(by[nfc(P.ukol)]?.name, 'Zaplatit fakturu, Task, 1 connection', 'one connection');
  for (const [n, l] of [['Back', backButton(page)], ['Filters', filtersBtn(page)], ['Zoom in', zoomButton(page, 'Zoom in')], ['Zoom out', zoomButton(page, 'Zoom out')], ['Fit to screen', zoomButton(page, 'Fit to screen')]] as const) await must(l, `the button ${n}`);
  await page.evaluate((k) => {
    const g = [...document.querySelectorAll('[data-graph-node]')].find((e) => (e.getAttribute('data-path') ?? '').normalize('NFC') === k);
    g?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  }, nfc(P.rozpocet));
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'activating a node selects it and shows the sheet');
  await must(sheetBtn(page, 'Local graph'), 'Local graph is a named button');
  await must(sheetBtn(page, 'Open'), 'Open is a named button');
  const f = await eventually(() => page.evaluate(() => !!document.activeElement?.closest('[role="complementary"]')), (x) => x, 1000);
  assert.ok(f, 'the focus moves into the sheet');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-40 (phone)

test('fr_ux_05_ac40_vault_graph_in_both_themes', async ({ browser }) => {
  test.setTimeout(240_000);
  const { createRequire } = await import('node:module');
  const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
  for (const theme of ['light', 'dark'] as const) {
    const page = await browser.newPage();
    await page.setViewportSize(FRAME);
    await openVaultPhone(page, { theme });
    await waitNodes(page, 25);
    const check = async (how: string) => {
      if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
      const v = await page.evaluate(async () => {
        const r = await (window as any).axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
        return r.violations.flatMap((x: any) => x.nodes.map((n: any) => n.target.join(' '))).filter((t: string) => { const e = document.querySelector(t); return !e || !e.closest('[data-dimmed="true"]'); });
      });
      assert.deepEqual(v, [], `${theme}, ${how}: axe color-contrast outside dimmed nodes`);
      assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${how}: no colour from the other theme`);
    };
    await check('D1 at rest');
    await tapNode(page, P.rozpocet);
    await must(previewSheet(page), 'the sheet');
    await check('D2 with the sheet');
    await systemBack(page);
    await (await must(filtersBtn(page), 'Filters')).click();
    await must(filtersSheet(page), 'the Filters sheet');
    await check('the Filters sheet');
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-37 (L5p)

test('nfr_oth_02_ac37_vault_graph_strings', async ({ page }) => {
  await page.setViewportSize(FRAME);
  await startPhoneGraph(page, { route: `note/${P.plan}`, prelude: pseudoLocale });
  await must(main(page).getByRole('heading', { level: 1 }), 'the note', 8000);
  await openMenu(page);
  await must(menuPage(page).getByRole('link', { name: /Graph/ }), 'the Menu page\'s Graph entry');
  assert.deepEqual(await unwrappedTexts(menuPage(page).getByRole('link', { name: /Graph/ })), [], 'the Menu entry inside ⟦ ⟧');
  await menuEntry(page, /^⟦Graph⟧$/);
  await waitNodes(page, 25);
  const user = ['Graf'];
  for (const [what, loc] of [['the app bar', appBar(page)], ['main', main(page)]] as const) {
    assert.deepEqual((await unwrappedTexts(loc)).filter((t) => !user.includes(t)), [], `graph, ${what}: every string inside ⟦ ⟧`);
  }
  // D-3375: the catalog's name template is pseudo-localized, so every node's name is wrapped (titles are user content).
  const plain = (await nodeNames(page)).filter((n) => !n.name.startsWith('⟦')).map((n) => n.name);
  assert.deepEqual(plain, [], 'node names come from the catalog (pseudo-locale applies)');
  await tapNode(page, P.rozpocet);
  await must(previewSheet(page), 'the sheet');
  assert.deepEqual(await unwrappedTexts(previewSheet(page)), [], 'the sheet: every string inside ⟦ ⟧ (user content aside)');
  await systemBack(page);
  await (await must(filtersBtn(page), 'Filters')).click();
  await must(filtersSheet(page), 'the Filters sheet');
  assert.deepEqual(await unwrappedTexts(filtersSheet(page)), [], 'the Filters sheet: every string inside ⟦ ⟧');
});
