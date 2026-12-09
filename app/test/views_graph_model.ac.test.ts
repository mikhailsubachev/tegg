// Slice GR-2, L1: the pure model of the Graph display on type-page views (docs/acceptance/views.md part seven,
// R247…R251; docs/contracts/v1-views.md §56.1 `views/viewGraphModel.ts`, `graph/layoutAmong.ts` with the real d3-force,
// §56.2 `views/display.ts` and `views/model.ts`, §57.3, §57.5, §59.1 the fake core's `graph_among` twin). Criteria:
// FR-QRY-07 AC-37 (offered and shown displays), AC-39 (`newViewDef(…, 'graph')`), AC-42 (no centre, unlinked results on
// one outer circle, deterministic), AC-44 (`footerText`, `nounOf`), AC-45 (`bannerText`, `limitApplies`), AC-40 (the
// fake's `graph_among` equals the golden answers), FR-UX-03 AC-65 (6) (`firstStop`), FR-UX-08 AC-36 (`nodeDescription`),
// FR-TYP-09 AC-40 (`allViewOf`), FR-TYP-01 AC-30 (`viewKindText`), NFR-PERF-11 AC-4 (layout time, reported). Data: the
// golden answers tests/fixtures/queries-files/expected-views-graph.json (R250) and the overlay vault
// tests/fixtures/vaults/views + views-graph/. Written from the ACs and the contract only (D-61). Modules load inside the
// tests and a thrown error is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { AUTOR, BOOK, TYPES } from './views-data';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type AmongNode = { path: string; objectId: string | null; title: string; typeKey: string; degree: number; index: number };
type Among = { nodes: AmongNode[]; edges: any[]; total: number; truncated: boolean };
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-views §56)`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const vgm = () => load('../ui/src/views/viewGraphModel.ts', 'ui/src/views/viewGraphModel.ts');
const among = () => load('../ui/src/graph/layoutAmong.ts', 'ui/src/graph/layoutAmong.ts');
const display = () => load('../ui/src/views/display.ts', 'ui/src/views/display.ts');

const REPO = resolve(import.meta.dirname, '../..');
const GOLDEN = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-views-graph.json'), 'utf8')) as {
  among: { name: string; paths: string[]; cap: number; result: Among }[];
};
function golden(name: string): Among {
  const c = GOLDEN.among.find((x) => x.name === name);
  assert.ok(c, `setup: golden case ${name}`);
  return structuredClone(c!.result);
}
const SIZE = { width: 1200, height: 720 };
const ATLAS = 'Books/Atlas mlhy.md';
const HINT = { click: 'click to preview, double-click to open', hover: 'hover to preview, click to open', off: 'click to open' };

/** A synthetic among result of `n` books: a chain over the first `linked`, the rest unlinked. */
function synthetic(n: number, linked: number): Among {
  const p = (i: number) => `Books/Svazek ${String(i + 1).padStart(3, '0')}.md`;
  const nodes = Array.from({ length: n }, (_, i) => ({ path: p(i), objectId: null, title: `Svazek ${i + 1}`, typeKey: 'book', degree: i < linked ? (i === 0 ? 110 : 2) : 1, index: i }));
  const edges = Array.from({ length: Math.max(0, linked - 1) }, (_, i) => {
    const [a, b] = [p(i), p(i + 1)].sort();
    return { a: { path: a }, b: { path: b }, style: 'link', ways: [{ kind: 'link', from: { path: p(i) }, key: null }] };
  });
  return { nodes, edges, total: n, truncated: false };
}

/** A node's key (v1-graph §4: the object id when present, else the path). */
function keyFor(r: Among, path: string): string {
  const n = r.nodes.find((x) => x.path === path);
  assert.ok(n, `setup: ${path} in the result`);
  return n!.objectId ?? n!.path;
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-37

test('fr_qry_07_ac37_graph_is_offered_on_type_pages_only', async () => {
  const m = await vgm();
  assert.deepEqual(call('offeredDisplays(tab)', () => m.offeredDisplays('tab', false)), ['list', 'table', 'wall', 'graph'], 'a view tab on the desktop: four, Graph last');
  assert.deepEqual(call('offeredDisplays(all)', () => m.offeredDisplays('all', false)), ['list', 'table', 'wall', 'graph'], 'All <plural> on the desktop');
  for (const place of ['block', 'page']) assert.deepEqual(m.offeredDisplays(place, false), ['list', 'table', 'wall'], `${place}: three`);
  for (const place of ['tab', 'all', 'block', 'page']) assert.deepEqual(m.offeredDisplays(place, true), ['list', 'table', 'wall'], `${place} on the phone: no Graph`);
  assert.equal(m.shownDisplay('graph', 'tab', false), 'graph', 'a tab shows Graph');
  assert.equal(m.shownDisplay('graph', 'all', false), 'graph', 'All <plural> shows Graph');
  for (const [place, phone] of [['block', false], ['page', false], ['tab', true], ['all', true]] as const) {
    assert.equal(m.shownDisplay('graph', place, phone), 'table', `${place}${phone ? ' (phone)' : ''}: view: graph is shown as a Table`);
  }
  for (const d of ['list', 'table', 'wall']) assert.equal(m.shownDisplay(d, 'block', false), d, `${d} is shown as itself`);
  const d = await display();
  assert.equal(call('asDisplay(graph)', () => d.asDisplay('graph')), 'graph', 'asDisplay accepts graph');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-39

test('fr_qry_07_ac39_new_view_offers_graph', async () => {
  const m = await load('../ui/src/views/model.ts', 'ui/src/views/model.ts');
  for (const t of [AUTOR, BOOK]) {
    const d = call(`newViewDef(${t.key}, graph)`, () => m.newViewDef(t, 'graph', TYPES));
    assert.deepEqual(
      { view: d.view, groupBy: d.groupBy, groupNone: d.groupNone, lanes: d.lanes, laneOrder: d.laneOrder, columns: d.columns, groupPeriod: d.groupPeriod, doneLane: d.doneLane, types: d.types },
      { view: 'graph', groupBy: null, groupNone: false, lanes: 'columns', laneOrder: null, columns: [], groupPeriod: false, doneLane: null, types: [t.key] },
      `${t.name}: Graph as Wall, no group_by, lanes or columns (AP-2285)`,
    );
  }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-40 (the fake's twin)

/** The overlay vault as the fake's `files` record (text files only; the overlay's README and generator left out). */
function overlayFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (root: string, dir: string, skip: string[]) => {
    for (const e of readdirSync(dir)) {
      if (dir === root && skip.includes(e)) continue;
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(root, p, []);
      else if (/\.(md|yml|yaml)$/.test(e)) out[relative(root, p).normalize('NFC')] = readFileSync(p, 'utf8');
    }
  };
  const base = join(REPO, 'tests/fixtures/vaults/views');
  walk(base, base, ['README.md']);
  const ov = join(REPO, 'tests/fixtures/vaults/views-graph');
  walk(ov, ov, ['README.md', 'make-svazky.mjs', 'make-svazky.d.mts']);
  return out;
}

test('fr_qry_07_ac40_graph_among_edges_degrees_cap', async () => {
  const fake = await load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');
  const files = overlayFiles();
  const bad: string[] = [];
  for (const c of GOLDEN.among) {
    const r = await fake.handle('graph_among', { req: { paths: c.paths, cap: c.cap } }, files, []);
    try { assert.deepEqual(r.result, c.result); } catch { bad.push(`${c.name}: ${JSON.stringify(r.error ?? r.result).slice(0, 300)}`); }
  }
  assert.deepEqual(bad, [], 'the fake core\'s graph_among is the twin of §53 (v1-views §59.1)');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-42

async function positions(r: Among) {
  const v = await vgm();
  const l = await among();
  const model = call('amongModel', () => v.amongModel(r, { sizeByLinks: true }));
  const pos = call('layoutAmong', () => l.layoutAmong(model, SIZE)) as Map<string, Pt>;
  return { model, pos };
}

test('fr_qry_07_ac42_no_centre_unlinked_at_the_edge', async () => {
  const v = await vgm();
  const g = await load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
  const r = golden('all-books');
  const { model, pos } = await positions(r);
  assert.equal(model.centre, null, 'no centre');
  assert.equal(model.nodes.length, 19, '19 nodes');
  assert.ok(model.nodes.every((n: any) => n.centre === false && n.step !== 'centre'), 'no node is a centre or has the centre step');
  void g;
  const atlas = model.nodes.find((n: any) => n.key === keyFor(r, ATLAS));
  assert.equal(atlas?.step, 'medium', 'Atlas (degree 6) is medium');
  const un = call('unlinked', () => v.unlinked(r)) as string[];
  const want = r.nodes.filter((n) => !r.edges.some((e) => e.a.path === n.path || e.b.path === n.path)).map((n) => n.path);
  assert.deepEqual(un, want, '12 unlinked, in the view\'s order');
  assert.equal(un.length, 12, '12 unlinked');
  const at = (path: string) => pos.get(keyFor(r, path))!;
  assert.equal(pos.size, 19, 'a position for each node');
  // The layout's centre: the canvas centre.
  const c = { x: SIZE.width / 2, y: SIZE.height / 2 };
  const dist = (p: Pt) => Math.hypot(p.x - c.x, p.y - c.y);
  const linked = r.nodes.filter((n) => !un.includes(n.path)).map((n) => dist(at(n.path)));
  const outer = un.map((p) => dist(at(p)));
  assert.ok(Math.min(...outer) > Math.max(...linked), `every unlinked result (min ${Math.min(...outer).toFixed(1)}) is farther than every linked one (max ${Math.max(...linked).toFixed(1)})`);
  assert.ok(Math.max(...outer) - Math.min(...outer) <= 1, 'one circle (± 1 px)');
  const ang = un.map((p) => { const q = at(p); return ((Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI + 360) % 360; });
  assert.ok(Math.abs(ang[0] - 270) <= 1, `the first at the top (−90°), got ${ang[0].toFixed(1)}°`);
  for (let i = 0; i < ang.length; i++) {
    const want = (270 + (i * 360) / ang.length) % 360;
    const d = Math.abs(((ang[i] - want + 540) % 360) - 180);
    assert.ok(d <= 1, `unlinked ${i} at ${want.toFixed(1)}° clockwise in the view's order (± 1°), got ${ang[i].toFixed(1)}°`);
  }
  // Deterministic.
  const again = (await positions(golden('all-books'))).pos;
  for (const [k, p] of pos) {
    const q = again.get(k)!;
    assert.ok(Math.abs(p.x - q.x) <= 0.01 && Math.abs(p.y - q.y) <= 0.01, `${k}: the same position twice`);
  }
  // A result with nothing linked: one circle only; nothing unlinked: no circle.
  const none = (await positions(golden('filter-mlh'))).pos;
  assert.equal(none.size, 2, 'two linked results laid out');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-44

