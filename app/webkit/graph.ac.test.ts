// Slice G1, L5 (WebKit + fake core): the full view `graph/<path>` (docs/acceptance/graph.md R108…R113): the route,
// opening and history (FR-GRP-01 AC-10…AC-12, AC-14), edges and their lines (AC-3), the cap and its banners (AC-15…
// AC-17), labels and layout (AC-18, AC-19), loading and cancelling (AC-9, AC-24), Czech names (AC-26), the narrow
// window (AC-27), filters (FR-GRP-02 AC-1…AC-6), click and double-click (FR-GRP-03), icons, labels and zoom (FR-GRP-05
// AC-1…AC-3), the preview column (FR-GRP-06 AC-1…AC-4), node sizes (FR-GRP-07), tag nodes (FR-GRP-08 AC-1…AC-3), no
// writes (FR-SYN-06 AC-38), commands (FR-UX-03 AC-20) and strings (NFR-OTH-02 AC-12). Interface
// docs/contracts/v1-graph.md §2…§8 (fake core `graph_neighbourhood` with `graphDelay`, `graphNotReady`, `graphCalls`)
// and v1-previews.md §3, §7 (the preview in the column). Fixture tests/fixtures/vaults/graph (its README, the hub of
// make-hub.mjs). Written from the ACs and the contracts only (D-61). Every lookup goes through `must`/`seen` and
// node:assert, so a missing element is an AssertionError (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { r270Check } from './graph-labels-helpers';
import { canvasSize, dotOf, offCentre, offPlaces, sharedLayout } from './graph-clusters-helpers';
import { CENTRE_DOT } from '../test/graph-clusters-data';
import {
  NFD, P, TITLE, allBtn, atDepth, banner, callsOf, canvas, canvasCentre, centerHereBtn, checked, click, clickEmpty, clickNode, depthBtn,
  depthGroup, drawn, drawnEdges, drawnKeys, edgeStyle, eventually, closeFilters, filters, filtersBtn, openFilters, fitBtn, flat, fullState, graphHeading, graphRoute, graphVault,
  headingIs, headingText, hiddenStatus, isDisabled, loadingStatus, main, mainName, mainText, marks, must, nfc, nodeAt,
  nodeOf, nodePaint, noneBtn, opacity, openBtn, openGraph, pairOf, positions, pressed, previewCol, previewDialogs, previewOf, recenterBtn, routeReady, runCommand,
  lastGraphResult, markBoxes, samePlaces, seen, sizeBox, sleep, startGraph, tagNode, textOf, titleTab, tokenColour, typeBox, typeRows, typesGroup, ui, uiWrites,
  closeCovering, waitDrawn, zoomIn, zoomOut, absent, READMEROWS, VAULT_PATH, markBox, tagSwatchProblems, tagLabel, tagMark,
} from './graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

/** Plán at depth 2: every pair and its R108 style (fixture README, E1…E18, E21, E22, E24…E27; slice GT: through tags). */
const EDGES_D2: [string, string, string][] = [
  [P.plan, P.rozpocet, 'relation'], [P.plan, P.zapis, 'link'], [P.plan, P.shrnuti, 'embed'], [P.plan, P.graf, 'embed'], [P.plan, P.ukol, 'embed'],
  [P.plan, P.den, 'link'], [P.plan, 'tag:účty', 'tag'], [P.plan, 'tag:nápad', 'tag'], [P.recept, P.plan, 'link'], [P.rozpocet, P.jana, 'relation'],
  [P.rozpocet, P.vydaje, 'relation'], [P.rozpocet, 'tag:účty', 'tag'], [P.rozpocet, 'tag:finance', 'tag'], [P.zapis, P.jana, 'relation'],
  [P.zapis, P.petr, 'relation'], [P.zapis, P.rozpocet, 'embed'], [P.zapis, P.smlouva, 'embed'], [P.zapis, 'tag:cestování', 'tag'],
  [P.shrnuti, 'tag:archiv', 'tag'], [P.bez, P.shrnuti, 'link'], [P.chybna, P.shrnuti, 'link'],
  [P.faktury, 'tag:účty', 'link'], [P.vylet, P.petr, 'link'], [P.vylet, 'tag:nápad', 'tag'],
];

async function depth(page: Page, d: 1 | 2 | 3, n: number) {
  await click(depthBtn(page, d), `depth ${d}`);
  const k = await waitDrawn(page, n, 4000);
  assert.equal(k.length, n, `depth ${d}: ${n} nodes drawn (got ${k.length})`);
}
const navCalls = async (core: Awaited<ReturnType<typeof startGraph>>) => (await callsOf(core, 'nav_opened')).length;

// ------------------------------------------------------------------------------------------------ FR-GRP-01: route, opening, history

test('fr_grp_01_ac10_graph_route_title_and_nfc', async ({ page }) => {
  const core = await startGraph(page, { route: `graph/${NFD(P.plan)}` });
  await must(graphHeading(page), 'the full view of Plán from an NFD route', 8000);
  assert.ok(await headingIs(page, 'Local graph of Plán čtvrtletí · 10 objects'), `heading: ${await headingText(page)}`);
  await must(titleTab(page, 'Graph · Plán čtvrtletí'), 'the title bar\'s tab `Graph · Plán čtvrtletí`');
  assert.ok(await routeReady(core, graphRoute(P.plan)), 'route-ready for the NFC route');
  assert.ok(!(await marks(core)).some((m) => m.includes(NFD('Plán'))), 'no route is recorded in NFD');
  assert.equal(await navCalls(core), 0, 'showing the graph calls nav_opened zero times (D-138)');
  assert.ok(!(await seen(page.getByRole('complementary', { name: 'Context panel' }), 500)), 'no right panel on the graph route (D-988)');
  await page.keyboard.press('Meta+Backslash');
  await sleep(300);
  assert.ok(!(await seen(page.getByRole('complementary', { name: 'Context panel' }), 300)), '⌘\\ does nothing there');
  await depth(page, 2, 21);
  const s = (await core.uiState()) as any;
  assert.deepEqual(Object.keys(s?.vaults ?? {}), [nfc(VAULT_PATH)], 'the `vaults` key is the NFC vault path (D-993)');
});

test('fr_grp_01_ac11_cmd_shift_g_and_palette_open_the_full_view', async ({ page }) => {
  const core = await startGraph(page, { at: P.plan });
  await eventually(() => mainName(page), (n) => n === 'Plán čtvrtletí', 5000);
  await page.keyboard.press('Meta+Shift+g');
  await must(graphHeading(page), '⌘⇧G opens the full view', 5000);
  assert.ok(await routeReady(core, graphRoute(P.plan)), 'graph/Pages/Plán čtvrtletí.md');
  await page.keyboard.press('Meta+BracketLeft');
  assert.equal(await eventually(() => mainName(page), (n) => n === 'Plán čtvrtletí', 3000), 'Plán čtvrtletí', 'Back returns to the note (a history entry, D-970)');
  await runCommand(page, 'Open graph');
  await must(graphHeading(page), 'the palette\'s `Open graph`', 5000);
});

for (const [route, target] of [['daily/2026-10-07', P.den], [`tag/${encodeURIComponent('účty')}`, P.fUcty], [`note/${P.graf}`, P.graf]] as const) {
  test(`fr_grp_01_ac11_cmd_shift_g_and_palette_open_the_full_view_from_${route.split('/')[0]}`, async ({ page }) => {
    const core = await startGraph(page, { route });
    await sleep(800);
    await page.keyboard.press('Meta+Shift+g');
    await must(graphHeading(page), `⌘⇧G on ${route}`, 5000);
    assert.ok(await routeReady(core, graphRoute(target)), `opens graph/${target}`);
  });
}

for (const route of ['daily/2026-10-30', 'tag/n%C3%A1pad', 'new/page', 'search', 'tasks', 'type/page']) {
  test(`fr_grp_01_ac11_cmd_shift_g_and_palette_open_the_full_view_disabled_on_${route.replace(/[^a-z0-9-]+/gi, '_')}`, async ({ page }) => {
    const core = await startGraph(page, { route });
    await sleep(800);
    await page.keyboard.press('Meta+k');
    await must(page.getByRole('dialog', { name: 'Command palette' }), 'the palette');
    await page.getByRole('combobox', { name: 'Command query' }).fill('Open graph');
    const opt = await must(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').filter({ hasText: 'Open graph' }), '`Open graph` listed');
    assert.equal(await opt.getAttribute('aria-disabled'), 'true', `Open graph is aria-disabled on ${route} (D-987)`);
    await page.keyboard.press('Escape');
    const before = (await marks(core)).length;
    await page.keyboard.press('Meta+Shift+g');
    await sleep(500);
    assert.ok(!(await marks(core)).slice(before).some((m) => m.startsWith('route-ready:graph/')), '⌘⇧G does nothing');
    assert.ok(!(await seen(page.getByRole('alertdialog'), 300)), 'and shows no error');
  });
}

test('fr_grp_01_ac12_center_here_and_recenter_push_history', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  assert.equal(await isDisabled(recenterBtn(page)), true, 'Recenter is aria-disabled with nothing selected (D-984)');
  await clickNode(page, P.plan);
  assert.equal(await isDisabled(recenterBtn(page)), true, 'and with the centre selected');
  await clickNode(page, P.rozpocet);
  await click(centerHereBtn(page), 'Center graph here');
  assert.ok(await headingIs(page, 'Local graph of Rozpočet 2027 · 7 objects'), `heading after centring: ${await headingText(page)}`);
  await must(titleTab(page, 'Graph · Rozpočet 2027'), 'tab title');
  assert.ok(await routeReady(core, graphRoute(P.rozpocet)), 'route graph/Projekty/Rozpočet 2027.md');
  assert.deepEqual(await drawnKeys(page), [P.plan, P.rozpocet, P.zapis, P.jana, P.vydaje, 'tag:účty', 'tag:finance'].map(nfc).sort(), 'depth 1 of Rozpočet');
  assert.ok(!(await drawn(page)).some((n) => n.selected), 'nothing is selected after centring (D-983)');
  await page.keyboard.press('Meta+BracketLeft');
  assert.ok(await headingIs(page, 'Local graph of Plán čtvrtletí · 10 objects'), 'Back returns to Plán');
  await page.keyboard.press('Meta+BracketRight');
  assert.ok(await headingIs(page, 'Local graph of Rozpočet 2027 · 7 objects'), 'Forward to Rozpočet');
  await page.keyboard.press('Meta+BracketLeft');
  assert.ok(await headingIs(page, 'Local graph of Plán čtvrtletí · 10 objects'), 'Back again');
  await clickNode(page, P.rozpocet);
  await click(recenterBtn(page), 'Recenter with Rozpočet selected');
  assert.ok(await headingIs(page, 'Local graph of Rozpočet 2027 · 7 objects'), 'Recenter does the same');
});

