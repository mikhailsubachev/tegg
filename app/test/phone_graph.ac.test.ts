// Slice AND-5a, L1 and L0 (Vitest, Node): docs/acceptance/android-graph.md
// - FR-GRP-01 AC-58 (L1): `lastNoteOf`, `lastNoteFor`, `graphTarget` over §4.5's table (app/ui/src/phone/lastNote.ts);
// - FR-GRP-01 AC-63 (L1): `panView`, `pinchView` (app/ui/src/phone/graphTouch.ts) and `zoomCentre`'s limits;
// - FR-GRP-01 AC-64 (L1): the real d3-force `layout(buildModel(…))` at the phone's size, and `fitCamera`;
// - FR-GRP-03 AC-12 (L1): `rectDistance`, `hitNode`, `classifyGesture` (§4.1, §4.2);
// - FR-GRP-06 AC-13 (L1): `liftAboveSheet` (§4.4);
// - FR-UX-03 AC-67 (L1): the phone's command list on the graph routes (§11);
// - AR-03 AC-17 (L1): `ANDROID_EXCLUDED` (§2.1) and the client's last-note commands (§2.2);
// - FR-UX-05 AC-36 (L1 tokens): the graph's rules in `phone.css` use tokens only, and the token pairs keep their ratios;
// - NFR-OTH-02 AC-34 (L0, L1): RA30's and §12's keys and texts, Czech plurals, `phone.graph.capped`'s grouping, no
//   literal in `app/ui/src/phone/`.
// Contract docs/contracts/android-graph.md §2, §4, §11, §12. Inputs: tests/fixtures/vaults/graph/ through the fake core's
// reference walk (app/ui/test/fake-graph.ts), synthetic rectangles and views.
// Red-test readings (reported as RT points): `fitCamera`'s `positions` are `layout()`'s output as GraphCanvas holds them
// (§8.3: drawn at w/2 + panX + (x − w/2)·zoom), so the L1 check uses only the extent's size (`screenExtent`) and the
// L5p test the placement; the commands' `ctx.route` for `graph/<path>` is `{ id: 'graph', param: <path> }` as
// `parseRoute` gives it, and `{ id: 'graph' }` for the empty page.
// Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { graphFiles } from './graph-data';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function must(path: string, names: string[], what: string): Promise<Mod> {
  const m = await load(path);
  assert.ok(m, `${what} loads (contract §1)`);
  for (const n of names) assert.ok(m![n] !== undefined, `${what} exports ${n}`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const SRC = resolve(import.meta.dirname, '../ui/src');
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(() => { if (hadWindow) g.window = savedWindow; else delete g.window; });
const near = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);

const PLAN = 'Pages/Plán čtvrtletí.md';
const ROZPOCET = 'Projekty/Rozpočet 2027.md';
const ROZPOCET_ID = '01JBGR0000000000000000R002';
const ZAPIS = 'Schůzky/Zápis z porady.md';
const ZAPIS_ID = '01JBGR0000000000000000R003';

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-58 (L1)

