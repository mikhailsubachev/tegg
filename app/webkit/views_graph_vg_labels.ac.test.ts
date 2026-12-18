// Slice VG, L5 (WebKit + fake core): no titles on the type-page Graph display's dots (docs/acceptance/graph-vault.md
// R270, FR-QRY-07 AC-49; views.md R247; docs/contracts/v1-graph.md §25; D-3354). The display has no centre: in dot mode
// (`All Books`, 19 dots) no label at rest at any zoom; hovering Atlas mlhy shows its label (with the Book type's
// `[data-icon]`) and those of its result neighbours as room allows; a click keeps them until Esc or a click on empty
// canvas. `Výborné knihy` (4 tiles) is unchanged. Overlay views-graph/ (views.md part seven), click preview mode.
// Written from the criteria and the contract only (D-61); lookups go through `must` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  ATLAS, VYB, allTab, bp, click, displayButton, eventually, graphFile, graphViewsVault, graphWhen, must, nfc, pressed, selectTab, sleep, startViews,
  typeRoute, viewCanvas, viewPanel, zoomBtn, type FakeCoreHandle, type ViewGraphProbe,
} from './views-graph-helpers';
import { graphLabels } from './graph-helpers';
import { candidatesOf, drawnNeighbours, nextFrame, r270Check, shownLabels } from './graph-labels-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const ALL_GRAPH = { book: { view: 'graph', groupBy: null, groupPeriod: false, lanes: 'columns' } };
const CLICK = { mode: 'click', hoverDelay: 1000 };
const panel = (page: Page) => viewPanel(page);
const ATLAS_SET = ['Atlas mlhy', 'Mapa bez severu', 'Noční vlak', 'Čarovná mapa', 'Cizí přístavy', 'Mlhy nad Vltavou'].map(bp).sort();
const BOOK_ICON = /^icon:\s*(\S+)\s*$/m.exec(graphFile('.tegg/types/book.yml'))?.[1] ?? null;

