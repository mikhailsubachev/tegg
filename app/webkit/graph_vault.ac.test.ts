// Slice VG, L5 (WebKit + fake core): the graph of the vault on the Mac (docs/acceptance/graph-vault.md R271…R275):
// FR-GRP-04 AC-3…AC-10, FR-NAV-04 AC-18 (Mac), FR-NAV-03 AC-24 (Mac), FR-STO-07 AC-23 (L5), FR-SYN-06 AC-70 (L5),
// FR-UX-03 AC-71, FR-UX-08 AC-45, FR-UX-05 AC-40 (Mac), NFR-OTH-02 AC-37 (L5). Contract docs/contracts/v1-graph.md §24
// (route `graph`, `graph_vault`, the page, the sidebar entry, the command, strings) and §25 (labels). Fixture
// tests/fixtures/vaults/graph (+ the hub of make-hub.mjs where said). The fake core answers `graph_vault` from its twin.
// Written from the ACs and the contract only (D-61); every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale, sidebar, start } from './helpers';
import { axeContrast, colourLeaks, contrastWhenSettled } from './read-helpers';
import {
  P, axeKnown, click, clickNode, closestGap, drawn, drawnEdges, edgeInfos, eventually, filtersBtn, fitBtn, focused, graphLabels, graphVault, labelOf,
  layoutPoints, loadingStatus, main, markBoxes, must, nfc, nodeDescription, nodeOf, paletteEntry, pointAt, positions, previewDialogs, previewOf,
  routeReady, runCommand, seen, sleep, tabStops, titleTab, tokenColour, typeBox, typeRows, zoomIn, zoomOf, zoomOut, canvasRect, layoutSizeOf,
  type FakeCoreHandle,
} from './graph-helpers';
import { nextFrame, r270Check, shownLabels } from './graph-labels-helpers';
import {
  ALL25, TYPE_KEYS, TYPE_ROWS, allHiddenState, callIndex, clickEmptyVault, docOrder, emptyState, errorAlert, graphEntry, lastVaultResult, localGraphBtn,
  openVault, previewOpenBtn, showAllTypes, sidebarLabels, startVault, storedGraph, uiGraphWrites, vaultCanvas, vaultHeading, vaultHeadingText, vaultLayoutInPage,
  vaultPage, vaultReqs,
} from './graph-vault-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const PREVIEW = (t: string) => (p: Page) => p.getByRole('dialog', { name: `Preview: ${t}`, exact: true });
const EMPTY = () => ({ name: 'Graf', files: Object.fromEntries(Object.entries(graphVault().files).filter(([k]) => k.startsWith('.tegg/'))) });
async function edgesN(page: Page) { return (await drawnEdges(page, vaultCanvas(page))).length; }
async function keys(page: Page) { return (await drawn(page)).map((n) => n.key).sort(); }
async function waitN(page: Page, n: number, ms = 4000) { return eventually(() => keys(page), (k) => k.length === n, ms); }
async function nodeCalls(core: FakeCoreHandle, cmd: string, from = 0) { return (await core.calls()).slice(from).filter((c) => c.cmd === cmd).length; }
const withinTol = (a: Record<string, { x: number; y: number }>, b: Record<string, { x: number; y: number }>, tol: number, ks = Object.keys(a)) =>
  ks.filter((k) => !a[k] || !b[k] || Math.abs(a[k].x - b[k].x) > tol || Math.abs(a[k].y - b[k].y) > tol);
async function openFromPalette(page: Page) { await runCommand(page, 'Open graph of the vault'); }

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-3

