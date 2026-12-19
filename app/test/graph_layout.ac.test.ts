// Slice G1, L1: the layout (app/ui/src/graph/layout.ts with the real d3-force up to 14 drawn nodes, since slice GC
// app/ui/src/graph/clusters.ts above; docs/contracts/v1-graph.md §4, §27; ADR 0004, D-913): FR-GRP-01 AC-19 (seeded, the centre pinned at the canvas centre, at rest, the same positions on every run),
// AC-20 (with `previous`, surviving nodes keep their positions and a new node starts next to its kept neighbour; slice
// GR-1: above 14 nodes, the ring up to 14),
// AC-13 (a renamed node keeps its place: keys are objectIds), and NFR-PERF-11 AC-2 (the layout time alone for a
// 150-node result, reported). Inputs are golden results (tests/fixtures/vaults/graph-golden). Written from the ACs and
// the contract only (D-61). Modules load inside the tests (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { GraphResultDto } from '../ui/src/graph/types';
import { PLAN, hubLike, node, scenario } from './graph-data';
import { dist } from './graph-clusters-data';
import { call, closePairs, inputOf, lay as clusterLay, load as loadGc, positionsOf, samePositions } from './graph-clusters-run';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
async function load(path: string): Promise<Mod | null> {
  try {
    return (await import(/* @vite-ignore */ path)) as Mod;
  } catch {
    return null;
  }
}
async function mods() {
  const model = await load('../ui/src/graph/graphModel.ts');
  const lay = await load('../ui/src/graph/layout.ts');
  assert.ok(model && lay, 'graphModel.ts and layout.ts load');
  return { model: model!, lay: lay! };
}
const SIZE = { width: 820, height: 640 };
const keyOf = (m: Mod, r: GraphResultDto, k: string) => {
  const n = node(r, k);
  if (!n) throw new Error(`setup: ${k}`);
  return m.nodeKey(n) as string;
};
async function place(r: GraphResultDto, previous?: Map<string, Pt>): Promise<{ pos: Map<string, Pt>; model: Mod }> {
  const { model, lay } = await mods();
  const vm = model.buildModel(r, { sizeByLinks: false });
  return { pos: lay.layout(vm, SIZE, previous) as Map<string, Pt>, model };
}
const close = (a: Pt | undefined, b: Pt | undefined, tol: number) => !!a && !!b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

test('fr_grp_01_ac19_seeded_layout_centre_pinned_at_rest_positions', async () => {
  // Up to 14 drawn nodes (Plán at depth 1): the centre at the canvas's centre.
  const r = scenario('plan-d1');
  const { pos: a, model } = await place(r);
  const { pos: b } = await place(scenario('plan-d1'));
  assert.equal(a.size, 10, 'a position for every node');
  const c = a.get(keyOf(model, r, PLAN));
  assert.ok(close(c, { x: 410, y: 320 }, 0.5), `the centre at the canvas centre (410, 320): ${JSON.stringify(c)}`);
  for (const [k, p] of a) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${k}: a finite position`);
    assert.ok(close(p, b.get(k), 0.01), `${k}: the same position on a second run (${JSON.stringify(p)} / ${JSON.stringify(b.get(k))})`);
  }
  const pts = [...a.values()];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) > 1, 'no two nodes at the same place');
  }
  const { pos: again } = await place(r, a);
  for (const [k, p] of a) assert.ok(close(p, again.get(k), 0.01), `${k}: at rest (laid out again from its own positions, nothing moves)`);

  // Slice GC (D-3425, D-3432): above 14 (Plán at depth 2) the shared layout's final picture. The centre is pinned at the
  // drawing's origin; on the canvas the whole drawing is centred, not the centre note (FR-GRP-01 AC-98).
  const input = await inputOf(scenario('plan-d2'), SIZE, 'full', false);
  const one = await clusterLay('Plán d2', input), two = await clusterLay('Plán d2 again', await inputOf(scenario('plan-d2'), SIZE, 'full', false));
  assert.equal(one.final.size, 21, 'a position for every node (depth 2)');
  for (const [what, pos, other] of [['quick', one.quick, two.quick], ['final', one.final, two.final]] as const) {
    assert.ok(close(pos.get(input.centre!), { x: 0, y: 0 }, 0.5), `${what}: the centre at the drawing's origin: ${JSON.stringify(pos.get(input.centre!))}`);
    for (const [k, p] of pos) assert.ok(close(p, other.get(k), 0.01), `${what}: ${k}: the same position on a second run (${JSON.stringify(p)} / ${JSON.stringify(other.get(k))})`);
    const at = [...pos.values()];
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(dist(at[i], at[j]) > 1, `${what}: no two nodes at the same place`);
  }
  const c27 = await loadGc('clusters', ['placeNew']);
  samePositions('at rest (placed again from its own final positions, nothing moves)', call('placeNew', () => c27.placeNew(input, one.final)), one.final);
});

