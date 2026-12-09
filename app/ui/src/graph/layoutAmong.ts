// Slice GR-2 (docs/contracts/v1-views.md part six §57.3; D-2841, D-2867, D-2890): the layout of a Graph display on a
// view, pure over d3-force (seeded, no centre, unlinked results on an outer circle). Compile-only stub.
import type { GraphModel, NodeKey } from './graphModel';
import type { Point } from './layout';

export function layoutAmong(_model: GraphModel, _size: { width: number; height: number }, _opts?: Record<string, unknown>): Map<NodeKey, Point> {
  throw new Error('graph/layoutAmong.layoutAmong: not built yet (slice GR-2)');
}