test('fr_grp_01_ac14_depth_defaults_to_one_and_is_remembered', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan);
  assert.equal(await pressed(depthBtn(page, 1)), 'true', 'depth 1 pressed with no stored state (D-905)');
  assert.equal((await uiWrites(core)).length, 0, 'nothing written on open');
  await depth(page, 2, 21);
  assert.equal(await pressed(depthBtn(page, 2)), 'true', 'depth 2 pressed');
  assert.equal((await uiWrites(core)).length, 1, 'one ui_state_set for the change');
  assert.equal((await fullState(core))?.depth, 2, 'graph.full.depth = 2 for this vault (D-993)');
  assert.equal(await core.writes(), 0, 'no vault write (FR-SYN-06 AC-38)');
  // The next graph, any centre, in a new page with the stored state: depth 2; another vault: depth 1.
  const p2 = await browser.newPage();
  await openGraph(p2, P.den, { uiState: (await core.uiState())! });
  assert.equal(await pressed(depthBtn(p2, 2)), 'true', 'the next graph starts at depth 2');
  await p2.close();
  const p3 = await browser.newPage();
  const other = { ...graphVault(), name: 'Jiný' };
  await openGraph(p3, P.plan, { vault: other, uiState: (await core.uiState())! });
  assert.equal(await pressed(depthBtn(p3, 1)), 'true', 'a second vault still starts at depth 1');
  await p3.close();
  for (const bad of [7, 'dva', null]) {
    const p4 = await browser.newPage();
    const c4 = await openGraph(p4, P.plan, { graph: { depth: bad } });
    assert.equal(await pressed(depthBtn(p4, 1)), 'true', `a stored depth ${JSON.stringify(bad)} reads as 1`);
    assert.equal((await uiWrites(c4)).length, 0, 'and isn\'t rewritten');
    await p4.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01: edges, cap, labels, layout

test('fr_grp_01_ac3_one_edge_per_pair_one_style', async ({ page }) => {
  await openGraph(page, P.plan);
  await depth(page, 2, 21);
  const all = await drawnEdges(page);
  assert.equal(all.length, 24, `24 [data-graph-edge] at depth 2 (got ${all.length})`);
  assert.equal(new Set(all.map((e) => e.pair)).size, 24, 'one per pair');
  const muted = await tokenColour(page, 'muted');
  for (const [a, b, style] of EDGES_D2) {
    const e = pairOf(all, a, b);
    // D-1177: `data-style` stays as data (the strongest visible kind); nothing draws from it.
    assert.equal(e?.style, style, `${a} – ${b}: data-style ${style}`);
    const cs = await edgeStyle(page, a, b);
    assert.ok(cs, `${a} – ${b}: computed style`);
    // GR-1 (R244; D-2832, D-2847): every edge is one 1 px solid line in --muted (was 1.5 px, D-1167).
    assert.equal(parseFloat(cs!.width), 1, `${a} – ${b}: 1 px`);
    assert.ok(cs!.dash === 'none' || cs!.dash === '', `${a} – ${b}: solid`);
    assert.equal(cs!.stroke, muted, `${a} – ${b}: --muted`);
  }
  const arrows = await canvas(page).evaluate((svg) => svg.querySelectorAll('marker, [marker-start], [marker-end]').length
    + [...svg.querySelectorAll('[data-graph-edge]')].filter((e) => { const s = getComputedStyle(e); return (s.markerStart && s.markerStart !== 'none') || (s.markerEnd && s.markerEnd !== 'none'); }).length);
  assert.equal(arrows, 0, 'no arrowheads (D-902)');
});

test('fr_grp_01_ac15_cap_keeps_the_most_connected_150', async ({ page }) => {
  const core = await openGraph(page, P.rozcestnik, { vault: graphVault({ hub: true }) });
  assert.equal((await waitDrawn(page, 41, 6000)).length, 41, 'depth 1: 41 nodes');
  assert.ok(!(await seen(banner(page), 500)), 'no banner at depth 1');
  // Slice GT (R262, D-3141): every object up to 1,000 is drawn, so depth 2 is whole; the cap shows at depth 3.
  await depth(page, 2, 161);
  assert.equal((await drawnEdges(page)).length, 160, '160 edges');
  assert.ok(!(await seen(banner(page), 500)), 'no line at depth 2');
  await depth(page, 3, 1000);
  assert.equal((await drawnEdges(page)).length, 999, '999 edges');
  const keys = await drawnKeys(page);
  for (let n = 1; n <= 40; n++) assert.ok(keys.includes(nfc(`Pages/Hub/Uzel ${String(n).padStart(2, '0')}-c.md`)), `Uzel ${n}-c is drawn`);
  assert.ok(await headingIs(page, 'Local graph of Rozcestník · 1,000 of 1,361 objects'), `heading: ${await headingText(page)}`);
  assert.ok(flat(await textOf(banner(page))).includes('Showing 1,000 of 1,361 · most connected first'), `the line: ${await textOf(banner(page))}`);
  await must(main(page).getByRole('button', { name: 'Filter types…', exact: true }), '`Filter types…`');
  assert.ok(!(await seen(main(page).getByRole('button', { name: 'Show all', exact: true }), 300)), 'no `Show all`');
  await click(main(page).getByRole('button', { name: 'Filter types…', exact: true }), 'Filter types…');
  assert.equal(await page.evaluate(() => (document.activeElement?.textContent ?? '').trim()), 'All', 'the focus moves to the Types `All` button');
  await page.keyboard.press('Escape'); // D-3155: the filters stand over the line; Esc closes them
  await click(main(page).getByRole('button', { name: 'Depth 2 · 161', exact: true }), '`Depth 2 · 161`');
  assert.equal((await waitDrawn(page, 161, 6000)).length, 161, 'back at depth 2');
  assert.equal((await fullState(core))?.depth, 2, 'and remembered');
});

test('fr_grp_01_ac16_show_all_once_and_not_above_1000', async ({ page, browser }) => {
  const vault = graphVault({ hub: true });
  const core = await openGraph(page, P.rozcestnik, { vault });
  // Slice GT (D-3141): no `Show all`; depth 2 is drawn whole without asking.
  await depth(page, 2, 161);
  assert.equal((await drawnEdges(page)).length, 160, '160 edges');
  assert.ok(!(await seen(main(page).getByRole('button', { name: 'Show all', exact: true }), 300)), 'no `Show all` at depth 2');
  assert.ok(!JSON.stringify(await core.uiState()).includes('showAll'), 'ui-state.json holds no show-all value');
  await depth(page, 3, 1000);
  await must(main(page).getByRole('button', { name: 'Depth 2 · 161', exact: true }), '`Depth 2 · 161`');
  assert.ok(!(await seen(main(page).getByRole('button', { name: 'Show all', exact: true }), 300)), 'no `Show all` above 1,000');
  assert.deepEqual([...new Set(((await core.graphCalls()) as any[]).map((r) => r.showAll))], [false], 'no request asks for all');
  const p2 = await browser.newPage();
  await openGraph(p2, P.rozcestnik, { vault, region: 'cs', uiState: (await core.uiState())! });
  await waitDrawn(p2, 1000, 8000);
  assert.ok(flat(await textOf(banner(p2))).replace(/\s/g, ' ').includes('Showing 1 000 of 1 361'), `the region's grouping in \`cs\`: ${await textOf(banner(p2))}`);
  await p2.close();
});

test('fr_grp_01_ac17_depth_one_is_never_cut', async ({ page }) => {
  await openGraph(page, P.siroky, { vault: graphVault({ hub: true }) });
  assert.equal((await waitDrawn(page, 161, 6000)).length, 161, 'depth 1: all 161 nodes');
  assert.equal((await drawnEdges(page)).length, 160, '160 edges');
  assert.ok(!(await seen(banner(page), 500)), 'no banner');
  // GR-1 (R243; D-2848, D-2856): no label-by-count rule; labels by priority, never overlapping, the centre's always shown.
  // D-3363 (graph-vault.md R270; AC-Test-Change approved by the owner): in dot mode only the centre's label at rest.
  assert.deepEqual(await r270Check(page, { centre: P.siroky }), [], 'labels follow R270 (only the centre\'s at rest)');
  // Slice GT (D-3141): depth 2 has 241 objects, all drawn.
  await depth(page, 2, 241);
  assert.ok(!(await seen(banner(page), 500)), 'no line at depth 2');
});

test('fr_grp_01_ac19_seeded_layout_centre_pinned_at_rest', async ({ page, browser }) => {
  const net: string[] = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://localhost')) net.push(r.url()); });
  const core = await openGraph(page, P.plan);
  // Slice GC (D-3425, D-3432, D-3437; AC-Test-Change approved by the owner): up to 14 nodes the centre is at the canvas's
  // centre, above 14 the box round all marks is; the nodes rest after the final picture's mark `graph-settled`.
  await waitDrawn(page, 10);
  const c = await canvasCentre(page);
  const pos1 = await positions(page);
  assert.ok(c && pos1[nfc(P.plan)] && Math.abs(pos1[nfc(P.plan)].x - c.x) <= 0.5 && Math.abs(pos1[nfc(P.plan)].y - c.y) <= 0.5, `depth 1: the centre at the canvas centre: ${JSON.stringify(pos1[nfc(P.plan)])} / ${JSON.stringify(c)}`);
  const settled = async () => (await marks(core)).filter((m) => m === 'graph-settled').length;
  const n0 = await eventually(settled, (n) => n > 0, 3000);
  assert.ok(n0 > 0, 'depth 1: the graph-settled mark');
  await depth(page, 2, 21);
  assert.ok((await eventually(settled, (n) => n > n0, 5000)) > n0, 'depth 2: the graph-settled mark');
  assert.ok((await marks(core)).includes('graph-ready'), 'graph-ready mark');
  assert.equal(await offCentre(page), null, 'depth 2: the box round all marks at the canvas centre (± 2 px)');
  const pos = await positions(page);
  const samples: Record<string, { x: number; y: number }>[] = [];
  for (let i = 0; i < 30; i++) { samples.push(await positions(page)); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))); }
  for (const s of samples) assert.deepEqual(samePlaces(samples[0], s, 0), [], 'no node moves after graph-settled');
  const p2 = await browser.newPage();
  await openGraph(p2, P.plan, { graph: { depth: 2 } });
  await waitDrawn(p2, 21);
  assert.deepEqual(samePlaces(pos, await positions(p2), 0.01), [], 'the same positions in a second page load (± 0.01 px)');
  await p2.close();
  for (const reduce of ['reduce', 'no-preference'] as const) {
    const p3 = await browser.newPage();
    await p3.emulateMedia({ reducedMotion: reduce });
    await openGraph(p3, P.plan);
    await waitDrawn(p3, 10);
    const a = await positions(p3);
    await sleep(500);
    assert.deepEqual(samePlaces(a, await positions(p3), 0), [], `at rest at the first paint (${reduce})`);
    await p3.close();
  }
  assert.ok(!JSON.stringify(await core.uiState()).match(/"x"|positions/), 'positions aren\'t stored (D-913)');
  assert.deepEqual(net, [], 'no network request (NFR-SEC-01)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01: loading, cancel

/** Records, in the page, when the loading text first appears (Date.now) — before the app's scripts run. */
async function watchLoading(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__loadingSeen = [] as number[];
    const check = () => { if ((document.body?.textContent ?? '').includes('Building the graph…') || document.querySelector('[data-graph-skeleton]')) w.__loadingSeen.push(Date.now()); };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

test('fr_grp_01_ac24_loading_state_after_300_ms', async ({ page }) => {
  await watchLoading(page);
  const core = await openGraph(page, P.plan, { realTime: true });
  await waitDrawn(page, 10);
  await core.graphDelay(250);
  await page.evaluate(() => { (window as any).__loadingSeen = []; });
  await click(depthBtn(page, 2), 'depth 2');
  assert.equal((await waitDrawn(page, 21, 3000)).length, 21, 'the graph appears when the 250 ms answer arrives');
  assert.deepEqual(await page.evaluate(() => (window as any).__loadingSeen.length), 0, 'no loading element at any time for 250 ms');
  await core.graphDelay(800);
  await page.evaluate(() => { (window as any).__loadingSeen = []; });
  const n0 = (await core.graphCalls()).length;
  await click(depthBtn(page, 3), 'depth 3');
  await must(loadingStatus(page), 'the loading state', 1500);
  const calls = await callsOf(core, 'graph_neighbourhood');
  const sent = calls[calls.length - 1]?.at ?? 0;
  const first = await page.evaluate(() => (window as any).__loadingSeen[0] as number);
  assert.ok(first - sent >= 300 - 17, `loading appears no earlier than 300 ms after the request (± 1 frame): ${first - sent} ms`);
  assert.equal(await isDisabled(depthBtn(page, 1)), false, 'depth buttons stay enabled');
  assert.equal((await waitDrawn(page, 23, 3000)).length, 23, 'replaced by the graph');
  assert.ok((await core.graphCalls()).length > n0, 'one more request');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click(depthBtn(page, 1), 'depth 1');
  await click(depthBtn(page, 2), 'depth 2 with Reduce motion');
  await must(loadingStatus(page), 'the loading state again', 1500);
  const anims = await page.evaluate(() => (document.getAnimations?.() ?? []).filter((a) => a.playState === 'running').length);
  assert.equal(anims, 0, 'its ring doesn\'t rotate under Reduce motion');
});

test('fr_grp_01_ac9_new_request_cancels_the_old', async ({ page }) => {
  const core = await openGraph(page, P.rozcestnik, { vault: graphVault({ hub: true }), realTime: true });
  await waitDrawn(page, 41, 6000);
  await core.graphDelay(1500);
  await click(depthBtn(page, 3), 'depth 3');
  await must(loadingStatus(page), 'the loading state (board GraphStates 2)', 1500);
  await core.graphDelay(0);
  await click(depthBtn(page, 1), 'depth 1 while loading');
  assert.equal((await waitDrawn(page, 41, 3000)).length, 41, 'the depth-1 result: 41 nodes');
  await sleep(2000);
  assert.equal((await drawnKeys(page)).length, 41, 'the depth-3 answer, if it arrives, is dropped');
  assert.equal(await pressed(depthBtn(page, 1)), 'true', 'depth 1 stays pressed');
  const reqs = (await core.graphCalls()) as any[];
  assert.equal(reqs[reqs.length - 1]?.depth, 1, 'the last request is depth 1');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01: Czech names, narrow window

test('fr_grp_01_ac26_nfd_names_and_links_are_one_node', async ({ page, browser }) => {
  const nfdLink = `---\nid: 01JBGR0000000000000000R030\ntype: page\ntitle: NFD odkaz\ncreated: 2026-10-28T09:00:00+01:00\nmodified: 2026-10-28T09:00:00+01:00\n---\nOdkaz na [[${NFD('Plán čtvrtletí')}]].\n`;
  const vault = graphVault({ edit: (f) => { f['Pages/NFD odkaz.md'] = nfdLink; } });
  await openGraph(page, P.plan, { vault });
  assert.ok(await headingIs(page, 'Local graph of Plán čtvrtletí · 11 objects'), `heading: ${await headingText(page)}`);
  const e = pairOf(await drawnEdges(page), 'Pages/NFD odkaz.md', P.plan);
  assert.equal(e?.style, 'link', 'one link edge to Plán');
  assert.equal((await drawn(page)).filter((n) => n.name.startsWith('Plán čtvrtletí')).length, 1, 'not a second Plán');
  const en = await drawnKeys(page);
  for (const k of en) assert.equal(k, nfc(k), 'NFC keys');
  const p2 = await browser.newPage();
  await openGraph(p2, P.plan, { vault, region: 'cs' });
  assert.deepEqual(await drawnKeys(p2), en, 'the same result with region cs');
  assert.deepEqual(samePlaces(await positions(page), await positions(p2), 0.01), [], 'and the same layout');
  await p2.close();
});

test('fr_grp_01_ac27_narrow_window_filters_popover_and_preview_overlay', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  await openGraph(page, P.plan);
  assert.ok(!(await seen(filters(page), 500)), 'the filters are closed at first');
  const btn = await must(filtersBtn(page), 'the `Filters` button (D-988)');
  assert.equal(await btn.getAttribute('aria-haspopup'), 'dialog', 'aria-haspopup="dialog"');
  assert.equal(await btn.getAttribute('aria-expanded'), 'false', 'aria-expanded false');
  await btn.click();
  await must(typesGroup(page), 'the popover with the Types fieldset');
  // GR-1 (R246; D-2830): no Connections fieldset in the popover.
  assert.equal(await btn.getAttribute('aria-expanded'), 'true', 'aria-expanded true');
  await page.keyboard.press('Escape');
  assert.ok(await absent(typesGroup(page), 1000), 'Esc closes it');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Filters', 'the focus returns to the button');
  await btn.click();
  await click(typeBox(page, 'Tags'), 'untick Tags in the popover');
  assert.equal((await waitDrawn(page, 8)).length, 8, 'a filter change redraws');
  await clickEmpty(page);
  assert.ok(await absent(typesGroup(page), 1000), 'a click outside closes it');
  // GP (FR-GRP-01 AC-27 changed, D-2915): the `Filters` part stands; no preview overlays the canvas from the right — the
  // node's popover opens beside it (FR-GRP-01 AC-73).
  const before = await canvas(page).boundingBox();
  await clickNode(page, P.rozpocet);
  const pop = await (await must(previewOf(page, P.rozpocet), 'Rozpočet\'s popover beside its node')).boundingBox();
  assert.deepEqual(await canvas(page).boundingBox(), before, 'the canvas keeps its size');
  assert.equal(await page.getByRole('complementary', { name: 'Preview' }).count(), 0, 'no preview column');
  const node = await nodeAt(page, P.rozpocet).locator('[data-node-mark]').boundingBox();
  assert.ok(node && pop && (pop.x >= node.x + node.width || pop.x + pop.width <= node.x), `the popover doesn't cover the node: ${JSON.stringify({ node, pop })}`);
  await page.keyboard.press('Escape');
  assert.ok(await absent(previewDialogs(page), 1000), 'Esc closes the popover');
  await page.setViewportSize({ width: 1440, height: 980 });
  // D-3155: the same button at 1,440 × 980, no filter column at any width.
  await must(filtersBtn(page), 'at 1,440 × 980 the button stays');
  assert.equal(await page.getByRole('complementary', { name: 'Graph filters' }).count(), 0, 'no filter column');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02

test('fr_grp_02_ac1_type_list_order_and_counts', async ({ page }) => {
  await openGraph(page, P.plan);
  const rows = await typeRows(page);
  assert.deepEqual(rows.map((r) => r.replace(/\s*\d+$/, '')), READMEROWS, 'the D-977 order');
  assert.deepEqual(rows.map((r) => Number(/(\d+)$/.exec(r)?.[1] ?? NaN)), [2, 1, 0, 1, 0, 0, 1, 1, 1, 0, 2, 1], 'counts at depth 1');
  await depth(page, 2, 21);
  assert.deepEqual((await typeRows(page)).map((r) => Number(/(\d+)$/.exec(r)?.[1] ?? NaN)), [6, 1, 1, 1, 0, 2, 1, 1, 1, 1, 5, 1], 'counts at depth 2');
  await click(typeBox(page, 'Tags'), 'untick Tags');
  await waitDrawn(page, 14);
  assert.deepEqual((await typeRows(page)).map((r) => Number(/(\d+)$/.exec(r)?.[1] ?? NaN)), [6, 1, 1, 1, 0, 2, 1, 1, 1, 1, 5, 1], 'counts don\'t change with a filter (D-976)');
  const muted = await tokenColour(page, 'muted');
  await openFilters(page);
  const zero = await typesGroup(page).locator('label, [role="checkbox"]').filter({ hasText: /^Cesty/ }).first().evaluate((e) => {
    const c = [...e.querySelectorAll('*')].reverse().find((x) => /^\d+$/.test((x.textContent ?? '').trim()));
    return c ? getComputedStyle(c).color : null;
  }).catch(() => null);
  assert.equal(zero, muted, 'a 0 count is muted');
  // Slice GL (D-2989, D-2993; AC-Test-Change approved by the owner): the Tags row's swatch is a type swatch (`hash` on
  // the neutral colours), not a pill swatch.
  assert.deepEqual(await tagSwatchProblems(page, typesGroup(page)), [] as string[], 'the Tags row with a type swatch (v1-graph §21.12.6)');
});

test('fr_grp_02_ac2_hidden_types_are_not_walked', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await click(typeBox(page, 'Tags'), 'untick Tags');
  assert.equal((await waitDrawn(page, 8)).length, 8, 'Tags off d1: 8 nodes');
  assert.equal((await drawnEdges(page)).length, 8, '8 edges');
  assert.equal(flat(await textOf(hiddenStatus(page))), '2 hidden', '`2 hidden`');
  await depth(page, 2, 14);
  assert.equal((await drawnEdges(page)).length, 15, '15 edges');
  assert.equal(flat(await textOf(hiddenStatus(page))), '7 hidden', '`7 hidden`');
  await click(typeBox(page, 'Tags'), 'tick Tags again');
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  const k = await waitDrawn(page, 18);
  assert.equal(k.length, 18, 'Projekty off d2: 18 nodes');
  for (const gone of [P.rozpocet, P.vydaje, 'tag:finance']) assert.ok(!k.includes(nfc(gone)), `${gone} not drawn`);
  assert.equal((await drawnEdges(page)).length, 18, '18 edges');
  assert.equal(flat(await textOf(hiddenStatus(page))), '3 hidden', '`3 hidden`');
  await click(typeBox(page, 'Projekty'), 'tick Projekty');
  await depth(page, 1, 10);
  await click(typeBox(page, 'Pages'), 'untick Pages');
  const g = await waitDrawn(page, 9);
  assert.ok(g.includes(nfc(P.plan)) && !g.includes(nfc(P.shrnuti)), 'Plán stays, Shrnutí hidden');
  assert.equal(flat(await textOf(hiddenStatus(page))), '1 hidden', '`1 hidden`');
  const last = ((await core.graphCalls()) as any[]).at(-1);
  assert.deepEqual(last?.hiddenTypes, ['page'], 'the request carries the hidden keys');
});

test('fr_grp_02_ac4_all_none_and_all_hidden', async ({ page }) => {
  await openGraph(page, P.plan);
  await click(noneBtn(page), 'None');
  assert.deepEqual(await waitDrawn(page, 1), [nfc(P.plan)], 'Plán alone');
  assert.ok((await mainText(page)).includes('All 9 linked objects are hidden by the type filter.'), 'the type-filter text');
  await click(main(page).getByRole('button', { name: 'Show all types', exact: true }), 'Show all types');
  assert.equal((await waitDrawn(page, 10)).length, 10, 'every type ticked again');
  await click(noneBtn(page), 'None');
  await click(allBtn(page), 'All');
  assert.equal((await waitDrawn(page, 10)).length, 10, '`All` ticks every type');
  // GR-1 (D-2830, D-2845): no connection kinds, so the kinds part (`Show everything`) goes.
  await depth(page, 2, 21);
  await click(noneBtn(page), 'None at depth 2');
  await waitDrawn(page, 1);
  assert.ok((await mainText(page)).includes('All 20 linked objects are hidden by the type filter.'), 'depth 2: 20');
});

test('fr_grp_02_ac5_filters_remembered_per_view_and_vault', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan);
  await click(typeBox(page, 'Tags'), 'untick Tags');
  await waitDrawn(page, 8);
  // GR-1 (D-2830, D-2845): no kinds; only hiddenTypes is stored.
  const w = await uiWrites(core);
  assert.equal(w.length, 1, 'one write per change');
  const full = await fullState(core);
  assert.deepEqual([full?.hiddenTypes, full?.hiddenKinds], [['tag'], undefined], 'the hidden types under graph.full (D-977), no hiddenKinds');
  assert.ok(!JSON.stringify(await core.uiState()).includes('"panel"'), 'graph.panel is never written by the full view');
  const kniha = 'version: 1\nname: Kniha\nplural: Knihy\nsystem: false\nfolder: Knihy\nicon: book\ncolor: blue\nreview: false\npreview: []\nattributes: []\n';
  const p2 = await browser.newPage();
  const stored = (await core.uiState()) as any;
  stored.vaults[VAULT_PATH].graph.full.hiddenTypes = ['tag', 'neznámý'];
  const c2 = await openGraph(p2, P.den, { uiState: stored, vault: graphVault({ edit: (f) => { f['.tegg/types/kniha.yml'] = kniha; } }) });
  assert.equal(await checked(typeBox(p2, 'Tags')), false, 'Tags stays hidden for another centre');
  assert.equal(await checked(typeBox(p2, 'Knihy')), true, 'a type created later is visible');
  // GR-1: a write that doesn't touch the types (no Links toggle any more: `Size nodes by links`) keeps the unknown key.
  await click(sizeBox(p2), 'Size nodes by links');
  await eventually(async () => (await uiWrites(c2)).length, (n) => n > 0, 2000);
  assert.deepEqual((await fullState(c2))?.hiddenTypes, ['tag', 'neznámý'], 'an unknown key is ignored and kept');
  await p2.close();
  const p3 = await browser.newPage();
  await openGraph(p3, P.plan, { uiState: stored, vault: { ...graphVault(), name: 'Jiný' } });
  assert.equal(await checked(typeBox(p3, 'Tags')), true, 'another vault keeps its own filters');
  await p3.close();
});

test('fr_grp_02_ac6_filter_change_keeps_positions_and_selection', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  // Slice GC (D-3436; AC-Test-Change approved by the owner): above 14 drawn nodes a filter change lays the graph out
  // fresh; it is made at depth 3, where the graph stays above 14 without Tags.
  await depth(page, 3, 23);
  await clickNode(page, P.rozpocet);
  await click(typeBox(page, 'Tags'), 'untick Tags');
  const left = await eventually(() => drawnKeys(page), (k) => k.length > 0 && !k.some((x) => x.startsWith('tag:')), 4000);
  assert.ok(left.length > 14, `setup: above 14 nodes without Tags (got ${left.length})`);
  const fresh = await sharedLayout(page, await lastGraphResult(core), await canvasSize(page));
  assert.equal(fresh.error, null, 'the shared layout runs in the page');
  assert.equal(Object.keys(fresh.final).length, left.length, 'setup: the layout of the new answer');
  assert.deepEqual(await offPlaces(page, fresh.final), [], 'every node at the fresh layout\'s place of the new answer (± 0.01 px)');
  // D-2937 BP-14: the click on the filters closes the popover and clears the selection (FR-GRP-06 AC-18).
  assert.ok(!(await drawn(page)).find((n) => n.key === nfc(P.rozpocet))?.selected, 'a click on the filters clears the selection (FR-GRP-06 AC-18)');
  await click(typeBox(page, 'Projekty'), 'untick Projekty');
  await eventually(() => drawnKeys(page), (k) => !k.includes(nfc(P.rozpocet)), 4000);
  assert.ok(!(await drawn(page)).some((n) => n.selected), 'the selection clears when the node is no longer drawn');
  assert.equal(await previewDialogs(page).count(), 0, 'no preview popover: the column and its empty state are gone (D-2915)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03

test('fr_grp_03_ac1_click_selects_highlights_and_previews', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await depth(page, 2, 21);
  const n0 = (await core.calls()).length;
  await clickNode(page, P.rozpocet);
  assert.ok((await drawn(page)).find((n) => n.key === nfc(P.rozpocet))?.selected, 'data-selected on Rozpočet');
  const near = [P.plan, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis, P.rozpocet].map(nfc);
  for (const k of await drawnKeys(page)) {
    // GR-1 (R244; D-2847): dimmed nodes at 0.25 (was 0.3).
    const o = await eventually(() => opacity(page, k), (x) => x === (near.includes(k) ? 1 : 0.25), 1000);
    assert.equal(o, near.includes(k) ? 1 : 0.25, `${k}: opacity ${near.includes(k) ? 1 : 0.25}`);
  }
  const hl = await tokenColour(page, 'hl');
  for (const [a, b] of EDGES_D2) {
    const touches = a === P.rozpocet || b === P.rozpocet;
    const s = await edgeStyle(page, a, b);
    // GR-1 (R244; D-2847): the other edges at element opacity 0.25 (was 0.35).
    if (touches) assert.equal(s?.stroke, hl, `${a}–${b}: --hl`);
    else assert.equal(s?.opacity, 0.25, `${a}–${b}: 0.25`);
  }
  await must(previewOf(page, P.rozpocet), 'the column previews Rozpočet');
  await clickNode(page, P.jana);
  assert.ok((await drawn(page)).find((n) => n.key === nfc(P.jana))?.selected, 'a click on Jana moves the selection');
  await clickEmpty(page);
  assert.ok(!(await drawn(page)).some((n) => n.selected), 'a click on empty canvas clears it (D-983)');
  const after = (await core.calls()).slice(n0).map((c) => c.cmd);
  assert.ok(!after.includes('nav_opened'), 'no nav_opened');
  assert.equal(await core.writes(), 0, 'no write');
});

for (const [k, route] of [[P.rozpocet, `note/${P.rozpocet}`], [P.den, 'daily/2026-10-07'], [P.graf, `note/${P.graf}`], ['tag:účty', 'tag/účty'], ['tag:nápad', 'tag/nápad']] as const) {
  test(`fr_grp_03_ac2_double_click_opens_the_object_${k.replace(/[^a-z0-9]+/gi, '_')}`, async ({ page }) => {
    const core = await openGraph(page, P.plan);
    await clickNode(page, k, { double: true });
    const want = route.startsWith('tag/') ? `tag/${encodeURIComponent(route.slice(4))}` : route;
    assert.ok(await routeReady(core, want, 4000) || await routeReady(core, route, 100), `opens ${route}`);
    if (!k.startsWith('tag:')) assert.equal((await callsOf(core, 'nav_opened')).length, 1, 'one nav_opened for an object');
    assert.equal(await core.writes(), 0, 'nothing written (no Tags/nápad.md)');
    await page.keyboard.press('Meta+BracketLeft');
    assert.ok(await headingIs(page, 'Local graph of Plán čtvrtletí · 10 objects', 4000), 'Back returns to the graph');
  });
}

test('fr_grp_03_ac2_double_click_opens_the_object_back_keeps_depth_filters_and_positions', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await depth(page, 2, 21);
  await click(typeBox(page, 'Tags'), 'untick Tags');
  await waitDrawn(page, 14);
  const before = await positions(page);
  await clickNode(page, P.rozpocet, { double: true });
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), 'note/Projekty/Rozpočet 2027.md');
  await page.keyboard.press('Meta+BracketLeft');
  assert.equal((await waitDrawn(page, 14, 4000)).length, 14, 'the same depth and filters after Back');
  assert.equal(await pressed(depthBtn(page, 2)), 'true', 'depth 2');
  assert.deepEqual(samePlaces(before, await positions(page), 0.5), [], 'the same positions');
});

