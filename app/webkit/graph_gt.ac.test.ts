// Slice GT, L5: the graph goes through tags and draws every object up to 1,000 in the full view and the panel
// (docs/acceptance/graph.md part seven, R261…R263: FR-GRP-01 AC-86…AC-89, FR-GRP-02 AC-49). Interface
// docs/contracts/v1-graph.md §22: requests with `cap: 1000, showAll: false`; the line is one `role="status"` element
// `[data-graph-capped]` with the text `Showing <shown> of <count> · most connected first`, beside the buttons `Depth
// <d − 1> · <n>` (both) and `Filter types…` (full view only); positions are `layout(model, drawingArea(n, size))` about
// the canvas's centre. Kept sets are written out from D-978's rule (fixture README "The hub"). Positions are compared
// with the app's own modules run in the same page (as slice GL). Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  KEPT_1000, P, atDepth, boxesHit, canvasRect, click, drawn, drawnEdges, drawnKeys, eventually, fitBtn, flat, graphVault, headingIs, headingText, lastGraphResult,
  layoutInPage, layoutPoints, main, must, nfc, openGraph, pairOf, screenBoxes, seen, sleep, typeBox, waitDrawn, zoomIn, zoomOf,
  type FakeCoreHandle, type Scope,
} from './graph-helpers';
import { GP, chooseDepth, closePopover, openPanel, openPopover, pTypeBox } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

