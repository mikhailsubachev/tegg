// Slice GL, tags as nodes (docs/contracts/v1-graph.md §21.12.8, D-2992): which updates keep every position. The node keys
// alone can't tell a rename from a new link that changes a node's depth, so the views compare the picture they last drew
// (`drawnOf`, `sameDrawing`) and pass the answer to `layoutWithInfo`. Build tests, beside the AC tests of FR-GRP-01 AC-85.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildModel } from '../ui/src/graph/graphModel';
import { drawnOf, layoutWithInfo, sameDrawing } from '../ui/src/graph/layout';
import type { GraphResultDto } from '../ui/src/graph/types';

const SIZE = { width: 900, height: 640 };
/** A centre with `ones` at depth 1 and `twos` at depth 2 (each linked to the first of `ones`). */
function model(ones: string[], twos: string[] = [], retitle: Record<string, string> = {}) {
  const at = (k: string) => ({ path: `Pages/${k}.md` });
  const node = (k: string, depth: number) => ({ id: at(k), objectId: k, path: at(k).path, title: retitle[k] ?? k, typeKey: 'page', depth, degree: 1, tagKey: null, color: null });
  const edge = (a: string, b: string) => ({ a: at(a), b: at(b), style: 'link', ways: [{ kind: 'link', from: at(a), key: null }] });
  const nodes = [node('Střed', 0), ...ones.map((k) => node(k, 1)), ...twos.map((k) => node(k, 2))];
  const edges = [...ones.map((k) => edge('Střed', k)), ...twos.map((k) => edge(ones[0], k))];
  return buildModel({ nodes, edges, total: nodes.length, unfiltered: nodes.length, hidden: 0, truncated: false, typeCounts: [] } as unknown as GraphResultDto, { sizeByLinks: true });
}

test('fr_grp_01_same_drawing_needs_the_same_depths_size_and_filters', () => {
  const m = model(['A', 'B', 'C'], ['D']);
  const drawn = drawnOf(m, new Map(), SIZE, 'f');
  assert.equal(sameDrawing(drawn, model(['A', 'B', 'C'], ['D'], { B: 'Přejmenovaná poznámka' }), SIZE, 'f'), true, 'a rename');
  assert.equal(sameDrawing(drawn, model(['A', 'B', 'C', 'D']), SIZE, 'f'), false, 'D moved to depth 1');
  assert.equal(sameDrawing(drawn, model(['A', 'B', 'C']), SIZE, 'f'), false, 'D gone');
  assert.equal(sameDrawing(drawn, m, { width: 900, height: 600 }, 'f'), false, 'another canvas size');
  assert.equal(sameDrawing(drawn, m, SIZE, 'g'), false, 'other filters');
  assert.equal(sameDrawing(null, m, SIZE, 'f'), false, 'nothing drawn yet');
});

test('fr_grp_01_label_only_update_keeps_positions_and_a_depth_change_does_not', () => {
  const m = model(['A', 'B', 'C'], ['D']);
  const before = layoutWithInfo(m, SIZE);
  const renamed = layoutWithInfo(model(['A', 'B', 'C'], ['D'], { B: 'Velmi dlouhý název pozn' }), SIZE, before.positions);
  assert.deepEqual(renamed.positions, before.positions, 'a rename keeps every position');
  assert.equal(renamed.info.fill, 'none');
  assert.deepEqual(renamed.info.ring?.slots, before.info.ring?.slots, 'the ring as drawn');
  assert.ok(Math.abs(renamed.info.ring!.ry - before.info.ring!.ry) < 0.01, 'its radius as drawn');
  const closer = model(['A', 'B', 'C', 'D']);
  const moved = layoutWithInfo(closer, SIZE, before.positions, { sameDrawing: false });
  assert.deepEqual(moved.info.ring, layoutWithInfo(closer, SIZE).info.ring, 'D at depth 1: a fresh ring of four (§21.4.6)');
});