test('fr_grp_04_ac3_vault_graph_page_on_the_mac', async ({ page }) => {
  const core = await startVault(page, { route: `note/${P.plan}` });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const i0 = await callIndex(core);
  await openFromPalette(page);
  assert.ok(await routeReady(core, 'graph', 5000), '(1) the route is `graph`');
  await must(vaultPage(page), '(1) the page [data-graph-page][data-graph-scope="vault"]');
  await must(titleTab(page, 'Graph of the vault'), '(1) the tab reads `Graph of the vault`');
  assert.equal(await vaultHeadingText(page), 'Graph of the vault · Graf · 25 objects', '(1) the h1');
  assert.deepEqual(await vaultReqs(core, i0), [{ hiddenTypes: [] }], '(1) exactly one graph_vault `{ hiddenTypes: [] }`');
  assert.equal(await nodeCalls(core, 'graph_neighbourhood', i0), 0, '(1) no graph_neighbourhood');
  assert.equal(await nodeCalls(core, 'nav_opened', i0), 0, '(1) no nav_opened');
  // (2) the toolbar
  await must(filtersBtn(page), '(2) Filters');
  assert.equal(await page.locator('.graph-page [data-graph-filters-button] [data-pill], .graph-page [data-graph-filters-button] .pill').count(), 0, '(2) no pill');
  for (const b of [zoomIn(page), zoomOut(page), fitBtn(page)]) await must(b, '(2) a zoom button');
  assert.equal(await main(page).getByRole('group', { name: 'Depth', exact: true }).count(), 0, '(2) no Depth group');
  assert.equal(await main(page).getByRole('button', { name: 'Recenter', exact: true }).count(), 0, '(2) no Recenter');
  assert.equal(await main(page).getByText(/^\s*\d[\d,  ]* hidden\s*$/).count(), 0, '(2) no `<k> hidden`');
  assert.equal(await main(page).getByRole('button', { name: /^Show all/ }).count(), 0, '(2) no cap line or Show all');
  assert.equal(await page.locator('[data-right-panel], aside.right-panel').count(), 0, '(2) no right panel');
  await page.keyboard.press('Meta+Backslash');
  await sleep(300);
  assert.equal(await page.locator('[data-right-panel], aside.right-panel').count(), 0, '(2) ⌘\\ does nothing');
  // (3) the canvas
  await must(main(page).getByRole('group', { name: 'Graph of the vault: 25 objects', exact: true }), '(3) the canvas `Graph of the vault: 25 objects`');
  assert.deepEqual(await waitN(page, 25), ALL25, '(3) 25 nodes with the 25 keys');
  assert.equal(await edgesN(page), 27, '(3) 27 edges');
  const boxes = await markBoxes(page);
  const big = [P.plan, P.rozpocet, P.zapis].map(nfc);
  const bad = boxes.filter((b) => b.mode !== 'dot' || Math.abs(b.w - (big.includes(b.k) ? 14 : 10)) > 0.5 || b.icon || b.centreRing || b.step === 'centre').map((b) => `${b.k} ${b.mode} ${b.w}`);
  assert.deepEqual(bad, [], '(3) every node a dot of 14 px (Plán, Rozpočet, Zápis) or 10 px, no icon, no centre ring, no centre step');
  assert.ok((await drawn(page)).every((n) => n.depth === null), '(3) no data-depth');
  const paint = await nodeOf(page, P.rozpocet).locator('[data-node-mark]').first().evaluate((e) => getComputedStyle(e).fill);
  assert.notEqual(paint, await nodeOf(page, P.plan).locator('[data-node-mark]').first().evaluate((e) => getComputedStyle(e).fill), '(3) in the type colour (Projekt ≠ Page)');
  // (4) again from the palette
  const i1 = await callIndex(core);
  const hist = await page.evaluate(() => history.length);
  await openFromPalette(page);
  await sleep(500);
  assert.equal((await vaultReqs(core, i1)).length, 0, '(4) opening `graph` again sends no request');
  assert.equal(await page.evaluate(() => history.length), hist, '(4) and adds no history entry');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-4 (L5)

test('fr_grp_04_ac4_first_paint_fits_the_vault', async ({ page }) => {
  test.setTimeout(240_000);
  for (const size of [{ width: 1440, height: 980 }, { width: 800, height: 500 }]) {
    for (const c of [
      { name: 'the fixture', n: 25, hub: false, state: undefined as Record<string, unknown> | undefined },
      { name: 'Tags hidden', n: 19, hub: false, state: { hiddenTypes: ['tag'], sizeByLinks: true } },
      { name: 'only Pages and Osoby', n: 10, hub: false, state: { hiddenTypes: TYPE_KEYS.filter((t) => t !== 'page' && t !== 'osoba'), sizeByLinks: true } },
      { name: 'the hub', n: 1387, hub: true, state: undefined },
    ]) {
      await page.setViewportSize(size);
      const core = await openVault(page, { hub: c.hub, vaultState: c.state });
      await waitN(page, c.n, 20_000);
      const what = `${c.name} at ${size.width} × ${size.height}`;
      const r = (await canvasRect(page, vaultPage(page)))!;
      assert.ok(r, `${what}: the canvas box`);
      const m = c.n <= 150 ? 24 : 0;
      const out = await main(page).evaluate((mm) => ([...mm.querySelectorAll('[data-graph-node] [data-node-mark]')] as Element[]).map((e) => e.getBoundingClientRect()).map((b) => ({ l: b.left, t: b.top, r: b.right, b: b.bottom })));
      const outside = out.filter((b) => b.l < r.l + m - 0.5 || b.t < r.t + m - 0.5 || b.r > r.r - m + 0.5 || b.b > r.b - m + 0.5).length;
      assert.equal(outside, 0, `${what}: every mark inside the canvas (${m} px margin)`);
      assert.ok(closestGap(await markBoxes(page)).gap >= 2, `${what}: no two marks closer than 2 px (layout units)`);
      const z0 = await zoomOf(page);
      await click(zoomIn(page), 'Zoom in');
      await click(zoomIn(page), 'Zoom in');
      await click(fitBtn(page), 'Fit to screen');
      assert.ok(Math.abs((await eventually(() => zoomOf(page), (z) => Math.abs(z - z0) <= 0.01, 2000)) - z0) <= 0.01, `${what}: Fit gives the first camera's zoom again`);
      if (c.hub && z0 < 0.25) {
        for (let i = 0; i < 10; i++) await click(zoomOut(page), 'Zoom out');
        assert.ok(Math.abs((await zoomOf(page)) - z0) <= 0.01, `${what}: the zoom-out limit is the first camera's zoom (D-3147)`);
      }
      const p1 = await layoutPoints(page);
      const ls = await layoutSizeOf(page);
      const ref = await vaultLayoutInPage(page, await lastVaultResult(core), ls ?? size, true);
      assert.equal(ref.error, null, `${what}: layoutOnArea runs in the page`);
      await page.reload();
      await waitN(page, c.n, 20_000);
      assert.deepEqual(withinTol(p1, await layoutPoints(page), 0.01), [], `${what}: two page loads give the same positions (± 0.01 px)`);
      if (c.n === 25) {
        const e = await edgeInfos(page);
        const muted = await tokenColour(page, 'muted');
        assert.deepEqual(e.filter((x) => x.width !== 1 || x.stroke !== muted || x.markers > 0).map((x) => x.pair), [], `${what}: edges 1 px --muted, no marker`);
        assert.equal(new Set(e.map((x) => x.pair)).size, e.length, `${what}: one edge per pair`);
      }
    }
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-5 (L5)

test('fr_grp_04_ac5_unlinked_objects_get_no_special_treatment', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 980 });
  const core = await openVault(page);
  await waitN(page, 25);
  const os = (await drawn(page)).find((n) => n.key === nfc(P.osamela));
  const fa = (await drawn(page)).find((n) => n.key === nfc(P.faktury));
  assert.ok(os && fa, 'Osamělá and Faktury are drawn');
  const look = async (k: string) => nodeOf(page, k).first().evaluate((g) => ({
    attrs: [...g.attributes].map((a) => a.name).filter((n) => !['data-path', 'transform', 'aria-label', 'aria-description', 'aria-describedby', 'tabindex', 'data-label-rank'].includes(n)).sort(),
    children: g.querySelectorAll('*').length, fill: getComputedStyle(g.querySelector('[data-node-mark]') ?? g).fill,
  }));
  assert.deepEqual(await look(P.osamela), await look(P.vydaje), 'Osamělá is drawn like any 10 px Page (no other mark, badge, colour or group)');
  // Tags hidden: the positions are the force layout's (no own rule, D-3367)
  await click(typeBox(page, 'Tags'), 'Tags');
  await waitN(page, 19);
  await sleep(400);
  const drawnPts = await layoutPoints(page);
  const ref = await vaultLayoutInPage(page, await lastVaultResult(core), (await layoutSizeOf(page)) ?? { width: 1440, height: 900 });
  assert.equal(ref.error, null, 'layoutOnArea runs');
  assert.deepEqual(withinTol(ref.positions, drawnPts, 0.01), [], 'every node where the shared layout of the same answer puts it (± 0.01 px)');
  const d = (k: string) => Math.hypot(drawnPts[nfc(k)].x, drawnPts[nfc(k)].y);
  const linked = Object.keys(drawnPts).filter((k) => k !== nfc(P.osamela) && k !== nfc(P.faktury)).map((k) => Math.hypot(drawnPts[k].x, drawnPts[k].y));
  assert.ok(!(Math.abs(d(P.osamela) - d(P.faktury)) <= 2 && Math.min(d(P.osamela), d(P.faktury)) > Math.max(...linked)), 'Osamělá and Faktury are not on a common outer circle');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-6 (L5)

test('fr_grp_04_ac6_no_titles_at_rest_in_the_vault_graph', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 980 });
  await openVault(page, { previewMode: 'click' });
  await waitN(page, 25);
  // (1) at rest, at four zooms and after Fit
  assert.deepEqual(await shownLabels(page), [], '(1) no label at rest');
  for (let i = 0; i < 4; i++) await click(zoomIn(page), 'Zoom in');
  assert.deepEqual(await shownLabels(page), [], '(1) none zoomed in');
  for (let i = 0; i < 10; i++) await click(zoomOut(page), 'Zoom out');
  assert.deepEqual(await shownLabels(page), [], '(1) none zoomed out');
  await click(fitBtn(page), 'Fit');
  assert.deepEqual(await shownLabels(page), [], '(1) none after Fit');
  // (2) hovering Plán
  await pointAt(page, P.plan);
  await nextFrame(page);
  const pl = await labelOf(page, P.plan);
  assert.equal(pl?.shown, 'true', '(2) Plán\'s label within one frame');
  assert.equal(pl?.icon, 'file-text', '(2) with the file-text icon');
  assert.deepEqual(await r270Check(page, { centre: null, pointed: P.plan }), [], '(2) R270 (ii)…(iv)');
  const dimmed = (await drawn(page)).length - (await page.locator('[data-graph-node]:not([data-dimmed="true"])').count());
  assert.equal(dimmed, 15, '(2) the other 15 nodes dimmed');
  assert.equal(await page.locator('[data-graph-edge][data-highlighted="true"]').count(), 9, '(2) E1…E9 highlighted');
  await page.mouse.move(2, 2);
  await sleep(200);
  assert.deepEqual(await shownLabels(page), [], '(2) leaving: no label');
  // (3) selecting Rozpočet
  await clickNode(page, P.rozpocet);
  await sleep(200);
  await page.mouse.move(2, 2);
  await sleep(200);
  assert.ok((await shownLabels(page)).includes(nfc(P.rozpocet)), '(3) Rozpočet\'s label stays after the pointer leaves');
  assert.deepEqual(await r270Check(page, { centre: null, selected: P.rozpocet }), [], '(3) R270 with Rozpočet selected');
  // (4) + hover Den
  await pointAt(page, P.den);
  await nextFrame(page);
  assert.ok((await shownLabels(page)).includes(nfc(P.den)), '(4) Den\'s label shown');
  assert.deepEqual(await r270Check(page, { centre: null, selected: P.rozpocet, pointed: P.den }), [], '(4) R270 with both sets');
  await page.mouse.move(2, 2);
  await sleep(200);
  assert.ok(!(await shownLabels(page)).includes(nfc(P.den)), '(4) leaving Den restores Rozpočet\'s set');
  // D-3375: zoom around Rozpočet (⌘-wheel at its mark), so it stays on the canvas and selected (D-2926 clears a
  // selection whose mark leaves the visible canvas).
  await pointAt(page, P.rozpocet);
  await page.keyboard.down('Meta');
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -120); await sleep(60); }
  await page.keyboard.up('Meta');
  await sleep(300);
  assert.deepEqual((await drawn(page)).filter((n) => n.selected).map((n) => n.key), [nfc(P.rozpocet)], '(3) zoomed in, Rozpočet still selected');
  assert.deepEqual(await r270Check(page, { centre: null, selected: P.rozpocet, pointed: P.rozpocet }), [], '(3) at about 400 % the invariants hold');
  await page.mouse.move(2, 2);
  await sleep(200);
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.deepEqual(await shownLabels(page), [], '(3) Esc clears: no label');
  await click(fitBtn(page), 'Fit');
  await clickNode(page, P.rozpocet);
  await sleep(200);
  await page.mouse.move(2, 2);
  await clickEmptyVault(page);
  await sleep(200);
  assert.deepEqual(await shownLabels(page), [], '(3) a click on empty canvas clears too');
  // (5) the arrows to Jana
  await nodeOf(page, P.plan).first().evaluate((e) => ((e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement | null)?.focus());
  // D-3376: each press goes the way Jana lies from the focused node (the route depends on the layout, not the criterion).
  let at = nfc(P.plan);
  for (let i = 0; i < 40 && at !== nfc(P.jana); i++) {
    const pts = await layoutPoints(page);
    const from = pts[at], to = pts[nfc(P.jana)];
    const dx = to.x - from.x, dy = to.y - from.y;
    await page.keyboard.press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
    at = (await focused(page)).key ?? '';
  }
  assert.equal(at, nfc(P.jana), '(5) the arrows reach Jana');
  await nextFrame(page);
  const jl = await labelOf(page, P.jana);
  assert.deepEqual([jl?.shown, jl?.icon], ['true', 'user'], '(5) Jana\'s label with the user icon');
  assert.deepEqual(await r270Check(page, { centre: null, pointed: P.jana }), [], '(5) her candidates per R270');
  // (6) tiles
  const p2 = await page.context().newPage();
  await p2.setViewportSize({ width: 1440, height: 980 });
  await openVault(p2, { vaultState: { hiddenTypes: TYPE_KEYS.filter((t) => t !== 'page' && t !== 'osoba'), sizeByLinks: true } });
  await waitN(p2, 10);
  assert.ok((await graphLabels(p2)).some((l) => l.shown === 'true'), '(6) tiles: at least one label shown at rest');
  await p2.close();
  // the hub at rest
  const p3 = await page.context().newPage();
  await openVault(p3, { hub: true });
  await waitN(p3, 1387, 20_000);
  assert.deepEqual(await shownLabels(p3), [], '(1) the hub at rest: no label');
  await p3.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-7

test('fr_grp_04_ac7_preview_offers_local_graph_and_open', async ({ page }) => {
  const core = await openVault(page, { previewMode: 'click' });
  await waitN(page, 25);
  const i0 = await callIndex(core);
  await clickNode(page, P.rozpocet);
  const d = await must(PREVIEW('Rozpočet 2027')(page), '(1) the popover `Preview: Rozpočet 2027`');
  const text = nfc((await d.innerText()).replace(/\s+/g, ' '));
  assert.ok(text.includes('Projekt · 6 connections'), `(1) \`Projekt · 6 connections\`: ${text.slice(0, 200)}`);
  await must(localGraphBtn(page), '(1) Local graph');
  await must(previewOpenBtn(page), '(1) Open');
  assert.equal(await d.getByRole('button', { name: /Center graph here|In full graph/ }).count(), 0, '(1) no Center graph here, no In full graph');
  assert.deepEqual(await core.writesTo(), [], '(1) nothing written');
  assert.equal(await nodeCalls(core, 'nav_opened', i0), 0, '(1) no nav_opened');
  // (2) Local graph
  const h0 = await page.evaluate(() => history.length);
  await click(localGraphBtn(page), 'Local graph');
  assert.ok(await routeReady(core, `graph/${P.rozpocet}`, 4000), '(2) opens graph/Projekty/Rozpočet 2027.md');
  assert.equal(await page.evaluate(() => history.length), h0 + 1, '(2) one history entry');
  await page.goBack();
  await waitN(page, 25);
  // (3) Open; double-click; ⌘-double-click
  await clickNode(page, P.rozpocet);
  const n0 = await nodeCalls(core, 'nav_opened');
  await click(previewOpenBtn(page), 'Open');
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), '(3) Open opens the note');
  assert.equal(await nodeCalls(core, 'nav_opened'), n0 + 1, '(3) one nav_opened');
  await page.goBack();
  await waitN(page, 25);
  await clickNode(page, P.zapis, { double: true });
  assert.ok(await routeReady(core, `note/${P.zapis}`, 4000), '(3) a double-click opens');
  await page.goBack();
  await waitN(page, 25);
  const pages = page.context().pages().length;
  await clickNode(page, P.shrnuti, { double: true, meta: true });
  assert.ok(await routeReady(core, `note/${P.shrnuti}`, 4000), '(3) ⌘-double-click opens in place');
  assert.equal(page.context().pages().length, pages, '(3) no new window');
  await page.goBack();
  await waitN(page, 25);
  // (4) tags
  await clickNode(page, 'tag:nápad');
  const dn = await must(previewDialogs(page), '(4) #nápad\'s popover');
  assert.ok(nfc((await dn.innerText()).replace(/\s+/g, ' ')).includes('Tag · 2 connections'), '(4) `Tag · 2 connections`');
  assert.equal(await localGraphBtn(page).count(), 0, '(4) no Local graph for a virtual tag');
  await click(previewOpenBtn(page), 'Open');
  // D-3375: the route mark may carry the key encoded, as the other graph tests accept.
  assert.ok(await routeReady(core, `tag/${encodeURIComponent('nápad')}`, 4000) || await routeReady(core, 'tag/nápad', 200), '(4) Open goes to tag/nápad');
  await page.goBack();
  await waitN(page, 25);
  await clickNode(page, 'tag:účty');
  await must(localGraphBtn(page), '(4) #účty (a Tag file) has Local graph');
  await must(previewOpenBtn(page), '(4) and Open');
  await click(localGraphBtn(page), 'Local graph');
  assert.ok(await routeReady(core, `graph/${P.fUcty}`, 4000), '(4) #účty\'s Local graph opens its file\'s graph');
  // (5) hover and off modes
  const p2 = await page.context().newPage();
  const c2 = await openVault(p2, { previewMode: 'hover', hoverDelay: 1000, realTime: true });
  await waitN(p2, 25);
  await pointAt(p2, P.rozpocet);
  await sleep(1300);
  await must(previewOf(p2, P.rozpocet), '(5) hover: the popover after 1,000 ms');
  assert.ok(!(await drawn(p2)).some((n) => n.selected), '(5) without selecting');
  await clickNode(p2, P.rozpocet);
  assert.ok(await routeReady(c2, `note/${P.rozpocet}`, 4000), '(5) hover mode: a click opens');
  await p2.close();
  const p3 = await page.context().newPage();
  const c3 = await openVault(p3, { previewMode: 'off', realTime: true });
  await waitN(p3, 25);
  await nodeOf(p3, P.zapis).first().evaluate((e) => ((e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement | null)?.focus());
  await p3.keyboard.press('Alt+Space');
  await must(previewOf(p3, P.zapis), '(5) off: ⌥Space previews the focused node');
  await p3.keyboard.press('Escape');
  await clickNode(p3, P.rozpocet);
  assert.ok(await routeReady(c3, `note/${P.rozpocet}`, 4000), '(5) off: a click opens');
  await p3.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-8

test('fr_grp_04_ac8_filters_types_and_size', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 980 });
  const core = await openVault(page, { previewMode: 'click' });
  await waitN(page, 25);
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'Rozpočet selected with its popover');
  await click(filtersBtn(page), 'Filters');
  await must(page.getByRole('dialog', { name: 'Filters', exact: true }), '(1) the dialog Filters');
  assert.equal((await focused(page)).name, 'All', '(1) the focus on All');
  assert.deepEqual(await typeRows(page), TYPE_ROWS, '(1) Types with the counts, in D-977\'s order');
  assert.ok(await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox').evaluateAll((es) => es.every((e) => (e as HTMLInputElement).checked || e.getAttribute('aria-checked') === 'true')), '(1) each ticked, Size nodes by links ticked');
  // (2) untick Tags
  const i0 = await callIndex(core);
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: /^Tags\b/ }).click();
  assert.deepEqual(await waitN(page, 19), ALL25.filter((k) => !k.startsWith('tag:')), '(2) 19 nodes, no tag node, behind the open popover');
  assert.equal(await edgesN(page), 18, '(2) 18 edges');
  assert.deepEqual(await vaultReqs(core, i0), [{ hiddenTypes: ['tag'] }], '(2) one graph_vault with Tags hidden');
  await must(page.locator('.graph-page [data-graph-filters-button]').filter({ hasText: '1' }), '(2) the pill 1');
  assert.equal(await page.locator('.graph-page [data-graph-filters-button]').first().evaluate((e) => {
    const ids = (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    return (e.getAttribute('aria-description') ?? ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' ')).trim();
  }), '1 type hidden', '(2) the description `1 type hidden`');
  await must(main(page).getByText('6 hidden', { exact: true }), '(2) `6 hidden` in the toolbar');
  await sleep(400);
  const fresh = await vaultLayoutInPage(page, await lastVaultResult(core), (await layoutSizeOf(page)) ?? { width: 1440, height: 900 });
  assert.deepEqual(withinTol(fresh.positions, await layoutPoints(page), 0.01), [], '(2) positions equal a fresh layout of the new answer (D-3366)');
  assert.equal(await page.locator('[data-graph-node][data-tag-key], [data-graph-node][data-type="tag"]').count(), 0, '(6) hidden nodes removed, not faded');
  assert.deepEqual((await drawn(page)).filter((n) => n.selected).map((n) => n.key), [nfc(P.rozpocet)], '(2) Rozpočet, still drawn, stays selected');
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: /^Tags\b/ }).click();
  await waitN(page, 25);
  await sleep(400);
  const fresh25 = await vaultLayoutInPage(page, await lastVaultResult(core), (await layoutSizeOf(page)) ?? { width: 1440, height: 900 });
  assert.deepEqual(withinTol(fresh25.positions, await layoutPoints(page), 0.01), [], '(2) ticking Tags again redraws fresh with the 25');
  // (3) None / All
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('button', { name: 'None', exact: true }).click();
  await must(allHiddenState(page), '(3) None: the all-hidden state');
  assert.equal(nfc(await allHiddenState(page).first().innerText()), 'All 25 objects are hidden by the type filter.', '(3) its text');
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('button', { name: 'All', exact: true }).click();
  await waitN(page, 25);
  // (4) size by links off
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: 'Size nodes by links', exact: true }).click();
  await sleep(400);
  assert.deepEqual((await markBoxes(page)).filter((b) => Math.abs(b.w - 10) > 0.5).map((b) => b.k), [], '(4) every dot 10 px');
  // (5) the hub
  const p2 = await page.context().newPage();
  await p2.setViewportSize({ width: 1440, height: 980 });
  const c2 = await openVault(p2, { hub: true });
  await waitN(p2, 1387, 20_000);
  await click(typeBox(p2, 'Tags'), 'Tags');
  await waitN(p2, 1381, 20_000);
  await sleep(600);
  const fh = await vaultLayoutInPage(p2, await lastVaultResult(c2), (await layoutSizeOf(p2)) ?? { width: 1440, height: 900 });
  assert.deepEqual(withinTol(fh.positions, await layoutPoints(p2), 0.01).length, 0, '(5) the hub without Tags: a fresh layout (D-3149)');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-9

