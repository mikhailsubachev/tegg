// Slice GT QA review (qa/reviews/slice-gt-build.md; FR-GRP-01 AC-89, R263; D-3143, D-3145…D-3147; v1-graph §22.4, §22.5):
// what a graph above 150 objects changes, and what it must leave alone.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { fitted, zoomAround, zoomCentre } from '../../ui/src/graph/canvasInput';
import { buildModel, GRAPH_DRAWN_MAX, type NodeKey } from '../../ui/src/graph/graphModel';
import { drawnOf, fitBoxes, keptDrawing, layoutOnArea, type Point } from '../../ui/src/graph/layout';
import { panelFit } from '../../ui/src/graph/panelModel';
import { drawingArea } from '../../ui/src/graph/room';
import { fitCamera, pinchView, zoomStep } from '../../ui/src/phone/graphTouch';
import type { GraphResultDto } from '../../ui/src/graph/types';

/** A centre, its 40 neighbours, and leaves hanging off them, `n` objects in all. */
function graph(n: number): GraphResultDto {
  const node = (i: number) => ({ id: { path: `Pages/N${i}.md` }, path: `Pages/N${i}.md`, objectId: null, tagKey: null, typeKey: 'page', title: `Poznámka ${i}`, depth: i === 0 ? 0 : i <= 40 ? 1 : 2, degree: i === 0 ? 40 : 1 });
  const nodes = Array.from({ length: n }, (_, i) => node(i));
  const edges = nodes.slice(1).map((x, i) => ({ a: nodes[i < 40 ? 0 : 1 + (i % 40)].id, b: x.id, style: 'link', ways: [] }));
  return { nodes, edges, total: n, truncated: false, hidden: 0, typeCounts: [], depthTotals: [] } as unknown as GraphResultDto;
}
const FULL = { width: 900, height: 640 }, PANEL = { width: 292, height: 700 };
const model = (n: number, scale: 'full' | 'panel' = 'full') => buildModel(graph(n), { sizeByLinks: true, scale } as never);

test('bug_gt_fr_grp_01_a_thousand_objects_dont_pile_up_at_the_edges', () => {
  const vm = model(1000);
  const { positions } = layoutOnArea(vm, FULL);
  const area = drawingArea(1000, FULL);
  const at = [...positions.values()].map((p) => ({ x: Math.abs(p.x - FULL.width / 2) / (area.width / 2), y: Math.abs(p.y - FULL.height / 2) / (area.height / 2) }));
  const corner = at.filter((p) => p.x > 0.8 && p.y > 0.8).length, edge = at.filter((p) => p.x > 0.93 || p.y > 0.93).length;
  assert.ok(corner <= 20, `${corner} of 1,000 in the corners`);
  assert.ok(edge <= 100, `${edge} of 1,000 along the edges`);
});

test('bug_gt_fr_grp_07_the_graph_display_on_views_keeps_its_25_percent_floor', () => {
  // v1-views §57.4 (D-2889): `panelFit` as ViewGraph calls it, 1,000 positions on a circle far larger than the canvas.
  const pos = new Map<NodeKey, Point>(), boxes = new Map<NodeKey, { w: number; top: number; bottom: number }>();
  for (let i = 0; i < 1000; i++) { pos.set(`${i}`, { x: 450 + 1900 * Math.cos(i), y: 320 + 1900 * Math.sin(i) }); boxes.set(`${i}`, { w: 10, top: 5, bottom: 5 }); }
  assert.equal(panelFit(pos, boxes, FULL, 24), 0.25, 'never below 25 %');
  assert.ok(panelFit(pos, boxes, FULL, 24, false, 0.01) < 0.2, 'setup: the fit itself is lower');
});

