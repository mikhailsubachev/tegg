// Slice GT, L1 / L2: the graph goes through tags and draws every object up to 1,000 (docs/acceptance/graph.md part
// seven, R261…R263; docs/contracts/v1-graph.md §22): the fake core's walk (§22.6) for FR-GRP-01 AC-86 and FR-GRP-02
// AC-49, the constant and the line of AC-87 and AC-88, and AC-89 on slice GC's layout (§27, `graph/clusters.ts`). Counts are graph.md's; the hub's 1,000 kept objects are written out from D-978's rule. Written from the ACs and the contract only (D-61); modules load
// inside the tests and a thrown error is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, PLAN, graphFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import { closePairs, drawnMarks, inputOf, lay } from './graph-clusters-run';

type Mod = Record<string, any>;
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

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-89

// Slice GC (D-3423, D-3426, D-3432): R263's drawing area and the centre at the canvas's centre are gone; no overlap, every
// mark inside the canvas at the first camera, and the same graph twice in the same places stay.
const FULL: Size = { width: 900, height: 640 }, PANEL: Size = { width: 320, height: 700 }, PHONE: Size = { width: 412, height: 915 };

test('fr_grp_01_ac89_large_graph_drawing_area_layout', async () => {
  const walk = await walker(true);
  const bad: string[] = [];
  for (const [depth, n] of [[2, 161], [3, 1000]] as const) {
    const res = walk(ROZCESTNIK, depth);
    for (const [what, size, view] of [['full view', FULL, 'full'], ['panel', PANEL, 'panel'], ['phone', PHONE, 'full']] as const) {
      const name = `${what}, Rozcestník d${depth}`;
      const input = await inputOf(res, size, view);
      assert.equal(input.nodes.length, n, `${name}: ${n} nodes`);
      const one = await lay(name, input), two = await lay(`${name} again`, await inputOf(res, size, view));
      for (const step of ['quick', 'final'] as const) {
        const pos = one[step];
        if ([...pos].some(([k, p]) => two[step].get(k)!.x !== p.x || two[step].get(k)!.y !== p.y)) bad.push(`${name}, ${step}: the same graph twice has other positions`);
        const hits = closePairs(pos, one.sizes, 0);
        if (hits.length) bad.push(`${name}, ${step}: ${hits.length} pairs of marks overlap (${hits[0]})`);
        const { camera, marks } = await drawnMarks(pos, one.sizes, size);
        if (!(camera.zoom > 0 && camera.zoom <= 1)) bad.push(`${name}, ${step}: the first zoom at most 100 % (${camera.zoom})`);
        const out = [...marks].filter(([, m]) => m.l < -0.5 || m.t < -0.5 || m.r > size.width + 0.5 || m.b > size.height + 0.5);
        if (out.length) bad.push(`${name}, ${step}: ${out.length} marks outside the canvas at the first camera (${camera.zoom})`);
      }
    }
  }
  assert.deepEqual(bad, [], 'AC-89: no overlap, deterministic, all inside at the first camera');
}, 600_000);