const NOVY = 'Pages/Nový most.md';
const NOVY_TEXT = '---\nid: 01JBGR0000000000000000R040\ntype: page\ntitle: Nový most\n---\n[[Osamělá]] a [[Plán čtvrtletí]].\n';

test('fr_grp_04_ac9_live_updates_keep_places', async ({ page }) => {
  const core = await openVault(page, { previewMode: 'click', realTime: true });
  await waitN(page, 25);
  const before = await positions(page);
  // (1) a new note
  let i0 = await callIndex(core);
  await core.setFile(NOVY, NOVY_TEXT);
  assert.equal((await waitN(page, 26, 2000)).length, 26, '(1) within 2 s 26 nodes');
  assert.equal(await eventually(() => edgesN(page), (n) => n === 29, 2000), 29, '(1) 29 edges');
  assert.ok((await vaultHeadingText(page)).endsWith('· 26 objects'), '(1) the header `26 objects`');
  assert.equal((await markBoxes(page)).find((b) => b.k === nfc(P.osamela))?.step, 'small', '(1) Osamělá small');
  assert.deepEqual(withinTol(before, await positions(page), 0.5), [], '(1) every node drawn before keeps its position (± 0.5 px)');
  assert.ok((await vaultReqs(core, i0)).length <= 1, '(1) at most one graph_vault');
  // (2) Výdaje to the trash, selected
  await clickNode(page, P.vydaje);
  await must(previewOf(page, P.vydaje), '(2) Výdaje\'s popover');
  i0 = await callIndex(core);
  const text = (await core.files())[nfc(P.vydaje)];
  await core.setFile(`.trash/${P.vydaje}`, text ?? '', { silent: true });
  await core.setFile(P.vydaje, null);
  assert.equal((await waitN(page, 25, 2000)).includes(nfc(P.vydaje)), false, '(2) within 2 s Výdaje not drawn');
  assert.equal(await eventually(() => edgesN(page), (n) => n === 28, 2000), 28, '(2) 28 edges (E11 gone)');
  assert.ok(!(await seen(previewOf(page, P.vydaje), 300)), '(2) the popover is cleared');
  assert.ok(!(await drawn(page)).some((n) => n.selected), '(2) the selection is cleared');
  assert.ok((await vaultReqs(core, i0)).length <= 1, '(2) at most one graph_vault');
  // (3) rename Shrnutí → Souhrn
  const p0 = (await positions(page))[nfc(P.shrnuti)];
  const files = await core.files();
  for (const [k, v] of Object.entries(files)) if (v && v.includes('[[Shrnutí]]')) await core.setFile(k, v.split('[[Shrnutí]]').join('[[Souhrn]]'), { silent: true });
  await core.setFile('Pages/Souhrn.md', (files[nfc(P.shrnuti)] ?? '').replace(/^title: .*$/m, 'title: Souhrn'), { silent: true });
  await core.setFile(P.shrnuti, null, { silent: true });
  await core.emit('vault:changed', { paths: Object.keys(files).filter((k) => files[k]?.includes('[[Shrnutí]]')).concat(['Pages/Souhrn.md', nfc(P.shrnuti)]) });
  const named = await eventually(() => drawn(page), (ns) => ns.some((n) => n.key === nfc('Pages/Souhrn.md') && n.name === 'Souhrn, Page'), 2000);
  assert.ok(named.some((n) => n.key === nfc('Pages/Souhrn.md') && n.name === 'Souhrn, Page'), '(3) within 2 s the node is named `Souhrn, Page`');
  const p1 = (await positions(page))[nfc('Pages/Souhrn.md')];
  assert.ok(p0 && p1 && Math.abs(p0.x - p1.x) <= 0.5 && Math.abs(p0.y - p1.y) <= 0.5, '(3) at the same position (± 0.5 px)');
  // (4) template and trash
  i0 = await callIndex(core);
  const k0 = await keys(page);
  await core.setFile(P.sablona, '---\ntype: page\ntitle: Šablona\n---\n[[Plán čtvrtletí]]\n');
  await core.setFile(P.smazana, '---\ntype: page\ntitle: Smazaná\n---\n[[Plán čtvrtletí]]\n');
  await sleep(1200);
  assert.deepEqual(await keys(page), k0, '(4) nothing changes');
  assert.deepEqual(await core.writesTo(), [], 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-10

test('fr_grp_04_ac10_loading_error_empty_and_all_hidden', async ({ page }) => {
  const core = await startVault(page, { route: `note/${P.plan}`, realTime: true });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  await core.graphDelay(800);
  await page.evaluate(() => {
    (window as any).__seen = [];
    new MutationObserver(() => { if ([...document.querySelectorAll('[role="status"]')].some((e) => e.textContent?.includes('Building the graph…'))) (window as any).__seen.push(performance.now()); })
      .observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const t0 = await page.evaluate(() => performance.now());
  await openFromPalette(page);
  await must(loadingStatus(page), '(1) the loading state', 1500);
  const first = await page.evaluate(() => (window as any).__seen[0] as number);
  assert.ok(first - t0 >= 300 - 17, `(1) nothing before 300 ms (${Math.round(first - t0)} ms)`);
  assert.notEqual(await filtersBtn(page).first().getAttribute('aria-disabled'), 'true', '(1) Filters stays usable');
  await waitN(page, 25, 4000);
  assert.ok(!(await seen(loadingStatus(page), 200)), '(1) the answer replaces it');
  // (2) an error
  await core.graphDelay(0);
  await core.graphFail('Io');
  await click(typeBox(page, 'Tags'), 'Tags');
  await must(errorAlert(page), '(2) `Couldn\'t draw the graph. Try again.` as an alert');
  await core.graphFail(null);
  // (3) an empty vault
  const p2 = await page.context().newPage();
  await openVault(p2, { vault: EMPTY() });
  await must(emptyState(p2), '(3) `There are no objects in this vault yet.`');
  assert.equal(await emptyState(p2).first().evaluate((e) => e.closest('[role="status"]') !== null), true, '(3) in a status region');
  assert.equal(await p2.locator('.graph-page [data-graph-filters-button]').first().getAttribute('aria-disabled'), 'true', '(3) Filters aria-disabled');
  assert.ok((await vaultHeadingText(p2)).endsWith('· 0 objects'), '(3) the header `0 objects`');
  assert.equal(await p2.getByRole('alert').count(), 0, '(3) no error');
  await p2.close();
  // (4) every type hidden
  const p3 = await page.context().newPage();
  await openVault(p3, { vaultState: { hiddenTypes: TYPE_KEYS, sizeByLinks: true } });
  await must(allHiddenState(p3), '(4) the all-hidden state');
  await click(showAllTypes(p3), 'Show all types');
  assert.equal((await waitN(p3, 25)).length, 25, '(4) Show all types ticks every type');
  await p3.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-04 AC-18 (Mac)

test('fr_nav_04_ac18_graph_entry_after_queries', async ({ page }) => {
  const core = await startVault(page, { route: `note/${P.plan}` });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const e = await must(graphEntry(page), 'the sidebar entry a.entry[data-command="graph.vault"]');
  const labels = await sidebarLabels(page);
  const g = labels.indexOf('Graph');
  assert.ok(g > 0 && labels[g - 1] === 'Queries', `Graph directly after Queries: ${JSON.stringify(labels)}`);
  assert.ok(labels.indexOf('Trash') > g, 'and before Trash');
  assert.equal(await e.locator('[data-icon="graph"]').count(), 1, 'the network icon ([data-icon="graph"])');
  assert.equal(nfc((await e.innerText()).trim()), 'Graph', 'no count');
  assert.equal(await e.getAttribute('aria-current'), null, 'no aria-current on a note');
  await e.click();
  assert.ok(await routeReady(core, 'graph', 4000), 'a click opens graph');
  assert.equal(await e.getAttribute('aria-current'), 'page', 'aria-current="page" on graph');
  await runCommand(page, 'Go to queries');
  await sleep(400);
  assert.equal(await graphEntry(page).getAttribute('aria-current'), null, 'on no other route');
  const p2 = await page.context().newPage();
  await start(p2, { vault: null, frame: 'chooser' });
  await sleep(800);
  assert.equal(await p2.locator('a.entry[data-command="graph.vault"]').count(), 0, 'with no vault no entry');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-24 (Mac)

test('fr_nav_03_ac24_back_returns_to_the_vault_graph', async ({ page }) => {
  const core = await startVault(page, { route: `note/${P.plan}`, previewMode: 'click' });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  await click(graphEntry(page), 'Graph');
  await waitN(page, 25);
  await click(zoomIn(page), 'Zoom in');
  await click(zoomIn(page), 'Zoom in');
  const r = (await canvasRect(page))!;
  const empty = { x: r.l + 12, y: r.t + 12 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(empty.x + 25, empty.y + 15, { steps: 5 });
  await page.mouse.move(empty.x + 50, empty.y + 30, { steps: 5 });
  await page.mouse.up();
  await sleep(300);
  await clickNode(page, P.rozpocet);
  await sleep(200);
  const cam = { zoom: await zoomOf(page), at: await positions(page) };
  const i0 = await callIndex(core);
  await click(localGraphBtn(page), 'Local graph');
  assert.ok(await routeReady(core, `graph/${P.rozpocet}`, 4000), 'Rozpočet\'s local graph');
  await page.goBack();
  assert.ok(await routeReady(core, 'graph', 4000), 'Back: the route is graph');
  await waitN(page, 25);
  await sleep(300);
  assert.ok(Math.abs((await zoomOf(page)) - cam.zoom) <= 0.01, 'the zoom as before (± 0.01)');
  assert.deepEqual(withinTol(cam.at, await positions(page), 0.5), [], 'the camera as before (± 0.5 px)');
  assert.equal((await vaultReqs(core, i0)).length, 0, 'no new graph_vault');
  await page.goBack();
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Back again: Plán\'s note');
  await page.goForward();
  assert.ok(await routeReady(core, 'graph', 4000) && await seen(vaultHeading(page), 3000), 'Forward: graph');
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-23 (L5)

test('fr_sto_07_ac23_vault_graph_state_is_machine_local', async ({ page }) => {
  const full = { depth: 2, hiddenTypes: ['osoba'], sizeByLinks: false };
  const core = await startVault(page, { route: `note/${P.plan}`, fullState: full });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const before = await core.files();
  const u0 = await callIndex(core);
  await click(graphEntry(page), 'Graph');
  assert.equal((await waitN(page, 25)).length, 25, 'with no stored state every type is shown (graph.full\'s hiddenTypes don\'t apply)');
  assert.ok((await markBoxes(page)).some((b) => Math.abs(b.w - 14) <= 0.5), 'size by links on');
  await sleep(500);
  assert.equal((await uiGraphWrites(core, u0)).length, 0, 'opening writes nothing');
  const u1 = await callIndex(core);
  await click(typeBox(page, 'Tags'), 'Tags');
  await waitN(page, 19);
  await sleep(800);
  const w = await uiGraphWrites(core, u1);
  assert.equal(w.length, 1, 'exactly one ui_state_set');
  assert.deepEqual(w[0]?.vault, { hiddenTypes: ['tag'], sizeByLinks: true }, 'graph.vault = { hiddenTypes: ["tag"], sizeByLinks: true }');
  assert.deepEqual(w[0]?.full, full, 'graph.full unchanged');
  assert.equal(w[0]?.panel ?? null, null, 'graph.panel unchanged (none)');
  // zoom, pan and selection are never stored
  const u2 = await callIndex(core);
  await click(zoomIn(page), 'Zoom in');
  await clickNode(page, P.rozpocet);
  await sleep(800);
  assert.equal((await uiGraphWrites(core, u2)).length, 0, 'zoom and selection write nothing');
  assert.deepEqual(await storedGraph(core, 'vault'), { hiddenTypes: ['tag'], sizeByLinks: true }, 'graph.vault stored');
  assert.deepEqual(await storedGraph(core, 'full'), full, 'graph.full kept');
  // the vault graph's hiddenTypes don't apply to the local view
  const p2 = await page.context().newPage();
  await startVault(p2, { route: `graph/${P.plan}`, fullState: { depth: 1, hiddenTypes: [], sizeByLinks: true }, vaultState: { hiddenTypes: ['tag'], sizeByLinks: true } });
  assert.ok((await eventually(() => keys(p2), (k) => k.length === 10, 4000)).includes('tag:účty'), 'the local graph of Plán still draws #účty');
  await p2.close();
  const now = await core.files();
  assert.deepEqual(Object.keys(now).filter((k) => now[k] !== before[k]), [], 'no file under the vault changes');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-70 (L5)

test('fr_syn_06_ac70_vault_graph_tour_writes_nothing', async ({ page }) => {
  test.setTimeout(300_000);
  const core = await startVault(page, { route: `note/${P.plan}`, hub: true, realTime: true, previewMode: 'click' });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const before = await core.files();
  const u0 = await callIndex(core);
  await click(graphEntry(page), 'Graph (sidebar)');
  await waitN(page, 1387, 20_000);
  await openFromPalette(page);
  await pointAt(page, P.plan);
  await sleep(300);
  await clickNode(page, P.rozpocet);
  await page.keyboard.press('Escape');
  await click(zoomIn(page), 'Zoom in');
  await click(zoomOut(page), 'Zoom out');
  await click(fitBtn(page), 'Fit');
  const u1 = await callIndex(core);
  assert.equal((await uiGraphWrites(core, u0)).length, 0, 'opening, hover, click, zoom and Fit write no ui-state');
  await click(filtersBtn(page), 'Filters');
  const boxes = page.getByRole('dialog', { name: 'Filters' }).getByRole('group', { name: 'Types', exact: true }).getByRole('checkbox');
  for (let i = 0; i < (await boxes.count()); i++) { await boxes.nth(i).click(); await sleep(150); await boxes.nth(i).click(); await sleep(150); }
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: 'Size nodes by links', exact: true }).click();
  await sleep(200);
  await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: 'Size nodes by links', exact: true }).click();
  await page.keyboard.press('Escape');
  await waitN(page, 1387, 20_000);
  await clickNode(page, P.rozpocet);
  await click(localGraphBtn(page), 'Local graph');
  await routeReady(core, `graph/${P.rozpocet}`, 4000);
  await page.goBack();
  await page.setViewportSize({ width: 900, height: 640 });
  await sleep(600);
  await clickNode(page, P.zapis, { double: true });
  await routeReady(core, `note/${P.zapis}`, 4000);
  const writes = (await core.calls()).filter((c) => c.cmd === 'ui_state_set');
  const extra = (await uiGraphWrites(core, u1)).filter((g) => !g?.vault);
  assert.ok(writes.length > 0, 'the filter changes wrote ui-state');
  assert.deepEqual(extra, [], 'ui-state.json is written only by the filter and size changes (graph.vault)');
  assert.deepEqual(await core.writesTo(), [], 'no write command is sent');
  const now = await core.files();
  assert.deepEqual([...new Set([...Object.keys(before), ...Object.keys(now)])].filter((k) => before[k] !== now[k]), [], 'every vault file keeps its bytes');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-71

test('fr_ux_03_ac71_vault_graph_command_and_keys', async ({ page }) => {
  test.setTimeout(180_000);
  for (const route of [`note/${P.plan}`, 'type/projekt', 'search', 'tag/nápad', 'settings/sync']) {
    const p = await page.context().newPage();
    await startVault(p, { route });
    await sleep(1200);
    const e = await paletteEntry(p, 'Open graph of the vault');
    assert.ok(e.listed && !e.disabled, `${route}: the palette lists Open graph of the vault`);
    assert.ok(!/[⌘⇧⌥⌃]/.test(e.text), `${route}: with no shortcut (${e.text})`);
    await p.close();
  }
  const c2 = await startVault(page, { route: `note/${P.plan}`, previewMode: 'click' });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  await page.keyboard.press('Meta+Shift+g');
  assert.ok(await routeReady(c2, `graph/${P.plan}`, 4000), '⇧⌘G still runs Open graph (the local graph)');
  await page.goBack();
  await openFromPalette(page);
  assert.ok(await routeReady(c2, 'graph', 4000), 'the command opens graph');
  await waitN(page, 25);
  // AP-2713: on graph, Open graph disabled with `Open an object first`; Depth / Recenter not listed; ⇧⌘G does nothing
  const og = await paletteEntry(page, 'Open graph');
  assert.ok(og.listed && og.disabled && og.text.includes('Open an object first'), `Open graph is listed disabled with \`Open an object first\`: ${JSON.stringify(og)}`);
  for (const t of ['Graph: Depth 1', 'Graph: Depth 2', 'Graph: Depth 3', 'Graph: Recenter']) assert.equal((await paletteEntry(page, t)).listed, false, `${t} is not listed on graph`);
  await page.keyboard.press('Meta+Shift+g');
  await sleep(400);
  assert.ok(await seen(vaultHeading(page), 500), '⇧⌘G on graph does nothing');
  // Tab: Filters, then the canvas (the most-connected node, Plán)
  await (await must(vaultHeading(page), 'h1')).first().evaluate((e) => { (e as HTMLElement).tabIndex = -1; (e as HTMLElement).focus(); });
  let stops: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    stops.push(f.key ?? f.name);
    if (f.key) break;
  }
  const fi = stops.indexOf('Filters');
  assert.ok(fi >= 0 && stops[stops.length - 1] === nfc(P.plan) && fi < stops.length - 1, `Tab reaches Filters, then the canvas on Plán: ${JSON.stringify(stops)}`);
  assert.deepEqual(await tabStops(page), [nfc(P.plan)], 'one tab stop, the most-connected node');
  await page.keyboard.press('ArrowRight');
  const moved = (await focused(page)).key;
  assert.ok(moved && moved !== nfc(P.plan), 'the arrows move between nodes');
  await page.keyboard.press('Enter');
  await sleep(200);
  assert.ok((await drawn(page)).some((n) => n.selected && n.key === moved), '⏎ selects in click mode');
  await page.keyboard.press('Alt+Space');
  await must(previewDialogs(page), '⌥Space previews');
  await page.keyboard.press('Escape');
  await sleep(150);
  if (await seen(previewDialogs(page), 200)) { await page.keyboard.press('Escape'); await sleep(150); }
  assert.ok(!(await drawn(page)).some((n) => n.selected), 'Esc clears the selection');
  assert.notEqual((await focused(page)).tag, 'h1', 'the focus stays in the graph on that Esc');
  await page.keyboard.press('Escape');
  await sleep(150);
  assert.equal((await focused(page)).tag, 'h1', 'a second Esc moves the focus to the h1');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-45

test('fr_ux_08_ac45_vault_graph_for_voiceover', async ({ page }) => {
  const core = await openVault(page, { previewMode: 'click' });
  await waitN(page, 25);
  const c = await must(main(page).getByRole('group', { name: 'Graph of the vault: 25 objects', exact: true }), 'the group `Graph of the vault: 25 objects`');
  const help = await page.evaluate(async () => (await import('/src/i18n/catalog.ts' as string)).t('graph.canvas.help'));
  assert.equal(await c.first().evaluate((e) => {
    const ids = (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    return (e.getAttribute('aria-description') ?? ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim();
  }), help, 'graph.canvas.help as its description');
  const by = Object.fromEntries((await drawn(page)).map((n) => [n.key, n.name]));
  assert.equal(by[nfc(P.plan)], 'Plán čtvrtletí, Page', 'Plán\'s name');
  assert.equal(by[nfc(P.rozpocet)], 'Rozpočet 2027, Projekt', 'Rozpočet\'s name');
  assert.equal(await nodeDescription(page, P.plan), '9 connections. 1 of 25.', 'Plán first (degree 9)');
  assert.equal(await nodeDescription(page, P.rozpocet), '6 connections. 2 of 25.', 'Rozpočet second (degree 6, title before Zápis)');
  assert.equal(await nodeDescription(page, P.zapis), '6 connections. 3 of 25.', 'Zápis third');
  assert.equal(await nodeDescription(page, P.shrnuti), '4 connections. 4 of 25.', 'Shrnutí fourth');
  assert.equal((await docOrder(page))[0], nfc(P.plan), 'document order starts with Plán (AP-2713)');
  const e = await must(graphEntry(page), 'the sidebar entry');
  assert.equal(await e.getAttribute('aria-current'), 'page', 'the entry carries aria-current');
  assert.equal(nfc(await e.innerText()).trim(), 'Graph', 'named Graph');
  const axe = async () => page.evaluate(async () => {
    const r = await (window as any).axe.run(document);
    return r.violations.flatMap((x: any) => x.nodes.map((n: any) => `${x.id} ${n.target.join(' ')}`));
  });
  await axeContrast(page);
  assert.deepEqual((await axe()).filter((v: string) => !v.includes('data-dimmed') && !axeKnown(v)), [], 'axe: no violation on graph');
  await clickNode(page, P.rozpocet);
  await must(PREVIEW('Rozpočet 2027')(page), 'the dialog `Preview: Rozpočet 2027`');
  await contrastWhenSettled(page, null); // D-3375: once the popover has faded in, as graph_gp_preview's check does
  assert.deepEqual((await axe()).filter((v: string) => !v.includes('data-dimmed') && !axeKnown(v)), [], 'axe: no violation with the popover');
  await page.keyboard.press('Escape');
  // Reduce motion: no animated transition on a filter change or a live update
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click(typeBox(page, 'Tags'), 'Tags');
  await sleep(50);
  const anims = () => page.evaluate(() => (document.getAnimations?.() ?? []).filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target?.closest?.('[data-graph-canvas]')).length);
  assert.equal(await anims(), 0, 'Reduce motion: no animation on a filter change');
  await core.setFile('Pages/Nový most.md', '---\ntype: page\ntitle: Nový most\n---\n[[Osamělá]]\n');
  await sleep(150);
  assert.equal(await anims(), 0, 'nor on a live update');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-40 (Mac)

for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac40_vault_graph_in_both_themes_${theme}`, async ({ page }) => {
    const check = async (how: string) => {
      const v = (await axeContrast(page)).filter((t) => !t.includes('data-dimmed'));
      const notDimmed = await page.evaluate((ts) => ts.filter((t) => { const e = document.querySelector(t); return !e || !e.closest('[data-dimmed="true"]'); }), v);
      assert.deepEqual(notDimmed, [], `${theme}, ${how}: axe color-contrast outside [data-dimmed="true"]`);
      assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${how}: no colour from the other theme`);
    };
    const core = await openVault(page, { theme, previewMode: 'click' });
    await waitN(page, 25);
    await check('graph at rest');
    const e = await must(graphEntry(page), 'the sidebar entry');
    const look = await e.evaluate((el) => { const s = getComputedStyle(el); return { fw: s.fontWeight, bg: s.backgroundColor, bl: s.borderLeftWidth, cls: el.className }; });
    const other = await sidebar(page).locator('a.entry[data-command="queries.go"]').evaluate((el) => { const s = getComputedStyle(el); return { fw: s.fontWeight, bg: s.backgroundColor, bl: s.borderLeftWidth }; });
    assert.ok(look.cls.includes('current') && (look.fw !== other.fw || look.bg !== other.bg || look.bl !== other.bl), `${theme}: the current Graph entry is told apart by more than colour`);
    await clickNode(page, P.rozpocet);
    await must(PREVIEW('Rozpočet 2027')(page), 'the popover');
    await check('Rozpočet selected with its popover');
    await page.keyboard.press('Escape');
    await click(filtersBtn(page), 'Filters');
    await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: /^Tags\b/ }).click();
    await waitN(page, 19);
    await check('Filters with Tags hidden');
    await page.keyboard.press('Escape');
    await core.graphDelay(1500);
    await page.getByRole('dialog', { name: 'Filters' }).getByRole('checkbox', { name: /^Tags\b/ }).click().catch(async () => { await click(typeBox(page, 'Tags'), 'Tags'); });
    await must(loadingStatus(page), 'the loading state', 2000);
    await check('loading');
    await core.graphDelay(0);
    const p2 = await page.context().newPage();
    await openVault(p2, { theme, vault: EMPTY() });
    await must(emptyState(p2), 'the empty state');
    const v = (await axeContrast(p2));
    assert.deepEqual(v, [], `${theme}, empty: axe color-contrast`);
    assert.deepEqual(await colourLeaks(p2, theme), [], `${theme}, empty: no colour from the other theme`);
    await p2.close();
  });
}

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-37 (L5)

test('nfr_oth_02_ac37_vault_graph_strings', async ({ page }) => {
  const wrapped = async (how: string) => {
    const leaks = await page.evaluate(() => {
      const out: string[] = [];
      const user = (e: Element | null) => !!e?.closest('[data-user-content], [data-graph-label], [data-vault-name]');
      const roots = [...document.querySelectorAll('main, nav[aria-label="Sidebar"], [role="dialog"], [role="status"], [role="alert"]')];
      for (const r of roots) {
        const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const t = (n.textContent ?? '').trim();
          const p = n.parentElement;
          if (!t || !/\p{L}/u.test(t) || !p || user(p) || p.closest('[data-graph-node]') || p.getClientRects().length === 0) continue;
          if (!p.closest('[data-graph-page], nav[aria-label="Sidebar"] a.entry[data-command="graph.vault"], [role="dialog"]')) continue;
          const own = (p.textContent ?? '').trim();
          if (!/^⟦[\s\S]*⟧$/.test(own) && !/⟦[\s\S]*⟧/.test(t)) out.push(t.slice(0, 60));
        }
      }
      return [...new Set(out)];
    });
    // the vault name and titles and type names are user content
    assert.deepEqual(leaks.filter((t) => !['Graf', 'Plán čtvrtletí', 'Rozpočet 2027', 'Projekt'].includes(t)), [], `${how}: every string inside ⟦ ⟧`);
  };
  await openVault(page, { prelude: pseudoLocale, previewMode: 'click' } as any);
  await waitN(page, 25);
  await wrapped('graph');
  const name = await vaultCanvas(page).first().getAttribute('aria-label');
  assert.match(name ?? '', /^⟦Graph of the vault: 25 objects⟧$/, 'the canvas name wrapped');
  await clickNode(page, P.rozpocet);
  await must(previewDialogs(page), 'the popover');
  await wrapped('the popover');
  await page.keyboard.press('Escape');
  await page.locator('.graph-page [data-graph-filters-button]').first().click();
  await wrapped('Filters');
  await page.getByRole('dialog').getByRole('button', { name: /None/ }).click();
  await must(main(page).getByText(/All .* hidden by the type filter/), 'the all-hidden state');
  await wrapped('all hidden');
});
