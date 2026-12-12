// Slice G1, L1: the layout (app/ui/src/graph/layout.ts with the real d3-force; docs/contracts/v1-graph.md §4; ADR 0004,
// D-913): FR-GRP-01 AC-19 (seeded, the centre pinned at the canvas centre, at rest, the same positions on every run),
// AC-20 (with `previous`, surviving nodes keep their positions and a new node starts next to its kept neighbour; slice
// GR-1: above 14 nodes, the ring up to 14),
// AC-13 (a renamed node keeps its place: keys are objectIds), and NFR-PERF-11 AC-2 (the layout time alone for a
// 150-node result, reported). Inputs are golden results (tests/fixtures/vaults/graph-golden). Written from the ACs and
// the contract only (D-61). Modules load inside the tests (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { GraphResultDto } from '../ui/src/graph/types';
import { PLAN, hubLike, node, scenario } from './graph-data';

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
  const r = scenario('plan-d2');
  const { pos: a, model } = await place(r);
  const { pos: b } = await place(scenario('plan-d2'));
  assert.equal(a.size, 19, 'a position for every node');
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
  const d2 = scenario('plan-d2');
  const { pos: before2 } = await place(d2);
  assert.equal(before2.size, 19, 'positions for depth 2 (above 14)');
  const { pos: after2 } = await place(grow(d2), before2);
  for (const [k, p] of before2) assert.ok(close(p, after2.get(k), 0.5), `${k} keeps its position (± 0.5 px) above 14 nodes`);
  const o = after2.get(model.nodeKey(osamela)), c2 = after2.get(model.nodeKey(plan));
  // GR-1 build point BP-3: G1's 100 px is below §19.4.3's link distance (140) above 14 nodes; the new node settles by
  // its neighbour within 1.5 link distances (owner to confirm).
  assert.ok(o && c2 && Math.hypot(o.x - c2.x, o.y - c2.y) <= 210, `Osamělá settles within 210 px of Plán: ${JSON.stringify(o)} / ${JSON.stringify(c2)}`);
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
  const r = hubLike();
  const times: number[] = [];
  let size = 0;
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const { pos } = await place(r);
    times.push(performance.now() - t0);
    size = pos.size;
  }
  times.sort((a, b) => a - b);
  console.log(`NFR-PERF-11 AC-2: layout alone, 150 nodes / 149 edges (the hub's Rozcestník at depth 2), p95 ${times[Math.ceil(0.95 * times.length) - 1].toFixed(1)} ms of 20 runs (reported)`);
  assert.equal(size, 150, 'the layout placed all 150 nodes');
});