test('bug_gt_fr_grp_01_zoom_out_stops_at_the_fit_below_25_percent_else_at_25', () => {
  const low = fitted({ zoom: 0.1, panX: 0, panY: 0 }), plain = fitted({ zoom: 0.6, panX: 0, panY: 0 });
  const out: [string, (v: typeof low) => number][] = [
    ['zoomCentre', (v) => zoomCentre(v, 0.001).zoom], ['zoomAround', (v) => zoomAround(v, 0.001, { x: 10, y: 10 }, FULL).zoom],
    ['zoomStep', (v) => zoomStep(v, 0.001, FULL).zoom], ['pinchView', (v) => pinchView(v, [{ x: 0, y: 0 }, { x: 500, y: 0 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }], FULL).zoom],
  ];
  for (const [name, f] of out) {
    assert.equal(f(low), 0.1, `${name}: a camera fitted at 10 % stops there`);
    assert.equal(f(plain), 0.25, `${name}: a camera fitted above 25 % stops at 25 %`);
  }
  // The limit lasts while zooming in and out again.
  assert.equal(zoomCentre(zoomCentre(low, 10), 0.001).zoom, 0.1, 'in, then out again');
});

test('bug_gt_fr_grp_01_no_room_at_all_still_gives_a_usable_zoom', () => {
  const vm = model(400), tiny = { width: 60, height: 20 };
  const { positions } = layoutOnArea(vm, tiny);
  const boxes = fitBoxes(vm, tiny, () => ({ w: 10, top: 5, bottom: 5, lw: 80, lbelow: 18 }));
  for (const z of [panelFit(positions, boxes, tiny, 12, false, 0.01), fitCamera(positions, boxes as never, tiny).zoom]) assert.ok(z > 0 && z <= 1, `zoom ${z}`);
});

test('bug_gt_fr_grp_01_hidden_names_dont_shrink_the_first_view', () => {
  const box = () => ({ w: 10, top: 5, bottom: 5, lw: 120, lbelow: 18 });
  const bare = [...fitBoxes(model(1000), PANEL, box).values()];
  const m150 = model(150), named = fitBoxes(m150, PANEL, box);
  assert.ok(bare.every((b) => b.lw === 0 && b.lbelow === 0), 'above 150 on a tight canvas: the marks only');
  // Slice GS (D-3401): up to 150 the centre keeps its name's room; every other dot's name is hidden at rest (D-3354), so
  // it takes room for its mark only.
  assert.ok(m150.centre && named.get(m150.centre)!.lw === 120 && named.get(m150.centre)!.lbelow === 18, 'up to 150: the centre, mark and name');
  assert.ok([...named].every(([k, b]) => k === m150.centre || (b.lw === 0 && b.lbelow === 0)), 'up to 150: every other dot, its mark only (D-3401)');
});

test('bug_gt_fr_grp_01_crossing_150_objects', () => {
  const small = model(150), big = model(151);
  assert.deepEqual([...layoutOnArea(small, FULL).positions], [...layoutOnArea(small, FULL).positions], 'deterministic');
  const d = drawnOf(big, layoutOnArea(big, FULL).positions, FULL, 'a');
  assert.equal(keptDrawing(d, big, 'a'), d, 'a live update above 150 keeps the places');
  assert.equal(keptDrawing(d, big, 'b'), null, 'a filter change above 150 lays out fresh');
  const s = drawnOf(small, layoutOnArea(small, FULL).positions, FULL, 'a');
  assert.equal(keptDrawing(s, small, 'b'), s, 'up to 150 a filter change keeps the places, as before');
  assert.equal(GRAPH_DRAWN_MAX, 1000);
});

test('bug_gt_nfr_perf_11_big_windows_and_live_updates_stay_quick', () => {
  // Generous: 7 to 9 s before D-3145; about 0.3 s now.
  for (const [n, size] of [[290, { width: 2000, height: 1200 }], [750, { width: 2000, height: 1200 }], [1000, { width: 2400, height: 1400 }]] as const) {
    const t = performance.now(); layoutOnArea(model(n), size); const ms = performance.now() - t;
    console.log(`${n} on ${size.width} × ${size.height}: ${ms.toFixed(0)} ms`);
    assert.ok(ms < 3000, `${n} objects on ${size.width} × ${size.height}: ${ms.toFixed(0)} ms`);
  }
  const before = layoutOnArea(model(990), FULL).positions;
  const t = performance.now(); layoutOnArea(model(1000), FULL, before); const ms = performance.now() - t;
  console.log(`10 new objects in a drawing of 990: ${ms.toFixed(0)} ms`);
  assert.ok(ms < 3000, `10 new objects: ${ms.toFixed(0)} ms`);
});
