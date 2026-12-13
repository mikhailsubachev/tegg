// Slice GT, L1 / L2: the graph goes through tags and draws every object up to 1,000 (docs/acceptance/graph.md part
// seven, R261…R263; docs/contracts/v1-graph.md §22): the fake core's walk (§22.6) for FR-GRP-01 AC-86 and FR-GRP-02
// AC-49, the constant and the line of AC-87 and AC-88, and AC-89's drawing area with `layout()` on it, with the real
// d3-force. Counts are graph.md's; the hub's 1,000 kept objects are written out from D-978's rule. Positions are canvas
// coordinates, the centre at (W/2, H/2) (§21.4.5). Written from the ACs and the contract only (D-61); modules load
// inside the tests and a thrown error is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, PLAN, graphFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type Size = { width: number; height: number };
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §22)`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const FAKTURY = 'Pages/Faktury.md', VYLET = 'Quick Notes/Nápad na výlet.md', NAKUP = 'Pages/Nákupní seznam.md';
const ROZCESTNIK = 'Pages/Hub/Rozcestník.md';
const keyOf = (n: { path: string | null; tagKey: string | null }) => (n.tagKey ? `tag:${n.tagKey}` : n.path ?? '').normalize('NFC');
async function walker(hub = false) {
  const fg = await load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');
  const files = { ...graphFiles(), ...(hub ? hubFiles() : {}) };
  return (centre: string, depth: 1 | 2 | 3, hiddenTypes: string[] = [], cap = 1000): GraphResultDto =>
    call(`graphNeighbourhood(${centre}, ${depth})`, () => fg.graphNeighbourhood(files, { centre: centre.normalize('NFC'), depth, hiddenTypes, cap, showAll: false } as GraphRequestDto, BIN));
}

test('fr_grp_01_ac86_walk_goes_through_tags', async () => {
  const walk = await walker();
  const counts = (c: string) => ([1, 2, 3] as const).map((d) => { const r = walk(c, d); return [r.nodes.length, r.edges.length]; });
  assert.deepEqual(counts(PLAN), [[10, 11], [21, 24], [23, 26]], 'Plán at depths 1, 2, 3');
  assert.deepEqual(counts(FAKTURY), [[2, 1], [4, 4], [14, 16]], 'Faktury at depths 1, 2, 3');
  assert.deepEqual(counts(VYLET), [[3, 2], [6, 6], [16, 19]], 'Výlet at depths 1, 2, 3');
  const at = new Map(walk(PLAN, 3).nodes.map((n) => [keyOf(n), n.depth]));
  assert.deepEqual([FAKTURY, VYLET, 'Projekty/Projekt Beta.md', 'tag:zdraví'].map((k) => at.get(k.normalize('NFC')) ?? null), [2, 2, 3, 3], 'Faktury and Výlet at depth 2, Beta and #zdraví at depth 3');
  assert.equal(at.has(NAKUP.normalize('NFC')), false, 'Nákup is never reached: Den is a leaf');
});

test('fr_grp_02_ac49_hidden_tags_stop_the_walk', async () => {
  const walk = await walker();
  const counts = (c: string) => ([1, 2, 3] as const).map((d) => { const r = walk(c, d, ['tag']); return [r.nodes.length, r.edges.length, r.hidden]; });
  assert.deepEqual(counts(PLAN), [[8, 8, 2], [14, 15, 7], [16, 17, 7]], 'Plán without Tags: nodes, edges, hidden');
  assert.deepEqual(counts(FAKTURY).map((c) => c.slice(0, 2)), [[1, 0], [1, 0], [1, 0]], 'Faktury without Tags: itself alone');
});

test('fr_grp_01_ac87_every_object_is_drawn', async () => {
  const gm = await load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
  assert.equal(gm.GRAPH_DRAWN_MAX, 1000, 'one constant GRAPH_DRAWN_MAX = 1000 (§22.2)');
  const walk = await walker(true);
  const r = walk(ROZCESTNIK, 2, [], gm.GRAPH_DRAWN_MAX);
  assert.deepEqual([r.nodes.length, r.edges.length, r.total, r.truncated], [161, 160, 161, false], 'Rozcestník at depth 2 whole');
  // The panel has no Too many state any more (§22.3): a large result is a graph.
  const pm = await load('../ui/src/graph/panelModel.ts', 'ui/src/graph/panelModel.ts');
  assert.equal(pm.PANEL_CAP, undefined, 'PANEL_CAP is gone');
  assert.equal(pm.lowerDepthOffer, undefined, 'lowerDepthOffer is gone');
});

test('fr_grp_01_ac88_above_a_thousand', async () => {
  const walk = await walker(true);
  const r = walk(ROZCESTNIK, 3);
  assert.deepEqual([r.nodes.length, r.edges.length, r.total, r.truncated], [1000, 999, 1361, true], 'Rozcestník at depth 3: 1,000 of 1,361');
  const deep = r.nodes.filter((n) => n.depth === 3);
  assert.equal(deep.length, 839, '839 `List`');
  const two = (n: number) => String(n).padStart(2, '0');
  const lists = Array.from({ length: 40 }, (_, i) => ['a', 'b'].flatMap((x) => Array.from({ length: 15 }, (_, m) => ({ m: m + 1, k: `Pages/Hub/List ${two(i + 1)}-${x}-${two(m + 1)}.md` })))).flat();
  const want = [...lists.filter((l) => l.m <= 2), ...lists.filter((l) => l.m > 2).slice(0, 679)].map((l) => l.k);
  assert.deepEqual(deep.map(keyOf).sort(), want.sort(), 'the 160 of degree 2, then 679 of the others by path');
  const cat = await load('../ui/src/i18n/catalog.ts', 'ui/src/i18n/catalog.ts');
  const co = await load('../ui/src/i18n/collate.ts', 'ui/src/i18n/collate.ts');
  const vs = await load('../ui/src/graph/viewState.ts', 'ui/src/graph/viewState.ts');
  const line = () => String(call('t(graph.capped)', () => cat.t('graph.capped', { shown: 1000, count: 1361 }, vs.fmt))).replace(/\s/g, ' ');
  co.setCollationLocale('en-US');
  const us = line();
  co.setCollationLocale('cs');
  const cs = line();
  co.setCollationLocale('en-US');
  assert.equal(us, 'Showing 1,000 of 1,361 · most connected first', 'the line (§22.3)');
  assert.equal(cs, 'Showing 1 000 of 1 361 · most connected first', 'the region\'s grouping in `cs`');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-89 (R263, §22.4)

const FULL: Size = { width: 900, height: 640 }, PANEL: Size = { width: 320, height: 700 }, PHONE: Size = { width: 412, height: 915 };
async function area() {
  const r = await load('../ui/src/graph/room.ts', 'ui/src/graph/room.ts');
  assert.equal(typeof r.drawingArea, 'function', 'room.ts exports drawingArea (§22.4)');
  return (n: number, s: Size): Size => call(`drawingArea(${n}, ${s.width}x${s.height})`, () => r.drawingArea(n, s));
}

test('fr_grp_01_ac89_large_graph_drawing_area', async () => {
  const r = await load('../ui/src/graph/room.ts', 'ui/src/graph/room.ts');
  assert.deepEqual([r.LARGE_FROM, r.AREA_PER_NODE], [150, 1500], 'LARGE_FROM 150, AREA_PER_NODE 1500');
  const a = await area();
  for (const s of [FULL, PANEL, PHONE]) for (const n of [1, 10, 21, 149, 150]) assert.deepEqual(a(n, s), s, `${n} nodes: the canvas's own size ${s.width} × ${s.height}`);
  // k ≤ 1: 161 nodes fit the full view and the phone as they are (1,500 · 161 = 241,500 px²).
  assert.deepEqual([a(161, FULL), a(161, PHONE)], [FULL, PHONE], '161 nodes: k ≤ 1, the canvas itself');
  // k = √(1,500 · n / (w · h)), both sides × k, whole pixels.
  assert.deepEqual(a(151, PANEL), { width: 322, height: 704 }, 'panel, 151: k = 1.00556');
  assert.deepEqual(a(161, PANEL), { width: 332, height: 727 }, 'panel, 161: k = 1.03833');
  assert.deepEqual(a(1000, PANEL), { width: 828, height: 1811 }, 'panel, 1,000: k = 2.58775');
  assert.deepEqual(a(1000, FULL), { width: 1452, height: 1033 }, 'full view, 1,000: k = 1.61374');
  assert.deepEqual(a(1000, PHONE), { width: 822, height: 1825 }, 'phone, 1,000: k = 1.99474');
});