type View = 'full' | 'panel';
type Opened = { page: Page; core: FakeCoreHandle; at?: Scope; scope: ReturnType<typeof main>; view: View };
/** Opens `centre` at `depth` in the full view or the panel (320 px wide) on a new page and waits for `n` drawn nodes. */
async function open(browser: Browser, view: View, centre: string, depth: 1 | 2 | 3, n: number, o: { hub?: boolean; hiddenTypes?: string[] } = {}): Promise<Opened> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const vault = graphVault({ hub: o.hub });
  const graph = { depth, ...(o.hiddenTypes ? { hiddenTypes: o.hiddenTypes } : {}) };
  const core = view === 'full'
    ? await openGraph(page, centre, { vault, graph, previewMode: 'click' })
    : await openPanel(page, centre, { vault, panel: graph, width: 320, previewMode: 'click' });
  const at = view === 'full' ? undefined : GP(page);
  const k = await waitDrawn(page, n, 12_000, at);
  assert.equal(k.length, n, `${view}, ${centre} at depth ${depth}: ${n} nodes`);
  return { page, core, at, scope: view === 'full' ? main(page) : GP(page), view };
}
const capped = (x: Opened) => x.scope.locator('[data-graph-capped]');
const lineText = async (x: Opened) => flat(await capped(x).first().innerText({ timeout: 500 }).catch(() => ''));
/** No line, no `Show all`, no `Too many to show here` (R262). */
async function wholeGraph(x: Opened, what: string) {
  assert.equal(await capped(x).count(), 0, `${what}: no [data-graph-capped]`);
  assert.equal(await x.scope.getByText(/Showing (all )?[\d,]+/).count(), 0, `${what}: no \`Showing …\``);
  assert.equal(await x.scope.getByRole('button', { name: 'Show all', exact: true }).count(), 0, `${what}: no \`Show all\``);
  assert.equal(await x.scope.getByText('Too many to show here', { exact: true }).count(), 0, `${what}: no \`Too many to show here\``);
}
async function requestsAre1000(x: Opened, what: string) {
  const rs = (await x.core.graphCalls()) as Record<string, unknown>[];
  assert.ok(rs.length > 0, `${what}: graph_neighbourhood was asked`);
  assert.deepEqual([...new Set(rs.map((r) => `${r.cap} ${r.showAll}`))], ['1000 false'], `${what}: every request has cap 1000, showAll false`);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-86

for (const view of ['full', 'panel'] as const) {
  test(`fr_grp_01_ac86_walk_goes_through_tags_${view}`, async ({ browser }) => {
    const x = await open(browser, view, P.plan, 1, 10);
    const go = async (d: 2 | 3, n: number) => {
      if (view === 'panel') { await chooseDepth(x.page, d); await closePopover(x.page); } else await click(main(x.page).getByRole('group', { name: 'Depth', exact: true }).getByRole('button', { name: String(d), exact: true }), `depth ${d}`);
      assert.equal((await waitDrawn(x.page, n, 5000, x.at)).length, n, `Plán at depth ${d}: ${n} nodes`);
    };
    await go(2, 21);
    assert.deepEqual((await drawnKeys(x.page, x.at)).slice().sort(), atDepth(2).map(nfc).sort(), 'depth 2: the keys of FROM_PLAN');
    const d = new Map((await drawn(x.page, x.at)).map((n) => [n.key, n.depth]));
    assert.deepEqual([d.get(nfc(P.faktury)) ?? null, d.get(nfc(P.vylet)) ?? null], [2, 2], 'Faktury through #účty and Výlet through #nápad, at depth 2');
    const es = await drawnEdges(x.page, x.at);
    assert.equal(es.length, 24, '24 edges');
    assert.ok(pairOf(es, 'tag:účty', P.faktury) && pairOf(es, 'tag:nápad', P.vylet) && pairOf(es, P.petr, P.vylet), '#účty – Faktury, #nápad – Výlet and Petr – Výlet are drawn');
    await go(3, 23);
    assert.equal((await drawnEdges(x.page, x.at)).length, 26, 'depth 3: 26 edges');
    const keys = await drawnKeys(x.page, x.at);
    assert.ok(keys.includes(nfc(P.beta)) && keys.includes(nfc('tag:zdraví')) && !keys.includes(nfc(P.nakup)), 'depth 3: Beta and #zdraví, never Nákup');
    await x.page.close();
  });
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-87

for (const view of ['full', 'panel'] as const) {
  test(`fr_grp_01_ac87_every_object_is_drawn_${view}`, async ({ browser }) => {
    const x = await open(browser, view, P.rozcestnik, 2, 161, { hub: true });
    assert.equal((await drawnEdges(x.page, x.at)).length, 160, 'Rozcestník at depth 2: 160 edges');
    await wholeGraph(x, `${view}, Rozcestník at depth 2`);
    if (view === 'full') assert.ok(await headingIs(x.page, 'Local graph of Rozcestník · 161 objects'), `the heading: ${await headingText(x.page)}`);
    await requestsAre1000(x, view);
    await x.page.close();
    if (view === 'full') return;
    const s = await open(browser, 'panel', P.siroky, 1, 161, { hub: true });
    await wholeGraph(s, 'the panel, Široký at depth 1');
    await requestsAre1000(s, 'the panel on Široký');
    await s.page.close();
  });
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-88

for (const view of ['full', 'panel'] as const) {
  test(`fr_grp_01_ac88_above_a_thousand_${view}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const x = await open(browser, view, P.rozcestnik, 3, 1000, { hub: true });
    assert.deepEqual((await drawnKeys(x.page, x.at)).slice().sort(), KEPT_1000, 'all 161 of depths 0…2, the 160 `List` of degree 2, then 679 by path');
    assert.equal((await drawnEdges(x.page, x.at)).length, 999, '999 edges');
    await must(capped(x), 'the line [data-graph-capped]', 2000);
    assert.equal(await capped(x).count(), 1, 'one line');
    assert.equal(await capped(x).first().getAttribute('role'), 'status', 'its role is status');
    assert.ok((await lineText(x)).startsWith('Showing 1,000 of 1,361 · most connected first'), `its text: ${await lineText(x)}`);
    assert.equal(await x.scope.getByRole('button', { name: 'Show all', exact: true }).count(), 0, 'no `Show all`');
    const filter = x.scope.getByRole('button', { name: 'Filter types…', exact: true });
    if (view === 'full') await must(filter, '`Filter types…`');
    else assert.equal(await filter.count(), 0, 'the panel has no `Filter types…`');
    await requestsAre1000(x, view);
    await click(x.scope.getByRole('button', { name: 'Depth 2 · 161', exact: true }), '`Depth 2 · 161`');
    assert.equal((await waitDrawn(x.page, 161, 6000, x.at)).length, 161, 'it draws the 161');
    assert.equal(await eventually(() => capped(x).count(), (n) => n === 0, 2000), 0, 'and the line goes');
    await x.page.close();
  });
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-89

/** The app's `drawingArea(n, size)` (§22.4), run in the page. */
const areaInPage = (page: Page, n: number, size: { width: number; height: number }) => page.evaluate(async ({ n, size }) => {
  const r = await import('/src/graph/room.ts' as string);
  return typeof r.drawingArea === 'function' ? r.drawingArea(n, size) : null;
}, { n, size }).catch(() => null) as Promise<{ width: number; height: number } | null>;

for (const view of ['full', 'panel'] as const) for (const [depth, n] of [[2, 161], [3, 1000]] as const) {
  test(`fr_grp_01_ac89_large_graph_drawing_area_${view}_d${depth}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const bad: string[] = [];
    const x = await open(browser, view, P.rozcestnik, depth, n, { hub: true });
    await sleep(300);
    const c = (await canvasRect(x.page, x.at))!;
    assert.ok(c, 'the canvas');
    // The size the app laid out for (the full view's canvas has a 1 px border, so its box is 2 px larger).
    const ls = await (x.at ?? main(x.page)).locator('svg[data-layout-size]').first().getAttribute('data-layout-size');
    const [w, h] = (ls ?? '').split('x').map(Number);
    const size = { width: w, height: h };
    assert.ok(Math.abs(w - (c.r - c.l)) <= 2 && Math.abs(h - (c.b - c.t)) <= 2, `the layout's size is the canvas's (${ls})`);
    const z0 = await zoomOf(x.page, x.at);
    const bs = await screenBoxes(x.page, x.at);
    const out = bs.filter((b) => !b.mark || b.mark.l < c.l - 0.5 || b.mark.t < c.t - 0.5 || b.mark.r > c.r + 0.5 || b.mark.b > c.b + 0.5).map((b) => b.k);
    if (out.length) bad.push(`after the first paint ${out.length} marks outside the canvas (${out.slice(0, 3).join(', ')})`);
    const ms = bs.filter((b) => b.mark);
    // On screen ± 0.05 px of rounding per side.
    const t = (m: { l: number; t: number; r: number; b: number }) => ({ l: m.l + 0.05, t: m.t + 0.05, r: m.r - 0.05, b: m.b - 0.05 });
    let hits = 0, first = '';
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) if (boxesHit(t(ms[i].mark!), t(ms[j].mark!))) { hits++; first ||= `${ms[i].k} / ${ms[j].k}`; }
    if (hits) bad.push(`${hits} pairs of marks overlap (${first})`);
    const m = ms.find((b) => b.k === nfc(P.rozcestnik))?.mark;
    if (!m || Math.abs((m.l + m.r) / 2 - (c.l + c.r) / 2) > 2 || Math.abs((m.t + m.b) / 2 - (c.t + c.b) / 2) > 2) bad.push(`the centre at the canvas's centre ± 2 px (${JSON.stringify(m)} in ${JSON.stringify(c)})`);
    // §22.4: the drawn positions are layout()'s on drawingArea(n, canvas), about the same centre.
    const area = await areaInPage(x.page, n, size);
    const k = Math.max(1, Math.sqrt((1500 * n) / (size.width * size.height)));
    const want = k > 1 ? { width: Math.round(size.width * k), height: Math.round(size.height * k) } : size;
    assert.deepEqual(area, want, `drawingArea(${n}, ${size.width} × ${size.height}) (R263)`);
    const lay = await layoutInPage(x.page, await lastGraphResult(x.core), area!, view);
    assert.equal(lay.error, null, 'layoutWithInfo in the page');
    const pos = await layoutPoints(x.page, x.at);
    const off = Object.keys(lay.positions).filter((key) => !pos[key] || Math.abs(pos[key].x - lay.positions[key].x) > 0.6 || Math.abs(pos[key].y - lay.positions[key].y) > 0.6);
    if (off.length) bad.push(`${off.length} positions aren't the layout's on the drawing area (${off.slice(0, 3).join(', ')})`);
    // Fit after zooming in gives the first camera's zoom again.
    // The panel has no zoom buttons: `+` and `0` with the focus on the centre (D-1133).
    const press = async (key: string) => { await x.scope.locator('[data-graph-node][data-depth="0"]').first().focus(); await x.page.keyboard.press(key); };
    if (view === 'full') await click(zoomIn(x.page), 'Zoom in'); else await press('+');
    const z1 = await eventually(() => zoomOf(x.page, x.at), (z) => z > z0 * 1.1, 1500);
    if (!(z1 > z0 * 1.1)) bad.push(`Zoom in zooms (${z0} → ${z1})`);
    if (view === 'full') await click(fitBtn(x.page), 'Fit to screen'); else await press('0');
    const z2 = await eventually(() => zoomOf(x.page, x.at), (z) => Math.abs(z - z0) <= 0.01, 1500);
    if (!(Math.abs(z2 - z0) <= 0.01)) bad.push(`Fit gives the first zoom again (${z0} → ${z2})`);
    await x.page.close();
    // The same graph opened twice: the same positions.
    const y = await open(browser, view, P.rozcestnik, depth, n, { hub: true });
    await sleep(300);
    const pos2 = await layoutPoints(y.page, y.at);
    const moved = Object.keys(pos).filter((key) => !pos2[key] || Math.abs(pos2[key].x - pos[key].x) > 0.01 || Math.abs(pos2[key].y - pos[key].y) > 0.01);
    if (moved.length) bad.push(`opened twice: ${moved.length} other positions`);
    await y.page.close();
    assert.deepEqual(bad, [], `AC-89, ${view}, Rozcestník at depth ${depth}`);
  });
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-49

for (const view of ['full', 'panel'] as const) {
  test(`fr_grp_02_ac49_hidden_tags_stop_the_walk_${view}`, async ({ browser }) => {
    const x = await open(browser, view, P.plan, 2, 21);
    if (view === 'panel') await openPopover(x.page);
    await click(view === 'full' ? typeBox(x.page, 'Tags') : pTypeBox(x.page, 'Tags'), 'untick Tags');
    const k = await waitDrawn(x.page, 14, 5000, x.at);
    assert.equal(k.length, 14, 'Plán without Tags at depth 2: 14 nodes');
    assert.equal((await drawnEdges(x.page, x.at)).length, 15, '15 edges');
    for (const gone of [P.faktury, P.vylet]) assert.ok(!k.includes(nfc(gone)), `${gone} isn't reached without the tags`);
    if (view === 'full') assert.ok(await seen(x.scope.getByText('7 hidden', { exact: true }), 2000), '`7 hidden`');
    await x.page.close();
    for (const [d, n, e] of [[1, 8, 8], [3, 16, 17]] as const) {
      const y = await open(browser, view, P.plan, d, n, { hiddenTypes: ['tag'] });
      assert.equal((await drawnEdges(y.page, y.at)).length, e, `Plán without Tags at depth ${d}: ${e} edges`);
      await y.page.close();
    }
    for (const d of [1, 2, 3] as const) {
      const f = await open(browser, view, P.faktury, d, 1, { hiddenTypes: ['tag'] });
      assert.deepEqual(await drawnKeys(f.page, f.at), [nfc(P.faktury)], `Faktury without Tags at depth ${d}: itself alone`);
      await f.page.close();
    }
  });
}
