// Slice GR-2, L5 (WebKit + fake core): the Graph display on type-page views (docs/acceptance/views.md part seven,
// R247…R251; docs/contracts/v1-views.md part six §52…§59). Where Graph is offered and how `view: graph` is shown
// elsewhere, the writes of the display switch and `New view` › `Graph`, what is drawn (only the results, edges among
// them, the cap and `Show all`), the look without a centre, the footer and banner, preview and opening, keys, zoom,
// live updates, `All <plural>` on this Mac, the query page and blocks reading `view: graph` as a Table, round trips,
// NFC, Type settings › Views, minimal writes, machine-local state, the command, VoiceOver names, themes and strings.
// Criteria: FR-QRY-07 AC-37…AC-39, AC-41…AC-48, FR-QRY-09 AC-11, FR-TYP-09 AC-40, FR-QRY-06 AC-30, FR-FMT-06 AC-9,
// FR-FMT-07 AC-44, FR-FMT-12 AC-21, FR-TYP-01 AC-30, FR-SYN-06 AC-63 (the fake core counts), FR-STO-07 AC-19,
// FR-LNK-12 AC-23, FR-UX-03 AC-65, AC-66, FR-UX-08 AC-36, FR-UX-05 AC-34, NFR-OTH-02 AC-32. Fixture: the base
// tests/fixtures/vaults/views/ or, where a test says overlay, views-graph/ over it (README and generator excluded), with
// the Svazky generator's books where said. Expected bytes tests/fixtures/queries-files/expected/views-graph/. Written
// from the ACs and the contract only (D-61). Lookups go through `must`; hooks through helpers that assert (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  ATLAS, BOOKS19, BOOK_YML, CTENI, EDGES6, GRAF, HINT, MLHY, PROP, ROZ, SVAZKY, VYB, addMenu, addView, allTab, amongCalls, block, bp, click, columnsButton, displayButton,
  displaySwitch, drawnGraph, eventually, expectedGraph, fileText, fileWhen, filterField, graphBanner, graphFile, graphFooter, graphNode, graphNodes, graphViewsVault,
  graphWhen, groupButton, groupsIn, main, must, nfc, noteRoute, openGroup, original, pairText, panelRows, popover, pressed, qfile, queryRoute, runCommand,
  selectTab, showAllBtn, sleep, sortButton, startViews, swap, tab, tabs, tagFilterButton, toolbar, toolbarMenuButton, typeRoute, uiState, uiWrites, useQueryDisplay,
  viewCanvas, viewGraph, viewPanel, viewsVault, wallIn, writtenPaths, zoomBtn, type FakeCoreHandle, type ViewGraphProbe,
} from './views-graph-helpers';
import { axeContrast } from './read-helpers';
import { edgeInfos, graphLabels, markBoxes, positions } from './graph-helpers';
import { r270Check } from './graph-labels-helpers';

test.use({ timezoneId: 'Europe/Prague' });
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
const BASE_BOOK = original(BOOK_YML);
const OVERLAY_BOOK = graphFile('.tegg/types/book.yml');
const OVERLAY_GRAF = graphFile(GRAF);
const OVERLAY_PROP = graphFile(`.tegg/queries/${PROP}.yml`);
const OVERLAY_SVAZKY = graphFile(`.tegg/queries/${SVAZKY}.yml`);
const ALL_GRAPH = { book: { view: 'graph', groupBy: null, groupPeriod: false, lanes: 'columns' } };
const CLICK = { mode: 'click', hoverDelay: 1000 };
const panel = (page: Page) => viewPanel(page);
const paths19 = BOOKS19.map(bp).sort();
const sortedPaths = (ts: string[]) => ts.map(bp).sort();
/** The probe's nodes sorted (the probe lists them in index order). */
const nodeSet = (g: ViewGraphProbe | null) => [...(g?.nodes ?? [])].sort();
const edgeSet = (g: ViewGraphProbe | null) => pairText(g?.edges ?? []);

type Start = { overlay?: boolean; svazky?: number; route?: string; ui?: Record<string, unknown>; edit?: (f: Record<string, string>) => void; region?: string; pseudo?: boolean; theme?: 'light' | 'dark' };
async function start(page: Page, o: Start = {}): Promise<FakeCoreHandle> {
  const vault = o.overlay === false ? viewsVault(o.edit) : graphViewsVault({ svazky: o.svazky, edit: o.edit });
  return startViews(page, { route: o.route ?? typeRoute('book'), vault, ui: { ...(o.theme ? { theme: o.theme } : {}), ...(o.ui ?? {}) }, region: o.region, pseudo: o.pseudo });
}
/** Selects a tab (`''`: All Books) and makes it a Graph when it isn't one yet (the `Graph` button). */
async function asGraph(page: Page, name: string): Promise<ViewGraphProbe> {
  await must(allTab(page), 'All Books', 8000);
  if (name === '') await click(allTab(page), 'All Books'); else await selectTab(page, name);
  if ((await pressed(panel(page))) !== 'graph') await click(displayButton(panel(page), 'graph' as any), `${name || 'All Books'}: Graph`);
  await must(viewCanvas(panel(page)), `${name || 'All Books'}: the Graph canvas`, 3000);
  const g = await graphWhen(page, (x) => !!x && x.nodes.length > 0);
  assert.ok(g, `${name || 'All Books'}: the Graph display is drawn`);
  return g!;
}
const footer = async (page: Page) => flat(await (await must(graphFooter(panel(page)), 'the footer')).innerText());
async function footerIs(page: Page, want: string, ms = 2000) {
  return eventually(async () => flat(await graphFooter(panel(page)).first().innerText().catch(() => '')), (t) => t === want, ms);
}
/** Every button's `data-display` in a display switch. */
const offered = (scope: Locator) => displaySwitch(scope).first().locator('button[data-display]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-display'))).catch(() => [] as (string | null)[]);
async function focusedNode(page: Page): Promise<string | null> {
  return page.evaluate(() => (document.activeElement?.closest('[data-graph-node]')?.getAttribute('data-path') ?? null)?.normalize('NFC') ?? null);
}
const navs = async (core: FakeCoreHandle) => (await core.calls()).filter((c) => c.cmd === 'nav_opened').length;

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-37