test('fr_grp_03_ac3_cmd_double_click_opens_in_place_until_tabs', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  const pages = page.context().pages().length;
  await clickNode(page, P.rozpocet, { double: true, meta: true });
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), 'opens Rozpočet in the current view (D-925, D-970)');
  assert.equal(page.context().pages().length, pages, 'no window or tab is created');
  assert.equal(await page.getByRole('tab').count(), 1, 'one title-bar tab');
});

for (const mode of ['click'] as const) {
  test(`fr_grp_03_ac4_g1_uses_click_mode_and_hover_highlights_${mode}`, async ({ page }) => {
    const core = await openGraph(page, P.plan, { previewMode: mode });
    await must(main(page).getByText('Click to preview · double-click to open', { exact: true }), 'the hint (D-983)');
    const box = await (await must(nodeAt(page, P.rozpocet), 'Rozpočet')).boundingBox();
    assert.ok(box, 'Rozpočet has a box');
    await page.mouse.move(box!.x + box!.width / 2, box!.y + 10);
    await sleep(1600);
    assert.ok(!(await seen(page.locator('[data-preview-path]'), 200)), 'hovering never opens a preview in G1');
    // GR-1 (D-2847): dimmed at 0.25 (was 0.3).
    assert.equal(await eventually(() => opacity(page, P.den), (x) => x === 0.25, 1000), 0.25, 'hovering Rozpočet dims Den, not its neighbour');
    assert.equal(await opacity(page, P.plan), 1, 'and keeps Plán, its neighbour');
    assert.ok(!(await drawn(page)).some((n) => n.selected), 'hover doesn\'t change the selection');
    await clickNode(page, P.rozpocet);
    await must(previewOf(page, P.rozpocet), 'a click previews (click mode)');
    await clickNode(page, P.rozpocet, { double: true });
    assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), 'a double-click opens');
  });
}

