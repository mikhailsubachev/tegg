// Slice AND-5a, L5p (projects `phone-webkit`, `phone-chromium`; the pinch on Chromium only): docs/acceptance/android-graph.md
// - FR-UX-04 AC-14 (touch targets on the graph's surfaces);
// - FR-GRP-01 AC-63 (pan and zoom by touch), AC-64 (the Mac's layout at the phone's size);
// - FR-GRP-03 AC-11 (a tap selects and shows the sheet), AC-12 (the 24 px hit rule), AC-13 (nodes never move by touch);
// - FR-GRP-06 AC-13 (the non-modal preview sheet up to 45 %).
// Contract docs/contracts/android-graph.md §4 (the pure rules), §8.3 (coordinates: a node's `translate(x y)` is its
// layout point minus half the canvas size; the content group's `translate(tx ty) scale(z)`), §8.4 (touch input),
// §8.5 (selection and camera), §9.2 (the sheet's layout), §14.1 (`graphCamera`, `graphFirstCamera`), §15.2.
// Red-test readings (reported as RT points): "at 100 %" (AC-63) is read relative to the first paint's zoom (the first
// paint is at most 100 %, D-3027), so `Zoom in` / `Zoom out` are checked as × 1.25 / ÷ 1.25; the zoom levels of
// FR-GRP-03 AC-12 (50 %, 100 %, 250 %) are three `Zoom out` taps, the first paint and four `Zoom in` taps; "20 px
// straight below Graf's mark" takes the first of below, above, left, right where no other mark is within 24 px; the
// layout comparison of AC-64 calls `layout` and `buildModel` of app/ui/src/graph/ in Node with the result the fake
// core answered and the canvas size of `graphCamera()`.
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, controls, fileStateOf, isChromium, FRAME, SMALL, systemBack, type PhoneHandle } from './phone-helpers';
import { closestGap, lastGraphResult, markBoxes } from './graph-helpers';
import { movedNodes, sharedLayout } from './graph-clusters-helpers';
import {
  banner, callCount, callIndex, camera, canvasBox, centreOf, doubleTap, drag, emptyPage, emptyPoint, eventually, filtersButton, filtersSheet,
  layoutPositions, markRect, markRects, must, nfc, nodeKeys, openPhoneGraph, P, HUB, pinchAt, pressAt, presetButton, previewSheet, routeIs,
  rx, selection, sheetShows, sleep, startPhoneGraph, tapAt, tapGraph, tapNode, twoFingerTap, uiStateWrites, waitNodes, zoomButton, zoomGroup, graphRoute,
  main, type ScreenRect,
} from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

type Pt = { x: number; y: number };
const dist = (p: Pt, r: ScreenRect) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
/** Opens Plán's graph at `depth` from the start route and waits for its nodes. */
async function planAt(page: Page, depth: 1 | 2, o: Parameters<typeof openPhoneGraph>[2] = {}): Promise<PhoneHandle> {
  const core = await openPhoneGraph(page, P.plan, { ...o, graph: depth === 2 ? { depth: 2 } : undefined });
  await waitNodes(page, depth === 2 ? 21 : 10);
  await sleep(300);
  return core;
}
async function zoomTimes(page: Page, name: 'Zoom in' | 'Zoom out', n: number) {
  for (let i = 0; i < n; i++) { await (await must(zoomButton(page, name), name)).click(); await sleep(60); }
  await sleep(200);
}
const visualScale = (page: Page) => page.evaluate(() => window.visualViewport?.scale ?? 1);

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-14