async function start(page: Page): Promise<FakeCoreHandle> {
  return startViews(page, { route: typeRoute('book'), vault: graphViewsVault({}), ui: { allView: ALL_GRAPH, preview: CLICK } });
}
/** Selects a tab (`''`: All Books) and makes it a Graph when it isn't one yet. */
async function asGraph(page: Page, name: string): Promise<ViewGraphProbe> {
  await must(allTab(page), 'All Books', 8000);
  if (name === '') await click(allTab(page), 'All Books'); else await selectTab(page, name);
  if ((await pressed(panel(page))) !== 'graph') await click(displayButton(panel(page), 'graph' as any), `${name || 'All Books'}: Graph`);
  await must(viewCanvas(panel(page)), `${name || 'All Books'}: the Graph canvas`, 3000);
  const g = await graphWhen(page, (x) => !!x && x.nodes.length > 0);
  assert.ok(g, `${name || 'All Books'}: the Graph display is drawn`);
  return g!;
}
async function none(page: Page, what: string) {
  const shown = await eventually(() => shownLabels(page, panel(page)), (s) => s.length === 0, 1000);
  assert.deepEqual(shown, [], `${what}: no label shown at rest (R270, no centre)`);
  assert.deepEqual(await r270Check(page, { centre: null }, panel(page)), [], `${what}: R270 at rest`);
}
async function markCentre(page: Page, path: string): Promise<{ x: number; y: number }> {
  const m = await must(viewCanvas(panel(page)).locator(`[data-graph-node][data-path="${nfc(path)}"] [data-node-mark]`), `${path}'s mark`);
  const b = await m.first().boundingBox();
  assert.ok(b, `${path}'s mark has a box`);
  return { x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 };
}
/** A point of the canvas farther than 40 px from every mark. */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  const c = await viewCanvas(panel(page)).first().boundingBox();
  assert.ok(c, 'the canvas has a box');
  const marks = await viewCanvas(panel(page)).locator('[data-node-mark]').evaluateAll((ms) => ms.map((m) => { const r = m.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const labels = await viewCanvas(panel(page)).locator('[data-graph-label]').evaluateAll((ls) => ls.map((m) => { const r = m.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const d = (p: { x: number; y: number }, r: { l: number; t: number; r: number; b: number }) => Math.hypot(Math.max(r.l - p.x, 0, p.x - r.r), Math.max(r.t - p.y, 0, p.y - r.b));
  for (let y = c!.y + 20; y < c!.y + c!.height - 20; y += 10) for (let x = c!.x + 20; x < c!.x + c!.width - 20; x += 10) {
    if ([...marks, ...labels].every((r) => d({ x, y }, r) > 40)) return { x, y };
  }
  assert.fail('an empty spot of the Graph canvas');
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-49

test('fr_qry_07_ac49_graph_display_no_titles_on_dots', async ({ page }) => {
  await start(page);
  // (1) All Books as Graph (19 dots): no label at rest at 50 %, 100 %, 250 % and after Fit to screen.
  const g = await asGraph(page, '');
  assert.equal(g.nodes.length, 19, 'setup: 19 results drawn');
  assert.equal(g.mode, 'dot', 'setup: dot mode');
  const zoom = async () => (await graphWhen(page, (x) => !!x, 500))?.zoom ?? NaN;
  await none(page, '(1) first paint');
  const zs: number[] = [await zoom()];
  for (let i = 0; i < 4; i++) { await click(zoomBtn(panel(page), 'Zoom out'), 'Zoom out').catch(() => {}); await sleep(100); zs.push(await zoom()); await none(page, `(1) zoom out ${i + 1}`); }
  await click(zoomBtn(panel(page), 'Fit to screen'), 'Fit to screen');
  await sleep(150);
  await none(page, '(1) after Fit to screen');
  for (let i = 0; i < 6; i++) { await click(zoomBtn(panel(page), 'Zoom in'), 'Zoom in').catch(() => {}); await sleep(100); zs.push(await zoom()); await none(page, `(1) zoom in ${i + 1}`); }
  assert.ok(zs.some((z) => z <= 0.5 + 1e-6) && zs.some((z) => z >= 2.5 - 1e-6), `(1) checked at 50 % or lower and at 250 % or higher (${zs.map((z) => z.toFixed(2)).join(', ')})`);
  await click(zoomBtn(panel(page), 'Fit to screen'), 'Fit to screen');
  await sleep(150);
  await none(page, '(1) at the fit again');

  // (2) Hovering Atlas mlhy: its label with the Book type's icon, and only labels of its result neighbours.
  const nb = await drawnNeighbours(page, panel(page));
  assert.deepEqual([...candidatesOf(nb, { centre: null, shown: [ATLAS] })].sort(), ATLAS_SET, 'setup: Atlas\'s result neighbours are Mapa bez severu, Noční vlak, Čarovná mapa, Cizí přístavy, Mlhy nad Vltavou');
  assert.ok(BOOK_ICON, 'setup: the Book type names its icon');
  const a = await markCentre(page, ATLAS);
  await page.mouse.move(a.x - 2, a.y);
  await page.mouse.move(a.x, a.y);
  await nextFrame(page);
  const al = (await graphLabels(page, panel(page))).find((l) => l.k === nfc(ATLAS));
  assert.equal(al?.shown, 'true', '(2) the hovered Atlas\'s label is shown within one frame');
  assert.equal((await eventually(async () => (await graphLabels(page, panel(page))).find((l) => l.k === nfc(ATLAS)), (l) => l?.icon === BOOK_ICON, 1000))?.icon, BOOK_ICON,
    `(2) Atlas's label holds its type's [data-icon="${BOOK_ICON}"]`);
  const hov = await shownLabels(page, panel(page));
  assert.deepEqual(hov.filter((k) => !ATLAS_SET.includes(k)), [], `(2) only labels of Atlas's set (${JSON.stringify(hov)})`);
  assert.deepEqual(await r270Check(page, { centre: null, pointed: ATLAS }, panel(page)), [], '(2) R270 with Atlas hovered');

  // A click keeps them until Esc or a click on empty canvas; then none.
  const select = async (what: string) => {
    const c = await markCentre(page, ATLAS);
    await page.mouse.click(c.x, c.y);
    const away = await emptySpot(page);
    await page.mouse.move(away.x, away.y);
    await sleep(200);
    const kept = await shownLabels(page, panel(page));
    assert.ok(kept.length > 0, `${what}: the selection's labels stay after the pointer leaves (${JSON.stringify(kept)})`);
    assert.deepEqual(kept.filter((k) => !ATLAS_SET.includes(k)), [], `${what}: only labels of Atlas's set (${JSON.stringify(kept)})`);
    assert.deepEqual(await r270Check(page, { centre: null, selected: ATLAS }, panel(page)), [], `${what}: R270 with Atlas selected`);
  };
  await select('(2) a click on Atlas');
  await page.keyboard.press('Escape');
  await none(page, '(2) after Esc');
  await select('(2) a click on Atlas again');
  const e = await emptySpot(page);
  await page.mouse.click(e.x, e.y);
  await none(page, '(2) after a click on empty canvas');

  // (3) Výborné knihy (4 tiles): unchanged, labels by priority with no centre, at least one shown.
  await asGraph(page, VYB);
  await sleep(150);
  const ls = await graphLabels(page, panel(page));
  assert.equal(ls.length, 4, '(3) Výborné knihy: 4 labels');
  assert.ok(ls.filter((l) => l.shown === 'true').length >= 1, `(3) Výborné knihy (tiles): at least one label shown (${ls.filter((l) => l.shown === 'true').length})`);
});