test('fr_grp_03_ac4_g1_uses_click_mode_and_hover_highlights_neighbours', async ({ page }) => {
  await openGraph(page, P.plan);
  await depth(page, 2, 21);
  // GR-1: at depth 2 Jana is a 10 px dot (R242); point at its mark's centre.
  const box = await (await must(nodeAt(page, P.jana).locator('[data-node-mark]'), 'Jana')).boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const near = [P.jana, P.rozpocet, P.zapis].map(nfc);
  for (const k of await drawnKeys(page)) {
    // GR-1 (D-2847): dimmed at 0.25 (was 0.3).
    const o = await eventually(() => opacity(page, k), (x) => x === (near.includes(k) ? 1 : 0.25), 1000);
    assert.equal(o, near.includes(k) ? 1 : 0.25, `hovering Jana: ${k} at ${near.includes(k) ? 1 : 0.25}`);
  }
  assert.ok(!(await drawn(page)).some((n) => n.selected), 'without selecting');
  assert.ok(!(await seen(previewDialogs(page), 200)), 'nor previewing');
});

test('fr_grp_03_ac5_centre_node_previews_and_opens', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await clickNode(page, P.plan);
  await must(previewOf(page, P.plan), 'the centre previews');
  assert.equal(await isDisabled(centerHereBtn(page)), true, '`Center graph here` is aria-disabled for the centre');
  await clickNode(page, P.plan, { double: true });
  assert.ok(await routeReady(core, `note/${P.plan}`, 4000), 'a double-click opens note/Pages/Plán čtvrtletí.md');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05

const TYPE_PAINT: [string, string, string][] = [
  [P.plan, 'file-text', 'gray'], [P.shrnuti, 'file-text', 'gray'], [P.vydaje, 'file-text', 'gray'], [P.bez, 'file-text', 'gray'], [P.chybna, 'file-text', 'gray'],
  [P.rozpocet, 'folder', 'orange'], [P.beta, 'folder', 'orange'], [P.zapis, 'users', 'teal'], [P.jana, 'user', 'purple'], [P.petr, 'user', 'purple'],
  [P.ukol, 'check-square', 'blue'], [P.den, 'calendar', 'purple'], [P.graf, 'image', 'teal'], [P.smlouva, 'file', 'red'], [P.vylet, 'zap', 'yellow'],
  [P.recept, 'file-text', 'gray'],
];

test('fr_grp_05_ac1_type_icon_and_colour_per_node', async ({ page, browser }) => {
  // GR-1 (R242; D-2832, D-2834): icons only up to 14 drawn nodes (tiles); dots carry none. Depth 2 without Tags draws 14
  // tiles; depth 3 (23) draws dots in the type colour.
  await openGraph(page, P.plan, { graph: { depth: 2, hiddenTypes: ['tag'] } });
  await waitDrawn(page, 14);
  const tiles = await drawn(page);
  for (const [k, icon, colour] of TYPE_PAINT) {
    const n = tiles.find((x) => x.key === nfc(k));
    if (!n) continue; // depth 3 (Projekt Beta, Nápad na výlet): checked as dots below
    assert.equal(n.icon, icon, `${k}: data-icon ${icon}`);
    const paint = await nodePaint(page, k);
    assert.equal(paint?.fill, await tokenColour(page, `type-${colour}-bg`), `${k}: fill --type-${colour}-bg`);
    assert.equal(paint?.stroke, await tokenColour(page, `type-${colour}`), `${k}: border --type-${colour}`);
    assert.equal(paint?.icon, await tokenColour(page, `type-${colour}`), `${k}: icon --type-${colour}`);
  }
  assert.equal(TYPE_PAINT.filter(([k]) => tiles.some((x) => x.key === nfc(k))).length, 14, 'setup: 14 of them drawn as tiles');
  const p1 = await browser.newPage();
  await openGraph(p1, P.plan, { graph: { depth: 3 } });
  await waitDrawn(p1, 23);
  const dots = await drawn(p1);
  for (const [k, , colour] of TYPE_PAINT) {
    const n = dots.find((x) => x.key === nfc(k));
    assert.equal(n?.icon, null, `${k}: a dot carries no icon (D-2834)`);
    const paint = await nodePaint(p1, k);
    assert.equal(paint?.fill, await tokenColour(p1, `type-${colour}`), `${k}: dot fill --type-${colour}`);
  }
  await p1.close();
  const p2 = await browser.newPage();
  const vault = graphVault({ edit: (f) => { f[P.rozpocet] = f[P.rozpocet].replace('title: Rozpočet 2027\n', 'title: Rozpočet 2027\nicon: rocket\ncover: "[[graf.png]]"\n'); } });
  await openGraph(p2, P.plan, { vault });
  assert.equal((await drawn(p2)).find((x) => x.key === nfc(P.rozpocet))?.icon, 'folder', 'icon: / cover: change nothing (D-217)');
  await p2.close();
});

test('fr_grp_05_ac2_filter_list_is_the_legend', async ({ page }) => {
  await openGraph(page, P.plan);
  const rows = await typeRows(page);
  assert.equal(rows.length, 12, 'one row per type');
  await openFilters(page);
  const swatches = await typesGroup(page).evaluate((g) => ([...g.querySelectorAll('[data-icon]')] as HTMLElement[]).map((e) => e.getAttribute('data-icon')));
  // Slice GL (D-2989, D-2993; AC-Test-Change approved by the owner): the Tag row adds its icon (`hash`) at its place and
  // has a type swatch on the neutral colours, no pill swatch.
  assert.deepEqual(swatches.slice(0, 11), ['file-text', 'check-square', 'zap', 'calendar', 'plane', 'user', 'folder', 'users', 'image', 'file', 'hash'], 'swatches with the type icons');
  assert.deepEqual(await tagSwatchProblems(page, typesGroup(page)), [] as string[], 'the Tag row has a type swatch (v1-graph §21.12.6)');
  assert.equal(await main(page).getByRole('region', { name: /legend/i }).count() + await main(page).locator('[data-graph-legend]').count(), 0, 'no other legend element (D-910)');
});

test('fr_grp_05_ac3_labels_below_nodes_and_zoom', async ({ page }) => {
  await openGraph(page, P.plan, { graph: { depth: 2 } });
  await waitDrawn(page, 21);
  // GR-1 (R243; D-2832, D-2848): the 4 px gap stands; the style is R243's (11.5 px on screen, 500 at depth 0–1, 400
  // deeper) instead of 14 / 12 / 11 px and 650. Labels are `[data-graph-label]`; the gap is measured from the mark
  // (`[data-node-mark]`, R243 "Style").
  const geo = await main(page).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]).map((g) => {
    const shape = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    const l = g.querySelector('[data-graph-label]') as SVGGraphicsElement | null;
    const t = l?.querySelector('text') as SVGGraphicsElement | null;
    const s = t ? getComputedStyle(t) : null;
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    const zoom = mark && mark.getBBox().width > 0 ? mark.getBoundingClientRect().width / mark.getBBox().width : NaN;
    return { key: (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key')}`).normalize('NFC'), depth: Number(g.getAttribute('data-depth')),
      shapeBottom: shape?.getBoundingClientRect().bottom ?? NaN, labelTop: t?.getBoundingClientRect().top ?? NaN, size: s ? parseFloat(s.fontSize) * zoom : NaN, weight: s?.fontWeight ?? '', tag: !!g.getAttribute('data-tag-key') };
  }));
  assert.equal(geo.length, 21, 'every node');
  // Slice GL (R260, D-2984; AC-Test-Change approved by the owner): tag nodes have a label below the mark too, so they
  // are no longer skipped.
  for (const n of geo) {
    assert.ok(n.labelTop >= n.shapeBottom + 4 - 0.5, `${n.key}: label below the node (+ 4 px): ${n.labelTop} / ${n.shapeBottom}`);
    assert.ok(Math.abs(n.size - 11.5) < 0.1, `${n.key}: 11.5 px on screen (got ${n.size})`);
    assert.equal(n.weight, n.depth <= 1 ? '500' : '400', `${n.key}: weight ${n.depth <= 1 ? 500 : 400}`);
  }
  /** The zoom, from the centre's mark as drawn (its screen width over its layout width). */
  const scale = async () => (await markBox(page, P.plan))?.scale ?? NaN;
  const s0 = await scale();
  await click(zoomIn(page), 'Zoom in');
  assert.ok(Math.abs((await scale()) / s0 - 1.25) < 0.01, '× 1.25');
  for (let i = 0; i < 12; i++) await click(zoomIn(page), 'Zoom in').catch(() => {});
  assert.ok(Math.abs((await scale()) - 4) < 0.01, 'at most 400 %');
  for (let i = 0; i < 20; i++) await click(zoomOut(page), 'Zoom out').catch(() => {});
  assert.ok(Math.abs((await scale()) - 0.25) < 0.01, 'at least 25 %');
  await click(fitBtn(page), 'Fit to screen');
  const cb = await canvas(page).boundingBox();
  const boundsOf = (sel: string) => main(page).evaluate((m, q) => ([...m.querySelectorAll(q)] as SVGGraphicsElement[]).filter((e) => getComputedStyle(e).visibility !== 'hidden').map((g) => g.getBoundingClientRect()).reduce((a, r) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }), sel);
  const inside = (bounds: { l: number; t: number; r: number; b: number }) => !!cb && bounds.l >= cb.x + 24 - 1 && bounds.t >= cb.y + 24 - 1 && bounds.r <= cb.x + cb.width - 24 + 1 && bounds.b <= cb.y + cb.height - 24 + 1;
  const bm = await boundsOf('[data-node-mark]'), bl = await boundsOf('[data-graph-label][data-label-shown="true"] text');
  // GR-1 (R243, §19.7): labels are separate `[data-graph-label]`s laid out at 11.5 px on screen at every zoom (D-2848);
  // the node is its `[data-node-mark]`, so the fit is checked on the marks.
  assert.ok(inside(bm), `Fit to screen: every node inside with a 24 px margin: marks ${JSON.stringify(bm)} labels ${JSON.stringify(bl)} canvas ${JSON.stringify(cb)}`);
  const before = await positions(page);
  const box = await nodeAt(page, P.jana).locator('[data-node-mark]').boundingBox(); // GR-1: a 10 px dot (R242)
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down(); await page.mouse.move(box!.x + 80, box!.y + 80); await page.mouse.up();
  assert.deepEqual(samePlaces(before, await positions(page), 0.5), [], 'nodes can\'t be dragged (D-985)');
  await page.mouse.move(cb!.x + 10, cb!.y + 10);
  await page.mouse.down(); await page.mouse.move(cb!.x + 60, cb!.y + 40); await page.mouse.up();
  const panned = await positions(page);
  const dx = panned[nfc(P.plan)].x - before[nfc(P.plan)].x, dy = panned[nfc(P.plan)].y - before[nfc(P.plan)].y;
  assert.ok(Math.abs(dx - 50) <= 1 && Math.abs(dy - 30) <= 1, `dragging the empty canvas pans: ${dx}, ${dy}`);
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06