test('fr_grp_01_ac20_live_updates_within_two_seconds_layout_keeps_positions', async () => {
  // Slice GR-1 (graph.md part four, AP-2265 = D-2852): up to 14 drawn nodes a new depth-1 node joins the ring, which
  // re-spaces (the others move); above 14 the kept nodes keep their positions and the new one starts by its neighbour.
  const osamela = { id: { path: 'Pages/Osamělá.md' }, objectId: '01JBGR0000000000000000R018', path: 'Pages/Osamělá.md', title: 'Osamělá', typeKey: 'page', depth: 1, degree: 1, tagKey: null, color: null };
  const grow = (r: GraphResultDto): GraphResultDto => ({
    ...r, nodes: [...r.nodes, osamela], total: r.total + 1, unfiltered: r.unfiltered + 1,
    edges: [...r.edges, { a: osamela.id, b: r.nodes[0].id, style: 'link', ways: [{ kind: 'link', from: osamela.id, key: null }] }],
  });
  const d1 = scenario('plan-d1');
  const { pos: before, model } = await place(d1);
  assert.equal(before.size, 10, 'positions for depth 1');
  const plan = d1.nodes[0];
  const { pos: after } = await place(grow(d1), before);
  const c = after.get(model.nodeKey(plan))!;
  const ring = d1.nodes.filter((n) => n.depth === 1).map((n) => model.nodeKey(n) as string);
  // Slice GL (FR-GRP-01 AC-20 changed with its criterion, R257 Live updates; D-2958, D-2959; AC-Test-Change approved by
  // the owner): the ring of 10 re-spaces on the radii, order and slots a fresh layout of the new result gives (± 1 px),
  // Osamělá in its ring slot; the centre stays.
  const { model: m2, lay } = await mods();
  assert.equal(typeof lay.layoutWithInfo, 'function', 'layout.ts exports layoutWithInfo (v1-graph §21.4.1)');
  const fresh = (() => { try { return lay.layoutWithInfo(m2.buildModel(grow(d1), { sizeByLinks: false }), SIZE, undefined, {}); } catch (e) { assert.fail(`layoutWithInfo threw ${(e as Error).message}`); } })();
  const fr = fresh.info?.ring;
  assert.ok(fr, 'the fresh layout reports info.ring for the ring of 10');
  assert.ok(fr.slots.includes(model.nodeKey(osamela)), 'Osamělá has a ring slot');
  assert.ok(close(c, { x: SIZE.width / 2, y: SIZE.height / 2 }, 0.5), `the centre stays at the canvas's centre (${JSON.stringify(c)})`);
  for (const k of [...ring, model.nodeKey(osamela) as string]) assert.ok(close(after.get(k), fresh.positions.get(k), 1), `${k} on the ring of 10 at a fresh layout's place (± 1 px): ${JSON.stringify(after.get(k))} vs ${JSON.stringify(fresh.positions.get(k))}`);
  // Slice GC (D-3423, §27.6): above 14 the new node is placed on the final picture by `placeNew`.
  const d2 = scenario('plan-d2');
  const c27 = await loadGc('clusters', ['placeNew', 'LINK_MAX']);
  const { final: before2 } = await clusterLay('Plán d2', await inputOf(d2, SIZE, 'full', false));
  assert.equal(before2.size, 21, 'positions for depth 2 (above 14)');
  const grown = await inputOf(grow(d2), SIZE, 'full', false);
  const after2 = call('placeNew', () => c27.placeNew(grown, before2) as Map<string, Pt>);
  positionsOf('placeNew', grown, after2);
  for (const [k, p] of before2) assert.ok(close(p, after2.get(k), 0.5), `${k} keeps its position (± 0.5 px) above 14 nodes`);
  const o = after2.get(model.nodeKey(osamela)), c2 = after2.get(model.nodeKey(plan));
  // GR-1 build point BP-3 (the new node settles by its neighbour within 1.5 link distances; 210 px with the old 140 px
  // link): the link length is now at most LINK_MAX on average (D-3435).
  const near = 1.5 * c27.LINK_MAX;
  assert.ok(near <= 210, `setup: 1.5 × LINK_MAX is no looser than the old 210 px (${near})`);
  assert.ok(o && c2 && dist(o, c2) <= near, `Osamělá settles within ${near} px of Plán: ${JSON.stringify(o)} / ${JSON.stringify(c2)}`);
  assert.deepEqual(closePairs(after2, new Map(grown.nodes.map((n) => [n.key, n.size])), 2), [], 'no two marks closer than 2 px after the update');
});

