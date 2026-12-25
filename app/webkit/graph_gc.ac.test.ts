// Slice GC, L5 (WebKit, fake core): graphs show clusters in the full view, the side panel and the vault graph
// (docs/acceptance/graph-clusters.md): FR-GRP-01 AC-91, AC-98…AC-103, FR-GRP-04 AC-13, FR-GRP-05 AC-22, FR-GRP-07 AC-8,
// FR-UX-08 AC-50, NFR-PERF-11 AC-11 (the final pass runs for 1,000 objects), AC-12. The phone's parts are in phone_graph_gc.ac.test.ts, the layout's own in
// app/test/graph_gc_*.ac.test.ts. Contract docs/contracts/v1-graph.md §27 (`data-graph-state`, `graph-settled`,
// `data-node-size`, `__TEGG_TEST_HOLD_FINAL__`). Written from the ACs and the contract only (D-61); lookups go through
// `must`/`eventually` and node:assert (TS-I1).
//
// Readings: the panel has no vault graph, so K8 is drawn there (and in the full view too) as the local graph of its first
// hub at depth 3 (87 of its nodes); a local graph is one group, so K8g is drawn as a vault graph only. AC-22's and AC-8
// (4)'s type pages keep their own tests (views_graph*.ac.test.ts, unchanged). The panel's *Fit to screen* is the key `0`.
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { convexHull, groupsOf, hubKey, k56, k8, k8g, outsideHull, LIMITS, judge, wantedDot, type Pair } from '../test/graph-clusters-data';
import {
  GL, P, TRICITKA, callsOf, canvasBox, canvasRect, clickNode, drawn, drawnEdges, drawnKeys, edgeInfos, edges, eventually, filtersBtn, focused, lastGraphResult, layoutPoints, marks,
  markBoxes, must, nfc, nodeOf, openGraph, positions, previewOf, samePlaces, seen, sleep, waitDrawn, zoomOf, type FakeCoreHandle, type FakeVault, type Scope,
} from './graph-helpers';
import { graphPanel, openPanel } from './graph-panel-helpers';
import { lastVaultResult, openVault, startVault, graphEntry } from './graph-vault-helpers';
import {
  cameraOf, canvasSize, fitToScreen, focusNode, framesOf, fromQuick, glideProblems, holdFinal, localVault, marksOf, movedNodes, offCentre, outsideCanvas, passOf, recordFrames,
  reducedProblems, releaseFinal, sameCamera, sharedLayout, stateOf, synthVault, unionOf, waitState, wheelPan, wheelZoom, type Pts,
} from './graph-clusters-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });
test.describe.configure({ timeout: 240_000 });

type View = 'full' | 'small' | 'panel' | 'vault';
type Graph = { centre: string; depth: 1 | 2 | 3; n: number } | { n: number };
type Open = { page: Page; core: FakeCoreHandle; at?: Scope; view: View; n: number };
const PLAN3 = { centre: P.plan, depth: 3, n: 23 } as const, TRI1 = { centre: TRICITKA.centre, depth: 1, n: 30 } as const;
const SOUH2 = { centre: GL.souhvezdi, depth: 2, n: 150 } as const, ROZ2 = { centre: P.rozcestnik, depth: 2, n: 161 } as const;
const HUB1 = hubKey(1);
const K8_LOCAL = { centre: HUB1, depth: 3, n: 87 } as const;
const VAULT25 = { n: 25 } as const;