test('fr_grp_06_ac2_every_kind_of_node_previews', async ({ page }) => {
  const core = await openGraph(page, P.plan, { graph: { depth: 2 } });
  await waitDrawn(page, 21);
  // GR-1 (D-2835): the force layout above 14 nodes is wider than the canvas at 100 %; fit it so every node is clickable.
  await click(fitBtn(page), 'Fit to screen');
  const want: [string, string[]][] = [
    [P.jana, ['Osoba · 3 connections', 'Firma', 'Alfa s.r.o.', 'Vede Projekt Beta.']],
    ['tag:účty', ['#Účty', 'Tag', 'Tag · 3 connections', '3 objects', 'Rozpočet 2027', 'Plán čtvrtletí', 'Faktury']],
    ['tag:nápad', ['#nápad', '2 objects']],
    [P.den, ['Daily Note · 2 connections', 'Ráno: Nákupní seznam.']], // no Date: the title is the date (D-2135)
    [P.graf, ['Image · 1 connection', 'Width', '64', 'Height', '48']],
    [P.chybna, ['Page · 1 connection', 'This note\'s properties can\'t be read.', 'Text s odkazem na Shrnutí.']],
  ];
  for (const [k, parts] of want) {
    await closeCovering(page, k); // D-2937 BP-12: the open popover may cover the next node
    await clickNode(page, k);
    const text = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (t) => parts.every((p) => t.includes(p)), 3000);
    for (const p of parts) assert.ok(text.includes(p), `${k}: ${JSON.stringify(p)} in ${text}`);
    assert.equal(await previewDialogs(page).count(), 1, `${k}: one preview at a time`);
    if (k === P.graf) assert.ok(await previewCol(page).locator('img').count() >= 1, 'Graf: the image');
  }
  await closeCovering(page, 'tag:účty'); // D-2937 BP-12
  await clickNode(page, 'tag:účty');
  const order = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes('Faktury'), 2000);
  // D-1022: the D-982 line (`Tag of Plán čtvrtletí`) comes before the object list; the order is checked within the list.
  const list = order.slice(order.indexOf('3 objects'));
  assert.ok(list.indexOf('Rozpočet 2027') < list.indexOf('Plán čtvrtletí') && list.indexOf('Plán čtvrtletí') < list.indexOf('Faktury'), 'most recently modified first');
  assert.equal(await core.writes(), 0, 'nothing written');
});

