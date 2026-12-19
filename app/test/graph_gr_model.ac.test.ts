// Slice GR-1, L1 / L2: the pure models of the graph redesign (docs/acceptance/graph.md part four, R242…R246;
// docs/contracts/v1-graph.md §19.4…§19.6): `graph/marks.ts` (mark modes, shapes and sizes, edge tiers, highlight sets),
// `graph/labels.ts` (the cut, the ranks, the label plan; L2 fast-check invariants), `graph/layout.ts` with the real
// d3-force (the ring up to 14 drawn nodes, no two marks closer than 2 px, determinism), `graph/presets.ts` (types only),
// `graph/viewState.ts` (`nextGraphState`) and the fake core's preset patcher twin (`app/ui/test/fake-presets.ts`, every
// `hidden-kinds` line kept; FR-FMT-07 AC-43's TS twin). Inputs: the golden results of
// tests/fixtures/vaults/graph-golden/expected.json, synthetic hub-shaped results, tests/fixtures/graph-presets/.
// Written from the ACs and the contract only (D-61). Modules load inside the tests and a thrown error is an assertion
// failure (TS-I1).
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphResultDto } from '../ui/src/graph/types';
import { PLAN, golden, hubLike, node, scenario } from './graph-data';
import { CENTRE_DOT, wantedDot } from './graph-clusters-data';
import { drawnOrder, orderProblems } from './graph-ring-order';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §19.4)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.ok(m[n] !== undefined, `${what} exports ${n} (v1-graph §19.4)`);
  return m;
}
/** Runs `f`; a thrown error is an assertion failure naming the call (TS-I1). */
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
/** fast-check's own error wraps the first failure; rethrown as an AssertionError so the report names it. */
function holds(seed: number, run: () => void) {
  try { run(); } catch (e) { assert.fail(`seed = ${seed}: ${(e as Error).message}`); }
}
const marks = async (n: string[] = []) => has(await load('../ui/src/graph/marks.ts', 'ui/src/graph/marks.ts'), n, 'graph/marks.ts');
const labels = async (n: string[] = []) => has(await load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts'), n, 'graph/labels.ts');
const gmodel = async () => load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
const glayout = async () => load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts');

const FIXED_SEED = 20261209;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 60;
console.log(`graph GR property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

const SIZE = { width: 820, height: 640 };
const P = {
  plan: PLAN, rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', shrnuti: 'Pages/Shrnutí.md', graf: 'Images/Graf výdajů.md',
  ukol: 'Tasks/Zaplatit fakturu.md', den: 'Daily/2026-10-07.md', recept: 'Pages/Recept na koláč.md', jana: 'Osoby/Jana Nováková.md',
  vydaje: 'Pages/Výdaje 2026.md', petr: 'Osoby/Petr Dvořák.md', smlouva: 'PDFs/Smlouva.md', bez: 'Pages/Bez hlavičky.md', chybna: 'Pages/Chybná hlavička.md',
  nakup: 'Pages/Nákupní seznam.md',
};
const nodeIdKey = (id: { path: string } | { tag: string }) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);
/** The golden file's edges of a scenario, by E-id. */
function edgeById(id: string): GraphEdgeDto {
  const e = golden().edges[id];
  assert.ok(e, `setup: golden edge ${id}`);
  return e;
}
const withSize = async (r: GraphResultDto, sizeByLinks: boolean, sc: 'full' | 'panel' = 'full') => {
  const m = await gmodel();
  return call('buildModel', () => m.buildModel(r, { sizeByLinks, scale: sc }));
};
const mkey = async (r: GraphResultDto, k: string) => {
  const m = await gmodel();
  const n = node(r, k);
  assert.ok(n, `setup: ${k} in the result`);
  return m.nodeKey(n) as string;
};

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-7 (L1)

test('fr_grp_05_ac7_tiles_up_to_fourteen_nodes', async () => {
  // Slice GL, tags as nodes (R260; D-2981, D-2982; AC-Test-Change approved by the owner): a tag node is a tile or a dot
  // like any node; `PILL_HEIGHT` goes (v1-graph §21.12.2).
  const mk = await marks(['markMode', 'shapeOf', 'markSize', 'MARK_MODE_LIMIT', 'TILE', 'DOT']);
  assert.equal(mk.MARK_MODE_LIMIT, 14, 'MARK_MODE_LIMIT is 14 drawn nodes (D-2832)');
  assert.deepEqual([1, 10, 14, 15, 19, 150].map((n) => call(`markMode(${n})`, () => mk.markMode(n))), ['tile', 'tile', 'tile', 'dot', 'dot', 'dot'], 'tiles up to 14 drawn nodes, dots above');
  const plan = node(scenario('plan-d1'), PLAN)!;
  const ucty = node(scenario('plan-d1'), 'tag:účty')!;
  assert.deepEqual([call('shapeOf', () => mk.shapeOf(plan, 'tile')), call('shapeOf', () => mk.shapeOf(plan, 'dot'))], ['tile', 'dot'], 'an object node is a tile or a dot');
  assert.deepEqual([call('shapeOf', () => mk.shapeOf(ucty, 'tile')), call('shapeOf', () => mk.shapeOf(ucty, 'dot'))], ['tile', 'dot'], 'a tag node is a tile or a dot like any node (R260, D-2982)');
  const steps = ['centre', 'small', 'medium', 'large', 'default'];
  assert.deepEqual(steps.map((s) => call('markSize', () => mk.markSize(s, 'tile'))), [38, 28, 32, 36, 28], 'R242 tile sizes');
  assert.deepEqual(steps.map((s) => call('markSize', () => mk.markSize(s, 'dot'))), [16, 10, 14, 18, 10], 'R242 dot sizes');

  // buildModel: Plán at depth 1 (10 drawn), sizes by links on (the default, D-2832).
  const d1 = scenario('plan-d1');
  const m1 = await withSize(d1, true);
  const size = (m: any, k: string) => m.nodes.find((n: any) => nodeIdKey(n.node.id) === k.normalize('NFC'));
  for (const n of m1.nodes) {
    assert.equal(n.mode, 'tile', `${nodeIdKey(n.node.id)}: mode tile at 10 drawn`);
    assert.equal(n.shape, 'tile', `${nodeIdKey(n.node.id)}: shape (tag nodes included, R260)`);
  }
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, P.recept].map((k) => [size(m1, k)?.step, size(m1, k)?.size]),
    [['centre', 38], ['medium', 32], ['medium', 32], ['small', 28], ['small', 28], ['small', 28], ['small', 28], ['small', 28]], 'Plán d1: 38 / 32 / 28 (FR-GRP-05 AC-7 (2))');
  // Depth 2 with Tags hidden: 14 drawn, every object node a tile.
  const b = await withSize(scenario('plan-b-tags-type-off-d2'), true);
  assert.equal(b.nodes.length, 14, 'scenario b: 14 nodes');
  assert.ok(b.nodes.every((n: any) => n.shape === 'tile'), `scenario b: every node a tile (${b.nodes.map((n: any) => n.shape).join(',')})`);
  // Depth 2 with every type: 21 drawn (16 objects, 5 tags): dots, tag dots included (R260).
  const d2 = scenario('plan-d2');
  const m2 = await withSize(d2, true);
  assert.equal(m2.nodes.filter((n: any) => n.node.typeKey === 'tag' && n.shape === 'dot').length, 5, 'plan d2: 5 tag dots');
  assert.ok(m2.nodes.every((n: any) => n.shape === 'dot' && n.mode === 'dot'), 'plan d2: every node a dot');
  // Slice GC (R279, D-3434): dots grow with the vault-wide degree, the centre 16 px.
  for (const k of [P.plan, P.rozpocet, P.zapis, P.jana, P.shrnuti]) {
    const n = size(m2, k), want = k === P.plan ? CENTRE_DOT : wantedDot(n?.node.degree);
    assert.ok(n && Math.abs(n.size - want) <= 1e-6, `plan d2: ${k} a ${want.toFixed(3)} px dot for ${n?.node.degree} links (got ${n?.size})`);
  }
  // Size nodes by links off: default 28 / 10, the centre 38 / 16.
  const off1 = await withSize(d1, false);
  const off2 = await withSize(d2, false);
  assert.deepEqual([P.plan, P.rozpocet, P.shrnuti].map((k) => size(off1, k)?.size), [38, 28, 28], 'off, d1: 38 / 28');
  assert.deepEqual([P.plan, P.rozpocet, P.jana].map((k) => size(off2, k)?.size), [16, 10, 10], 'off, d2: 16 / 10');
  // The panel draws the same sizes (D-2851): no panel scale.
  const p1 = await withSize(d1, true, 'panel');
  assert.deepEqual([P.plan, P.rozpocet, P.shrnuti].map((k) => size(p1, k)?.size), [38, 32, 28], 'panel d1: the same 38 / 32 / 28 (AP-2264)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-9 (L1)

test('fr_grp_05_ac9_label_text_style_and_halo', async () => {
  const lb = await labels(['cutTitle', 'LABEL', 'LABEL_CUT']);
  assert.deepEqual(lb.LABEL, { font: 11.5, weightNear: 500, weightFar: 400, halo: 3.5, gap: 4 }, 'R243 style constants');
  assert.deepEqual(lb.LABEL_CUT, { near: 22, far: 18 }, 'R243 cut lengths');
  const cut = (t: string, d: number) => call(`cutTitle(${JSON.stringify(t)}, ${d})`, () => lb.cutTitle(t, d) as string);
  assert.equal(cut('Dvě otázky před rozhodnutím o rozpočtu', 1), 'Dvě otázky před rozho…', 'depth 1: 21 characters and …');
  assert.equal(cut('Dvě otázky před rozhodnutím o rozpočtu', 0), 'Dvě otázky před rozho…', 'depth 0 cuts as depth 1 (AP-2262)');
  assert.equal(cut('Krátké eseje o učení a paměti', 2), 'Krátké eseje o uč…', 'depth 2: 17 characters and …');
  assert.equal(cut('Krátké eseje o učení a paměti', 3), 'Krátké eseje o uč…', 'depth 3 as depth 2');
  const t22 = 'Příliš žluťoučký kůň ú'; // 22 characters
  const t23 = `${t22}p`;
  const t18 = 'Žluťoučký kůň úpěl'; // 18 characters
  assert.equal([...t22].length, 22, 'setup: 22');
  assert.equal([...t18].length, 18, 'setup: 18');
  assert.equal(cut(t22, 1), t22, 'exactly 22 at depth 1: not cut');
  assert.equal(cut(t23, 1), `${t22.slice(0, 21)}…`, '23 at depth 1: cut to 22');
  assert.equal(cut(t18, 2), t18, 'exactly 18 at depth 2: not cut');
  assert.equal(cut(`${t18}x`, 2), `${t18.slice(0, 17)}…`, '19 at depth 2: cut to 18');
  // NFD input gives the NFC label; a character is a grapheme cluster (AP-2262).
  assert.equal(cut('Dvě otázky před rozhodnutím o rozpočtu'.normalize('NFD'), 1), 'Dvě otázky před rozho…', 'NFD title: the same NFC label');
  assert.equal(cut(t22.normalize('NFD'), 1), t22, 'NFD title of 22 characters: not cut (é counts once)');
  const flag = '🇨🇿';
  const fam = '👩‍👩‍👧';
  const g = `${flag}${fam}${'a'.repeat(20)}`; // 22 grapheme clusters
  assert.equal(cut(g, 1), g, '22 grapheme clusters (flags, ZWJ sequences) are not cut');
  assert.equal(cut(`${g}b`, 1), `${flag}${fam}${'a'.repeat(19)}…`, '23 clusters: the first 21 and …');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-10 (L1, L2)

/** R243's tie order: vault-wide degree descending, then depth ascending, then the sort key (§1.6). */
async function tieOrder() {
  const m = await gmodel();
  return (a: any, b: any) => b.node.degree - a.node.degree || a.node.depth - b.node.depth || (m.sortKey(a.node.id) < m.sortKey(b.node.id) ? -1 : m.sortKey(a.node.id) > m.sortKey(b.node.id) ? 1 : 0);
}
/** R243's ranks computed by the test from the result (FR-GRP-05 AC-10 (4)). */
async function expectedRanks(vm: any, centre: string, selected: string | null, hovered: string | null): Promise<Map<string, number>> {
  const order = await tieOrder();
  // Slice GL (R260, D-2984; AC-Test-Change approved by the owner): tag nodes carry labels and ranks like any node.
  const objs = vm.nodes;
  const near = (k: string | null) => {
    if (!k) return new Set<string>();
    const out = new Set<string>();
    for (const e of vm.edges as GraphEdgeDto[]) {
      const a = vm.nodes.find((n: any) => nodeIdKey(n.node.id) === nodeIdKey(e.a)), b = vm.nodes.find((n: any) => nodeIdKey(n.node.id) === nodeIdKey(e.b));
      if (a?.key === k && b) out.add(b.key);
      if (b?.key === k && a) out.add(a.key);
    }
    return out;
  };
  const ranks = new Map<string, number>();
  const take = (list: any[]) => { for (const n of [...list].sort(order)) if (!ranks.has(n.key)) ranks.set(n.key, ranks.size + 1); };
  take(objs.filter((n: any) => n.key === centre));
  if (selected) { take(objs.filter((n: any) => n.key === selected)); take(objs.filter((n: any) => near(selected).has(n.key))); }
  if (hovered) { take(objs.filter((n: any) => n.key === hovered)); take(objs.filter((n: any) => near(hovered).has(n.key))); }
  take(objs.filter((n: any) => n.node.depth === 1));
  take(objs);
  return ranks;
}

test('fr_grp_05_ac10_labels_by_priority_never_overlap', async () => {
  const lb = await labels(['labelRanks', 'labelPlan']);
  const order = await tieOrder();
  const d2 = scenario('plan-d2');
  const vm = await withSize(d2, true);
  const k = async (p: string) => mkey(d2, p);
  const ranks = (selected: string | null, hovered: string | null) =>
    call('labelRanks', () => lb.labelRanks({ model: vm, centre: vm.centre, selected, hovered, order }) as Map<string, number>);
  const none = ranks(null, null);
  assert.equal(none.get(await k(PLAN)), 1, 'the centre has rank 1');
  assert.equal(none.size, 21, 'every node has a rank, tag nodes included (R260, D-2984)');
  assert.deepEqual([...none.entries()].sort((a, b) => a[1] - b[1]), [...(await expectedRanks(vm, await k(PLAN), null, null)).entries()].sort((a, b) => a[1] - b[1]), 'R243 ranks without a selection');
  const sel = ranks(await k(P.rozpocet), null);
  assert.deepEqual([P.rozpocet, P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map((p) => sel.get(vm.nodes.find((n: any) => nodeIdKey(n.node.id) === p)?.key)), [2, 3, 4, 5, 6, 7],
    'selecting Rozpočet: Rozpočet 2, Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7 (FR-GRP-05 AC-10 (6), D-2885; R260, D-2984)');
  assert.deepEqual([...sel.entries()].sort((a, b) => a[1] - b[1]), [...(await expectedRanks(vm, await k(PLAN), await k(P.rozpocet), null)).entries()].sort((a, b) => a[1] - b[1]), 'R243 ranks with Rozpočet selected');
  const hov = ranks(await k(P.rozpocet), await k(P.petr));
  assert.deepEqual([...hov.entries()].sort((a, b) => a[1] - b[1]), [...(await expectedRanks(vm, await k(PLAN), await k(P.rozpocet), await k(P.petr))).entries()].sort((a, b) => a[1] - b[1]),
    'R243 ranks with Rozpočet selected and Petr hovered (selected before hovered)');
  const d1 = scenario('plan-d1');
  const vm1 = await withSize(d1, true);
  const sel1 = call('labelRanks', () => lb.labelRanks({ model: vm1, centre: vm1.centre, selected: vm1.nodes.find((n: any) => nodeIdKey(n.node.id) === P.rozpocet).key, hovered: null, order }) as Map<string, number>);
  assert.deepEqual([P.rozpocet, P.zapis, 'tag:účty'].map((p) => sel1.get(vm1.nodes.find((n: any) => nodeIdKey(n.node.id) === p)?.key)), [2, 3, 4], 'depth 1: Rozpočet 2, Zápis 3, #účty 4');

  // labelPlan by hand: A rank 1; B overlaps A (hidden); C free (shown); D overlaps C (hidden); E (always) overlaps A.
  const box = (l: number, t: number, w = 40, h = 12) => ({ left: l, top: t, right: l + w, bottom: t + h });
  const items = [
    { key: 'A', rank: 1, box: box(0, 0) }, { key: 'B', rank: 2, box: box(20, 6) }, { key: 'C', rank: 3, box: box(100, 0) },
    { key: 'D', rank: 4, box: box(120, 4) }, { key: 'E', rank: 9, box: box(10, 2) }, { key: 'F', rank: 5, box: box(0, 40) },
  ];
  const shown = call('labelPlan', () => lb.labelPlan(items, ['A', 'E']) as Set<string>);
  assert.deepEqual([...shown].sort(), ['A', 'C', 'E', 'F'], 'labelPlan: by rank, never overlapping, the always-shown labels first');
  const noAlways = call('labelPlan', () => lb.labelPlan(items, []) as Set<string>);
  assert.deepEqual([...noAlways].sort(), ['A', 'C', 'F'], 'labelPlan without always-shown labels');

  // L2: invariants 1…3 for random boxes, titles and ranks.
  const boxArb = fc.record({ l: fc.integer({ min: 0, max: 300 }), t: fc.integer({ min: 0, max: 200 }), w: fc.integer({ min: 4, max: 140 }), h: fc.integer({ min: 4, max: 20 }) });
  const caseArb = fc.record({ boxes: fc.array(boxArb, { minLength: 1, maxLength: 40 }), alwaysN: fc.integer({ min: 0, max: 2 }), perm: fc.array(fc.nat(), { minLength: 40, maxLength: 40 }) });
  const hit = (a: any, b: any) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(caseArb, (c) => {
      // Ranks 1…n in a random order; sizes end on .5 so no two edges touch exactly.
      const n = c.boxes.length;
      const ranksOf = [...Array(n).keys()].sort((a, b) => c.perm[a] - c.perm[b] || a - b);
      const its = c.boxes.map((b, i) => ({ key: `n${i}`, rank: ranksOf.indexOf(i) + 1, box: { left: b.l, top: b.t, right: b.l + b.w + 0.5, bottom: b.t + b.h + 0.5 } }));
      const always = its.slice(0, Math.min(c.alwaysN, n)).map((x) => x.key);
      const plan = lb.labelPlan(its, always) as Set<string>;
      for (const a of always) if (!plan.has(a)) return false; // (1) the always-shown labels are shown
      const shownIts = its.filter((x) => plan.has(x.key));
      for (let i = 0; i < shownIts.length; i++) for (let j = i + 1; j < shownIts.length; j++) {
        if (always.includes(shownIts[i].key) && always.includes(shownIts[j].key)) continue;
        if (hit(shownIts[i].box, shownIts[j].box)) return false; // (2)
      }
      for (const x of its.filter((y) => !plan.has(y.key))) {
        if (!shownIts.some((s) => hit(s.box, x.box) && (s.rank < x.rank || always.includes(s.key)))) return false; // (3)
      }
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-51 (L1)

test('fr_grp_01_ac51_quiet_edges_in_two_tiers', async () => {
  const mk = await marks(['edgeTier', 'EDGE']);
  assert.deepEqual(mk.EDGE, { width: 1, spoke: 0.5, rest: 0.22, hlWidth: 1.4, hlOpacity: 0.85 }, 'R244 edge constants (D-2847)');
  const d2 = scenario('plan-d2');
  const depth = new Map(d2.nodes.map((n) => [nodeIdKey(n.id), n.depth]));
  const depthOf = (id: any) => depth.get(nodeIdKey(id)) ?? -1;
  const tiers: Record<string, string> = {};
  for (const id of ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12', 'E13', 'E14', 'E15', 'E16', 'E17', 'E18', 'E21', 'E22', 'E27']) {
    tiers[id] = call(`edgeTier(${id})`, () => mk.edgeTier(edgeById(id), depthOf));
  }
  const spokes = Object.keys(tiers).filter((id) => tiers[id] === 'spoke').sort();
  assert.deepEqual(spokes, ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9'], 'E1…E9 are spokes; the other 12 rest (E16, two depth-1 nodes, is rest: AP-2270)');
  assert.equal(Object.values(tiers).filter((t) => t === 'rest').length, 12, '12 rest edges');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-52 (L1, real d3-force)

async function place(r: GraphResultDto, sizeByLinks = true): Promise<{ pos: Map<string, Pt>; vm: any }> {
  const vm = await withSize(r, sizeByLinks);
  const lay = await glayout();
  const pos = call('layout', () => lay.layout(vm, SIZE) as Map<string, Pt>);
  return { pos, vm };
}
const deg = (rad: number) => (rad * 180) / Math.PI;
const angleDiff = (a: number, b: number) => { const d = ((a - b) % 360 + 540) % 360 - 180; return Math.abs(d); };

test('fr_grp_01_ac52_depth_one_on_a_ring_up_to_fourteen', async () => {
  const await_layout = await glayout();
  const ring = async (name: string, wantN: number) => {
    const r = scenario(name);
    const { pos, vm } = await place(r);
    const c = pos.get(vm.centre);
    assert.ok(c && Math.abs(c.x - 410) <= 0.5 && Math.abs(c.y - 320) <= 0.5, `${name}: the centre at the canvas centre (${JSON.stringify(c)})`);
    const ones = r.nodes.filter((n) => n.depth === 1); // R121: the result's order
    assert.equal(ones.length, wantN, `setup: ${name} has ${wantN} depth-1 nodes`);
    const gm = await gmodel();
    // Slice GC (D-3443, D-3444, FR-GRP-01 AC-104; AC-Test-Change approved by the owner): the order is read from the
    // positions; it is R121's, or one with fewer crossings where links cross in R121's.
    const order = drawnOrder(vm, pos);
    assert.deepEqual(orderProblems(name, vm, order, ones.map((n) => gm.nodeKey(n) as string)), [], `${name}: the order of the ring (D-3444)`);
    const pts = order.map((k) => ({ k: nodeIdKey(ones.find((n) => gm.nodeKey(n) === k)!.id), p: pos.get(k) as Pt }));
    // Slice GP (FR-GRP-01 AC-52 changed to AC-70's ellipse, R254; D-2912; AC-Test-Change approved by the owner): mark
    // centre k at (cx + rx·cos θk, cy + ry·sin θk), θk = −90° + k·360°/n, one rx and one ry (± 1 px).
    const th = pts.map((_, i) => ((-90 + (i * 360) / wantN) * Math.PI) / 180);
    const sc = th.reduce((a, t) => a + Math.cos(t) ** 2, 0), ss = th.reduce((a, t) => a + Math.sin(t) ** 2, 0);
    const rx = sc > 1e-9 ? pts.reduce((a, { p }, i) => a + (p.x - c!.x) * Math.cos(th[i]), 0) / sc : 0;
    const ry = ss > 1e-9 ? pts.reduce((a, { p }, i) => a + (p.y - c!.y) * Math.sin(th[i]), 0) / ss : 0;
    for (const [i, { k, p }] of pts.entries()) {
      const off = Math.hypot(p.x - (c!.x + rx * Math.cos(th[i])), p.y - (c!.y + ry * Math.sin(th[i])));
      assert.ok(off <= 1, `${name}: ${k} on the ellipse rx ${rx.toFixed(1)}, ry ${ry.toFixed(1)} at θ ${deg(th[i]).toFixed(1)}° (± 1 px; off by ${off.toFixed(2)})`);
    }
    // Slice GL (FR-GRP-01 AC-52 read with R257; D-2944, D-2959; AC-Test-Change approved by the owner): the ring's radii
    // are R257's (the fresh layout's `info.ring`), a circle of the natural radius where no cap binds; no longer rx > ry.
    const vmI = await withSize(r, true);
    const out = call('layoutWithInfo', () => (await_layout as any).layoutWithInfo(vmI, SIZE, undefined, {}));
    const ri = out?.info?.ring;
    assert.ok(ri, `${name}: info.ring is reported for a ring graph (v1-graph §21.4.1)`);
    if (wantN > 2) assert.ok(Math.abs(rx - ri.rx) <= 1 && Math.abs(ry - ri.ry) <= 1, `${name}: the fitted radii ${rx.toFixed(1)}, ${ry.toFixed(1)} are R257's ${ri.rx.toFixed(1)}, ${ri.ry.toFixed(1)} (± 1)`);
    if (ri.r <= ri.capX + 0.01 && ri.r <= ri.capY + 0.01) assert.ok(Math.abs(ri.rx - ri.r) <= 1 && Math.abs(ri.ry - ri.r) <= 1, `${name}: no cap binds, a circle rx = ry = r (${ri.rx}, ${ri.ry}, ${ri.r})`);
    const R = Math.max(rx, ry);
    void angleDiff;
    return { pos, r, R, rx, ry, c: c!, gm };
  };
  // (1) Plán at depth 1: 9 on the ring, Rozpočet at the top, then Zápis, Shrnutí, #účty, Den, #nápad, Graf, Recept, Úkol.
  const one = await ring('plan-d1', 9);
  assert.deepEqual(one.r.nodes.filter((n) => n.depth === 1).map((n) => nodeIdKey(n.id)),
    [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol], 'R121 order of the ring');
  // (2) Depth 2 with Tags hidden: 7 on the ring, the depth-2 nodes outside it.
  const b = await ring('plan-b-tags-type-off-d2', 7);
  for (const p of [P.jana, P.vydaje, P.petr, P.smlouva, P.bez, P.chybna]) {
    const n = node(b.r, p)!;
    const q = b.pos.get(b.gm.nodeKey(n)) as Pt;
    assert.ok(((q.x - b.c.x) / b.rx) ** 2 + ((q.y - b.c.y) / b.ry) ** 2 > 1, `scenario b: ${p} outside the ellipse (rx ${b.rx.toFixed(1)}, ry ${b.ry.toFixed(1)})`);
  }
  // (3) Den at depth 1: Plán and Nákup 180° apart.
  await ring('den-d1', 2);
  // (4) Above 14: no ring required; the centre pinned (checked by `place`).
  const d2 = scenario('plan-d2');
  const { pos: a2, vm: v2 } = await place(d2);
  const c2 = a2.get(v2.centre)!;
  assert.ok(Math.abs(c2.x - 410) <= 0.5 && Math.abs(c2.y - 320) <= 0.5, 'plan d2: the centre at the canvas centre');
  // (5) Two runs give the same positions.
  for (const name of ['plan-d1', 'plan-b-tags-type-off-d2', 'den-d1', 'plan-d2', 'plan-d3']) {
    const x = await place(scenario(name)), y = await place(scenario(name));
    for (const [k, p] of x.pos) {
      const q = y.pos.get(k);
      assert.ok(q && Math.abs(p.x - q.x) <= 0.01 && Math.abs(p.y - q.y) <= 0.01, `${name}: ${k} the same on a second run`);
    }
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-54 (L1, real d3-force)

/** Široký at depth 1: the centre (degree 160) and 160 Lists (degree 2), synthetic (fixture README's hub). */
function sirokyLike(): GraphResultDto {
  const mk = (title: string, depth: number, degree: number, n: number): GraphNodeDto => ({
    id: { path: `Pages/Hub/${title}.md` }, objectId: `01JBGR000000000000000H${String(n).padStart(4, '0')}`, path: `Pages/Hub/${title}.md`, title, typeKey: 'page', depth, degree, tagKey: null, color: null,
  });
  const c = mk('Široký rozcestník', 0, 160, 1362);
  const nodes = [c];
  const edges: GraphEdgeDto[] = [];
  let i = 0;
  for (let n = 1; n <= 40; n++) for (const x of ['a-01', 'a-02', 'b-01', 'b-02']) {
    const l = mk(`List ${String(n).padStart(2, '0')}-${x}`, 1, 2, 2000 + ++i);
    nodes.push(l);
    edges.push({ a: c.id, b: l.id, style: 'link', ways: [{ kind: 'link', from: c.id, key: null }] });
  }
  return { nodes, edges, total: 161, unfiltered: 161, hidden: 0, truncated: false, typeCounts: [['page', 161]] };
}
function rozcestnikD1(): GraphResultDto {
  const h = hubLike();
  const nodes = h.nodes.filter((n) => n.depth <= 1);
  const keep = new Set(nodes.map((n) => nodeIdKey(n.id)));
  return { ...h, nodes, edges: h.edges.filter((e) => keep.has(nodeIdKey(e.a)) && keep.has(nodeIdKey(e.b))), total: 41, unfiltered: 41, truncated: false };
}

test('fr_grp_01_ac54_no_two_marks_overlap', async () => {
  const mk = await marks(['markBox', 'MARK_GAP']);
  assert.equal(mk.MARK_GAP, 2, 'MARK_GAP is 2 px (D-2853)');
  const cases: [string, GraphResultDto][] = [
    ['Plán d1', scenario('plan-d1')], ['Plán d2', scenario('plan-d2')], ['Plán d3', scenario('plan-d3')], ['#účty d2', scenario('ucty-d2')],
    ['Rozcestník d1', rozcestnikD1()], ['Rozcestník d2', hubLike()], ['Široký d1', sirokyLike()],
  ];
  for (const sc of ['full', 'panel'] as const) for (const [name, r] of cases) {
    const vm = await withSize(r, true, sc);
    const lay = await glayout();
    const pos = call(`layout ${name}`, () => lay.layout(vm, SIZE) as Map<string, Pt>);
    const boxes = vm.nodes.map((n: any) => ({ k: n.key, p: pos.get(n.key) as Pt, b: call('markBox', () => mk.markBox(n, sc) as { w: number; h: number }) }));
    for (const x of boxes) {
      if (x.k === vm.centre || x.b.w === x.b.h) {
        const want = vm.nodes.find((n: any) => n.key === x.k).size;
        // Slice GL (R260, D-2982; AC-Test-Change approved by the owner): no pill exemption, a tag's box is its R242 size.
        assert.equal(x.b.w, want, `${name} (${sc}): ${x.k} box is its R242 size`);
      }
    }
    let worst = Infinity, pair = '';
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], c = boxes[j];
      const gap = Math.max(Math.abs(a.p.x - c.p.x) - (a.b.w + c.b.w) / 2, Math.abs(a.p.y - c.p.y) - (a.b.h + c.b.h) / 2);
      if (gap < worst) { worst = gap; pair = `${a.k} / ${c.k}`; }
    }
    assert.ok(worst >= 2 - 1e-6, `${name} (${sc}): every pair of marks at least 2 px apart (closest ${worst.toFixed(2)} px: ${pair})`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-10 (L1)

test('fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter', async () => {
  const mk = await marks(['highlightSets', 'DIM_OPACITY']);
  assert.equal(mk.DIM_OPACITY, 0.25, 'dimmed elements at opacity 0.25 (D-2847)');
  const gm = await gmodel();
  const d2 = scenario('plan-d2');
  const vm = await withSize(d2, true);
  const keyOf = (p: string) => vm.nodes.find((n: any) => nodeIdKey(n.node.id) === p.normalize('NFC'))?.key as string;
  const pairKey = (e: GraphEdgeDto) => [gm.sortKey(e.a), gm.sortKey(e.b)].sort().join('|');
  const norm = (s: Set<string>) => [...s].map((x) => x.split('|').sort().join('|')).sort();
  const hs = call('highlightSets(Rozpočet)', () => mk.highlightSets(keyOf(P.rozpocet), vm));
  assert.ok(hs, 'Rozpočet has a highlight');
  assert.deepEqual([...hs.nodes].sort(), [P.rozpocet, PLAN, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(keyOf).sort(),
    'Rozpočet, Plán, Jana, Výdaje, #účty, #finance and Zápis (FR-GRP-03 AC-10 (1))');
  assert.deepEqual(norm(hs.edges), ['E1', 'E10', 'E11', 'E12', 'E13', 'E16'].map((id) => pairKey(edgeById(id))).sort(), 'its 6 edges E1, E10…E13, E16');
  const jana = call('highlightSets(Jana)', () => mk.highlightSets(keyOf(P.jana), vm));
  assert.deepEqual([...jana.nodes].sort(), [P.jana, P.rozpocet, P.zapis].map(keyOf).sort(), 'Jana: Rozpočet and Zápis (FR-GRP-03 AC-10 (5))');
  assert.deepEqual(norm(jana.edges), ['E10', 'E14'].map((id) => pairKey(edgeById(id))).sort(), 'Jana: E10 and E14');
  assert.equal(call('highlightSets(null)', () => mk.highlightSets(null, vm)), null, 'no node: no highlight');
  const d1 = scenario('plan-d1');
  const vm1 = await withSize(d1, true);
  const k1 = (p: string) => vm1.nodes.find((n: any) => nodeIdKey(n.node.id) === p.normalize('NFC'))?.key as string;
  const p1 = call('highlightSets(Rozpočet, d1)', () => mk.highlightSets(k1(P.rozpocet), vm1));
  assert.deepEqual(norm(p1.edges), ['E1', 'E12', 'E16'].map((id) => pairKey(edgeById(id))).sort(), 'depth 1: E1, E12, E16 (FR-GRP-03 AC-10 (4))');
  assert.equal(vm1.nodes.length - p1.nodes.size, 6, 'depth 1: the other 6 nodes are dimmed');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-38 (L1)

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-33 (L1: nextGraphState)

test('fr_ux_08_ac33_next_graph_state_drops_view_and_kinds', async () => {
  const vs = await load('../ui/src/graph/viewState.ts', 'ui/src/graph/viewState.ts');
  assert.equal(typeof vs.nextGraphState, 'function', 'viewState.ts exports nextGraphState (§19.5)');
  const prev = { depth: 2, view: 'list', hiddenKinds: ['relation'], hiddenTypes: ['tag'], sizeByLinks: false, budoucí: 'klíč' };
  assert.deepEqual(call('nextGraphState', () => vs.nextGraphState(prev, { depth: 3 })), { depth: 3, hiddenTypes: ['tag'], sizeByLinks: false, budoucí: 'klíč' },
    'the next state drops view and hiddenKinds, keeps unknown keys, applies the patch (D-2855)');
  assert.deepEqual(call('nextGraphState(undefined)', () => vs.nextGraphState(undefined, { hiddenTypes: ['page'] })), { hiddenTypes: ['page'] }, 'no previous state');
  assert.equal(vs.KIND_KEYS, undefined, 'KIND_KEYS is removed (§19.4.5)');
  assert.equal(vs.kindsOf, undefined, 'kindsOf is removed (§19.4.5)');
});

// ------------------------------------------------------------------------------------------------ FR-FMT-07 AC-43 (L2 twin)

const ORDER = ['page', 'task', 'quick-note', 'daily-note', 'cesta', 'osoba', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'];
const NAMES = ['Bez štítků', 'Lidé a schůzky', 'Účty', 'Žádné úkoly', 'Čtení', 'Ďábelské plány', 'Řeky'];
const KIND_VALUES = ['link', 'relation', 'embed', 'tag', 'backlink', 'Odkaz'];
type GenItem = { name: string; nfd: boolean; types: string[]; typesBlock: boolean; kinds: string[] | null; kindsBlock: boolean; kindsComment: boolean; extra: boolean };
const itemArb: fc.Arbitrary<GenItem> = fc.record({
  name: fc.constantFrom(...NAMES), nfd: fc.boolean(), types: fc.subarray(ORDER.slice(0, 6), { maxLength: 4 }), typesBlock: fc.boolean(),
  kinds: fc.option(fc.subarray(KIND_VALUES, { maxLength: 4 }), { nil: null }), kindsBlock: fc.boolean(), kindsComment: fc.boolean(), extra: fc.boolean(),
});
const fileArb = fc.record({ items: fc.uniqueArray(itemArb, { minLength: 1, maxLength: 5, selector: (i) => i.name }), crlf: fc.boolean(), tail: fc.boolean() });
const opArb = fc.record({ kind: fc.integer({ min: 0, max: 3 }), at: fc.nat(), types: fc.subarray(ORDER.slice(0, 6), { maxLength: 3 }) });
/** The item's lines; returns the text lines and, per item, the index range of its `hidden-kinds` block. */
function render(f: { items: GenItem[]; crlf: boolean; tail: boolean }): { text: string; kinds: (string[] | null)[] } {
  const out = ['# Tegg graph filter presets (FR-GRP-02, D-906, D-907). Edit them in the graph\'s Preset menu.', 'version: 1', 'presets:'];
  const kinds: (string[] | null)[] = [];
  for (const it of f.items) {
    out.push(`  - name: ${it.nfd ? it.name.normalize('NFD') : it.name}`);
    if (it.typesBlock && it.types.length) { out.push('    hidden-types:'); for (const t of it.types) out.push(`      - ${t}`); } else out.push(`    hidden-types: [${it.types.join(', ')}]`);
    if (it.kinds) {
      const k: string[] = [];
      if (it.kindsBlock && it.kinds.length) { k.push(`    hidden-kinds:${it.kindsComment ? '   # druhy' : ''}`); for (const x of it.kinds) k.push(`      - ${x}`); } else k.push(`    hidden-kinds: [${it.kinds.join(', ')}]${it.kindsComment ? '   # bez vložení' : ''}`);
      out.push(...k);
      kinds.push(k);
    } else kinds.push(null);
    if (it.extra) out.push('    barva: modrá');
  }
  if (f.tail) out.push('# konec');
  const nl = f.crlf ? '\r\n' : '\n';
  return { text: out.join(nl) + nl, kinds };
}

