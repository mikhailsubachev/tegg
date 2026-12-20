// QA review of slice GC (FR-GRP-01 AC-103, NFR-PERF-11 AC-11, AC-12): many unlinked notes are placed quickly and in short
// pieces, and new unlinked notes of a live update land inside the box the camera shows.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { finalLayout, placeNew, quickLayout, quickSteps, type ClusterInput, type Positions } from '../../ui/src/graph/clusters';
import { CANVAS, k8, toInput } from '../graph-clusters-data';

const lone = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ key: `Pages/Sama ${String(i + from).padStart(5, '0')}.md`, size: 10 }));
const box = (p: Positions) => {
  const xs = [...p.values()].map((q) => q.x), ys = [...p.values()].map((q) => q.y);
  return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
};
const overlaps = (input: ClusterInput, p: Positions, of: Set<string>) => input.nodes.filter((a) => of.has(a.key)).flatMap((a) => input.nodes
  .filter((b) => b.key !== a.key && Math.hypot(p.get(a.key)!.x - p.get(b.key)!.x, p.get(a.key)!.y - p.get(b.key)!.y) < (a.size + b.size) / 2).map((b) => `${a.key} on ${b.key}`));

test('bug_gcqa_nfr_perf_11_thousands_of_unlinked_notes_are_quick', () => {
  for (const n of [1000, 4000]) {
    const input: ClusterInput = { ...toInput(k8(), CANVAS.full), centre: null, nodes: lone(n), edges: [] };
    const t0 = performance.now(), steps = quickSteps(input);
    let longest = 0, p: Positions;
    for (;;) {
      const t = performance.now(), s = steps.next();
      longest = Math.max(longest, performance.now() - t);
      if (s.done) { p = s.value; break; }
    }
    const t1 = performance.now();
    const f = finalLayout(input, p);
    console.log(`bug_gcqa: ${n} unlinked notes: quick part ${(t1 - t0).toFixed(0)} ms, longest piece ${longest.toFixed(0)} ms, final pass ${(performance.now() - t1).toFixed(0)} ms`);
    assert.ok(t1 - t0 < 3000, `${n}: the quick part is under 3 s (${(t1 - t0).toFixed(0)} ms)`);
    assert.ok(longest < 200, `${n}: no piece over 200 ms (${longest.toFixed(0)} ms)`);
    assert.equal(f.size, n);
  }
}, 120_000);

test('bug_gcqa_fr_grp_01_new_unlinked_notes_land_inside_the_drawing', () => {
  const input = toInput(k8(), CANVAS.full), final = finalLayout(input, quickLayout(input)), was = box(final);
  for (const n of [1, 5]) {
    const fresh = lone(n), more = { ...input, nodes: [...input.nodes, ...fresh] }, p = placeNew(more, final), now = box(p);
    for (const [k, q] of final) assert.deepEqual({ ...p.get(k)! }, { ...q }, `${k} keeps its place`);
    assert.ok(now.l >= was.l - 0.01 && now.r <= was.r + 0.01 && now.t >= was.t - 0.01 && now.b <= was.b + 0.01, `${n} new: inside the box round the drawing (${JSON.stringify(was)} → ${JSON.stringify(now)})`);
    assert.deepEqual(overlaps(more, p, new Set(fresh.map((x) => x.key))), [], `${n} new: on no mark`);
  }
});

test('bug_gcqa_fr_grp_01_a_thousand_new_notes_are_placed_quickly', () => {
  const input = toInput(k8(), CANVAS.full), final = finalLayout(input, quickLayout(input)), fresh = lone(1000);
  const more = { ...input, nodes: [...input.nodes, ...fresh] };
  const t0 = performance.now(), p = placeNew(more, final), ms = performance.now() - t0;
  console.log(`bug_gcqa: 1,000 new notes placed in ${ms.toFixed(0)} ms`);
  assert.equal(p.size, more.nodes.length);
  assert.ok(ms < 500, `under 500 ms (${ms.toFixed(0)} ms)`);
  assert.deepEqual(overlaps(more, p, new Set(fresh.map((x) => x.key))), []);
});