test('fr_grp_06_ac3_connection_in_words', async ({ page }) => {
  await openGraph(page, P.plan, { graph: { depth: 2 } });
  await waitDrawn(page, 21);
  const want: [string, string][] = [
    [P.rozpocet, 'Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí'],
    [P.shrnuti, 'Embedded in Plán čtvrtletí · Links to Plán čtvrtletí'],
    [P.ukol, 'Embedded in Plán čtvrtletí · Links to Plán čtvrtletí by relation Source'],
    [P.recept, 'Links to Plán čtvrtletí'], [P.den, 'Linked from Plán čtvrtletí'], ['tag:účty', 'Tag of Plán čtvrtletí'],
    [P.jana, 'Linked from Rozpočet 2027 by relation Vlastník'],
  ];
  for (const [k, line] of want) {
    await closeCovering(page, k); // D-2937 BP-12: the open popover may cover the next node
    await clickNode(page, k);
    const t = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes(line), 3000);
    assert.ok(t.includes(line), `${k}: ${line}`);
  }
  await closeCovering(page, P.plan); // D-2937 BP-12
  await clickNode(page, P.plan);
  const c = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes('Page · 9 connections'), 3000);
  assert.ok(!/Linked from|Links to|Embedded in|Tag of/.test(c), 'the centre has no connection line');
});