test('fr_grp_01_ac58_graph_elsewhere_opens_the_last_note', async () => {
  const ln = await must('../ui/src/phone/lastNote.ts', ['lastNoteOf', 'lastNoteFor', 'graphTarget'], 'app/ui/src/phone/lastNote.ts');
  const rt = await must('../ui/src/shell/routes.ts', ['parseRoute'], 'shell/routes.ts');
  const shown = (route: string, path: string | null, id: string | null = null) => {
    const r = rt.parseRoute(route);
    assert.ok(r, `setup: parseRoute(${route})`);
    return { route: r, path: path?.normalize('NFC') ?? null, id };
  };
  const roz = { path: ROZPOCET, id: ROZPOCET_ID };
  // lastNoteOf: what counts
  const of = (s: ReturnType<typeof shown>) => call('lastNoteOf', () => ln.lastNoteOf(s));
  assert.deepEqual(of(shown(`note/${ROZPOCET}`, ROZPOCET, ROZPOCET_ID)), roz, 'note/<path> counts');
  assert.deepEqual(of(shown('note/Images/Graf výdajů.md', 'Images/Graf výdajů.md')), { path: 'Images/Graf výdajů.md', id: null }, 'a media object page counts');
  assert.deepEqual(of(shown('daily/2026-10-07', 'Daily/2026-10-07.md')), { path: 'Daily/2026-10-07.md', id: null }, 'a day with a file counts');
  assert.deepEqual(of(shown('tag/účty', 'Tags/Účty.md')), { path: 'Tags/Účty.md', id: null }, 'a tag page with a Tag file counts');
  for (const [r, p] of [['daily/2026-10-30', null], ['tag/nápad', null], ['type/page', null], ['queries', null], ['search', null], ['inbox', null], ['settings', null], ['new/page', null],
    ['note/_templates/Page/Šablona.md', '_templates/Page/Šablona.md'], ['note/.trash/Stará.md', '.trash/Stará.md'], [`graph/${PLAN}`, PLAN], ['graph', null]] as const) {
    assert.equal(of(shown(r, p)), null, `${r} never counts as the last note`);
  }
  // graphTarget: the bottom bar's Graph
  const target = (s: ReturnType<typeof shown>, last: unknown) => call('graphTarget', () => ln.graphTarget(s, last));
  assert.deepEqual(target(shown(`note/${PLAN}`, PLAN), roz), { go: 'graph', path: PLAN }, 'on a note: its own graph');
  assert.deepEqual(target(shown('daily/2026-10-07', 'Daily/2026-10-07.md'), roz), { go: 'graph', path: 'Daily/2026-10-07.md' }, 'daily/2026-10-07: its file');
  assert.deepEqual(target(shown('tag/účty', 'Tags/Účty.md'), roz), { go: 'graph', path: 'Tags/Účty.md' }, 'tag/účty: Tags/Účty.md');
  for (const [r, p] of [['daily/2026-10-30', null], ['tag/nápad', null], ['type/page', null], ['queries', null], ['search', null], ['inbox', null], ['settings', null], ['new/page', null], ['note/_templates/Page/Šablona.md', '_templates/Page/Šablona.md']] as const) {
    assert.deepEqual(target(shown(r, p), roz), { go: 'graph', path: ROZPOCET }, `${r}: the last note's graph`);
    assert.deepEqual(target(shown(r, p), null), { go: 'empty' }, `${r} with no last note: the empty page`);
  }
  assert.deepEqual(target(shown(`graph/${PLAN}`, PLAN), roz), { go: 'stay' }, 'graph/<path>: stay');
  assert.deepEqual(target(shown('graph', null), roz), { go: 'stay' }, 'graph: stay');
  assert.deepEqual(target(shown('graph', null), null), { go: 'stay' }, 'graph with no last note: stay');
  // lastNoteFor: the latest qualifying entry of the history, else the stored note
  const forH = (h: ReturnType<typeof shown>[], stored: unknown) => call('lastNoteFor', () => ln.lastNoteFor(h, stored));
  const opened = shown(`note/${ROZPOCET}`, ROZPOCET, ROZPOCET_ID);
  assert.deepEqual(forH([opened, shown('type/page', null), shown('queries', null), shown('search', null), shown('inbox', null), shown('daily/2026-10-30', null), shown('tag/nápad', null), shown('settings', null), shown('new/page', null)], null), roz, 'Rozpočet stays the last note while the user moves on');
  assert.deepEqual(forH([opened, shown(`graph/${ROZPOCET}`, ROZPOCET), shown(`graph/${ZAPIS}`, ZAPIS, ZAPIS_ID), shown('search', null)], null), roz, '`Center graph here` on Zápis is not an open');
  assert.deepEqual(forH([opened, shown(`graph/${ROZPOCET}`, ROZPOCET), shown(`note/${ZAPIS}`, ZAPIS, ZAPIS_ID)], null), { path: ZAPIS, id: ZAPIS_ID }, '`Open` on Zápis makes it the last note');
  assert.deepEqual(forH([opened, shown('note/_templates/Page/Šablona.md', '_templates/Page/Šablona.md')], null), roz, 'a template never becomes the last note');
  assert.deepEqual(forH([shown('inbox', null)], roz), roz, 'a cold start on inbox: the stored note');
  assert.deepEqual(forH([shown('note/_templates/Page/Šablona.md', '_templates/Page/Šablona.md')], roz), roz, 'only a template shown: the stored note');
  assert.equal(forH([shown('inbox', null)], null), null, 'nothing ever opened: no last note');
  assert.equal(forH([], null), null, 'an empty history and no stored note: none');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-63 (L1)

test('fr_grp_01_ac63_pan_and_zoom_by_touch', async () => {
  const gt = await must('../ui/src/phone/graphTouch.ts', ['panView', 'pinchView'], 'app/ui/src/phone/graphTouch.ts');
  const ci = await must('../ui/src/graph/canvasInput.ts', ['zoomCentre'], 'graph/canvasInput.ts');
  const vs = await must('../ui/src/graph/viewState.ts', ['ZOOM_MIN', 'ZOOM_MAX', 'ZOOM_STEP'], 'graph/viewState.ts');
  const size = { width: 412, height: 600 };
  assert.deepEqual(call('panView', () => gt.panView({ zoom: 1, panX: 0, panY: 0 }, 120, 80)), { zoom: 1, panX: 120, panY: 80 }, 'panView adds the finger\'s vector');
  assert.deepEqual(call('panView', () => gt.panView({ zoom: 2.5, panX: -30, panY: 12 }, -120, -80)), { zoom: 2.5, panX: -150, panY: -68 }, 'panView keeps the zoom');
  // a pinch from 100 to 200 px apart: zoom × 2, the layout point under from's midpoint lands under to's midpoint
  const v = call('pinchView', () => gt.pinchView({ zoom: 1, panX: 10, panY: -20 }, [{ x: 100, y: 200 }, { x: 200, y: 200 }], [{ x: 50, y: 250 }, { x: 250, y: 250 }], size));
  near(v.zoom, 2, 'pinchView: 100 → 200 px doubles the zoom');
  near(v.panX, 76, 'pinchView: the layout point (−66, −80) is drawn under (150, 250): panX');
  near(v.panY, 110, 'pinchView: panY');
  near(call('pinchView', () => gt.pinchView({ zoom: 3, panX: 0, panY: 0 }, [{ x: 100, y: 300 }, { x: 200, y: 300 }], [{ x: 50, y: 300 }, { x: 250, y: 300 }], size)).zoom, 4, 'pinchView clamps to ZOOM_MAX 4');
  near(call('pinchView', () => gt.pinchView({ zoom: 0.4, panX: 0, panY: 0 }, [{ x: 50, y: 300 }, { x: 250, y: 300 }], [{ x: 100, y: 300 }, { x: 200, y: 300 }], size)).zoom, 0.25, 'pinchView clamps to ZOOM_MIN 0.25');
  const half = call('pinchView', () => gt.pinchView({ zoom: 2, panX: 0, panY: 0 }, [{ x: 156, y: 300 }, { x: 356, y: 300 }], [{ x: 206, y: 300 }, { x: 306, y: 300 }], size));
  near(half.zoom, 1, 'pinching in from 200 to 100 px halves it');
  // the zoom buttons: zoomCentre with ZOOM_STEP, 125 % / 80 %, stopping at 400 % and 25 %
  assert.deepEqual([vs.ZOOM_MIN, vs.ZOOM_MAX, vs.ZOOM_STEP], [0.25, 4, 1.25], 'ZOOM_MIN 0.25, ZOOM_MAX 4, ZOOM_STEP 1.25');
  const one = { zoom: 1, panX: 0, panY: 0 };
  near(ci.zoomCentre(one, vs.ZOOM_STEP, size).zoom, 1.25, 'Zoom in: 125 %');
  near(ci.zoomCentre(one, 1 / vs.ZOOM_STEP, size).zoom, 0.8, 'Zoom out: 80 %');
  let up = one; for (let i = 0; i < 20; i++) up = ci.zoomCentre(up, vs.ZOOM_STEP, size);
  near(up.zoom, 4, 'repeated Zoom in stops at 400 %');
  let down = one; for (let i = 0; i < 20; i++) down = ci.zoomCentre(down, 1 / vs.ZOOM_STEP, size);
  near(down.zoom, 0.25, 'repeated Zoom out stops at 25 %');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-64 (L1, real d3-force)

const REQ = (centre: string, depth: 1 | 2) => ({ centre, depth, hiddenTypes: [], cap: 60, showAll: false });

test('fr_grp_01_ac64_mac_layout_at_phone_size', async () => {
  const gt = await must('../ui/src/phone/graphTouch.ts', ['fitCamera', 'FIT_MARGIN'], 'app/ui/src/phone/graphTouch.ts');
  const fg = await must('../ui/test/fake-graph.ts', ['graphNeighbourhood'], 'the fake core\'s reference walk');
  const gm = await must('../ui/src/graph/graphModel.ts', ['buildModel'], 'graph/graphModel.ts');
  const lay = await must('../ui/src/graph/layout.ts', ['layout'], 'graph/layout.ts');
  const gc = await must('../ui/src/graph/GraphCanvas.tsx', ['nodeBox', 'screenExtent'], 'graph/GraphCanvas.tsx');
  assert.equal(gt.FIT_MARGIN, 24, 'FIT_MARGIN is 24');
  const files = graphFiles();
  const phone = { width: 412, height: 600 };
  for (const [centre, depth] of [[PLAN, 1], [PLAN, 2]] as const) {
    const how = `${centre} d${depth}`;
    const res = call(`graphNeighbourhood ${how}`, () => fg.graphNeighbourhood(files, REQ(centre, depth)));
    const vm = call('buildModel', () => gm.buildModel(res, { sizeByLinks: true, scale: 'full' }));
    const pos = call('layout', () => lay.layout(vm, phone) as Map<string, Pt>);
    const again = call('layout', () => lay.layout(gm.buildModel(res, { sizeByLinks: true, scale: 'full' }), phone) as Map<string, Pt>);
    assert.deepEqual([...again.entries()], [...pos.entries()], `${how}: the layout is deterministic`);
    const boxes = new Map(vm.nodes.map((n: any) => [n.key, gc.nodeBox(n, 'full')]));
    const v = call('fitCamera', () => gt.fitCamera(pos, boxes, phone));
    assert.ok(v.zoom <= 1 + 1e-9 && v.zoom >= 0.25 - 1e-9, `${how}: the first paint's zoom is in [25 %, 100 %] (${v.zoom})`);
    const e = call('screenExtent', () => gc.screenExtent(pos, boxes, v.zoom));
    assert.ok(e, `${how}: an extent`);
    const w = e.r - e.l, h = e.b - e.t;
    assert.ok(w <= phone.width - 48 + 0.5 && h <= phone.height - 48 + 0.5, `${how}: the boxes fit inside the canvas less 24 px a side (${w.toFixed(1)} × ${h.toFixed(1)})`);
    if (v.zoom < 1 - 1e-9) assert.ok(w >= phone.width - 48 - 1 || h >= phone.height - 48 - 1, `${how}: the largest zoom that fits (${w.toFixed(1)} × ${h.toFixed(1)})`);
    const big = call('fitCamera', () => gt.fitCamera(pos, boxes, { width: 4000, height: 4000 }));
    near(big.zoom, 1, `${how}: a graph smaller than the canvas is not enlarged (zoom 1)`);
    const small = call('fitCamera', () => gt.fitCamera(pos, boxes, { width: 200, height: 260 }));
    assert.ok(small.zoom <= v.zoom + 1e-9, `${how}: a smaller canvas never gives a larger zoom`);
    const capped = call('fitCamera', () => gt.fitCamera(pos, boxes, { width: 4000, height: 4000 }, { max: 0.5 }));
    assert.ok(capped.zoom <= 0.5 + 1e-9, `${how}: max caps the zoom`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-12 (L1)

test('fr_grp_03_ac12_tap_hits_the_nearest_mark_within_24_px', async () => {
  const gt = await must('../ui/src/phone/graphTouch.ts', ['rectDistance', 'hitNode', 'classifyGesture', 'HIT_RADIUS', 'TAP_SLOP', 'TAP_MAX_MS'], 'app/ui/src/phone/graphTouch.ts');
  assert.deepEqual([gt.HIT_RADIUS, gt.TAP_SLOP, gt.TAP_MAX_MS], [24, 8, 500], 'HIT_RADIUS 24, TAP_SLOP 8, TAP_MAX_MS 500');
  const R = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
  const dot = R(100, 100, 10, 10);
  near(gt.rectDistance({ x: 105, y: 105 }, dot), 0, 'rectDistance: inside → 0');
  near(gt.rectDistance({ x: 110, y: 104 }, dot), 0, 'rectDistance: on the edge → 0');
  near(gt.rectDistance({ x: 130, y: 105 }, dot), 20, 'rectDistance: 20 px right');
  near(gt.rectDistance({ x: 113, y: 114 }, dot), 5, 'rectDistance: to the corner (3, 4)');
  const hit = (p: Pt, marks: { key: string; rect: ReturnType<typeof R> }[], r?: number) => call('hitNode', () => (r === undefined ? gt.hitNode(p, marks) : gt.hitNode(p, marks, r)));
  // the AC's table
  assert.equal(hit({ x: 130, y: 105 }, [{ key: 'Pages/Tečka.md', rect: dot }]), 'Pages/Tečka.md', 'a point 20 px right of a 10 px dot → the dot');
  assert.equal(hit({ x: 140, y: 105 }, [{ key: 'Pages/Tečka.md', rect: dot }]), null, '30 px → none');
  assert.equal(hit({ x: 134, y: 105 }, [{ key: 'Pages/Tečka.md', rect: dot }]), 'Pages/Tečka.md', 'exactly 24 px counts');
  const a = { key: 'Pages/Čtrnáct.md', rect: R(100, 100, 10, 10) }, b = { key: 'Pages/Osmnáct.md', rect: R(142, 100, 10, 10) };
  assert.equal(hit({ x: 124, y: 105 }, [a, b]), a.key, 'between two dots 14 and 18 px away → the 14 px one');
  assert.equal(hit({ x: 124, y: 105 }, [b, a]), a.key, 'the nearer one also when it comes later in R121 order');
  const pill = { key: 'tag:účty', rect: R(0, 0, 120, 26) }, by = { key: 'Pages/Blízko.md', rect: R(98, 30, 10, 10) };
  assert.equal(hit({ x: 100, y: 13 }, [by, pill]), 'tag:účty', 'a point inside a pill 40 px from its centre → the pill');
  const l = { key: 'Pages/Levá.md', rect: R(100, 100, 10, 10) }, r = { key: 'Pages/Pravá.md', rect: R(130, 100, 10, 10) };
  assert.equal(hit({ x: 120, y: 105 }, [l, r]), l.key, 'two marks at equal distance → the earlier in R121 order');
  assert.equal(hit({ x: 120, y: 105 }, [r, l]), r.key, 'the order decides, not the position');
  assert.equal(hit({ x: 140, y: 105 }, [{ key: 'Pages/Tečka.md', rect: dot }], 40), 'Pages/Tečka.md', 'radius is a parameter');
  assert.equal(hit({ x: 5, y: 5 }, []), null, 'no marks → none');
  // §4.1's classifier table
  const cls = (pointers: number, maxMove: number, ms: number) => call('classifyGesture', () => gt.classifyGesture({ pointers, maxMove, ms }));
  assert.deepEqual([cls(1, 7.9, 499), cls(1, 8, 100), cls(1, 0, 500), cls(1, 3, 800), cls(2, 0, 120), cls(2, 40, 300)], ['tap', 'pan', 'longPress', 'longPress', 'multiTap', 'pinch'], '§4.1\'s table');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-13 (L1)

test('fr_grp_06_ac13_non_modal_preview_sheet', async () => {
  const gt = await must('../ui/src/phone/graphTouch.ts', ['liftAboveSheet'], 'app/ui/src/phone/graphTouch.ts');
  const v = { zoom: 1.5, panX: 12, panY: -40 };
  assert.deepEqual(call('liftAboveSheet', () => gt.liftAboveSheet(v, 700, 600)), { zoom: 1.5, panX: 12, panY: -164 }, 'a mark under the sheet: the view moves up so its bottom is 24 px above the sheet (zoom unchanged)');
  assert.deepEqual(call('liftAboveSheet', () => gt.liftAboveSheet(v, 576, 600)), v, 'exactly 24 px above: unchanged');
  assert.deepEqual(call('liftAboveSheet', () => gt.liftAboveSheet(v, 300, 600)), v, 'well above: unchanged');
  assert.deepEqual(call('liftAboveSheet', () => gt.liftAboveSheet(v, 590, 600, 40)), { zoom: 1.5, panX: 12, panY: -70 }, 'the margin is a parameter');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-67 (L1)

const VAULT = { name: 'Graf', path: '/storage/emulated/0/Documents/Graf', placeholders: 0 };
const TYPES = [
  ['page', 'Page', 'Pages', true], ['task', 'Task', 'Tasks', true], ['quick-note', 'Quick Note', 'Quick Notes', true], ['daily-note', 'Daily Note', 'Daily Notes', true],
  ['tag', 'Tag', 'Tags', true], ['image', 'Image', 'Images', true], ['pdf', 'PDF', 'PDFs', true], ['projekt', 'Projekt', 'Projekty', false], ['osoba', 'Osoba', 'Osoby', false],
].map(([key, name, plural, system]) => ({ key, name, plural, folder: plural, icon: 'file-text', color: 'gray', system, invalid: false }));
const PHONE_GRAPH = ['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter', 'graph.preset.apply'];
const STILL_HIDDEN = ['graph.open', 'graph.preset.save', 'graph.preset.update', 'graph.preset.revert', 'graph.preset.rename', 'graph.preset.delete', 'graph.lowerDepth', 'graph.showAll', 'graph.filterTypes', 'panel.graph'];
const ON_GRAPH = ['phone.graph', 'phone.graph.filters', 'phone.graph.zoomIn', 'phone.graph.zoomOut', 'phone.graph.fit', 'phone.graph.types.all', 'phone.graph.types.none', 'phone.graph.type',
  'phone.graph.sizeByLinks', 'phone.graph.showAllTypes', 'phone.graph.open', 'phone.graph.preset'];

test('fr_ux_03_ac67_graph_controls_are_commands', async () => {
  const pc = await must('../ui/src/phone/commands.ts', ['PHONE_FRAME_COMMANDS', 'PHONE_HIDDEN_COMMANDS', 'phoneHidden'], 'app/ui/src/phone/commands.ts');
  assert.ok((pc.PHONE_FRAME_COMMANDS as string[]).includes('phone.graph'), 'PHONE_FRAME_COMMANDS gains phone.graph');
  const hidden = pc.PHONE_HIDDEN_COMMANDS as string[];
  assert.ok(hidden.includes('graph.*') && hidden.includes('panel.*'), 'PHONE_HIDDEN_COMMANDS keeps graph.* and panel.*');
  for (const id of PHONE_GRAPH) assert.equal(pc.phoneHidden(id), false, `phoneHidden(${id}) is false (PHONE_GRAPH)`);
  for (const id of STILL_HIDDEN) assert.equal(pc.phoneHidden(id), true, `phoneHidden(${id}) stays true`);
  // commands(ctx) on Android: the graph route lists the phone's graph commands and PHONE_GRAPH; others list phone.graph only
  g.window = {
    __TEGG_PLATFORM__: 'android', innerWidth: 412,
    __TAURI_INTERNALS__: { invoke: async () => null, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const cmd = await must('../ui/src/shell/commands.ts', ['commands'], 'shell/commands.ts');
  const ran: string[] = [];
  const actions = new Proxy({}, { get: (_t, name) => (...args: unknown[]) => { if (name === 'phone') ran.push(String(args[0])); return undefined; } });
  const ids = (route: Record<string, unknown>) => new Set((cmd.commands({ vault: VAULT, types: TYPES, counts: { page: 9 }, actions, route }) as { id: string }[]).map((c) => c.id));
  const onGraph = call('commands(graph/<path>)', () => ids({ id: 'graph', param: PLAN, path: PLAN }));
  assert.deepEqual(ON_GRAPH.filter((id) => !onGraph.has(id)), [], 'graph/<path> lists the phone\'s graph commands (§11.2)');
  assert.deepEqual(PHONE_GRAPH.filter((id) => !onGraph.has(id)), [], 'graph/<path> lists graph.depth1…3, graph.recenter, graph.preset.apply');
  assert.deepEqual(STILL_HIDDEN.filter((id) => onGraph.has(id)), [], 'graph/<path> lists none of the still-hidden graph commands');
  for (const route of [{ id: 'note', param: PLAN, path: PLAN, type: 'page' }, { id: 'inbox' }, { id: 'search' }, { id: 'graph' }]) {
    const here = call(`commands(${route.id})`, () => ids(route));
    assert.ok(here.has('phone.graph'), `${route.id}: phone.graph is listed`);
    assert.deepEqual([...ON_GRAPH.slice(1), ...PHONE_GRAPH].filter((id) => here.has(id)), [], `${route.id}: no graph-page command`);
  }
  // a run goes through actions.phone(id)
  const list = cmd.commands({ vault: VAULT, types: TYPES, counts: {}, actions, route: { id: 'graph', param: PLAN, path: PLAN } }) as { id: string; run: (c: unknown) => unknown }[];
  const zi = list.find((c) => c.id === 'phone.graph.zoomIn');
  assert.ok(zi, 'phone.graph.zoomIn is listed');
  await Promise.resolve(zi!.run({})).catch(() => undefined);
  assert.ok(ran.includes('phone.graph.zoomIn'), 'running phone.graph.zoomIn calls actions.phone(id)');
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-17 (L1)

test('ar_03_ac17_graph_commands_on_android', async () => {
  const a = await must('../ui/src/ipc/android.ts', ['ANDROID_EXCLUDED', 'ANDROID_HIDDEN_COMMANDS'], 'app/ui/src/ipc/android.ts');
  const ex = a.ANDROID_EXCLUDED as string[];
  for (const c of ['graph_neighbourhood', 'graph_presets_get']) assert.ok(!ex.includes(c), `ANDROID_EXCLUDED no longer lists ${c}`);
  for (const c of ['graph_presets_apply', 'graph_among', 'index_related', 'trash_delete', 'trash_empty']) assert.ok(ex.includes(c), `ANDROID_EXCLUDED keeps ${c} (group O)`);
  for (const c of ['android_last_note_get', 'android_last_note_set']) assert.ok(!ex.includes(c), `${c} is not excluded`);
  const hc = a.ANDROID_HIDDEN_COMMANDS as ReadonlySet<string>;
  assert.ok(hc.has('graph.open') && hc.has('panel.graph'), 'ANDROID_HIDDEN_COMMANDS keeps graph.open and panel.graph');
  // the client: the last note's two commands (§2.2), and the two graph commands no longer refused
  const calls: { cmd: string; args: unknown }[] = [];
  g.window = {
    __TEGG_PLATFORM__: 'android', innerWidth: 412,
    __TAURI_INTERNALS__: { invoke: async (cmd: string, args: unknown) => { calls.push({ cmd, args }); return cmd === 'android_last_note_get' ? { path: ROZPOCET, id: ROZPOCET_ID } : null; }, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const c = await must('../ui/src/ipc/client.ts', ['ipc'], 'ipc/client.ts');
  assert.equal(typeof c.ipc.androidLastNoteSet, 'function', 'ipc.androidLastNoteSet exists (§2.2)');
  assert.equal(typeof c.ipc.androidLastNoteGet, 'function', 'ipc.androidLastNoteGet exists (§2.2)');
  await Promise.resolve(c.ipc.androidLastNoteSet('Projekty/Rozpočet 2027.md'.normalize('NFD'))).catch(() => undefined);
  const got = await Promise.resolve(c.ipc.androidLastNoteGet()).catch(() => undefined);
  assert.deepEqual(calls.map((x) => x.cmd), ['android_last_note_set', 'android_last_note_get'], 'the two commands are invoked by name');
  assert.deepEqual(calls[0].args, { path: ROZPOCET }, 'android_last_note_set sends { path } in NFC');
  assert.deepEqual(got, { path: ROZPOCET, id: ROZPOCET_ID }, 'android_last_note_get answers the stored note');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-36 (L1 tokens)

const COLOUR_PROPS = /^(color|background|background-color|border|border-(top|right|bottom|left)(-color)?|border-color|outline|outline-color|fill|stroke|box-shadow|caret-color)$/;

test('fr_ux_05_ac36_graph_on_the_phone_in_both_themes', async () => {
  const tk = await must('../ui/src/theme/tokens.ts', ['light', 'dark'], 'theme/tokens.ts');
  const ct = await must('../ui/src/theme/contrast.ts', ['ratio'], 'theme/contrast.ts');
  const css = existsSync(join(SRC, 'phone/phone.css')) ? readFileSync(join(SRC, 'phone/phone.css'), 'utf8') : '';
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] })).filter((r) => /graph/i.test(r.sel));
  assert.ok(rules.length >= 3, `phone.css has the graph page's and the two sheets' rules (§1: ${rules.length})`);
  const raw: string[] = [];
  for (const r of rules) for (const d of r.body.split(';')) {
    const [p, ...vs] = d.split(':');
    const prop = (p ?? '').trim(), val = vs.join(':').trim();
    if (!COLOUR_PROPS.test(prop) || !val) continue;
    if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(white|black|red|green|blue|gray|grey)\b/i.test(val.replace(/var\([^)]*\)/g, ''))) raw.push(`${r.sel} { ${prop}: ${val} }`);
  }
  assert.deepEqual(raw, [], 'the graph\'s phone rules draw colours from tokens only (FR-UX-05 AC-5)');
  for (const [name, t] of [['light', tk.light], ['dark', tk.dark]] as const) {
    const pairs: [string, string, number][] = [['text', 'canvas', 4.5], ['muted', 'canvas', 4.5], ['text', 'bg', 4.5], ['muted', 'bg', 4.5], ['accent', 'canvas', 3], ['muted', 'canvas', 3], ['hl', 'canvas', 3]];
    const low = pairs.filter(([f, b, min]) => !(t[f] && t[b]) || ct.ratio(t[f], t[b]) < min).map(([f, b, min]) => `${f} on ${b}: ${t[f] && t[b] ? ct.ratio(t[f], t[b]).toFixed(2) : 'missing'} < ${min}`);
    assert.deepEqual(low, [], `${name}: the graph's token pairs keep their ratios`);
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-34 (L0, L1)

/** RA30's new keys and §12's: key → English text. */
const STRINGS: Record<string, string> = {
  'phone.graph': 'Graph', 'phone.graph.empty': 'Open a note to see its graph.', 'phone.graph.capped': 'Showing {shown} of {count} · most connected first',
  'phone.graph.nodeName': '{title}, {type}, {connections}, {depth}', 'phone.graph.depthCentre': 'centre of the graph',
  'phone.graph.subtitle': '{title} · {count}', 'phone.graph.subtitleHidden': '{title} · {count} · {hidden}',
  'purpose.phone.graph': 'The local graph of an object and its links.', 'cmd.phone.graph': 'Open the graph', 'cmd.phone.graph.filters': 'Graph: Depth and filters',
  'cmd.phone.graph.zoomIn': 'Zoom in on the graph', 'cmd.phone.graph.zoomOut': 'Zoom out of the graph', 'cmd.phone.graph.fit': 'Fit the graph to the screen',
  'cmd.phone.graph.typesAll': 'Graph: Show all types', 'cmd.phone.graph.typesNone': 'Graph: Hide all types', 'cmd.phone.graph.type': 'Graph: Show or hide a type',
  'cmd.phone.graph.sizeByLinks': 'Graph: Size nodes by links', 'cmd.phone.graph.showAllTypes': 'Graph: Show all types', 'cmd.phone.graph.open': 'Graph: Open the selected object',
  'cmd.phone.graph.preset': 'Graph: Choose a preset',
};
const REUSED = ['phone.search', 'phone.close', 'graph.count', 'graph.countTruncated', 'graph.hidden', 'graph.depth', 'graph.filtersButton', 'graph.panel.filters', 'graph.types', 'graph.types.all',
  'graph.types.none', 'graph.sizeByLinks', 'graph.zoomIn', 'graph.zoomOut', 'graph.fit', 'graph.canvas', 'graph.preview.label', 'graph.preview.connections', 'graph.connectionsCount', 'graph.centerHere',
  'graph.noLinks', 'graph.noLinks.canvas', 'graph.allHidden.types', 'graph.showAllTypes', 'graph.loading', 'graph.deleted', 'graph.deleted.trash', 'graph.deleted.gone', 'graph.back', 'graph.error',
  'graph.preset.label', 'graph.preset.button', 'graph.preset.default', 'graph.preset.builtIn', 'graph.preset.modified', 'graph.preset.modifiedA11y', 'graph.preset.menu', 'graph.preset.unreadable', 'graph.preset.unreadableLine'];
const ATTRS = new Set(['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']);
function literals(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const shown = (s: string) => /\p{L}/u.test(s);
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n) && shown(n.getText().trim())) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText().trim()}`);
    if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText()) && n.initializer) {
      const i = n.initializer;
      const lit = ts.isStringLiteral(i) ? i.text : ts.isJsxExpression(i) && i.expression && (ts.isStringLiteral(i.expression) || ts.isNoSubstitutionTemplateLiteral(i.expression)) ? i.expression.text : null;
      if (lit && shown(lit)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.name.getText()}="${lit}"`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });
}

test('nfr_oth_02_ac34_graph_strings_on_the_phone', async () => {
  const cat = await must('../ui/src/i18n/catalog.ts', ['en', 'setCatalog', 't'], 'the catalog');
  const en = cat.en as Record<string, unknown>;
  const wrong = Object.entries(STRINGS).filter(([k, v]) => en[k] !== v).map(([k, v]) => `${k}: ${JSON.stringify(en[k])} ≠ ${JSON.stringify(v)}`);
  assert.deepEqual(wrong, [], 'RA30\'s and §12\'s keys are in the catalog with their English text');
  assert.deepEqual(en['phone.graph.depthSteps'], { one: '{count} step from the centre', other: '{count} steps from the centre' }, 'phone.graph.depthSteps is a plural message');
  assert.deepEqual(REUSED.filter((k) => en[k] === undefined), [], 'RA30\'s reused keys exist');
  // Czech plurals: three forms for 1, 3, 5
  cat.setCatalog({
    ...en,
    'phone.graph.depthSteps': { one: '{count} krok od středu', few: '{count} kroky od středu', other: '{count} kroků od středu' },
    'graph.connectionsCount': { one: '{count} spojení', few: '{count} spojení (několik)', other: '{count} spojení (mnoho)' },
  }, 'cs');
  const steps = [1, 3, 5].map((n) => cat.t('phone.graph.depthSteps', { count: n }));
  const conns = [1, 3, 5].map((n) => cat.t('graph.connectionsCount', { count: n }));
  cat.setCatalog(en, 'en');
  assert.deepEqual(steps, ['1 krok od středu', '3 kroky od středu', '5 kroků od středu'], 'phone.graph.depthSteps picks three Czech forms');
  assert.deepEqual(conns, ['1 spojení', '3 spojení (několik)', '5 spojení (mnoho)'], 'graph.connectionsCount picks three Czech forms');
  // phone.graph.capped groups with the region: 1,361 / 1 361
  const co = await must('../ui/src/i18n/collate.ts', ['setCollationLocale'], 'i18n/collate.ts');
  const vs = await must('../ui/src/graph/viewState.ts', ['fmt'], 'graph/viewState.ts');
  co.setCollationLocale('en-US');
  const us = cat.t('phone.graph.capped', { shown: 60, count: 1361 }, vs.fmt);
  co.setCollationLocale('cs');
  const cs = String(cat.t('phone.graph.capped', { shown: 60, count: 1361 }, vs.fmt)).replace(/[  ]/g, ' ');
  co.setCollationLocale('en-US');
  assert.equal(us, 'Showing 60 of 1,361 · most connected first', 'en-US groups 1,361');
  assert.equal(cs, 'Showing 60 of 1 361 · most connected first', 'cs groups 1 361');
  // L0: no UI literal in app/ui/src/phone/, the new modules included
  const missing = ['phone/PhoneGraphPage.tsx', 'phone/GraphSheet.tsx', 'phone/GraphFiltersSheet.tsx', 'phone/graphTouch.ts', 'phone/lastNote.ts', 'phone/graphNames.ts'].filter((f) => !existsSync(join(SRC, f)));
  assert.deepEqual(missing, [], 'the phone graph\'s modules exist (contract §1)');
  const found = files(join(SRC, 'phone')).flatMap((f) => literals(f.slice(SRC.length + 1), readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], 'no UI string literal in app/ui/src/phone/ (NFR-OTH-02 AC-1\'s rule)');
});