test('fr_grp_01_ac13_route_and_labels_follow_renames_layout_keeps_the_place', async () => {
  const r = scenario('plan-d2');
  const { pos: before, model } = await place(r);
  const renamed: GraphResultDto = {
    ...r,
    nodes: r.nodes.map((n) => ('path' in n.id && n.id.path === 'Pages/Shrnutí.md' ? { ...n, id: { path: 'Pages/Souhrn.md' }, path: 'Pages/Souhrn.md', title: 'Souhrn' } : n)),
    edges: r.edges.map((e) => {
      const f = (id: any) => ('path' in id && id.path === 'Pages/Shrnutí.md' ? { path: 'Pages/Souhrn.md' } : id);
      return { ...e, a: f(e.a), b: f(e.b), ways: e.ways.map((w) => ({ ...w, from: f(w.from) })) };
    }),
  };
  const { pos: after } = await place(renamed, before);
  const k = '01JBGR0000000000000000R007';
  assert.equal(keyOf(model, renamed, 'Pages/Souhrn.md'), k, 'the renamed node keeps its key (objectId)');
  assert.ok(close(before.get(k), after.get(k), 0.5), `Shrnutí → Souhrn keeps its position: ${JSON.stringify(before.get(k))} / ${JSON.stringify(after.get(k))}`);
});

test('nfr_perf_11_ac2_query_and_layout_reported', async () => {
  // Slice GC (D-3425): the quick part and the final pass of the shared layout, reported apart.
  const input = await inputOf(hubLike(), SIZE, 'full', false);
  const c27 = await loadGc('clusters', ['quickLayout', 'finalLayout']);
  const quick: number[] = [], pass: number[] = [];
  let size = 0;
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const q = call('quickLayout', () => c27.quickLayout(input) as Map<string, Pt>);
    const t1 = performance.now();
    size = call('finalLayout', () => c27.finalLayout(input, q) as Map<string, Pt>).size;
    quick.push(t1 - t0); pass.push(performance.now() - t1);
  }
  const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1].toFixed(1);
  console.log(`NFR-PERF-11 AC-2: layout alone, 150 nodes / 149 edges (the hub's Rozcestník at depth 2), quick part p95 ${p95(quick)} ms, final pass p95 ${p95(pass)} ms of 20 runs (reported)`);
  assert.equal(size, 150, 'the layout placed all 150 nodes');
}, 120_000);