test('fr_grp_06_ac3_connection_in_words_tag_centre', async ({ page }) => {
  await openGraph(page, P.fUcty);
  await clickNode(page, P.faktury);
  const t = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes('Links to #Účty · Tagged #Účty'), 3000);
  assert.ok(t.includes('Links to #Účty · Tagged #Účty'), `Faktury with #účty the centre: ${t}`);
});

test('fr_grp_06_ac4_open_center_and_empty_column', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  // GP (FR-GRP-06 AC-4 changed, D-2915): no column, no empty state; the buttons are in the popover.
  assert.equal(await previewDialogs(page).count(), 0, 'no preview before a click');
  assert.equal(await main(page).getByText('Click a node to preview it', { exact: true }).count(), 0, 'no empty state');
  await clickNode(page, P.rozpocet);
  await click(openBtn(page, 'Rozpočet 2027'), 'Open');
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), 'Open opens the object');
  await page.keyboard.press('Meta+BracketLeft');
  await must(graphHeading(page), 'back on the graph', 4000);
  await clickNode(page, P.rozpocet);
  await (await must(openBtn(page, 'Rozpočet 2027'), 'Open')).focus();
  await page.keyboard.press('Enter');
  assert.ok(await routeReady(core, `note/${P.rozpocet}`, 4000), '⏎ in the column opens it too');
  await page.keyboard.press('Meta+BracketLeft');
  await must(graphHeading(page), 'back on the graph', 4000);
  await clickNode(page, P.rozpocet);
  await click(centerHereBtn(page), 'Center graph here');
  assert.ok(await headingIs(page, 'Local graph of Rozpočet 2027 · 7 objects'), 'centres as FR-GRP-01 AC-12');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07

test('fr_grp_07_ac2_three_steps_by_vault_degree', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, { graph: { depth: 2 } });
  await waitDrawn(page, 21);
  // GR-1 (D-2832; FR-GRP-07 AC-5): size by links is on by default; nothing to tick, nothing stored.
  assert.equal(await checked(sizeBox(page)), true, '`Size nodes by links` is ticked by default');
  const steps = await eventually(async () => Object.fromEntries((await drawn(page)).map((n) => [n.key, n.step])), (s) => s[nfc(P.rozpocet)] === 'medium', 2000);
  for (const [k, s] of Object.entries(steps)) {
    const want = k === nfc(P.plan) ? 'centre' : [P.rozpocet, P.zapis].map(nfc).includes(k) ? 'medium' : 'small';
    assert.equal(s, want, `${k}: ${want}`);
  }
  // Slice GC (D-3434; AC-Test-Change approved by the owner): the three steps size tiles; a dot's size grows smoothly.
  const offSize = (await markBoxes(page)).filter((b) => Math.abs(b.w - (b.k === nfc(P.plan) ? CENTRE_DOT : dotOf(b.k))) > 0.1).map((b) => `${b.k} ${b.w}`);
  assert.deepEqual(offSize, [], 'depth 2: every dot has the size of its vault-wide links (± 0.1 px), the centre 16 px');
  assert.equal((await fullState(core))?.sizeByLinks, undefined, 'the default isn\'t written (D-2832)');
  const vault = graphVault({ hub: true });
  const stored = (await core.uiState())!;
  for (const [centre, want] of [['Pages/Hub/Paprsek 01.md', { [P.rozcestnik]: 'large', 'Pages/Hub/Uzel 01-a.md': 'medium', 'Pages/Hub/Uzel 01-b.md': 'medium', 'Pages/Hub/Uzel 01-c.md': 'small' }],
    ['Pages/Hub/List 01-a-01.md', { [P.siroky]: 'large', 'Pages/Hub/Uzel 01-a.md': 'medium' }]] as const) {
    const p2 = await browser.newPage();
    await openGraph(p2, centre, { vault, uiState: { ...stored, vaults: { [VAULT_PATH]: { graph: { full: { depth: 1, sizeByLinks: true } } } } } as any });
    // D-1942 (AC-Test-Change): the heading shows before the nodes are drawn; wait for them, as the first part does.
    const got = await eventually(async () => Object.fromEntries((await drawn(p2)).map((n) => [n.key, n.step])), (g) => Object.entries(want).every(([k, s]) => g[nfc(k)] === s), 2000);
    for (const [k, s] of Object.entries(want)) assert.equal(got[nfc(k)], s, `${centre}'s graph: ${k} ${s}`);
    await p2.close();
  }
  for (const [centre, d] of [[P.plan, 1], [P.plan, 3], [P.fUcty, 1]] as const) {
    const p3 = await browser.newPage();
    await openGraph(p3, centre, { graph: { depth: d, sizeByLinks: true } });
    const step = await eventually(async () => (await drawn(p3)).find((n) => n.key === nfc(P.rozpocet))?.step, (x) => x === 'medium', 2000); // D-1942
    assert.equal(step, 'medium', `Rozpočet medium in ${centre} d${d}`);
    await p3.close();
  }
});