test('fr_grp_01_ac89_large_graph_drawing_area_layout', async () => {
  const a = await area();
  const gm = await load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
  const lay = await load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts');
  const marks = await load('../ui/src/graph/marks.ts', 'ui/src/graph/marks.ts');
  const pm = await load('../ui/src/graph/panelModel.ts', 'ui/src/graph/panelModel.ts');
  const gc = await load('../ui/src/graph/GraphCanvas.tsx', 'ui/src/graph/GraphCanvas.tsx');
  const walk = await walker(true);
  const bad: string[] = [];
  for (const [depth, n] of [[2, 161], [3, 1000]] as const) {
    const res = walk(ROZCESTNIK, depth);
    for (const [what, size, view] of [['full view', FULL, 'full'], ['panel', PANEL, 'panel'], ['phone', PHONE, 'full']] as const) {
      const name = `${what}, Rozcestník d${depth}`;
      const vm = call('buildModel', () => gm.buildModel(res, { sizeByLinks: true, scale: view }));
      assert.equal(vm.nodes.length, n, `${name}: ${n} nodes`);
      const ar = a(n, size);
      const opts = view === 'panel' ? { distance: 72, charge: -150, scale: 'panel' } : {};
      const run = () => call(`layout ${name}`, () => lay.layout(vm, ar, undefined, { ...opts })) as Map<string, Pt>;
      const shift = (p: Pt): Pt => ({ x: p.x + (size.width - ar.width) / 2, y: p.y + (size.height - ar.height) / 2 });
      const pos = run(), again = run();
      const keys = vm.nodes.map((v: any) => v.key as string);
      if (keys.some((k: string) => !again.get(k) || again.get(k)!.x !== pos.get(k)!.x || again.get(k)!.y !== pos.get(k)!.y)) bad.push(`${name}: the same graph twice has other positions`);
      const c = shift(pos.get(vm.nodes.find((v: any) => v.centre).key)!);
      if (Math.abs(c.x - size.width / 2) > 2 || Math.abs(c.y - size.height / 2) > 2) bad.push(`${name}: the centre at (${c.x.toFixed(1)}, ${c.y.toFixed(1)})`);
      const bs = vm.nodes.map((v: any) => { const b = marks.markBox(v, view), p = shift(pos.get(v.key)!); return { k: v.key, x: p.x, y: p.y, w: b.w, h: b.h }; }) as { k: string; x: number; y: number; w: number; h: number }[];
      let hits = 0;
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (Math.abs(bs[i].x - bs[j].x) < (bs[i].w + bs[j].w) / 2 && Math.abs(bs[i].y - bs[j].y) < (bs[i].h + bs[j].h) / 2) hits++;
      if (hits) bad.push(`${name}: ${hits} pairs of marks overlap`);
      if (view === 'panel') {
        // The first camera shows the whole drawing: every mark inside the canvas at panelFit's scale about its centre.
        const boxes = new Map(vm.nodes.map((v: any) => [v.key, gc.nodeBox(v, view)]));
        const s = call('panelFit', () => pm.panelFit(new Map(keys.map((k: string) => [k, shift(pos.get(k)!)])), boxes, size)) as number;
        const out = bs.filter((b) => Math.abs(b.x - size.width / 2) * s + (b.w / 2) * s > size.width / 2 + 0.5 || Math.abs(b.y - size.height / 2) * s + (b.h / 2) * s > size.height / 2 + 0.5);
        if (out.length) bad.push(`${name}: ${out.length} marks outside the canvas at the fit ${s}`);
      }
    }
  }
  assert.deepEqual(bad, [], 'R263: no overlap, the centre at the canvas\'s centre, deterministic, all inside at the fit');
}, 240_000);