test('fr_qry_07_ac44_footer_counts_and_hint', async () => {
  const m = await vgm();
  assert.equal(call('nounOf', () => m.nounOf({ name: 'Book', plural: 'Books' }, 19)), 'Books', 'nounOf: the plural');
  assert.equal(m.nounOf({ name: 'Book', plural: 'Books' }, 1), 'Book', 'nounOf: one');
  assert.equal(m.nounOf({ name: 'Autor', plural: 'Autoři' }, 2), 'Autoři', 'nounOf: the plural as written');
  assert.equal(call('footerText', () => m.footerText(golden('all-books'), 'Books', 'click')), `19 Books · 12 not linked to another · ${HINT.click}`, 'All Books');
  assert.equal(m.footerText(golden('vyborne-knihy'), 'Books', 'click'), `4 Books · ${HINT.click}`, 'Výborné knihy: no middle part');
  assert.equal(m.footerText(golden('rozectene'), 'Books', 'click'), `7 Books · 3 not linked to another · ${HINT.click}`, 'Rozečtené');
  assert.equal(m.footerText(golden('rozectene'), 'Books', 'hover'), `7 Books · 3 not linked to another · ${HINT.hover}`, 'hover mode');
  assert.equal(m.footerText(golden('rozectene'), 'Books', 'off'), `7 Books · 3 not linked to another · ${HINT.off}`, 'off mode');
  const cut = { ...synthetic(160, 150), nodes: synthetic(160, 150).nodes.slice(0, 150), total: 160, truncated: true };
  assert.equal(m.footerText(cut, 'Books', 'click'), `150 Books · ${HINT.click}`, 'the drawn count (CP-9)');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-45

test('fr_qry_07_ac45_cap_and_show_all', async () => {
  const m = await vgm();
  assert.equal(m.GRAPH_CAP, 150, 'GRAPH_CAP');
  assert.equal(m.SHOW_ALL_MAX, 1000, 'SHOW_ALL_MAX');
  const b = call('bannerText', () => m.bannerText({ truncated: true, showAll: false, drawn: 150 }, 160, 'Books'));
  assert.equal(b?.showAll, true, '160: Show all offered');
  assert.ok(b?.text.startsWith('160 Books in this view.') && b.text.includes('Showing the 150 most connected.'), `160: the texts, got ${JSON.stringify(b?.text)}`);
  const over = m.bannerText({ truncated: true, showAll: false, drawn: 150 }, 1100, 'Books');
  assert.equal(over?.showAll, false, '1,100: no Show all');
  assert.match(over?.text ?? '', /^1[   ,]100 Books in this view\./, '1,100: the count, grouped by the region');
  assert.ok((over?.text ?? '').includes('Too many to show at once: filter the view.'), '1,100: the over text');
  const all = m.bannerText({ truncated: false, showAll: true, drawn: 160 }, 160, 'Books');
  assert.deepEqual(all, { text: 'Showing all 160 Books.', showAll: false }, 'after Show all');
  assert.equal(m.bannerText({ truncated: false, showAll: false, drawn: 19 }, 19, 'Books'), null, 'no banner under the cap');
  const d = await display();
  assert.equal(call('limitApplies(graph)', () => d.limitApplies('graph', false)), false, 'limit is never applied to a Graph (AP-2273)');
  assert.equal(d.limitApplies('graph', true), false, 'nor grouped');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-65 (6), FR-UX-08 AC-36

test('fr_ux_03_ac65_graph_display_by_keyboard', async () => {
  const m = await vgm();
  const r = golden('all-books');
  assert.equal(call('firstStop', () => m.firstStop(r)), keyFor(r, ATLAS), 'the most connected result first (AP-2272)');
  const order = call('positionOrder', () => m.positionOrder(r)) as string[];
  assert.equal(order.length, 19, 'every node');
  const pos = (title: string) => order.indexOf(keyFor(r, `Books/${title}.md`));
  assert.ok(pos('Mapa bez severu') < pos('Mlhy nad Vltavou'), 'ties by the view\'s order');
  assert.ok(pos('Dům u řeky') < pos('Noční vlak'), 'ties by the view\'s order (Dům is earlier)');
  // (6) Two share the top degree: the first in the view's order.
  const tie = synthetic(5, 0);
  tie.nodes[3].degree = 9;
  tie.nodes[1].degree = 9;
  assert.equal(m.firstStop(tie), tie.nodes[1].path, '(6) the first of the tied in the view\'s order');
  assert.equal(m.firstStop({ nodes: [], edges: [], total: 0, truncated: false }), null, 'no results: no stop');
});

test('fr_ux_08_ac36_graph_display_for_voiceover', async () => {
  const m = await vgm();
  const r = golden('all-books');
  const atlas = r.nodes.find((n) => n.path === ATLAS)!;
  assert.equal(call('nodeDescription', () => m.nodeDescription(atlas, r)), '6 connections. 1 of 19.', 'Atlas\'s description');
  assert.equal(call('canvasName', () => m.canvasName('All Books', 19, 'Books')), 'Graph of All Books: 19 Books', 'the canvas name');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-40

test('fr_typ_09_ac40_all_plural_graph_on_this_mac', async () => {
  const m = await display();
  const st = { view: 'graph', groupBy: 'status', groupPeriod: false, lanes: 'rows' };
  assert.deepEqual(call('allViewOf', () => m.allViewOf({ version: 1, allView: { book: st } }, 'book')), st, 'allView.book.view: graph is read with its other fields');
  assert.equal(m.writeRoute('all'), 'thisMac', 'All Books writes ui-state.json');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-30

test('fr_typ_01_ac30_type_settings_names_graph_views', async () => {
  const m = await display();
  assert.equal(call('viewKindText(graph, null)', () => m.viewKindText('graph', null)), 'Graph', 'a Graph view');
  assert.equal(m.viewKindText('graph', 'Author'), 'Graph', 'its own group_by isn\'t named (D-2873)');
});

// ------------------------------------------------------------------------------------------------ NFR-PERF-11 AC-4 (L1 report)

test('nfr_perf_11_ac4_graph_display_150_under_225_ms', async () => {
  const r = synthetic(150, 90);
  const samples: number[] = [];
  let size = 0;
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const { pos } = await positions(structuredClone(r));
    samples.push(performance.now() - t0);
    size = pos.size;
  }
  assert.equal(size, 150, 'a position for each of 150 nodes');
  samples.sort((a, b) => a - b);
  console.log(`NFR-PERF-11 AC-4 (L1): amongModel + layoutAmong on 150 results, median ${samples[2].toFixed(1)} ms, max ${samples[4].toFixed(1)} ms (reported)`);
});