async function open(browser: Browser, view: View, g: Graph, o: {
  vault?: FakeVault; hold?: boolean; record?: boolean; reduce?: boolean; theme?: 'light' | 'dark'; realTime?: boolean; graph?: Record<string, unknown>;
} = {}): Promise<Open> {
  const page = await browser.newPage({ viewport: view === 'small' ? { width: 800, height: 500 } : { width: 1440, height: 980 } });
  if (o.hold) await holdFinal(page);
  if (o.record) await recordFrames(page);
  const base = { previewMode: 'click' as const, theme: o.theme, realTime: o.realTime, ...(o.reduce ? { reducedMotion: 'reduce' as const } : {}) };
  let core: FakeCoreHandle, at: Scope | undefined;
  if (!('centre' in g)) core = await openVault(page, { ...base, ...(o.vault ? { vault: o.vault } : {}), ...(o.graph ? { vaultState: o.graph } : {}) });
  else {
    const vault = o.vault ?? localVault(), graph = { depth: g.depth, ...(o.graph ?? {}) };
    if (view === 'panel') { core = await openPanel(page, g.centre, { ...base, vault, panel: graph, width: 288 }); at = graphPanel(page); }
    else core = await openGraph(page, g.centre, { ...base, vault, graph });
  }
  assert.equal((await waitDrawn(page, g.n, 15_000, at)).length, g.n, `setup: ${view}: ${g.n} nodes drawn`);
  return { page, core, at, view, n: g.n };
}
const answer = (x: Open) => (x.view === 'vault' ? lastVaultResult(x.core) : lastGraphResult(x.core));
async function shared(x: Open) {
  const s = await sharedLayout(x.page, await answer(x), await canvasSize(x.page, x.at));
  assert.equal(s.error, null, `${x.view}: the shared layout runs in the page (§27.1, §27.8)`);
  return s;
}
const count = async (core: FakeCoreHandle, name: string) => (await marks(core)).filter((m) => m === name).length;
const some = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} and ${xs.length - 4} more` : xs.join(', '));

// ================================================================================================ FR-GRP-01 AC-91

const ONE: [string, View, Graph, () => FakeVault][] = [
  ['k8_vault', 'vault', { n: 136 }, () => synthVault(k8())],
  ['k8g_vault', 'vault', { n: 154 }, () => synthVault(k8g())],
  ['k8_full', 'full', K8_LOCAL, () => synthVault(k8())],
  ['k8_panel', 'panel', K8_LOCAL, () => synthVault(k8())],
  ['plan_full', 'full', PLAN3, localVault],
  ['plan_panel', 'panel', PLAN3, localVault],
];
for (const [name, view, g, vault] of ONE) {
  test(`fr_grp_01_ac91_one_layout_for_every_view_${name}`, async ({ browser }) => {
    const x = await open(browser, view, g, { vault: vault(), hold: true });
    await waitState(x.page, 'quick', x.at);
    const want = await shared(x);
    assert.deepEqual(movedNodes(want.quick, await layoutPoints(x.page, x.at), 0.6), [], '(1) the quick picture is the shared function\'s (± 0.6 px)');
    await releaseFinal(x.page);
    await waitState(x.page, 'settled', x.at);
    assert.deepEqual(movedNodes(want.final, await layoutPoints(x.page, x.at), 0.6), [], '(1) the final picture is the shared function\'s (± 0.6 px)');
    // and on screen, after undoing the camera
    const cam = await cameraOf(x.page, x.at), c = (await canvasRect(x.page, x.at))!;
    const undone: Pts = Object.fromEntries(Object.entries(await positions(x.page, x.at)).map(([k, p]) => [k, { x: (p.x - (c.l + c.r) / 2 - cam.panX) / cam.zoom, y: (p.y - (c.t + c.b) / 2 - cam.panY) / cam.zoom }]));
    assert.deepEqual(movedNodes(want.final, undone, 0.6), [], '(1) on screen too, after undoing the camera');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-98

for (const view of ['full', 'panel'] as const) {
  test(`fr_grp_01_ac98_centre_pinned_and_drawing_centred_${view}`, async ({ browser }) => {
    const x = await open(browser, view, K8_LOCAL, { vault: synthVault(k8()), hold: true });
    const bad: string[] = [];
    for (const step of ['quick', 'settled'] as const) {
      if (step === 'settled') await releaseFinal(x.page);
      await waitState(x.page, step, x.at);
      const at = (await layoutPoints(x.page, x.at))[nfc(HUB1)];
      if (!(Math.abs(at.x) <= 0.01 && Math.abs(at.y) <= 0.01)) bad.push(`${step}: the centre at (0, 0) in drawing units (${at.x}, ${at.y})`);
      const off = await offCentre(x.page, x.at);
      if (off) bad.push(`${step}: ${off}`);
      const c = (await markBoxes(x.page, x.at)).find((b) => b.k === nfc(HUB1))!;
      if (!c.centreRing || Math.abs(c.w - 16) > 0.1) bad.push(`${step}: the centre has its ring and is 16 px (${JSON.stringify(c)})`);
      const out = await outsideCanvas(x.page, x.n, x.at);
      if (out.length) bad.push(`${step}: every mark inside the canvas: ${some(out)}`);
    }
    assert.deepEqual(bad, [], 'the centre is pinned and the whole drawing centred');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-99

for (const view of ['full', 'small', 'panel'] as const) for (const [name, g] of [['plan', PLAN3], ['tricitka', TRI1], ['souhvezdi', SOUH2], ['rozcestnik', ROZ2]] as const) {
  test(`fr_grp_01_ac99_whole_drawing_inside_the_canvas_${view}_${name}`, async ({ browser }) => {
    const x = await open(browser, view, g, { hold: true });
    await waitState(x.page, 'quick', x.at);
    assert.deepEqual(await outsideCanvas(x.page, x.n, x.at), [], 'the quick picture: every mark inside the canvas');
    await releaseFinal(x.page);
    await waitState(x.page, 'settled', x.at);
    assert.deepEqual(await outsideCanvas(x.page, x.n, x.at), [], 'the final picture: every mark inside the canvas');
    const z0 = await zoomOf(x.page, x.at);
    await wheelZoom(x.page, 2, x.at);
    assert.ok((await eventually(() => zoomOf(x.page, x.at), (z) => z > z0 * 1.2, 1500)) > z0 * 1.2, 'setup: zoomed in');
    await fitToScreen(x.page, g.centre, x.at);
    const z1 = await eventually(() => zoomOf(x.page, x.at), (z) => Math.abs(z - z0) <= 0.01, 1500);
    assert.ok(Math.abs(z1 - z0) <= 0.01, `Fit to screen gives the final picture's zoom again (${z0} → ${z1})`);
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-100