test('fr_grp_07_ac3_degree_ignores_filters_templates_and_trash', async ({ page }) => {
  const link = '---\ntype: page\ntitle: Odkaz\n---\nViz [[Rozpočet 2027]].\n';
  await openGraph(page, P.plan, {
    graph: { hiddenTypes: ['tag'], sizeByLinks: true }, // GR-1 (D-2830): no kinds; Tags hidden only
    vault: graphVault({ edit: (f) => { f['_templates/Page/Odkaz na rozpočet.md'] = link; f['.trash/Pages/Odkaz na rozpočet.md'] = link; } }),
  });
  assert.equal((await drawn(page)).find((n) => n.key === nfc(P.rozpocet))?.step, 'medium', 'Rozpočet stays medium');
  await clickNode(page, P.rozpocet);
  const t = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes('6 connections'), 3000);
  assert.ok(t.includes('Projekt · 6 connections'), 'its preview line stays `6 connections`');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-08

// Slice GL (R260; D-2983, D-2984; AC-Test-Change approved by the owner): FR-GRP-08 AC-1 reads tiles, dots and labels in
// the tag's colour or grey (`--muted`, D-2986) instead of pills; the label reads `#name`.
const TAGS: [string, string, string | null][] = [
  ['účty', '#Účty', 'blue'], ['finance', '#Finance', 'orange'], ['zdraví', '#Zdraví', 'green'], ['archiv', '#Archiv', null], ['cestování', '#Cestování', null], ['nápad', '#nápad', null],
];

test('fr_grp_08_ac1_tag_pills_in_tag_colours', async ({ page, browser }) => {
  const p1 = await browser.newPage();
  await openGraph(p1, P.plan);
  await waitDrawn(p1, 10);
  for (const [key, text, colour] of TAGS.filter(([k]) => k === 'účty' || k === 'nápad')) {
    const m = await tagMark(p1, key);
    assert.equal(m?.shape, 'tile', `d1 #${key}: a tile (R260; got ${m?.shape})`);
    const fill = await tokenColour(p1, colour ? `type-${colour}-bg` : 'hover');
    const ink = await tokenColour(p1, colour ? `type-${colour}` : 'muted');
    assert.deepEqual([m?.fill, m?.stroke, m?.strokeWidth, m?.icons.map((i) => i.colour)], [fill, ink, 1.5, [ink]], `d1 #${key}: fill, 1.5 px border and icon (${colour ?? 'neutral'})`);
    const l = await tagLabel(p1, key);
    assert.deepEqual([l?.text, l?.fill], [text, ink], `d1 #${key}: the label reads ${text} in the tag's colour`);
  }
  await p1.close();
  await openGraph(page, P.plan, { graph: { depth: 3 } });
  await waitDrawn(page, 23);
  for (const [key, text, colour] of TAGS) {
    await must(tagNode(page, key), `#${key}`);
    const m = await tagMark(page, key);
    const ink = await tokenColour(page, colour ? `type-${colour}` : 'muted');
    assert.deepEqual([m?.shape, m?.fill], ['dot', ink], `d3 #${key}: a dot in ${colour ? `--type-${colour}` : '--muted'}`);
    const l = await tagLabel(page, key);
    assert.deepEqual([l?.text, l?.fill], [text, ink], `d3 #${key}: the label reads ${text} in the tag's colour`);
  }
  // GR-1 (R244; D-2832, D-2847): a tag edge is the same 1 px solid --muted line as every edge (was 1.5 px, D-1167).
  const s = await edgeStyle(page, P.plan, 'tag:účty');
  assert.equal(parseFloat(s?.width ?? '0'), 1, 'tag edges are 1 px');
  assert.ok(s && (s.dash === 'none' || s.dash === ''), 'solid');
  assert.equal(s?.stroke, await tokenColour(page, 'muted'), '--muted');
});

test('fr_grp_08_ac2_tag_nodes_follow_type_and_kind_filters', async ({ page, browser }) => {
  await openGraph(page, P.plan);
  await click(typeBox(page, 'Tags'), 'Tags type off');
  await waitDrawn(page, 8);
  assert.equal(await tagNode(page, 'účty').count(), 0, 'no tag nodes with the Tags type off');
  await click(typeBox(page, 'Tags'), 'Tags type on');
  await waitDrawn(page, 10);
  // GR-1 (D-2830, D-2837): no `Tags` connection toggle; a stored `hiddenKinds` is ignored (D-2855).
  const p2 = await browser.newPage();
  await openGraph(p2, P.faktury, { graph: { hiddenKinds: ['tag'] } });
  assert.deepEqual(await waitDrawn(p2, 2), [P.faktury, 'tag:účty'].map(nfc).sort(), 'a tag reached by `[[Účty]]` still shows as a tag node');
  await p2.close();
});

test('fr_grp_08_ac3_tag_click_previews_double_click_opens', async ({ page }) => {
  const core = await openGraph(page, P.plan);
  await clickNode(page, 'tag:nápad');
  const t = await eventually(async () => flat(await previewCol(page).innerText().catch(() => '')), (x) => x.includes('#nápad'), 3000);
  assert.ok(t.includes('#nápad') && t.includes('2 objects'), 'the virtual tag previews');
  await clickNode(page, 'tag:nápad', { double: true });
  assert.ok(await routeReady(core, `tag/${encodeURIComponent('nápad')}`, 4000) || await routeReady(core, 'tag/nápad', 100), 'opens tag/nápad');
  assert.equal(await core.writes(), 0, 'virtual tags write nothing');
  assert.equal((await core.files())['Tags/nápad.md'], undefined, 'no Tags/nápad.md');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06, FR-UX-03, NFR-OTH-02

test('fr_syn_06_ac38_graph_tour_writes_nothing', async ({ page }) => {
  const core = await openGraph(page, P.plan, { vault: graphVault({ hub: true }) });
  const filesBefore = JSON.stringify(await core.files());
  for (const d of [2, 3, 1] as const) await click(depthBtn(page, d), `depth ${d}`);
  for (const t of ['Pages', 'Tags', 'Projekty']) { await click(typeBox(page, t), `${t} off`); await click(typeBox(page, t), `${t} on`); }
  // GR-1 (D-2830): no connection kinds to toggle.
  await click(noneBtn(page), 'None');
  await click(main(page).getByRole('button', { name: 'Show all types', exact: true }), 'Show all types');
  await click(allBtn(page), 'All');
  await click(sizeBox(page), 'Size nodes by links');
  await click(zoomIn(page), 'Zoom in'); await click(zoomOut(page), 'Zoom out'); await click(fitBtn(page), 'Fit');
  // GL (BP-3): the ring is smaller, so a node's popover may cover the next node; Esc closes it before each click.
  for (const k of [P.rozpocet, 'tag:účty', 'tag:nápad', P.den, P.graf]) { await page.keyboard.press('Escape'); await clickNode(page, k); }
  await click(centerHereBtn(page), 'Center graph here');
  await page.keyboard.press('Meta+BracketLeft');
  await page.keyboard.press('Meta+BracketRight');
  assert.equal(await core.writes(), 0, 'zero write commands to the fake core');
  assert.equal(JSON.stringify(await core.files()), filesBefore, 'every vault file as before');
  const allowed = new Set(['graph_neighbourhood', 'ui_state_set', 'embed_load', 'tag_objects', 'perf_mark', 'index_path_by_id']);
  const odd = (await core.calls()).map((c) => c.cmd).filter((c) => !c.startsWith('plugin:') && !allowed.has(c) && /write|create|trash|rename|delete|patch/.test(c));
  assert.deepEqual(odd, [], 'no write command at all');
});

test('fr_ux_03_ac20_graph_commands_and_shortcut', async ({ page }) => {
  await openGraph(page, P.plan);
  await runCommand(page, 'Graph: Depth 2');
  assert.equal((await waitDrawn(page, 21)).length, 21, '`Graph: Depth 2` from the palette');
  await clickNode(page, P.rozpocet);
  await runCommand(page, 'Graph: Recenter');
  assert.ok((await eventually(() => headingText(page, 200), (t) => t.startsWith('Local graph of Rozpočet 2027 · '), 3000)).startsWith('Local graph of Rozpočet 2027 · '), '`Graph: Recenter` centres on the selected node');
  for (const loc of [depthBtn(page, 1), depthBtn(page, 3), typeBox(page, 'Pages'), sizeBox(page), zoomIn(page), zoomOut(page), fitBtn(page)]) {
    const el = await must(loc, 'a graph control');
    await el.focus();
    assert.ok(await el.evaluate((e) => e === document.activeElement), 'reachable by keyboard (FR-UX-03 AC-8)');
  }
  await closeFilters(page);
  await clickNode(page, P.zapis);
  for (const loc of [centerHereBtn(page), openBtn(page, 'Zápis z porady')]) {
    const el = await must(loc, 'a preview-column button');
    await el.focus();
    assert.ok(await el.evaluate((e) => e === document.activeElement), 'the column\'s buttons are reachable');
  }
  await page.keyboard.press('Meta+k');
  await page.getByRole('combobox', { name: 'Command query' }).fill('Show local graph');
  await sleep(200);
  assert.ok(!(await page.getByRole('listbox', { name: 'Commands' }).getByRole('option').allInnerTexts()).some((t) => t.includes('Show local graph')), 'no `Show local graph` on graph/<path> (G2 lists it only where the right panel shows, D-918)');
});

test('nfr_oth_02_ac12_graph_strings_in_the_catalog', async ({ page }) => {
  await openGraph(page, P.plan, { prelude: pseudoLocale, vault: graphVault({ hub: true }) });
  await clickNode(page, P.rozpocet);
  const leaks = await page.evaluate(() => {
    const user = (e: Element | null) => !!e?.closest('[data-user-content]');
    const out: string[] = [];
    const m = document.querySelector('main');
    if (!m) return ['no main'];
    const walker = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').trim();
      if (!t || user(n.parentElement) || /^[\d\s.,·:#%×]+$/.test(t)) continue;
      if (!/^⟦[\s\S]*⟧$/.test(t)) out.push(t);
    }
    for (const e of m.querySelectorAll('[aria-label]')) {
      const l = e.getAttribute('aria-label') ?? '';
      if (l && !user(e) && !l.includes('⟦')) out.push(`aria-label: ${l}`);
    }
    return out;
  });
  assert.deepEqual(leaks, [], 'every visible text and accessible name of the full view is in ⟦ ⟧ except user content');
  await must(page.getByText('⟦Source⟧').or(page.getByText(/⟦Links to .* by relation ⟦?Podklady/)), 'relation names from the catalog');
});