test('fr_ux_04_ac14_touch_targets_in_the_graph', async ({ browser }) => {
  test.setTimeout(120_000);
  const small = async (page: Page, how: string, scope?: ReturnType<Page['locator']>) => {
    const ctl = (await controls(page, scope)).filter((c) => !c.inert && !c.text && !/data-graph-node|data-node-mark/.test(c.html));
    const bad = ctl.filter((c) => c.hitW < 48 - 0.5 || c.hitH < 48 - 0.5).map((c) => `${c.role} "${c.name.slice(0, 24)}" ${Math.round(c.hitW)}×${Math.round(c.hitH)}`);
    assert.deepEqual(bad, [], `${how}: every control's hit area is at least 48 × 48`);
    return ctl;
  };
  let page = await browser.newPage();
  await page.setViewportSize(SMALL);
  await openPhoneGraph(page, P.plan, { viewport: SMALL, presets: 'valid' });
  await waitNodes(page, 10);
  const page1 = await small(page, 'graph/Plán');
  for (const n of ['1', '2', '3', 'Filters', 'Zoom in', 'Zoom out', 'Fit to screen']) assert.ok(page1.some((c) => c.name === n), `graph/Plán has the control ${n}`);
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'the Depth and filters sheet');
  const sh = await small(page, 'the Depth and filters sheet', filtersSheet(page));
  for (const n of ['All', 'None', 'Close']) assert.ok(sh.some((c) => c.name === n), `the sheet has ${n}`);
  assert.ok(sh.some((c) => c.name === 'Size nodes by links'), 'the sheet has Size nodes by links');
  assert.ok(sh.filter((c) => c.role === 'checkbox').length >= 13, 'each type checkbox and Size nodes by links');
  // Slice GP (FR-UX-04 AC-14 changed; D-2913; AC-Test-Change approved by the owner): no preset button or menu.
  assert.equal(await presetButton(page).count(), 0, 'no preset button in the sheet');
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await must(previewSheet(page), 'the preview sheet');
  const ps = await small(page, 'the preview sheet', previewSheet(page));
  for (const n of ['Center graph here', 'Open']) assert.ok(ps.some((c) => c.name === n), `the sheet has ${n}`);
  await page.close();
  // the banner's Filters
  page = await browser.newPage();
  await page.setViewportSize(SMALL);
  await openPhoneGraph(page, HUB.rozcestnik, { viewport: SMALL, hub: true, graph: { depth: 3 } }); // slice GT: the banner shows above 1,000
  await must(banner(page), 'the banner', 12_000);
  await small(page, 'the banner', banner(page));
  await page.close();
  // Slice AND-6 (FR-UX-04 AC-14 as changed, D-3041): the empty page's Search is gone (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-63

test('fr_grp_01_ac63_pan_and_zoom_by_touch', async ({ page }) => {
  const core = await planAt(page, 2);
  const from = await callIndex(core);
  // one-finger drags of (120, 80), on empty canvas and on Rozpočet's mark
  await tapNode(page, P.zapis);
  assert.ok(await sheetShows(page, 'Zápis z porady'), 'Zápis selected');
  // GL (BP-7): Zápis now lies below the sheet's lift line, so D-3019 lifts the view while the sheet settles; wait for it.
  await sleep(600);
  const sel = (await selection(page)).selected;
  for (const start of ['empty', 'Rozpočet'] as const) {
    const before = await markRects(page);
    const pos = await layoutPositions(page);
    const p = start === 'empty' ? await emptyPoint(page, [(await previewSheet(page).boundingBox().then((b) => b && { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height, width: b.width, height: b.height })) ?? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }]) : centreOf(await markRect(page, P.rozpocet));
    assert.ok(p, `${start}: a start point`);
    await drag(page, p!, 120, 80);
    const after = await markRects(page);
    assert.equal(after.length, before.length, `${start}: the same marks`);
    const vec = after.map((a, i) => ({ dx: a.rect.left - before[i].rect.left, dy: a.rect.top - before[i].rect.top }));
    assert.ok(vec.every((v) => Math.abs(v.dx - 120) <= 10 && Math.abs(v.dy - 80) <= 10), `${start}: every mark moves by (120, 80) ± 10: ${JSON.stringify(vec.slice(0, 3))}`);
    assert.ok(vec.every((v) => Math.abs(v.dx - vec[0].dx) <= 0.5 && Math.abs(v.dy - vec[0].dy) <= 0.5), `${start}: all marks by the same vector (± 0.5)`);
    const pos2 = await layoutPositions(page);
    const moved = Object.keys(pos).filter((k) => !pos2[k] || Math.abs(pos2[k].x - pos[k].x) > 0.01 || Math.abs(pos2[k].y - pos[k].y) > 0.01);
    assert.deepEqual(moved, [], `${start}: no node's layout position changes`);
    assert.deepEqual((await selection(page)).selected, sel, `${start}: the selection doesn't change`);
    await drag(page, { x: p!.x + 120, y: p!.y + 80 }, -120, -80);
  }
  // Zoom in / Zoom out by 1.25 around the centre, stopping at 400 % and 25 %
  const z0 = (await camera(page))!.zoom;
  await zoomTimes(page, 'Zoom in', 1);
  assert.ok(Math.abs((await camera(page))!.zoom - z0 * 1.25) < 1e-6, 'Zoom in: × 1.25');
  await zoomTimes(page, 'Zoom out', 2);
  assert.ok(Math.abs((await camera(page))!.zoom - z0 / 1.25) < 1e-6, 'Zoom out: ÷ 1.25');
  await zoomTimes(page, 'Zoom in', 16);
  assert.equal((await camera(page))!.zoom, 4, 'repeated Zoom in stops at 400 %');
  await zoomTimes(page, 'Zoom out', 24);
  assert.equal((await camera(page))!.zoom, 0.25, 'repeated Zoom out stops at 25 %');
  await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
  await sleep(200);
  // a double-tap never zooms the page
  const pe = await emptyPoint(page);
  assert.ok(pe, 'an empty spot');
  await doubleTap(page, pe!, 150);
  assert.equal(await visualScale(page), 1, 'after a double-tap visualViewport.scale is 1');
  // pinch (Chromium: CDP touch)
  if (isChromium(page)) {
    const box = (await canvasBox(page).first().boundingBox())!;
    const mid = { x: box.x + box.width / 2 + 20, y: box.y + box.height / 2 - 30 };
    const c0 = (await camera(page))!;
    const L = { x: (mid.x - box.x - box.width / 2 - c0.panX) / c0.zoom, y: (mid.y - box.y - box.height / 2 - c0.panY) / c0.zoom };
    await pinchAt(page, mid, 100, 200);
    const c1 = (await camera(page))!;
    const want = Math.min(4, c0.zoom * 2);
    assert.ok(Math.abs(c1.zoom - want) / want <= 0.02, `a pinch from 100 to 200 px doubles the scale (${c0.zoom} → ${c1.zoom})`);
    const sx = box.x + box.width / 2 + c1.panX + L.x * c1.zoom, sy = box.y + box.height / 2 + c1.panY + L.y * c1.zoom;
    assert.ok(Math.hypot(sx - mid.x, sy - mid.y) <= 8, `the layout point under the midpoint moves at most 8 px (${Math.hypot(sx - mid.x, sy - mid.y).toFixed(1)})`);
    await pinchAt(page, mid, 200, 100);
    const c2 = (await camera(page))!;
    assert.ok(Math.abs(c2.zoom - Math.max(0.25, c1.zoom / 2)) / c2.zoom <= 0.02, `pinching in halves it (${c1.zoom} → ${c2.zoom})`);
    assert.equal(await visualScale(page), 1, 'after a pinch visualViewport.scale is 1');
  }
  assert.deepEqual(await uiStateWrites(core, from), [], 'the zoom and the pan are never written to ui-state.json');
  // D-3363 (graph-vault.md R270, android-graph.md AC-63 last bullet; AC-Test-Change approved by the owner): in dot mode
  // at rest no more labels are shown at 250 % than at 100 % (only the centre's, D-3356); in tile mode no fewer.
  await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
  await sleep(200);
  if ((await selection(page)).selected.length) {
    const pt = await emptyPoint(page);
    assert.ok(pt, 'setup: an empty spot to clear the selection');
    await tapAt(page, pt!.x, pt!.y);
    await eventually(() => selection(page), (x) => x.selected.length === 0, 2000);
  }
  const shownKeys = () => canvasBox(page).locator('[data-graph-label][data-label-shown="true"]').evaluateAll((ls) => ls.map((l) => {
    const g = l.closest('[data-graph-node]');
    return (g?.getAttribute('data-path') ?? `tag:${g?.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
  }).sort());
  const at1 = await shownKeys();
  const all = await canvasBox(page).locator('[data-graph-label]').count();
  await zoomTimes(page, 'Zoom in', 5);
  const at250 = await shownKeys();
  if (all > 14) {
    assert.deepEqual(at1, [nfc(P.plan)], `dot mode at rest at 100 %: only the centre's label (${JSON.stringify(at1)})`);
    assert.deepEqual(at250, [nfc(P.plan)], `dot mode at rest at 250 %: no more labels than at 100 % (${JSON.stringify(at250)})`);
  } else assert.ok(at250.length >= at1.length, `tile mode: no fewer labels at a higher zoom (${at1.length} → ${at250.length})`);
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-64

type Mod = Record<string, any>;
async function loadNode(rel: string): Promise<Mod | null> {
  const path = new URL(rel, import.meta.url).href;
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
/** D-2937 BP-18: px of difference allowed between the page's layout and Node's (the label measure). */
const LABEL_TOL = 12;
async function compareLayout(page: Page, core: PhoneHandle, what: string) {
  const res = [...(await core.calls())].reverse().find((c) => c.cmd === 'graph_neighbourhood' && c.ok)?.result as any;
  assert.ok(res && Array.isArray(res.nodes), `${what}: the fake core's graph result`);
  const cam = await camera(page);
  assert.ok(cam && cam.width && cam.height, `${what}: graphCamera() gives the canvas size`);
  const lay = await loadNode('../ui/src/graph/layout.ts');
  const gm = await loadNode('../ui/src/graph/graphModel.ts');
  assert.ok(lay && gm, 'app/ui/src/graph/layout.ts and graphModel.ts load in Node');
  const size = { width: cam!.width!, height: cam!.height! };
  // D-3036 BP-2 (AC-Test-Change, approved by the owner): layout()'s keys are the model's node keys; map them to the
  // node keys the page reads (path, or tag:<key>).
  const model = gm!.buildModel(res, { sizeByLinks: true, scale: 'full' });
  const keyByModel = new Map<string, string>(model.nodes.map((n: any) => [n.key, n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path]));
  const want = new Map([...(lay!.layout(model, size) as Map<string, Pt>)].map(([k, v]) => [keyByModel.get(k) ?? k, v]));
  const got = await layoutPositions(page);
  const keyOf = (k: string) => (k.startsWith('tag:') ? k : nfc(k));
  // D-2938 BP-18: the layout's settle compounds the label-measure difference with depth, so the centre and depth 1
  // are compared within LABEL_TOL px and depth 2 and deeper by structure only (drawn, the same keys).
  const depthOf = new Map<string, number>(model.nodes.map((n: any) => [keyByModel.get(n.key) ?? n.key, n.node.depth ?? 0]));
  const off: string[] = [];
  for (const [k, p] of want) {
    const g = got[keyOf(k)] ?? got[nfc(k)];
    if ((depthOf.get(k) ?? 0) >= 2) { if (!g) off.push(`${k}: not drawn`); continue; }
    // D-2937 BP-18: the page measures labels with the canvas's font and Node with 0.55 em (v1-graph §20.4.1), and GP's
    // layout spaces nodes by their labels, so the two layouts differ by the label measure: a tolerance of LABEL_TOL px.
    if (!g || Math.abs(g.x - (p.x - size.width / 2)) > LABEL_TOL || Math.abs(g.y - (p.y - size.height / 2)) > LABEL_TOL) off.push(`${k}: ${JSON.stringify(g)} vs ${JSON.stringify({ x: p.x - size.width / 2, y: p.y - size.height / 2 })}`);
  }
  assert.equal(Object.keys(got).length, want.size, `${what}: every node is drawn`);
  assert.deepEqual(off.slice(0, 5), [], `${what}: the node positions equal layout(buildModel(result), size) (depth ≤ 1 ± ${LABEL_TOL} px, the label measure; deeper by structure)`);
}

test('fr_grp_01_ac64_mac_layout_at_phone_size', async ({ browser }) => {
  test.setTimeout(120_000);
  // Slice GC (D-3430; AC-Test-Change approved by the owner): above 14 nodes the positions are the one shared layout's.
  for (const [path, depth, n, hub] of [[P.plan, 1, 10, false], [P.plan, 2, 21, false], [HUB.rozcestnik, 2, 161, true]] as const) {
    const page = await browser.newPage();
    const core = await openPhoneGraph(page, path, { hub, graph: depth === 2 ? { depth: 2 } : undefined });
    await waitNodes(page, n, 8000);
    await sleep(300);
    if (n <= 14) await compareLayout(page, core, `${path} d${depth}`);
    else {
      const size = (await camera(page))!;
      assert.ok(size.width && size.height, 'graphCamera() gives the canvas size');
      const want = await sharedLayout(page, await lastGraphResult(core as never), { width: size.width!, height: size.height! });
      assert.deepEqual([want.error, Object.keys(want.final).length], [null, n], `${path} d${depth}: the shared layout runs in the page`);
      assert.deepEqual(movedNodes(want.final, await layoutPositions(page), 0.01), [], `${path} d${depth}: every node where the shared layout puts it (± 0.01 px)`);
    }
    // the first paint: every mark inside the canvas with 24 px, at most 100 %
    const cam = (await camera(page))!;
    assert.ok(cam.zoom <= 1 + 1e-9, `${path} d${depth}: the first paint is at most 100 % (${cam.zoom})`);
    const box = (await canvasBox(page).first().boundingBox())!;
    const out = (await markRects(page)).filter((m) => m.rect.left < box.x + 24 - 0.5 || m.rect.top < box.y + 24 - 0.5 || m.rect.right > box.x + box.width - 24 + 0.5 || m.rect.bottom > box.y + box.height - 24 + 0.5).map((m) => m.key);
    assert.deepEqual(out, [], `${path} d${depth}: every node inside the canvas with a 24 px margin`);
    const gap = closestGap(await markBoxes(page, canvasBox(page)));
    assert.ok(gap.gap >= 2 - 0.01, `${path} d${depth}: no two marks closer than 2 px (${gap.gap} ${gap.pair})`);
    if (path === P.plan && depth === 1) {
      // R245: the 9 neighbours on the ring in R121's order, Rozpočet at the top, clockwise
      const pos = await layoutPositions(page);
      const order = (await nodeKeys(page)).filter((k) => k !== nfc(P.plan));
      assert.equal(order[0], nfc(P.rozpocet), 'Rozpočet is first in R121 order');
      const c = pos[nfc(P.plan)];
      const ang = order.map((k) => (Math.atan2(pos[k].y - c.y, pos[k].x - c.x) * 180) / Math.PI);
      assert.ok(Math.abs(ang[0] + 90) <= 1, `Rozpočet sits at the top (${ang[0].toFixed(1)}°)`);
      const steps = ang.map((a, i) => (i === 0 ? 0 : ((a - ang[i - 1]) % 360 + 360) % 360));
      assert.ok(steps.slice(1).every((s) => s > 0 && s < 90), `the ring runs clockwise in R121's order: ${steps.map((s) => s.toFixed(0)).join(', ')}`);
      // two page loads give the same positions
      const again = await browser.newPage();
      await openPhoneGraph(again, P.plan);
      await waitNodes(again, 10);
      const pos2 = await layoutPositions(again);
      const diff = Object.keys(pos).filter((k) => !pos2[k] || Math.abs(pos2[k].x - pos[k].x) > 0.01 || Math.abs(pos2[k].y - pos[k].y) > 0.01);
      assert.deepEqual(diff, [], 'two page loads give the same positions');
      await again.close();
    }
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-11

test('fr_grp_03_ac11_tap_selects_and_shows_the_sheet', async ({ browser }) => {
  test.setTimeout(150_000);
  for (const mode of ['click', 'hover', 'off'] as const) {
    const page = await browser.newPage();
    const core = await planAt(page, 2, { previewMode: mode });
    const before = await fileStateOf(core);
    const from = await callIndex(core);
    const how = `preview.mode ${mode}`;
    await tapNode(page, P.rozpocet);
    assert.ok(await sheetShows(page, 'Rozpočet 2027'), `${how}: the preview sheet shows Rozpočet`);
    const s = await selection(page);
    assert.deepEqual(s.selected, [nfc(P.rozpocet)], `${how}: data-selected on Rozpočet`);
    assert.deepEqual([s.highlightedEdges, s.dimmedNodes, s.dimmedEdges], [6, 14, 18], `${how}: 6 edges highlighted, 14 nodes and 18 edges dimmed`);
    const op = await canvasBox(page).locator('[data-graph-node][data-dimmed="true"]').first().evaluate((e) => { let o = 1; for (let x: Element | null = e; x && x.tagName.toLowerCase() !== 'svg'; x = x.parentElement) o *= Number(getComputedStyle(x).opacity || '1'); return Math.round(o * 100) / 100; });
    assert.equal(op, 0.25, `${how}: dimmed at 0.25`);
    assert.ok(await routeIs(page, core, graphRoute(P.plan), 300), `${how}: no route change`);
    assert.equal(await callCount(core, 'nav_opened', from), 0, `${how}: no nav_opened`);
    await tapNode(page, P.jana);
    assert.ok(await sheetShows(page, 'Jana Nováková'), `${how}: a tap on Jana moves the sheet`);
    assert.deepEqual((await selection(page)).selected, [nfc(P.jana)], `${how}: and the selection`);
    const sheetBox = await previewSheet(page).boundingBox();
    const pe = await emptyPoint(page, sheetBox ? [{ left: sheetBox.x, top: sheetBox.y, right: sheetBox.x + sheetBox.width, bottom: sheetBox.y + sheetBox.height, width: sheetBox.width, height: sheetBox.height }] : []);
    assert.ok(pe, `${how}: an empty spot`);
    await tapAt(page, pe!.x, pe!.y);
    assert.deepEqual(await selection(page), { selected: [], dimmedNodes: 0, dimmedEdges: 0, highlightedEdges: 0 }, `${how}: empty canvas clears everything`);
    assert.equal(await eventually(() => previewSheet(page).count(), (n) => n === 0, 1000), 0, `${how}: and closes the sheet`);
    const z = (await camera(page))!.zoom;
    await doubleTap(page, centreOf(await markRect(page, P.rozpocet)), 150);
    await sleep(300);
    assert.deepEqual((await selection(page)).selected, [nfc(P.rozpocet)], `${how}: a double-tap leaves Rozpočet selected`);
    assert.ok(await routeIs(page, core, graphRoute(P.plan), 300), `${how}: the route unchanged`);
    assert.equal(await callCount(core, 'nav_opened', from), 0, `${how}: nav_opened uncalled`);
    assert.equal((await camera(page))!.zoom, z, `${how}: the scale unchanged`);
    const sel = await selection(page);
    // GL (BP-5): Zápis may sit at the sheet's top edge, where one finger of the two would land on the sheet; a drag first
    // lifts it 60 px above the sheet (a drag changes no selection, AC-63).
    const sheetTop = (await previewSheet(page).boundingBox())?.y ?? Infinity;
    let zc = centreOf(await markRect(page, P.zapis));
    if (zc.y > sheetTop - 60) { await drag(page, { x: zc.x, y: zc.y - 40 }, 0, sheetTop - 60 - zc.y); zc = centreOf(await markRect(page, P.zapis)); }
    await pressAt(page, zc.x, zc.y, 800);
    assert.deepEqual(await selection(page), sel, `${how}: a long press of 800 ms on Zápis changes nothing`);
    await twoFingerTap(page, zc);
    assert.deepEqual(await selection(page), sel, `${how}: a two-finger tap changes nothing`);
    await assertZeroWrites(core, before, how);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-12

/** The first point 20 (or `d`) px off Graf's mark (below, above, left, right) with no other mark within 24 px. */
async function besideGraf(page: Page, d: number): Promise<Pt> {
  const rects = await markRects(page);
  const g = rects.find((m) => m.key === nfc(P.graf));
  assert.ok(g, 'Graf has a mark');
  const r = g!.rect;
  const c = centreOf(r);
  for (const p of [{ x: c.x, y: r.bottom + d }, { x: c.x, y: r.top - d }, { x: r.left - d, y: c.y }, { x: r.right + d, y: c.y }]) {
    if (rects.every((m) => m.key === nfc(P.graf) || dist(p, m.rect) > 24 + 6)) return p;
  }
  assert.fail(`setup: a point ${d} px beside Graf's mark with no other mark within 24 px`);
}

test('fr_grp_03_ac12_tap_hits_the_nearest_mark_within_24_px', async ({ page }) => {
  await planAt(page, 2);
  // D-3036 BP-3 (AC-Test-Change, approved by the owner): absolute zoom levels (the ×1.25 steps nearest to 50 %, 100 % and
  // 250 % from the first paint), with Graf panned to the canvas's top fifth, above where the preview sheet rises.
  for (const [how, target] of [['50 %', 0.5], ['100 %', 1], ['250 %', 2.5]] as const) {
    await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
    await sleep(200);
    const z0 = (await camera(page))!.zoom;
    const n = Math.round(Math.log(target / z0) / Math.log(1.25));
    if (n !== 0) await zoomTimes(page, n > 0 ? 'Zoom in' : 'Zoom out', Math.abs(n));
    const cb = (await canvasBox(page).first().boundingBox())!;
    const mid = { x: cb.x + cb.width / 2, y: cb.y + cb.height / 5 };
    const panTo = async (key: string) => {
      for (let i = 0; i < 8; i++) {
        const gc = centreOf(await markRect(page, key));
        const dx = mid.x - gc.x, dy = mid.y - gc.y, d = Math.hypot(dx, dy);
        if (d <= 8) break;
        const k = Math.min(1, 150 / d);
        await drag(page, { x: cb.x + cb.width / 2, y: cb.y + cb.height / 2 }, dx * k, dy * k);
        await sleep(150);
      }
      await sleep(200);
    };
    await panTo(P.graf);
    if (target === 0.5) {
      // D-3037 (AC-Test-Change, approved by the owner): at 50 % Graf's neighbours crowd it on every side, so the point
      // 20 px below Graf's mark selects whichever mark is nearest within 24 px (none: nothing).
      const g = await markRect(page, P.graf);
      const q = { x: centreOf(g).x, y: g.bottom + 20 };
      const ds = (await markRects(page)).map((m) => ({ k: m.key, d: dist(q, m.rect) })).sort((a, b) => a.d - b.d);
      assert.ok(ds.length < 2 || ds[1].d - ds[0].d > 0.5, `setup: one nearest mark to the point (${JSON.stringify(ds.slice(0, 2))})`);
      const want = ds[0] && ds[0].d <= 24 ? [ds[0].k] : [];
      await tapAt(page, q.x, q.y);
      assert.deepEqual((await selection(page)).selected, want, `${how}: a tap 20 px below Graf selects the nearest mark within 24 px`);
      if (want.length) await systemBack(page);
    } else {
      const near = await besideGraf(page, 20);
      await tapAt(page, near.x, near.y);
      assert.deepEqual((await selection(page)).selected, [nfc(P.graf)], `${how}: a tap 20 px off Graf's mark selects Graf`);
      const far = await besideGraf(page, 30);
      await tapAt(page, far.x, far.y);
      assert.deepEqual((await selection(page)).selected, [], `${how}: a tap 30 px off selects nothing and clears the selection`);
    }
    // a point whose nearest mark is Jana's (picked from the DOM's rectangles): 10 px off Jana towards Rozpočet
    // GL (BP-6): with Graf panned to the top fifth Jana may be off the canvas; pan Jana there first.
    await panTo(P.jana);
    const rects = await markRects(page);
    const jana = rects.find((m) => m.key === nfc(P.jana))!.rect;
    const roz = rects.find((m) => m.key === nfc(P.rozpocet))!.rect;
    const jc = centreOf(jana), rc = centreOf(roz);
    const len = Math.hypot(rc.x - jc.x, rc.y - jc.y) || 1;
    let p = jc;
    for (let t = 0; t <= len; t += 1) {
      const q = { x: jc.x + ((rc.x - jc.x) * t) / len, y: jc.y + ((rc.y - jc.y) * t) / len };
      if (dist(q, jana) >= 10) { p = q; break; }
    }
    const nearest = rects.map((m) => ({ k: m.key, d: dist(p, m.rect) })).sort((a, b) => a.d - b.d)[0];
    assert.equal(nearest.k, nfc(P.jana), `setup: Jana's mark is the nearest to the point (${JSON.stringify(nearest)})`);
    await tapAt(page, p.x, p.y);
    assert.deepEqual((await selection(page)).selected, [nfc(P.jana)], `${how}: the tap selects Jana, never Rozpočet`);
    await systemBack(page);
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-13

test('fr_grp_03_ac13_drag_pans_and_never_moves_a_node', async ({ browser }) => {
  for (const depth of [1, 2] as const) {
    const page = await browser.newPage();
    await planAt(page, depth);
    for (const k of [P.plan, P.rozpocet, 'tag:účty']) {
      await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
      await sleep(200);
      const pos = await layoutPositions(page);
      const cam = (await camera(page))!;
      const start = centreOf(await markRect(page, k));
      await drag(page, start, 150, 0);
      const pos2 = await layoutPositions(page);
      const moved = Object.keys(pos).filter((x) => !pos2[x] || Math.abs(pos2[x].x - pos[x].x) > 0.01 || Math.abs(pos2[x].y - pos[x].y) > 0.01);
      assert.deepEqual(moved, [], `d${depth}, a drag from ${k}: no node's layout position changes`);
      const cam2 = (await camera(page))!;
      assert.ok(Math.abs(cam2.panX - cam.panX - 150) <= 10, `d${depth}, a drag from ${k}: the canvas pans (${cam.panX} → ${cam2.panX})`);
      assert.deepEqual((await selection(page)).selected, [], `d${depth}, a drag from ${k}: nothing is selected`);
    }
    // a drag that ends on another mark doesn't select it
    await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
    await sleep(200);
    const a = centreOf(await markRect(page, P.rozpocet));
    const b = centreOf(await markRect(page, P.zapis));
    await drag(page, a, b.x - a.x, b.y - a.y);
    assert.deepEqual((await selection(page)).selected, [], `d${depth}: a drag ending on Zápis selects nothing`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-13

test('fr_grp_06_ac13_non_modal_preview_sheet', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const size of [FRAME, SMALL]) {
    const page = await browser.newPage();
    await page.setViewportSize(size);
    const how = `${size.width} × ${size.height}`;
    await planAt(page, 2, { viewport: size });
    await tapNode(page, P.rozpocet);
    const sheet = await must(previewSheet(page), `${how}: the complementary Preview`);
    assert.equal(await sheet.getAttribute('aria-modal'), null, `${how}: not aria-modal`);
    assert.equal(await page.locator('[inert]').count(), 0, `${how}: nothing behind it is inert`);
    const sb = (await sheet.boundingBox())!;
    const nav = (await page.getByRole('navigation', { name: rx('Main') }).boundingBox())!;
    assert.ok(Math.abs(sb.y + sb.height - nav.y) <= 1, `${how}: the sheet sits on the bottom bar (${sb.y + sb.height} vs ${nav.y})`);
    assert.ok(sb.height <= 0.45 * size.height + 1, `${how}: at most 45 % of innerHeight (${sb.height})`);
    // the selected mark is at least 24 px above the sheet, the zoom unchanged by the lift
    const r = await markRect(page, P.rozpocet);
    assert.ok(r.bottom <= sb.y - 24 + 0.5, `${how}: Rozpočet's mark bottom is ≥ 24 px above the sheet (${r.bottom} vs ${sb.y})`);
    const zb = (await zoomGroup(page).boundingBox())!;
    assert.ok(zb.y + zb.height <= sb.y + 0.5, `${how}: the zoom buttons sit above the sheet`);
    // a tap on Zápis above the sheet moves the selection
    const z = await markRect(page, P.zapis);
    if (z.bottom > sb.y) {
      await drag(page, centreOf(await markRect(page, P.plan)), 0, -(z.bottom - sb.y + 40));
    }
    const cam = (await camera(page))!;
    await tapNode(page, P.zapis);
    assert.ok(await sheetShows(page, 'Zápis z porady'), `${how}: a tap on Zápis above the sheet moves the sheet`);
    assert.equal((await camera(page))!.zoom, cam.zoom, `${how}: a lift never changes the zoom`);
    // a mark that the sheet would cover: tapped near the canvas's bottom with no sheet, the canvas pans it up (zoom kept)
    await systemBack(page);
    assert.equal(await eventually(() => previewSheet(page).count(), (n) => n === 0, 1000), 0, `${how}: Back closes the sheet`);
    const cb = (await canvasBox(page).first().boundingBox())!;
    const jr = await markRect(page, P.jana);
    await drag(page, centreOf(jr), 0, cb.y + cb.height - 30 - centreOf(jr).y);
    const low = await markRect(page, P.jana);
    assert.ok(low.bottom > cb.y + cb.height - 0.45 * size.height, `setup: Jana's mark is where the sheet will be (${low.bottom})`);
    const zl = (await camera(page))!.zoom;
    await tapNode(page, P.jana);
    assert.ok(await sheetShows(page, 'Jana Nováková'), `${how}: Jana's sheet`);
    await sleep(400);
    const sb3 = (await previewSheet(page).boundingBox())!;
    const lifted = await markRect(page, P.jana);
    assert.ok(lifted.bottom <= sb3.y - 24 + 0.5, `${how}: the canvas pans so Jana's mark is ≥ 24 px above the sheet (${lifted.bottom} vs ${sb3.y})`);
    assert.equal((await camera(page))!.zoom, zl, `${how}: the lift keeps the zoom`);
    // a drag upward on the sheet's top edge doesn't change its height
    const h0 = (await previewSheet(page).boundingBox())!.height;
    const top = (await previewSheet(page).boundingBox())!;
    await drag(page, { x: top.x + top.width / 2, y: top.y + 3 }, 0, -200);
    assert.ok(Math.abs((await previewSheet(page).boundingBox())!.height - h0) <= 1, `${how}: no drag to full height`);
    // panning and pinching keep the sheet
    const pe = await emptyPoint(page, [{ left: top.x, top: top.y, right: top.x + top.width, bottom: top.y + top.height, width: top.width, height: top.height }]);
    assert.ok(pe, `${how}: an empty spot`);
    await drag(page, pe!, 40, 20);
    assert.ok(await sheetShows(page, 'Jana Nováková', 500), `${how}: a pan keeps the sheet`);
    if (isChromium(page)) {
      await pinchAt(page, pe!, 80, 140);
      assert.ok(await sheetShows(page, 'Jana Nováková', 500), `${how}: a pinch keeps the sheet`);
    }
    await page.close();
  }
});