for (const [name, g] of [['plan', PLAN3], ['tricitka', TRI1]] as const) {
  test(`fr_grp_01_ac100_small_drawings_scaled_up_evenly_${name}`, async ({ browser }) => {
    const x = await open(browser, 'full', g);
    await waitState(x.page, 'settled');
    const u = unionOf(await marksOf(x.page)), c = (await canvasRect(x.page))!, want = await shared(x);
    const pts = await layoutPoints(x.page), links = await drawnEdges(x.page);
    const mean = links.reduce((a, e) => a + Math.hypot(pts[e.a].x - pts[e.b].x, pts[e.a].y - pts[e.b].y), 0) / links.length;
    const reaches = u.r - u.l >= c.r - c.l - 48 - 2 || u.b - u.t >= c.b - c.t - 48 - 2;
    assert.ok(reaches || (want.linkMax !== null && mean >= want.linkMax * 0.999), `the drawing (${(u.r - u.l).toFixed(0)} × ${(u.b - u.t).toFixed(0)}) reaches the canvas (${(c.r - c.l).toFixed(0)} × ${(c.b - c.t).toFixed(0)}) less 24 px in one direction, or the mean link (${mean.toFixed(0)}) is at LINK_MAX (${want.linkMax})`);
    const zoom = await zoomOf(x.page);
    assert.ok(zoom <= 1, `the scaling is in the positions, not in the camera (zoom ${zoom})`);
    const boxes = await markBoxes(x.page);
    assert.deepEqual(boxes.filter((b) => b.w < 9.9 || b.w > 18.1 || Math.abs(b.scale - zoom) > 0.02).map((b) => `${b.k} ${b.w} × ${b.scale}`), [], 'the dots are not enlarged (10 to 18 px)');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-101

for (const [view, g, links] of [['full', SOUH2, 158], ['panel', SOUH2, 158], ['vault', VAULT25, 27]] as const) {
  test(`fr_grp_01_ac101_quick_picture_then_one_glide_${view}`, async ({ browser }) => {
    const x = await open(browser, view, g, { record: true, realTime: true });
    await waitState(x.page, 'settled', x.at);
    assert.equal(await eventually(() => count(x.core, 'graph-settled'), (n) => n >= 1, 3000), 1, '`graph-settled` is marked once');
    const places = await positions(x.page, x.at), frames = (await framesOf(x.page)).length;
    await sleep(1000);
    assert.deepEqual(samePlaces(places, await positions(x.page, x.at), 0.05), [], '(3) nothing moves in the 1,000 ms after the final mark');
    const all = await framesOf(x.page);
    assert.deepEqual(movedNodes(all[frames - 1].pts, all[all.length - 1].pts, 0.1), [], '(3) in no frame either');
    const f = fromQuick(all, x.n);
    assert.equal(f[0]?.edges, links, `(1) the quick picture draws all ${x.n} nodes and ${links} links`);
    assert.deepEqual(glideProblems(f, view), [], '(2) one glide to the final positions');
    const want = await shared(x);
    assert.deepEqual(movedNodes(want.final, await layoutPoints(x.page, x.at), 0.6), [], '(2) which are the final pass\'s');
    const m = await marks(x.core);
    assert.deepEqual([m.filter((y) => y === 'graph-ready').length, m.indexOf('graph-ready') < m.indexOf('graph-settled')], [1, true], '`graph-ready` is marked once, before `graph-settled`');
    const sent = [...(await callsOf(x.core, 'graph_neighbourhood')), ...(await callsOf(x.core, 'graph_vault'))].map((c) => c.cmd);
    assert.deepEqual(sent, [view === 'vault' ? 'graph_vault' : 'graph_neighbourhood'], '(4) one request');
    assert.deepEqual(await x.core.writesTo(), [], '(4) nothing is written');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-102

const STAR = 'Pages/Souhvězdí/Hvězda 03.md';
for (const view of ['full', 'panel'] as const) {
  for (const how of ['pan', 'zoom'] as const) {
    test(`fr_grp_01_ac102_users_camera_and_selection_stay_${view}_${how}`, async ({ browser }) => {
      const x = await open(browser, view, SOUH2, { hold: true });
      await waitState(x.page, 'quick', x.at);
      const first = await cameraOf(x.page, x.at), before = await layoutPoints(x.page, x.at);
      if (how === 'pan') await wheelPan(x.page, 45, -30, x.at); else await wheelZoom(x.page, 2, x.at);
      const mine = await eventually(() => cameraOf(x.page, x.at), (c) => (how === 'pan' ? Math.abs(c.panX - first.panX - 45) < 1 : c.zoom > first.zoom * 1.5), 1500);
      assert.ok(!sameCamera(first, mine, 5, 0.01), 'setup: the camera moved');
      await releaseFinal(x.page);
      await waitState(x.page, 'settled', x.at);
      assert.ok(movedNodes(before, await layoutPoints(x.page, x.at), 0.6).length > 0, 'the nodes still go to their final places');
      const after = await cameraOf(x.page, x.at);
      assert.ok(sameCamera(mine, after), `(1) the ${how} stays (± 0.5 px, ± 0.001): ${JSON.stringify(mine)} → ${JSON.stringify(after)}`);
      // (4) Fit to screen fits the final drawing
      await fitToScreen(x.page, SOUH2.centre, x.at);
      const want = (await shared(x)).camera.final;
      const fit = await eventually(() => cameraOf(x.page, x.at), (c) => sameCamera(c, want, 2, 0.01), 2000);
      assert.ok(sameCamera(fit, want, 2, 0.01), `(4) Fit to screen fits the final drawing: ${JSON.stringify(want)}, got ${JSON.stringify(fit)}`);
      assert.deepEqual(await outsideCanvas(x.page, x.n, x.at), [], '(4) with every mark inside');
      await x.page.close();
    });
  }
  test(`fr_grp_01_ac102_users_camera_and_selection_stay_${view}_selection`, async ({ browser }) => {
    const x = await open(browser, view, SOUH2, { hold: true });
    await waitState(x.page, 'quick', x.at);
    await clickNode(x.page, STAR, {}, x.at);
    await must(previewOf(x.page, STAR), 'setup: the preview of Hvězda 03');
    const lit = async () => (await edgeInfos(x.page, x.at)).filter((e) => e.highlighted === 'true').map((e) => e.pair).sort();
    const before = await eventually(lit, (l) => l.length > 0, 1500), mine = await cameraOf(x.page, x.at);
    assert.ok(before.length >= 14, `setup: Hvězda 03's links are highlighted (${before.length})`);
    await releaseFinal(x.page);
    await waitState(x.page, 'settled', x.at);
    assert.deepEqual((await drawn(x.page, x.at)).filter((n) => n.selected).map((n) => n.key), [nfc(STAR)], '(2) the node stays selected');
    assert.deepEqual(await lit(), before, '(2) with its highlight');
    assert.ok(await seen(previewOf(x.page, STAR), 500), '(2) its preview stays open');
    assert.ok(sameCamera(mine, await cameraOf(x.page, x.at)), '(2) and the camera stays (R280: after a selection)');
    await x.page.close();
  });
  test(`fr_grp_01_ac102_users_camera_and_selection_stay_${view}_untouched`, async ({ browser }) => {
    const x = await open(browser, view, SOUH2, { hold: true });
    await waitState(x.page, 'quick', x.at);
    await releaseFinal(x.page);
    await waitState(x.page, 'settled', x.at);
    const want = (await shared(x)).camera.final, got = await cameraOf(x.page, x.at);
    assert.ok(sameCamera(got, want, 2, 0.01), `(3) the camera goes to the final fit: ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-103

const NOVA = 'Pages/Nová zastávka.md';
const novaText = (to: string) => `---\nid: 01JBGC0000000000000000R103\ntype: page\ntitle: Nová zastávka\n---\nViz [[${to}]].\n`;
/** Another program's rename with every link to it updated, as one `vault:changed`. */
async function renameWithLinks(core: FakeCoreHandle, from: string, to: string) {
  const stem = (p: string) => nfc(p).replace(/^.*\//, '').replace(/\.md$/, '');
  const files = await core.files(), changed: string[] = [];
  for (const [k, v] of Object.entries(files)) if (v?.includes(`[[${stem(from)}]]`)) { changed.push(k); await core.setFile(k, v.split(`[[${stem(from)}]]`).join(`[[${stem(to)}]]`), { silent: true }); }
  await core.setFile(to, (files[nfc(from)] ?? '').replace(/^title: .*$/m, `title: ${stem(to)}`), { silent: true });
  await core.setFile(from, null, { silent: true });
  await core.emit('vault:changed', { paths: [...changed, nfc(from), nfc(to)] });
}
for (const [name, view, g, near, renamed] of [
  ['plan_full', 'full', PLAN3, 'Plán čtvrtletí', P.shrnuti], ['plan_panel', 'panel', PLAN3, 'Plán čtvrtletí', P.shrnuti],
  ['souhvezdi_full', 'full', SOUH2, 'Hvězda 03', 'Pages/Souhvězdí/Hvězda 02-02.md'], ['souhvezdi_panel', 'panel', SOUH2, 'Hvězda 03', 'Pages/Souhvězdí/Hvězda 02-02.md'],
  ['vault', 'vault', VAULT25, 'Plán čtvrtletí', P.shrnuti],
] as const) {
  test(`fr_grp_01_ac103_live_updates_keep_places_${name}`, async ({ browser }) => {
    const x = await open(browser, view, g, { realTime: true });
    await waitState(x.page, 'settled', x.at);
    const before = await positions(x.page, x.at);
    // (1) a new note
    await x.core.setFile(NOVA, novaText(near));
    assert.equal((await waitDrawn(x.page, x.n + 1, 2000, x.at)).length, x.n + 1, '(1) the new note is drawn within 2 s');
    await waitState(x.page, 'settled', x.at);
    await sleep(500);
    assert.deepEqual(samePlaces(before, await positions(x.page, x.at), 0.5), [], '(1) every other node stays (± 0.5 px)');
    const ms = (await marksOf(x.page, x.at)).map((m) => ({ k: m.k, x: (m.box.l + m.box.r) / 2, y: (m.box.t + m.box.b) / 2, r: (m.box.r - m.box.l) / 2 }));
    const nova = ms.find((m) => m.k === nfc(NOVA))!;
    assert.deepEqual(ms.filter((m) => m !== nova && Math.hypot(m.x - nova.x, m.y - nova.y) < m.r + nova.r - 0.1).map((m) => m.k), [], '(1) the new node overlaps no mark');
    // (2) it is deleted again
    await x.core.setFile(NOVA, null);
    // The AC's 2 s are for a new note (1); (2) and (5) have no limit, and beside a cargo build an answer can take longer.
    assert.equal((await waitDrawn(x.page, x.n, 10_000, x.at)).length, x.n, '(2) the deleted note goes');
    await sleep(500);
    assert.deepEqual(samePlaces(before, await positions(x.page, x.at), 0.5), [], '(2) the others stay (± 0.5 px)');
    // (4) an update with an equal result
    const at0 = [await count(x.core, 'graph-ready'), await count(x.core, 'graph-settled')];
    const text = (await x.core.files())[nfc(renamed)];
    await x.core.setFile(renamed, `${text.trimEnd()}\n\nDalší řádek bez odkazu.\n`);
    await sleep(1500);
    assert.deepEqual([await count(x.core, 'graph-ready'), await count(x.core, 'graph-settled')], at0, '(4) an equal result starts no layout (no new graph-ready or graph-settled)');
    assert.deepEqual(samePlaces(before, await positions(x.page, x.at), 0.5), [], '(4) nothing moves');
    // (3) a rename
    const to = renamed.replace(/[^/]+\.md$/, 'Přejmenovaná.md');
    await renameWithLinks(x.core, renamed, to);
    const keys = await eventually(() => drawnKeys(x.page, x.at), (k) => k.includes(nfc(to)) && k.length === x.n, 2500);
    assert.ok(keys.includes(nfc(to)) && keys.length === x.n, '(3) the renamed note is drawn');
    await sleep(500);
    const after = await positions(x.page, x.at);
    assert.deepEqual(samePlaces({ ...Object.fromEntries(Object.entries(before).filter(([k]) => k !== nfc(renamed))), [nfc(to)]: before[nfc(renamed)] }, after, 0.5), [], '(3) a rename moves nothing');
    await x.page.close();
  });
}
for (const [name, view, g, near] of [['souhvezdi', 'full', SOUH2, 'Hvězda 03'], ['vault', 'vault', VAULT25, 'Plán čtvrtletí']] as const) {
  test(`fr_grp_01_ac103_live_updates_keep_places_before_the_final_${name}`, async ({ browser }) => {
    const x = await open(browser, view, g, { hold: true, record: true, realTime: true });
    await waitState(x.page, 'quick', x.at);
    const links = await edges(x.page).count();
    await x.core.setFile(NOVA, novaText(near));
    assert.equal((await waitDrawn(x.page, x.n + 1, 10_000, x.at)).length, x.n + 1, 'the new result is drawn before the final picture');
    await releaseFinal(x.page);
    await waitState(x.page, 'settled', x.at);
    await sleep(1500);
    const want = await answer(x) as { nodes: { path: string | null; tagKey: string | null }[]; edges: unknown[] };
    assert.deepEqual((await drawnKeys(x.page, x.at)).slice().sort(), want.nodes.map((n) => nfc(n.tagKey ? `tag:${n.tagKey}` : n.path!)).sort(), '(5) exactly the new result\'s nodes');
    assert.equal(await edges(x.page).count(), links + 1, '(5) and its links');
    const f = await framesOf(x.page), i = f.findIndex((y) => nfc(NOVA) in y.pts);
    assert.ok(i >= 0, 'setup: a frame with the new node');
    assert.equal(f.slice(i).filter((y) => !(nfc(NOVA) in y.pts)).length, 0, '(5) the older result is never drawn after it');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-04 AC-13

test('fr_grp_04_ac13_small_groups_and_unlinked_notes_outside', async ({ browser }) => {
  const x = await open(browser, 'vault', { n: 19 }, { graph: { hiddenTypes: ['tag'] } });
  await waitState(x.page, 'settled');
  const pts = await layoutPoints(x.page), links = (await drawnEdges(x.page)).map((e) => [e.a, e.b] as Pair);
  const groups = groupsOf(Object.keys(pts).sort(), links), hull = convexHull(groups[0].map((k) => pts[k]));
  for (const k of [P.osamela, P.faktury].map(nfc)) {
    assert.ok(!groups[0].includes(k), `setup: ${k} isn't in the largest group`);
    assert.ok(outsideHull(pts[k], hull), `(2) ${k} lies outside the hull of the largest group`);
  }
  const look = (k: string) => nodeOf(x.page, k).first().evaluate((g) => ({
    attrs: [...g.attributes].map((a) => a.name).filter((n) => !['data-path', 'transform', 'aria-label', 'aria-description', 'aria-describedby', 'tabindex', 'data-label-rank'].includes(n)).sort(),
    mode: g.getAttribute('data-mode'), children: g.querySelectorAll('*').length, fill: getComputedStyle(g.querySelector('[data-node-mark]') ?? g).fill,
  }));
  for (const k of [P.osamela, P.faktury]) assert.deepEqual(await look(k), await look(P.vydaje), `(2) ${k} is drawn as any Page: the same dot, colour and attributes`);
  const o = (await markBoxes(x.page)).find((b) => b.k === nfc(P.osamela))!;
  assert.ok(o.mode === 'dot' && Math.abs(o.w - 10) <= 0.1, `(2) Osamělá is a dot of 10 px (${o.mode} ${o.w})`);
  await x.page.close();
});

// ================================================================================================ FR-GRP-05 AC-22

for (const theme of ['light', 'dark'] as const) {
  test(`fr_grp_05_ac22_lighter_links_above_fourteen_${theme}`, async ({ browser }) => {
    const bad: string[] = [];
    const check = async (what: string, view: View, g: Graph, spoke: number, rest: number, graph?: Record<string, unknown>) => {
      const x = await open(browser, view, g, { theme, graph });
      await waitState(x.page, 'settled', x.at);
      const centre = 'centre' in g ? nfc(g.centre) : null, es = await edgeInfos(x.page, x.at);
      if (!es.length) bad.push(`${what}: links are drawn`);
      const off = es.filter((e) => e.strokeOpacity !== (centre && (e.a === centre || e.b === centre) ? spoke : rest)).map((e) => `${e.pair} ${e.strokeOpacity}`);
      if (off.length) bad.push(`${what}: ${spoke} on links to the centre, ${rest} on the others: ${some(off)}`);
      return x;
    };
    for (const view of ['full', 'panel'] as const) {
      const x = await check(`Plán d3, ${view}`, view, PLAN3, 0.3, 0.2);
      await clickNode(x.page, P.rozpocet, {}, x.at);
      const lit = await eventually(() => edgeInfos(x.page, x.at), (es) => es.some((e) => e.highlighted === 'true'), 1500);
      const wrong = lit.filter((e) => e.highlighted === 'true' && (e.strokeOpacity !== 0.85 || Math.abs(e.width - 1.4) > 0.01));
      if (!lit.some((e) => e.highlighted === 'true') || wrong.length) bad.push(`Plán d3, ${view}: the selection looks as R244 says (1.4 px, 0.85)`);
      await x.page.close();
    }
    await (await check('the vault graph, 25 objects', 'vault', VAULT25, 0.2, 0.2)).page.close();
    await (await check('Plán d1 (10 nodes)', 'full', { centre: P.plan, depth: 1, n: 10 }, 0.5, 0.22)).page.close();
    const few = ['task', 'quick-note', 'daily-note', 'cesta', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'];
    await (await check('a vault graph of 10 objects (D-3438)', 'vault', { n: 10 }, 0.5, 0.5, { hiddenTypes: few })).page.close();
    assert.deepEqual(bad, [], `${theme}: the links' opacity at rest`);
  });
}

// ================================================================================================ FR-GRP-07 AC-8

test('fr_grp_07_ac8_dots_grow_smoothly_with_a_minimum', async ({ browser }) => {
  for (const view of ['full', 'panel', 'vault'] as const) for (const sizeByLinks of [true, false]) {
    const x = await open(browser, view, view === 'vault' ? VAULT25 : PLAN3, { graph: { sizeByLinks } });
    await waitState(x.page, 'settled', x.at);
    const links = new Map((await answer(x) as { nodes: { path: string | null; tagKey: string | null; degree: number; depth: number }[] }).nodes.map((n) => [nfc(n.tagKey ? `tag:${n.tagKey}` : n.path!), n]));
    const size = await (x.at ?? canvasBox(x.page)).evaluate((m) => Object.fromEntries([...m.querySelectorAll('[data-graph-node]')].map((g) => [(g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key')}`).normalize('NFC'), g.getAttribute('data-node-size')])));
    const off = (await markBoxes(x.page, x.at)).flatMap((b) => {
      const n = links.get(b.k)!, centre = view !== 'vault' && n.depth === 0;
      const want = centre ? 16 : sizeByLinks ? wantedDot(n.degree) : 10;
      const attr = centre || (size[b.k] !== null && Math.abs(Number(size[b.k]) - want) <= 0.1);
      return Math.abs(b.w - want) <= 0.1 && attr ? [] : [`${b.k} (${n.degree} links): ${b.w} px, data-node-size ${size[b.k]}, wanted ${want.toFixed(2)}`];
    });
    assert.deepEqual(off, [], `${sizeByLinks ? '(1)' : '(2)'} ${view}, the switch ${sizeByLinks ? 'on' : 'off'}: the formula's sizes, or 10 px (± 0.1 px)`);
    await x.page.close();
  }
  // (4) tiles keep their sizes
  const t = await open(browser, 'full', { centre: P.plan, depth: 1, n: 10 });
  assert.deepEqual((await markBoxes(t.page)).filter((b) => b.mode !== 'tile' || ![38, 28, 32, 36].includes(Math.round(b.w))).map((b) => `${b.k} ${b.mode} ${b.w}`), [], '(4) Plán d1: tiles of 38, 28, 32 and 36 px');
  await t.page.close();
});

test('fr_grp_07_ac8_dots_grow_smoothly_with_a_minimum_panel_of_a_thousand', async ({ browser }) => {
  const x = await open(browser, 'panel', { centre: P.rozcestnik, depth: 3, n: 1000 });
  await waitState(x.page, 'settled', x.at, 120_000);
  const thin = async () => (await marksOf(x.page, x.at)).filter((m) => m.box.r - m.box.l < 3.9).map((m) => `${m.k} ${(m.box.r - m.box.l).toFixed(2)}`);
  assert.deepEqual((await thin()).slice(0, 5), [], '(3) at the first camera no dot is narrower than 4 px on screen (± 0.1)');
  const c = (await canvasRect(x.page, x.at))!;
  await x.page.mouse.move((c.l + c.r) / 2, (c.t + c.b) / 2);
  await x.page.keyboard.down('Meta');
  for (let i = 0; i < 25; i++) await x.page.mouse.wheel(0, 120);
  await x.page.keyboard.up('Meta');
  await sleep(500);
  assert.deepEqual((await thin()).slice(0, 5), [], '(3) nor at the furthest zoom out');
  await x.page.close();
});

// ================================================================================================ FR-UX-08 AC-50

for (const [name, view, g] of [['souhvezdi', 'full', SOUH2], ['vault', 'vault', VAULT25]] as const) {
  test(`fr_ux_08_ac50_no_glide_under_reduce_motion_${name}`, async ({ browser }) => {
    const x = await open(browser, view, g, { record: true, reduce: true, realTime: true });
    await waitState(x.page, 'settled', x.at);
    await sleep(500);
    assert.deepEqual(reducedProblems(fromQuick(await framesOf(x.page), x.n), name), [], 'the quick picture, then the final one, and no third place');
    await x.page.close();
  });
  for (const reduce of [true, false]) {
    test(`fr_ux_08_ac50_no_glide_under_reduce_motion_${name}_focus_${reduce ? 'reduced' : 'full'}`, async ({ browser }) => {
      const x = await open(browser, view, g, { hold: true, reduce });
      await waitState(x.page, 'quick', x.at);
      const k = view === 'vault' ? P.rozpocet : STAR;
      await focusNode(x.page, k, x.at);
      assert.equal((await focused(x.page)).key, nfc(k), 'setup: the keyboard focus is on the node');
      await releaseFinal(x.page);
      await waitState(x.page, 'settled', x.at);
      assert.equal((await focused(x.page)).key, nfc(k), 'the focus stays on it');
      await x.page.close();
    });
  }
}

// ================================================================================================ NFR-PERF-11 AC-11, AC-12

for (const view of ['full', 'panel'] as const) {
  test(`nfr_perf_11_ac11_a_thousand_objects_first_3_s_final_15_s_pass_runs_${view}`, async ({ browser }) => {
    const x = await open(browser, view, { centre: P.rozcestnik, depth: 3, n: 1000 });
    await waitState(x.page, 'settled', x.at, 120_000);
    assert.equal(await passOf(x.page, x.at), 'run', '1,000 objects get the final pass (data-graph-pass, §27.5)');
    await x.page.close();
  });
}

test('nfr_perf_11_ac12_no_long_block_of_the_ui', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await page.addInitScript(() => {
    const w = window as any;
    // the longest time between two timer callbacks, and the workers' answers
    w.__gcGap = 0; w.__gcWorkers = [];
    let last = performance.now();
    const tick = () => { const t = performance.now(); w.__gcGap = Math.max(w.__gcGap, t - last); last = t; setTimeout(tick, 0); };
    setTimeout(tick, 0);
    const Real = window.Worker;
    w.Worker = class extends Real {
      constructor(url: string | URL, o?: WorkerOptions) {
        super(url, o);
        const rec = { url: String(url), answers: 0 };
        w.__gcWorkers.push(rec);
        this.addEventListener('message', () => { rec.answers++; });
      }
    };
  });
  const core = await startVault(page, { vault: synthVault(k56()), route: `note/${HUB1}`, realTime: true });
  const entry = await must(graphEntry(page), 'the sidebar\'s Graph', 15_000);
  await sleep(1500);
  await page.evaluate(() => { (window as any).__gcGap = 0; });
  await entry.first().click();
  await waitState(page, 'quick', undefined, 30_000);
  assert.equal((await drawnKeys(page)).length, 1000, 'K56 is drawn at the quick picture');
  await filtersBtn(page).first().click();
  await must(page.getByRole('dialog', { name: 'Filters', exact: true }), 'a click on Filters opens it', 3000);
  assert.equal(await stateOf(page), 'quick', 'before the final picture');
  await waitState(page, 'settled', undefined, 120_000);
  assert.equal(await passOf(page), 'run', 'K56 got the final pass');
  const { gap, workers } = await page.evaluate(() => ({ gap: (window as any).__gcGap as number, workers: (window as any).__gcWorkers as { url: string; answers: number }[] }));
  assert.ok(workers.some((y) => y.answers >= 1), `the layout ran in a web worker that answered (${JSON.stringify(workers)})`);
  assert.equal((await callsOf(core, 'graph_vault')).length, 1, 'one graph_vault');
  assert.equal(judge('NFR-PERF-11 AC-12 K56: the longest time the UI thread answers no timer, ms', Math.round(gap), LIMITS.perf_ac12_ui_block_max_ms, 'max'), null, 'no long block of the UI');
  await page.close();
});
