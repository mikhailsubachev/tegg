// Slice GR-1 (docs/contracts/v1-graph.md §19.4.2; graph.md R243; D-2832, D-2836, D-2848, D-2849, D-2883, D-2885): label
// text, ranks and the overlap plan, pure (L1 and L2 test them without the DOM).
import { sortKey, type GraphModel, type ModelNode, type NodeKey } from './graphModel';
import type { GraphNodeDto } from './types';

export type Rect = { left: number; top: number; right: number; bottom: number };
/** R243 style, px on screen. */
export const LABEL = { font: 11.5, weightNear: 500, weightFar: 400, halo: 3.5, gap: 4 } as const;
/** D-2849: the cut lengths at depth 0–1 and at depth ≥ 2, in grapheme clusters. */
export const LABEL_CUT = { near: 22, far: 18 } as const;

let segmenter: Intl.Segmenter | null = null;
const graphemes = (s: string): string[] => {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return [...segmenter.segment(s)].map((x) => x.segment);
};

/** NFC, then grapheme clusters (AP-2262): longer than the depth's maximum → its first `max − 1` clusters and `…`. */
export function cutTitle(title: string, depth: number): string {
  const text = title.normalize('NFC');
  const max = depth <= 1 ? LABEL_CUT.near : LABEL_CUT.far;
  // Fast path: a string of at most `max` code units has at most `max` clusters.
  if (text.length <= max) return text;
  const g = graphemes(text);
  return g.length <= max ? text : `${g.slice(0, max - 1).join('')}…`;
}

export type RankInput = {
  model: GraphModel; centre: NodeKey | null;
  /** Hovered or keyboard-focused (R120). */
  selected: NodeKey | null; hovered: NodeKey | null;
  /** Ties: vault-wide degree desc, depth asc, sort key (§1.6). */
  order: (a: ModelNode, b: ModelNode) => number;
};

/** R243's tie order, as `RankInput.order` (AP-2262). */
export function tieOrder(a: ModelNode, b: ModelNode): number {
  return b.node.degree - a.node.degree || a.node.depth - b.node.depth || (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0);
}

/** R243 ranks (1 = highest) of every object node; tag pills have none (D-2850). Steps: the centre; the selected node,
 *  then its neighbours; the hovered or focused node, then its neighbours; the other depth-1 nodes; the rest. */
export function labelRanks(input: RankInput): Map<NodeKey, number> {
  const { model, order } = input;
  const objects = model.nodes.filter((n) => n.node.typeKey !== 'tag');
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n.key]));
  const near = (k: NodeKey | null): Set<NodeKey> => {
    const out = new Set<NodeKey>();
    const me = k === null ? undefined : model.nodes.find((n) => n.key === k);
    if (!me) return out;
    for (const e of model.edges) {
      const a = sortKey(e.a), b = sortKey(e.b);
      if (a === me.sortKey) { const o = bySort.get(b); if (o !== undefined) out.add(o); }
      if (b === me.sortKey) { const o = bySort.get(a); if (o !== undefined) out.add(o); }
    }
    return out;
  };
  const ranks = new Map<NodeKey, number>();
  const take = (list: ModelNode[]) => {
    for (const n of [...list].sort(order)) if (!ranks.has(n.key)) ranks.set(n.key, ranks.size + 1);
  };
  take(objects.filter((n) => n.key === input.centre));
  if (input.selected !== null) {
    take(objects.filter((n) => n.key === input.selected));
    const s = near(input.selected);
    take(objects.filter((n) => s.has(n.key)));
  }
  if (input.hovered !== null) {
    take(objects.filter((n) => n.key === input.hovered));
    const h = near(input.hovered);
    take(objects.filter((n) => h.has(n.key)));
  }
  take(objects.filter((n) => n.node.depth === 1));
  take(objects);
  return ranks;
}

const hit = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const CELL = 64;

/** R243 rule (D-2883): `always` are shown first; then walk by rank; a label is shown when its box doesn't intersect a
 *  shown one. Boxes are on-screen rectangles, bucketed by a 64 px grid so 1,000 labels stay linear in practice. */
export function labelPlan(items: { key: NodeKey; rank: number; box: Rect }[], always: NodeKey[]): Set<NodeKey> {
  const shown = new Set<NodeKey>();
  const grid = new Map<string, Rect[]>();
  const cells = (r: Rect, f: (k: string) => void) => {
    const x0 = Math.floor(r.left / CELL), x1 = Math.floor(r.right / CELL), y0 = Math.floor(r.top / CELL), y1 = Math.floor(r.bottom / CELL);
    // A box larger than the whole grid of a big canvas still costs one cell per 64 px.
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) f(`${x},${y}`);
  };
  const add = (it: { key: NodeKey; box: Rect }) => {
    shown.add(it.key);
    cells(it.box, (k) => { const l = grid.get(k); if (l) l.push(it.box); else grid.set(k, [it.box]); });
  };
  const free = (r: Rect) => {
    let ok = true;
    cells(r, (k) => { if (ok) for (const b of grid.get(k) ?? []) if (hit(b, r)) { ok = false; break; } });
    return ok;
  };
  const forced = new Set(always);
  for (const it of items) if (forced.has(it.key)) add(it);
  const rest = items.filter((it) => !forced.has(it.key)).sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const it of rest) if (free(it.box)) add(it);
  return shown;
}

// ------------------------------------------------------------------------------------------------ slice GL tags as nodes
// docs/contracts/v1-graph.md §21.12.3 (R260; D-2984, D-2985). Stub for the red tests: the build implements it.

/** R243 Text for every node: an object's title, a tag's `#` + display name (D-711), NFC, cut as a whole with the `#`
 *  counted (22 clusters at depth 0–1, 18 deeper). */
export function labelText(node: GraphNodeDto): string {
  void node;
  throw new Error('not implemented: labelText (v1-graph §21.12.3)');
}