test('fr_qry_07_ac37_graph_is_offered_on_type_pages_only', async ({ page }) => {
  // (1) The base type/book: every tab and All Books offer four; type/autor too.
  await start(page, { overlay: false });
  await must(allTab(page), 'All Books', 8000);
  for (const name of ['', 'Rozečtené', 'Přečtené 2026', 'Výborné knihy']) {
    if (name === '') await click(allTab(page), 'All Books'); else await selectTab(page, name);
    assert.deepEqual(await eventually(() => offered(panel(page)), (o) => o.length === 4), ['list', 'table', 'wall', 'graph'], `(1) ${name || 'All Books'}: List, Table, Wall, Graph`);
  }
  const pa = await page.context().newPage();
  await start(pa, { overlay: false, route: typeRoute('autor') });
  await must(allTab(pa), 'All Autoři', 8000);
  await click(allTab(pa), 'All Autoři');
  assert.deepEqual(await eventually(() => offered(viewPanel(pa)), (o) => o.length === 4), ['list', 'table', 'wall', 'graph'], '(1) type/autor: the same');
  // (2) Čtení 2026's blocks and query/Přečtené 2026 hold three.
  const p2 = await page.context().newPage();
  await start(p2, { overlay: false, route: noteRoute(CTENI) });
  const blocks = main(p2).locator('figure[data-query-block]');
  await must(blocks.first(), 'Čtení 2026\'s blocks', 8000);
  for (let i = 0; i < 3; i++) assert.deepEqual(await eventually(() => offered(blocks.nth(i)), (o) => o.length > 0), ['list', 'table', 'wall'], `(2) block ${i + 1}: three`);
  const p3 = await page.context().newPage();
  await start(p3, { overlay: false, route: queryRoute('Přečtené 2026') });
  assert.deepEqual(await eventually(() => offered(main(p3)), (o) => o.length > 0, 8000), ['list', 'table', 'wall'], '(2) query/Přečtené 2026: three');
  // (3), (4) The overlay's tab icons; opening each tab writes nothing.
  const p4 = await page.context().newPage();
  const core = await start(p4, {});
  await must(tab(p4, SVAZKY), 'the overlay\'s tabs', 8000);
  const kinds = (await tabs(p4)).map((t) => [t.name, t.kind]);
  assert.deepEqual(kinds.slice(1), [[ROZ, 'wall'], ['Přečtené 2026', 'table'], [VYB, 'graph'], [PROP, 'graph'], [SVAZKY, 'graph']].map(([a, b]) => [nfc(a), b]), '(3) R250\'s tab icons');
  for (const name of [ROZ, 'Přečtené 2026', VYB, PROP, SVAZKY]) await selectTab(p4, name);
  await sleep(300);
  assert.deepEqual(await writtenPaths(core), [], '(4) opening the overlay\'s tabs writes nothing');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-38

test('fr_qry_07_ac38_graph_on_a_tab_writes_its_item', async ({ page }) => {
  // D-2898 (BP-15): click preview mode, so the footer's hint is the click one (the default mode is hover, D-1164).
  const core = await start(page, { overlay: false, ui: { preview: CLICK } });
  await must(tab(page, 'Přečtené 2026'), 'tab Přečtené 2026', 8000);
  await selectTab(page, 'Přečtené 2026');
  const q0 = await fileText(core, qfile('Přečtené 2026')), c0 = await fileText(core, CTENI);
  await click(displayButton(panel(page), 'graph' as any), 'Graph');
  const want = expectedGraph('types/book-prectene-view-graph.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === want), want, '(1) line 13 → the block list with `    view: graph`');
  assert.deepEqual([await fileText(core, qfile('Přečtené 2026')), await fileText(core, CTENI)], [q0, c0], '(1) the query file and Čtení untouched');
  const g = await graphWhen(page, (x) => x?.nodes.length === 8, 300);
  assert.equal(g?.nodes.length, 8, '(2) within 300 ms 8 nodes');
  assert.deepEqual([g?.mode, g?.edges.length], ['tile', 0], '(2) tiles, 0 edges');
  assert.equal(await footerIs(page, `8 Books · 8 not linked to another · ${HINT.click}`), `8 Books · 8 not linked to another · ${HINT.click}`, '(2) the footer');
  const n = (await writtenPaths(core)).length;
  await click(displayButton(panel(page), 'graph' as any), 'Graph again');
  await sleep(300);
  assert.equal((await writtenPaths(core)).length, n, '(3) Graph again writes nothing');
  await click(displayButton(panel(page), 'table'), 'Table');
  const table = expectedGraph('types/book-prectene-view-table.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === table), table, '(3) only `    view: graph` → `    view: table`');
  await openGroup(page, panel(page));
  await click(useQueryDisplay(page), 'Use the query\'s display');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === BASE_BOOK), BASE_BOOK, '(3) the base bytes back');
  // (4) The overlay: Graph on Rozečtené.
  const p2 = await page.context().newPage();
  const c2 = await start(p2, {});
  const r0 = await fileText(c2, qfile(ROZ));
  const r = await asGraph(p2, ROZ);
  const wantR = expectedGraph('types/book-overlay-rozectene-view-graph.yml');
  assert.equal(await fileWhen(c2, BOOK_YML, (t) => t === wantR), wantR, '(4) line 14 → `  - name: Rozečtené` / `    view: graph`');
  assert.deepEqual([r.nodes.length, r.edges.length], [7, 3], '(4) R250\'s 7 tiles and 3 edges');
  assert.equal(await fileText(c2, qfile(ROZ)), r0, '(4) Rozečtené.yml untouched');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-39

test('fr_qry_07_ac39_new_view_offers_graph', async ({ page }) => {
  const core = await start(page, { overlay: false, route: typeRoute('autor') });
  await click(addView(page), 'Add view');
  const menu = await must(addMenu(page), 'the Add view menu');
  const items = await menu.getByRole('group', { name: /New view/ }).locator('[role^="menuitem"]').evaluateAll((xs) => xs.map((x) => ((x as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()));
  assert.deepEqual(items.map((t) => t.replace(/[⟦⟧]/g, '')), ['Table', 'List', 'Wall', 'Graph'], '(1) New view: Table, List, Wall, Graph');
  await click(menu.locator('[data-command="views.new.graph"]'), 'Graph');
  await click(page.getByRole('button', { name: /^⟦?Done⟧?$/ }), 'Done');
  const want = expectedGraph('queries/new-view-graph-autor.yml');
  assert.equal(await fileWhen(core, qfile('New view'), (t) => t === want), want, '(2) view: graph, no columns, group_by or lanes');
  assert.match((await fileText(core, '.tegg/types/autor.yml')) ?? '', /^views: \[New view\]$/m, '(2) autor.yml gets views: [New view]');
  await must(viewCanvas(panel(page)), '(2) the new tab draws a graph', 3000);
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-41

test('fr_qry_07_ac41_nodes_are_only_the_results', async ({ page }) => {
  await start(page, { ui: { allView: ALL_GRAPH } });
  const g = await asGraph(page, '');
  assert.deepEqual(nodeSet(g), paths19, '(1) the 19 book paths');
  assert.deepEqual(edgeSet(g), pairText(EDGES6), '(1) R250\'s 6 edges');
  const dom = await drawnGraph(panel(page));
  assert.deepEqual([dom.nodes, dom.edges.length], [paths19, 6], '(1) 19 [data-graph-node] and 6 [data-graph-edge]');
  assert.equal(await viewCanvas(panel(page)).locator('[data-node-shape="pill"]').count(), 0, '(1) no pill');
  await (await must(filterField(page), 'Filter Books…')).fill('mlh');
  const f = await graphWhen(page, (x) => x?.nodes.length === 2);
  assert.deepEqual([nodeSet(f), edgeSet(f)], [sortedPaths(['Atlas mlhy', 'Mlhy nad Vltavou']), pairText([[ATLAS, MLHY]])], '(2) mlh: Atlas, Mlhy and their edge');
  await filterField(page).fill('');
  assert.equal((await graphWhen(page, (x) => x?.nodes.length === 19))?.nodes.length, 19, '(2) cleared: 19');
  await click(tagFilterButton(page), 'Filter by tag');
  await click(page.getByRole('option', { name: /doporučené/ }).or(page.getByRole('menuitemcheckbox', { name: /doporučené/ })).first(), 'doporučené');
  await page.keyboard.press('Escape');
  const t = await graphWhen(page, (x) => x?.nodes.length === 3);
  assert.deepEqual([nodeSet(t), edgeSet(t), t?.unlinked], [sortedPaths(['Mapa bez severu', 'Dům u řeky', 'Mlhy nad Vltavou']), pairText([[bp('Dům u řeky'), MLHY]]), [bp('Mapa bez severu')]], '(3) doporučené: 3 nodes, Mlhy–Dům, Mapa unlinked');
  await selectTab(page, VYB);
  const v = await graphWhen(page, (x) => x?.nodes.length === 4);
  assert.deepEqual([nodeSet(v), v?.edges.length], [sortedPaths(['Atlas mlhy', 'Mapa bez severu', 'Cizí přístavy', 'Čarovná mapa']), 3], '(4) Výborné knihy: 4 nodes, 3 edges');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-42

test('fr_qry_07_ac42_no_centre_unlinked_at_the_edge', async ({ page }) => {
  await start(page, { ui: { allView: ALL_GRAPH } });
  const g = await asGraph(page, '');
  const svg = viewCanvas(panel(page));
  assert.deepEqual([await svg.locator('[data-centre-ring]').count(), await svg.locator('[data-size-step="centre"]').count(), await svg.locator('[data-depth]').count()], [0, 0, 0],
    'no centre ring, no centre step, no data-depth');
  assert.equal(g.unlinked.length, 12, '12 unlinked');
  const boxes = await markBoxes(page, panel(page));
  const at = (k: string) => boxes.find((b) => b.k === nfc(k));
  const linked = g.nodes.filter((p) => !g.unlinked.includes(p));
  const cx = linked.concat(g.unlinked).map((k) => at(k)!);
  assert.ok(cx.every(Boolean), 'a mark for each node');
  // The layout's centre: the centre of the circle the unlinked sit on (their mean).
  const u = g.unlinked.map((k) => at(k)!);
  const c = { x: u.reduce((s, b) => s + b.cx, 0) / u.length, y: u.reduce((s, b) => s + b.cy, 0) / u.length };
  const d = (b: { cx: number; cy: number }) => Math.hypot(b.cx - c.x, b.cy - c.y);
  const ru = u.map(d);
  assert.ok(Math.max(...ru) - Math.min(...ru) <= 1, 'one circle (± 1 px)');
  assert.ok(Math.min(...ru) > Math.max(...linked.map((k) => d(at(k)!))), 'every unlinked result farther than every linked one');
  const ang = u.map((b) => ((Math.atan2(b.cy - c.y, b.cx - c.x) * 180) / Math.PI + 360) % 360);
  ang.forEach((a, i) => {
    const want = (270 + (i * 360) / ang.length) % 360;
    assert.ok(Math.abs(((a - want + 540) % 360) - 180) <= 1, `unlinked ${i} (${g.unlinked[i]}) at ${want}° clockwise from the top (± 1°), got ${a.toFixed(1)}°`);
  });
  const p1 = await positions(page, panel(page));
  await page.reload();
  await asGraph(page, '');
  const p2 = await positions(page, panel(page));
  for (const k of Object.keys(p1)) assert.ok(Math.abs(p1[k].x - p2[k]?.x) <= 0.01 && Math.abs(p1[k].y - p2[k]?.y) <= 0.01, `${k}: the same position after a reload`);
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-43

test('fr_qry_07_ac43_graph_display_uses_gr1_look', async ({ page }) => {
  // D-2898 (BP-15): click preview mode, so (6)'s click selects Atlas instead of opening it (hover mode, D-1164).
  await start(page, { ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(page, VYB);
  const v = await markBoxes(page, panel(page));
  assert.deepEqual(v.map((b) => [b.k, b.shape, Math.round(b.w), b.icon]).sort(), [
    [ATLAS, 'tile', 32, true], [bp('Cizí přístavy'), 'tile', 28, true], [bp('Mapa bez severu'), 'tile', 28, true], [bp('Čarovná mapa'), 'tile', 28, true],
  ].sort(), '(1) Výborné knihy: 4 tiles with their icon, Atlas 32, the others 28');
  await asGraph(page, '');
  const all = await markBoxes(page, panel(page));
  assert.equal(all.length, 19, '(2) 19 marks');
  assert.ok(all.every((b) => b.shape === 'dot' && !b.icon), '(2) dots, no icon');
  assert.deepEqual(all.filter((b) => Math.round(b.w) === 14).map((b) => b.k), [ATLAS], '(2) Atlas 14 px');
  assert.ok(all.filter((b) => b.k !== ATLAS).every((b) => Math.round(b.w) === 10), '(2) the others 10 px');
  const fill = await viewCanvas(panel(page)).locator(`[data-graph-node][data-path="${ATLAS}"] [data-node-mark]`).evaluate((e) => getComputedStyle(e).fill);
  const purple = await page.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--type-purple)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  assert.equal(fill, purple, '(2) --type-purple');
  const es = await edgeInfos(page, panel(page));
  assert.equal(es.length, 6, '(4) 6 edges');
  assert.ok(es.every((e) => e.width === 1 && e.strokeOpacity === 0.5 && e.markers === 0 && e.tier === 'spoke'), `(4) 1 px, stroke-opacity 0.5, no marker: ${JSON.stringify(es.map((e) => [e.width, e.strokeOpacity, e.markers, e.tier]))}`);
  // D-3363 (graph-vault.md R270, FR-QRY-07 AC-49; AC-Test-Change approved by the owner): `All Books` (19 dots) shows no
  // label at rest; the weight and cut checks move to a hovered Atlas.
  for (const z of ['50', '100', '250']) {
    void z;
    const ls = await graphLabels(page, panel(page));
    assert.deepEqual(ls.filter((l) => l.shown === 'true').map((l) => l.k), [], '(5) All Books at rest: no label shown (R270)');
    assert.deepEqual(await r270Check(page, { centre: null }, panel(page)), [], '(5) R270 at rest');
    await click(zoomBtn(panel(page), 'Zoom in'), 'Zoom in');
  }
  const atlasMark = await must(viewCanvas(panel(page)).locator(`[data-graph-node][data-path="${ATLAS}"] [data-node-mark]`), 'Atlas\'s mark');
  const ab = await atlasMark.first().boundingBox();
  assert.ok(ab, 'Atlas\'s mark has a box');
  await page.mouse.move(ab!.x + ab!.width / 2 - 2, ab!.y + ab!.height / 2);
  await page.mouse.move(ab!.x + ab!.width / 2, ab!.y + ab!.height / 2);
  const hov = await eventually(() => graphLabels(page, panel(page)), (x) => x.find((l) => l.k === nfc(ATLAS))?.shown === 'true', 1000);
  assert.equal(hov.find((l) => l.k === nfc(ATLAS))?.shown, 'true', '(5) hovering Atlas shows its label');
  assert.ok(hov.filter((l) => l.shown === 'true').every((l) => l.weight === '500' && [...l.text].length <= 22), '(5) depth 1\'s style on the shown labels: 500, cut at 22');
  assert.deepEqual(await r270Check(page, { centre: null, pointed: ATLAS }, panel(page)), [], '(5) R270 with Atlas hovered');
  await viewCanvas(panel(page)).locator(`[data-graph-node][data-path="${ATLAS}"]`).click();
  const hi = await edgeInfos(page, panel(page));
  assert.equal(hi.filter((e) => e.highlighted === 'true').length, 5, '(6) Atlas\'s 5 edges highlighted');
  const dimmed = await viewCanvas(panel(page)).locator('[data-graph-node][data-dimmed="true"]').count();
  assert.equal(dimmed, 13, '(6) the other 13 nodes dimmed');
  // (3) Size nodes by links off.
  const p2 = await page.context().newPage();
  await start(p2, { ui: { allView: ALL_GRAPH, vaults: { [nfc('/fake/Knihovna')]: { graph: { full: { sizeByLinks: false } } } } } });
  await asGraph(p2, VYB);
  assert.ok((await markBoxes(p2, viewPanel(p2))).every((b) => Math.round(b.w) === 28), '(3) off: every tile 28 px');
  await asGraph(p2, '');
  assert.ok((await markBoxes(p2, viewPanel(p2))).every((b) => Math.round(b.w) === 10), '(3) off: every dot 10 px');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-44

test('fr_qry_07_ac44_footer_counts_and_hint', async ({ page }) => {
  await start(page, { ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(page, '');
  assert.equal(await footer(page), `19 Books · 12 not linked to another · ${HINT.click}`, 'All Books');
  await asGraph(page, VYB);
  assert.equal(await footer(page), `4 Books · ${HINT.click}`, 'Výborné knihy');
  await asGraph(page, ROZ);
  assert.equal(await footer(page), `7 Books · 3 not linked to another · ${HINT.click}`, 'Rozečtené');
  for (const [mode, hint] of [['hover', HINT.hover], ['off', HINT.off]] as const) {
    const p = await page.context().newPage();
    await start(p, { ui: { allView: ALL_GRAPH, preview: { mode, hoverDelay: 1000 } } });
    await asGraph(p, '');
    assert.equal(flat(await graphFooter(viewPanel(p)).innerText()), `19 Books · 12 not linked to another · ${hint}`, `${mode} mode`);
  }
  const us = await page.context().newPage();
  await start(us, { region: 'en-US', ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(us, '');
  assert.equal(flat(await graphFooter(viewPanel(us)).innerText()), `19 Books · 12 not linked to another · ${HINT.click}`, 'en-US: the same digits');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-45

test('fr_qry_07_ac45_cap_and_show_all', async ({ page }) => {
  const core = await start(page, { svazky: 160 });
  await must(tab(page, SVAZKY), 'tab Svazky', 8000);
  const g = await asGraph(page, SVAZKY);
  const first150 = Array.from({ length: 150 }, (_, i) => `Books/Svazek ${String(i + 1).padStart(3, '0')}.md`);
  assert.deepEqual([g.nodes, g.edges.length, g.total, g.truncated], [first150, 149, 160, true], '(1) Svazek 001…150, 149 edges, truncated');
  assert.equal((await amongCalls(core)).at(-1)?.paths.length, 160, '(1) limit: 50 not applied: 160 paths asked');
  assert.equal((await amongCalls(core)).at(-1)?.cap, 150, '(1) cap 150');
  assert.equal(flat(await graphBanner(panel(page)).innerText()).replace(/\s*Show all$/, ''), '160 Books in this view. Showing the 150 most connected.', '(1) the banner');
  await click(showAllBtn(panel(page)), 'Show all');
  const all = await graphWhen(page, (x) => x?.nodes.length === 160);
  assert.deepEqual([all?.nodes.length, all?.edges.length, all?.showAll], [160, 149, true], '(2) Show all: 160 nodes, 149 edges');
  assert.equal(flat(await graphBanner(panel(page)).innerText()), 'Showing all 160 Books.', '(2) the banner');
  await click(allTab(page), 'All Books');
  await selectTab(page, SVAZKY);
  assert.equal((await graphWhen(page, (x) => x?.nodes.length === 150))?.nodes.length, 150, '(2) back: 150 again');
  assert.ok(!JSON.stringify(await uiState(core)).match(/showAll/i), '(2) ui-state.json holds no show-all value');
  // (3) 1,100 generated.
  const p2 = await page.context().newPage();
  await start(p2, { svazky: 1100 });
  await must(tab(p2, SVAZKY), 'tab Svazky', 8000);
  const big = await asGraph(p2, SVAZKY);
  assert.deepEqual([big.nodes, big.edges.length], [first150, 149], '(3) the same 150 and 149 edges');
  // D-2898 (BP-15): the raw text keeps the no-break space; both sides are normalized the same way.
  const bannerRaw = (await graphBanner(viewPanel(p2)).innerText()).normalize('NFC');
  assert.ok(bannerRaw.includes('1 100'), '(3) a no-break space (cs)');
  assert.equal(flat(bannerRaw), flat('1 100 Books in this view. Too many to show at once: filter the view.'), '(3) the banner');
  assert.equal(await showAllBtn(viewPanel(p2)).count(), 0, '(3) no Show all');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-46

test('fr_qry_07_ac46_click_previews_double_click_opens', async ({ page }) => {
  const core = await start(page, { ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(page, '');
  const n0 = (await writtenPaths(core)).length, v0 = await navs(core);
  await click(graphNode(panel(page), ATLAS), 'Atlas');
  const pv = await must(page.locator(`[data-preview-path="${ATLAS}"]`), '(1) the popover Preview: Atlas mlhy');
  assert.equal(await pv.getAttribute('aria-label'), 'Preview: Atlas mlhy', '(1) its name');
  const txt = flat(await pv.innerText());
  assert.ok(txt.includes('Book · 6 connections'), `(1) Book · 6 connections: ${txt}`);
  assert.ok(!/Center graph here|In full graph/.test(txt), '(1) no Center graph here, no In full graph');
  // D-2898 (BP-15): anchored to the previewed title, so the property chip `Open Čarovná mapa` doesn't match.
  assert.equal(await pv.getByRole('button', { name: /^⟦?Open Atlas mlhy⟧?$/ }).count(), 1, '(1) Open');
  assert.equal(await graphNode(panel(page), ATLAS).getAttribute('data-selected'), 'true', '(1) Atlas selected');
  // D-2899 (BP-20): the beside preview (D-2888) may cover Mlhy; it's reached by its element.
  await graphNode(panel(page), MLHY).dispatchEvent('click');
  await must(page.locator(`[data-preview-path="${MLHY}"]`), '(1) Mlhy replaces it');
  const box = await viewCanvas(panel(page)).boundingBox();
  await page.mouse.click(box!.x + 6, box!.y + 6);
  await sleep(200);
  assert.equal(await popover(page).count(), 0, '(1) a click on empty canvas closes it');
  assert.equal(await viewCanvas(panel(page)).locator('[data-graph-node][data-selected="true"]').count(), 0, '(1) and clears the selection');
  assert.deepEqual([(await writtenPaths(core)).length - n0, (await navs(core)) - v0], [0, 0], '(1) nothing written, no nav_opened');
  await graphNode(panel(page), ATLAS).dblclick();
  await eventually(() => page.evaluate(() => location.hash), (h) => decodeURIComponent(h).includes('note/Books/Atlas mlhy.md'));
  assert.equal((await navs(core)) - v0, 1, '(2) one nav_opened');
  await page.keyboard.press('Meta+BracketLeft');
  await must(viewCanvas(panel(page)), '(2) Back: All Books as Graph', 3000);
  assert.equal((await tabs(page)).find((t) => t.selected)?.name, '', '(2) All Books selected');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-47

test('fr_qry_07_ac47_sort_group_columns_hidden_and_kept', async ({ page }) => {
  const core = await start(page, {});
  await must(tab(page, VYB), 'tab Výborné knihy', 8000);
  await selectTab(page, VYB);
  await must(viewCanvas(panel(page)), '(1) Výborné knihy draws a graph', 3000);
  assert.equal(await filterField(page).count(), 1, '(1) Filter Books…');
  assert.equal(await tagFilterButton(page).count(), 1, '(1) Filter by tag');
  assert.equal(await toolbarMenuButton(page).count(), 1, '(1) View actions');
  assert.deepEqual([await groupButton(panel(page)).count(), await sortButton(panel(page)).count(), await columnsButton(page).count()], [0, 0, 0], '(1) no Group, sort or Columns');
  assert.equal(await toolbar(page).locator('[data-command="graph.sizeByLinks"], [role="checkbox"]').count(), 0, 'no Size nodes by links control');
  assert.deepEqual(await writtenPaths(core), [], '(2) opening writes nothing');
  await click(displayButton(panel(page), 'table'), 'Table');
  const t = expectedGraph('types/book-overlay-vyborne-view-table.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (x) => x === t), t, '(3) only line 17');
  const groups = await eventually(() => groupsIn(panel(page)), (g) => g.length === 2);
  assert.deepEqual(groups.map((x) => [x.id, x.rows]), [
    [`relation:${nfc('Autoři/Eva Lindová.md')}`, sortedPaths(['Atlas mlhy', 'Cizí přístavy', 'Mapa bez severu'])], [`relation:${nfc('Autoři/Lucie Horká.md')}`, [bp('Čarovná mapa')]],
  ], '(3) grouped by Author, title ↑');
  await click(displayButton(panel(page), 'graph' as any), 'Graph');
  assert.equal(await fileWhen(core, BOOK_YML, (x) => x === OVERLAY_BOOK), OVERLAY_BOOK, '(4) back; group_by: author stays');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-48

test('fr_qry_07_ac48_zoom_resets_nothing_new_stored', async ({ page }) => {
  const core = await start(page, { ui: { allView: ALL_GRAPH } });
  const g0 = await asGraph(page, '');
  const u0 = await uiWrites(core);
  await graphNode(panel(page), ATLAS).focus();
  await page.keyboard.press('+');
  await page.keyboard.press('+');
  const z = await graphWhen(page, (x) => !!x && Math.abs(x.zoom - g0.zoom * 1.5625) < 0.01);
  assert.ok(z && Math.abs(z.zoom - g0.zoom * 1.5625) < 0.01, 'zoomed in twice');
  await page.mouse.wheel(0, 120);
  await selectTab(page, PROP);
  await click(allTab(page), 'All Books');
  const back = await graphWhen(page, (x) => !!x && x.nodes.length === 19);
  assert.ok(back && Math.abs(back.zoom - g0.zoom) < 0.001, `the first-paint fit again (${back?.zoom} vs ${g0.zoom})`);
  const svg = await viewCanvas(panel(page)).boundingBox();
  for (const b of await markBoxes(page, panel(page))) void b;
  const nodesBox = await viewCanvas(panel(page)).locator('[data-graph-node]').evaluateAll((ns) => ns.map((n) => (n as SVGGraphicsElement).getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  assert.ok(nodesBox.every(([l, t, r, b]) => l >= svg!.x + 23 && t >= svg!.y + 23 && r <= svg!.x + svg!.width - 23 && b <= svg!.y + svg!.height - 23), 'every node inside with a 24 px margin');
  // D-2898 (BP-16): choosing a tab and All Books writes `lastTab` (D-1765), two writes; nothing graph-specific is stored.
  assert.ok((await uiWrites(core)) - u0 <= 2, 'only the two lastTab writes of choosing a tab and All Books');
  const after48 = JSON.stringify(await uiState(core));
  assert.ok(!/"(zoom|pan|panX|panY|showAll|selected|selection|positions?)"\s*:/i.test(after48), 'no ui_state for zoom, pan, selection or Show all');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-09 AC-11

test('fr_qry_09_ac11_graph_display_is_live', async ({ page }) => {
  const core = await start(page, { ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(page, '');
  const horach = bp('Kniha o horách');
  await core.setFile(horach, ((await fileText(core, horach)) ?? '') + '\nViz [[Mapa bez severu]].\n');
  const a = await graphWhen(page, (x) => x?.edges.length === 7, 2000);
  assert.ok(edgeSet(a).includes([bp('Kniha o horách'), bp('Mapa bez severu')].sort().join('|')), 'the new edge within 2 s');
  assert.equal(await footerIs(page, `19 Books · 11 not linked to another · ${HINT.click}`), `19 Books · 11 not linked to another · ${HINT.click}`, 'the footer: 11 not linked');
  await core.setFile(MLHY, swap(await fileText(core, MLHY), 'předloha: "[[Dům u řeky]]"\n', ''));
  const b = await graphWhen(page, (x) => !!x && !edgeSet(x).includes([bp('Dům u řeky'), MLHY].sort().join('|')), 2000);
  assert.ok(b && !edgeSet(b).includes([bp('Dům u řeky'), MLHY].sort().join('|')), 'Mlhy–Dům removed');
  await core.setFile(bp('Nová kniha'), '---\ntype: book\ntitle: Nová kniha\n---\n');
  assert.equal((await graphWhen(page, (x) => x?.nodes.length === 20, 2000))?.nodes.length, 20, 'a new book adds a node');
  await click(graphNode(panel(page), ATLAS), 'select Atlas');
  await core.renameFile(ATLAS, `.trash/${ATLAS}`);
  const t = await graphWhen(page, (x) => !!x && !x.nodes.includes(ATLAS), 2000);
  assert.ok(t && !t.nodes.includes(ATLAS), 'Atlas moved to the trash: its node gone');
  assert.equal(await eventually(() => popover(page).count(), (n) => n === 0, 1000), 0, 'the preview closed'); // a moment after the node
  // Ten changes within 500 ms: at most 3 graph_among calls.
  const c0 = (await amongCalls(core)).length;
  // Sent from inside the page, one every 40 ms: a trip from the test for each made them take 1 to 2 s on a busy Mac.
  const h0 = (await fileText(core, horach)) ?? '';
  const texts = Array.from({ length: 10 }, (_, i) => h0 + Array.from({ length: i + 1 }, (_x, n) => `\nŘádek ${n}.\n`).join(''));
  await page.evaluate(async ([path, all]) => {
    const t0 = performance.now();
    for (const [i, text] of all.entries()) {
      const wait = t0 + i * 40 - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      (window as any).__teggFake.setFile(path, text);
    }
  }, [horach, texts] as const);
  await sleep(1500);
  assert.ok((await amongCalls(core)).length - c0 <= 3, `ten changes: at most 3 calls (got ${(await amongCalls(core)).length - c0})`);
  // On Rozečtené as Graph, Mlhy set to Read removes its node.
  await asGraph(page, ROZ);
  await core.setFile(MLHY, swap(await fileText(core, MLHY), 'status: To read\n', 'status: Read\n'));
  const r = await graphWhen(page, (x) => !!x && !x.nodes.includes(MLHY), 2000);
  assert.ok(r && !r.nodes.includes(MLHY), 'Rozečtené: Mlhy gone');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-40

test('fr_typ_09_ac40_all_plural_graph_on_this_mac', async ({ page }) => {
  const core = await start(page, { ui: { allView: { book: { view: 'table', groupBy: null, groupPeriod: false, lanes: 'columns' } }, typeSort: { book: [{ by: 'modified', order: 'desc' }] } } });
  await must(allTab(page), 'All Books', 8000);
  await click(allTab(page), 'All Books');
  const u0 = await uiWrites(core);
  await click(displayButton(panel(page), 'graph' as any), 'Graph');
  await must(viewCanvas(panel(page)), 'All Books as Graph', 3000);
  const st = await eventually(() => uiState(core), (u) => u?.allView?.book?.view === 'graph');
  assert.deepEqual(st?.allView?.book, { view: 'graph', groupBy: null, groupPeriod: false, lanes: 'columns' }, 'allView.book gains view: graph with its other fields');
  assert.equal((await uiWrites(core)) - u0, 1, 'one ui_state_set');
  assert.deepEqual(await writtenPaths(core), [], 'no vault file');
  await click(displayButton(panel(page), 'table'), 'Table');
  const st2 = await eventually(() => uiState(core), (u) => u?.allView?.book?.view === 'table');
  assert.equal(st2?.allView?.book?.view, 'table', 'Table writes view: table');
  assert.deepEqual(st2?.typeSort?.book, [{ by: 'modified', order: 'desc' }], 'typeSort unchanged');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-06 AC-30

test('fr_qry_06_ac30_query_page_reads_graph_as_a_table', async ({ page }) => {
  const core = await start(page, { route: queryRoute(PROP) });
  const rows = await eventually(() => panelRows(page).then((r) => (r.length ? r : main(page).locator('[data-query-result]').evaluateAll((xs) => xs.map((x) => (x.getAttribute('data-query-result') ?? '').normalize('NFC').split('/').pop()!.replace(/\.md$/, ''))))), (r) => r.length === 10, 8000);
  assert.deepEqual(rows, ['Atlas mlhy', 'Cizí přístavy', 'Čarovná mapa', 'Čtvrtá zima', 'Dům u řeky', 'Kniha o čaji', 'Kniha o horách', 'Mapa bez severu', 'Mlhy nad Vltavou', 'Noční vlak'].map(nfc), 'R250\'s 10 rows');
  assert.deepEqual(await offered(main(page)), ['list', 'table', 'wall'], 'List, Table, Wall');
  assert.equal(await pressed(main(page)), 'table', 'Table pressed');
  assert.equal(await main(page).locator('p.query-notice').count(), 0, 'no notice');
  await click(displayButton(main(page), 'table'), 'Table');
  await sleep(300);
  assert.deepEqual(await writtenPaths(core), [], 'opening and Table write nothing');
  await click(displayButton(main(page), 'list'), 'List');
  const want = expectedGraph('queries/propojene-knihy-view-list.yml');
  assert.equal(await fileWhen(core, qfile(PROP), (t) => t === want), want, 'List: line 10 view: list and modified:');
});

// ------------------------------------------------------------------------------------------------ FR-FMT-06 AC-9

test('fr_fmt_06_ac9_blocks_draw_graph_as_a_table', async ({ page }) => {
  const core = await start(page, { route: noteRoute(GRAF) });
  const blocks = main(page).locator('figure[data-query-block]');
  await must(blocks.nth(1), 'two blocks', 8000);
  for (const i of [0, 1]) {
    assert.deepEqual(await eventually(() => offered(blocks.nth(i)), (o) => o.length > 0), ['list', 'table', 'wall'], `(1) block ${i + 1}: three`);
    assert.equal(await pressed(blocks.nth(i)), 'table', `(1) block ${i + 1}: Table pressed`);
    assert.equal(await blocks.nth(i).locator('p.query-notice').count(), 0, `(1) block ${i + 1}: no notice`);
    assert.equal(await blocks.nth(i).getAttribute('data-display'), 'table', `(1) block ${i + 1}: shown as a Table`);
    assert.equal(await blocks.nth(i).getAttribute('data-display-effective'), 'graph', `(1) block ${i + 1}: effective graph`);
  }
  const g2 = await eventually(() => groupsIn(blocks.nth(1)), (g) => g.length === 2);
  assert.deepEqual(g2.map((g) => [g.id, g.rows]), [
    ['option:Reading', ['Noční vlak', 'Atlas mlhy', 'Účetní ze Žižkova', 'Světla přístavu'].map(bp)], ['option:To read', ['Mlhy nad Vltavou', 'Dům u řeky', 'Kniha o horách'].map(bp)],
  ], '(1) block 2: grouped by Status');
  for (const i of [0, 1]) await click(displayButton(blocks.nth(i), 'table'), `(2) Table in block ${i + 1}`);
  await sleep(600);
  assert.deepEqual(await writtenPaths(core), [], '(2) Table writes nothing');
  await click(displayButton(blocks.nth(1), 'wall'), 'Wall in block 2');
  const w = expectedGraph('notes/graf-v-poznamce-b2-view-wall.md');
  assert.equal(await fileWhen(core, GRAF, (t) => t === w, 4000), w, '(3) line 18 → view: wall');
  await must(wallIn(blocks.nth(1)), '(4) a wall', 3000);
  assert.ok(OVERLAY_GRAF.includes('view: graph'), 'setup');
});

// ------------------------------------------------------------------------------------------------ FR-FMT-07 AC-44

test('fr_fmt_07_ac44_view_graph_round_trips', async ({ page }) => {
  const core = await start(page, {});
  await must(tab(page, SVAZKY), 'tabs', 8000);
  for (const name of ['', ROZ, 'Přečtené 2026', VYB, PROP, SVAZKY]) { if (name === '') await click(allTab(page), 'All'); else await selectTab(page, name); }
  await sleep(500);
  await page.evaluate((r) => { location.hash = r; }, queryRoute(PROP));
  await sleep(500);
  await page.evaluate((r) => { location.hash = r; }, noteRoute(GRAF));
  await sleep(800);
  assert.deepEqual(await writtenPaths(core), [], 'opening every tab, the query page and the note writes nothing');
  assert.deepEqual([await fileText(core, BOOK_YML), await fileText(core, qfile(PROP)), await fileText(core, qfile(SVAZKY)), await fileText(core, GRAF)],
    [OVERLAY_BOOK, OVERLAY_PROP, OVERLAY_SVAZKY, OVERLAY_GRAF], 'byte-identical');
  await selectTab(page, VYB).catch(() => undefined);
  assert.equal(await viewCanvas(panel(page)).count(), 1, 'Výborné knihy is a Graph');
});

// ------------------------------------------------------------------------------------------------ FR-FMT-12 AC-21

test('fr_fmt_12_ac21_graph_display_nfd_is_one_node', async ({ page }) => {
  const nfd = (s: string) => s.normalize('NFD');
  await start(page, {
    ui: { allView: ALL_GRAPH },
    edit: (f) => {
      f[MLHY] = swap(f[MLHY], '[[Atlas mlhy|Atlasu mlhy]]', `[[${nfd('Atlas mlhy')}|Atlasu mlhy]]`);
      const car = bp('Čarovná mapa');
      f[nfd(car)] = f[car];
      delete f[car];
    },
  });
  const g = await asGraph(page, '');
  assert.deepEqual([g.nodes.length, g.edges.length], [19, 6], '19 nodes, 6 edges');
  const dom = await drawnGraph(panel(page));
  assert.deepEqual(dom.nodes, paths19, 'NFC data-paths');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-30

test('fr_typ_01_ac30_type_settings_names_graph_views', async ({ page }) => {
  await start(page, { route: 'type-settings/book' });
  const section = main(page).getByRole('region', { name: /^⟦?Views⟧?$/ }).or(main(page).locator('section[data-section="views"]'));
  await must(section, 'Views section', 8000);
  const text = flat(await eventually(() => section.first().innerText(), (t) => /Svazky\s*Graph/.test(flat(t))));
  for (const [name, kind] of [['All Books', 'Default · always first'], [ROZ, 'Wall · by Status'], ['Přečtené 2026', 'Table'], [VYB, 'Graph'], [PROP, 'Graph'], [SVAZKY, 'Graph']]) {
    assert.ok(new RegExp(`${nfc(name)}\\s*${kind.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(text), `${name}: ${kind} (in ${text})`);
  }
  assert.ok(!/Graph · by/.test(text), 'Výborné knihy\'s group_by isn\'t named');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-63, FR-STO-07 AC-19

async function tour(page: Page, core: FakeCoreHandle) {
  await asGraph(page, '');
  await graphNode(panel(page), ATLAS).focus();
  for (const k of ['+', '-', '0', 'ArrowRight', 'ArrowLeft', 'Enter', 'Escape', 'Escape']) await page.keyboard.press(k);
  await page.mouse.wheel(0, 100);
  await (await must(filterField(page), 'Filter Books…')).fill('mlh');
  await filterField(page).fill('');
  await asGraph(page, SVAZKY);
  await click(showAllBtn(panel(page)), 'Show all');
  await asGraph(page, PROP);
  void core;
}

test('fr_syn_06_ac63_graph_display_writes_only_display_choices', async ({ page }) => {
  const core = await start(page, { svazky: 160, ui: { preview: CLICK } });
  await tour(page, core);
  assert.deepEqual(await writtenPaths(core), [], 'the Graph tour writes no vault file');
  await asGraph(page, 'Přečtené 2026');
  assert.deepEqual(await writtenPaths(core), [BOOK_YML], 'a tab display change: book.yml once');
});

test('fr_sto_07_ac19_graph_display_stores_only_the_display', async ({ page }) => {
  const core = await start(page, { svazky: 160, ui: { preview: CLICK } });
  const before = await uiState(core);
  await tour(page, core);
  const after = await uiState(core);
  const keysOf = (o: unknown, p = ''): string[] => (o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => keysOf(v, `${p}${k}.`)) : [p.slice(0, -1)]);
  const diff = [...new Set([...keysOf(before), ...keysOf(after)])].filter((k) => JSON.stringify(k.split('.').reduce((o: any, x) => o?.[x], before)) !== JSON.stringify(k.split('.').reduce((o: any, x) => o?.[x], after)));
  // D-2898 (BP-16): `allView.book` is written as its full object and the App writes its defaults and `lastTab` (D-1765);
  // the display is Graph and nothing graph-specific is added.
  assert.equal(after?.allView?.book?.view, 'graph', 'allView.book.view is graph');
  assert.deepEqual(diff.filter((k) => !k.startsWith('allView.book.') && !k.startsWith('typeViews.lastTab.') && k !== 'otherPropertiesOpen'), [], 'no other ui-state.json change');
  assert.ok(!/zoom|pan|showAll|selected|position/i.test(JSON.stringify(after?.allView ?? {})), 'no zoom, pan, selection, show-all or position key');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-12 AC-23

test('fr_lnk_12_ac23_graph_display_preview_modes', async ({ page }) => {
  const core = await start(page, { ui: { allView: ALL_GRAPH, preview: { mode: 'hover', hoverDelay: 1000 } } });
  await asGraph(page, '');
  const n = await must(graphNode(panel(page), ATLAS), 'Atlas');
  await n.hover();
  await sleep(900);
  assert.equal(await popover(page).count(), 0, 'no popover before 1,000 ms');
  await must(page.locator(`[data-preview-path="${ATLAS}"]`), 'the popover at 1,000 ms', 400);
  assert.equal(await viewCanvas(panel(page)).locator('[data-hover-ring]').count(), 1, 'the hover ring');
  const v0 = await navs(core);
  await n.click();
  await eventually(() => page.evaluate(() => decodeURIComponent(location.hash)), (h) => h.includes('note/Books/Atlas mlhy.md'));
  assert.equal((await navs(core)) - v0, 1, 'hover mode: a click opens');
  const p2 = await page.context().newPage();
  await start(p2, { ui: { allView: ALL_GRAPH, preview: { mode: 'off', hoverDelay: 1000 } } });
  await asGraph(p2, '');
  await graphNode(viewPanel(p2), ATLAS).hover();
  await sleep(1200);
  assert.equal(await popover(p2).count(), 0, 'off: resting shows no popover');
  await graphNode(viewPanel(p2), ATLAS).focus();
  await p2.keyboard.press('Alt+Space');
  await must(p2.locator(`[data-preview-path="${ATLAS}"]`), 'off: ⌥Space previews');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-65

test('fr_ux_03_ac65_graph_display_by_keyboard', async ({ page }) => {
  const core = await start(page, { ui: { allView: ALL_GRAPH, preview: CLICK } });
  await asGraph(page, '');
  // D-2898 (BP-17): `All Books` has no `View actions`; the Tab starts from the display switch's `Graph` button.
  await (await must(displaySwitch(panel(page)).locator('button[data-display="graph"]'), 'Graph')).focus();
  await page.keyboard.press('Tab');
  assert.equal(await focusedNode(page), ATLAS, '(1) Tab lands on Atlas');
  assert.equal(await viewCanvas(panel(page)).locator('[data-graph-node][tabindex="0"]').count(), 1, '(1) one node has tabindex 0');
  await page.keyboard.press('Enter');
  await must(page.locator(`[data-preview-path="${ATLAS}"]`), '(2) ⏎ previews');
  assert.equal(await focusedNode(page), ATLAS, '(2) the focus kept');
  const z0 = (await viewGraph(page))[0]?.zoom ?? 0;
  await page.keyboard.press('+');
  assert.ok(Math.abs(((await graphWhen(page, (x) => !!x && x.zoom !== z0))?.zoom ?? 0) - z0 * 1.25) < 0.01, '(3) + zooms ×1.25');
  await page.keyboard.press('0');
  const h0 = await page.evaluate(() => location.hash);
  await page.keyboard.press('c');
  await sleep(200);
  assert.equal(await page.evaluate(() => location.hash), h0, '(3) C does nothing');
  await page.keyboard.press('Escape');
  await sleep(150);
  assert.equal(await popover(page).count(), 0, '(4) Esc closes the preview');
  assert.equal(await focusedNode(page), ATLAS, '(4) the focus on the node');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-view-tab')), '', '(4) the second Esc: the All Books tab');
  await (await must(filterField(page), 'Filter Books…')).focus();
  await page.keyboard.type('C+0');
  assert.equal(await filterField(page).inputValue(), 'C+0', '(5) typing in the filter gives the text');
  const v0 = await navs(core);
  await filterField(page).fill('');
  await graphNode(panel(page), ATLAS).focus();
  await page.keyboard.press('Meta+Enter');
  await eventually(() => page.evaluate(() => decodeURIComponent(location.hash)), (h) => h.includes('note/Books/Atlas mlhy.md'));
  assert.equal((await navs(core)) - v0, 1, '(2) ⌘⏎ opens Atlas');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-66

test('fr_ux_03_ac66_display_as_graph_command', async ({ page }) => {
  const core = await start(page, { overlay: false });
  await must(tab(page, 'Přečtené 2026'), 'tab', 8000);
  await selectTab(page, 'Přečtené 2026');
  await runCommand(page, 'Display as graph');
  const want = expectedGraph('types/book-prectene-view-graph.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === want), want, 'one write, as the button');
  await must(viewCanvas(panel(page)), 'the tab draws a graph', 3000);
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-36

test('fr_ux_08_ac36_graph_display_for_voiceover', async ({ page }) => {
  await start(page, { ui: { allView: ALL_GRAPH } });
  await asGraph(page, '');
  const sw = await must(displaySwitch(panel(page)), 'Display');
  const btns = await sw.locator('button').evaluateAll((bs) => bs.map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]));
  assert.deepEqual(btns, [['List', 'false'], ['Table', 'false'], ['Wall', 'false'], ['Graph', 'true']], 'four buttons with their pressed state');
  const svg = await must(viewCanvas(panel(page)), 'the canvas');
  assert.deepEqual([await svg.getAttribute('aria-label'), await svg.getAttribute('aria-description')], ['Graph of All Books: 19 Books', 'Use the arrow keys to move between results.'], 'the canvas');
  const a = graphNode(panel(page), ATLAS);
  assert.deepEqual([await a.getAttribute('aria-label'), await a.getAttribute('aria-description')], ['Atlas mlhy, Book', '6 connections. 1 of 19.'], 'Atlas');
  assert.equal(await graphFooter(panel(page)).getAttribute('role'), 'status', 'the footer is a status region');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-34

test('fr_ux_05_ac34_graph_display_in_both_themes', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    const p = theme === 'light' ? page : await page.context().newPage();
    await start(p, { theme, svazky: 160, ui: { allView: ALL_GRAPH, preview: CLICK } });
    await asGraph(p, '');
    await click(graphNode(viewPanel(p), ATLAS), 'Atlas');
    assert.deepEqual(await axeContrast(p), [], `${theme}: All Books, Atlas selected: no contrast violation`);
    await asGraph(p, VYB);
    assert.deepEqual(await axeContrast(p), [], `${theme}: Výborné knihy`);
    await asGraph(p, SVAZKY);
    await must(graphBanner(viewPanel(p)), 'the banner');
    assert.deepEqual(await axeContrast(p), [], `${theme}: the banner and the footer`);
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-32

test('nfr_oth_02_ac32_graph_display_strings', async ({ page }) => {
  await start(page, { pseudo: true, svazky: 160, ui: { allView: ALL_GRAPH } });
  await asGraph(page, SVAZKY);
  const sw = await must(displaySwitch(panel(page)), 'Display');
  assert.deepEqual(await sw.locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('title'))), ['⟦List⟧', '⟦Table⟧', '⟦Wall⟧', '⟦Graph⟧'], 'tooltips');
  const banner = flat(await graphBanner(panel(page)).innerText());
  assert.ok(banner.startsWith('⟦') && banner.includes('⟧'), `the banner in ⟦ ⟧: ${banner}`);
  const foot = flat(await graphFooter(panel(page)).innerText());
  assert.ok(foot.startsWith('⟦') && foot.endsWith('⟧'), `the footer in ⟦ ⟧: ${foot}`);
  const svg = await must(viewCanvas(panel(page)), 'canvas');
  assert.ok((await svg.getAttribute('aria-label'))?.startsWith('⟦'), 'the canvas name in ⟦ ⟧');
  assert.ok((await svg.getAttribute('aria-description'))?.startsWith('⟦'), 'the canvas description in ⟦ ⟧');
  for (const name of ['Zoom in', 'Zoom out', 'Fit to screen']) assert.equal(await zoomBtn(panel(page), name as any).getAttribute('aria-label'), `⟦${name}⟧`, `${name} in ⟦ ⟧`);
});
