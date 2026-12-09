// Slice GR-1 (docs/contracts/v1-graph.md §19.4.2; graph.md R243; D-2832, D-2836, D-2848, D-2849, D-2883): label text,
// ranks and the overlap plan, pure. Compile-only stubs: the slice builds them.
import type { GraphModel, ModelNode, NodeKey } from './graphModel';

export type Rect = { left: number; top: number; right: number; bottom: number };
export const LABEL = { font: 11.5, weightNear: 500, weightFar: 400, halo: 3.5, gap: 4 } as const;
export const LABEL_CUT = { near: 22, far: 18 } as const;

const notYet = (what: string): never => { throw new Error(`graph/labels.${what}: not built yet (slice GR-1)`); };

/** NFC, then grapheme clusters: longer than the depth's maximum → its first `max − 1` clusters and `…`. */
export function cutTitle(_title: string, _depth: number): string { return notYet('cutTitle'); }
export type RankInput = {
  model: GraphModel; centre: NodeKey | null;
  selected: NodeKey | null; hovered: NodeKey | null;
  order: (a: ModelNode, b: ModelNode) => number;
};
/** R243 ranks (1 = highest) of every object node; tag pills have none. */
export function labelRanks(_input: RankInput): Map<NodeKey, number> { return notYet('labelRanks'); }
/** R243 rule: walk by rank; a label is shown when its box doesn't intersect a shown one; `always` are shown first. */
export function labelPlan(_items: { key: NodeKey; rank: number; box: Rect }[], _always: NodeKey[]): Set<NodeKey> { return notYet('labelPlan'); }
