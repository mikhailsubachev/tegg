// Slice GR-1 (docs/contracts/v1-graph.md §19.4.1; graph.md R242, R244; D-2832, D-2834, D-2847, D-2850, D-2851, D-2853,
// D-2854): node marks and sizes, edge tiers and the highlight sets, pure (L1-tested without the DOM). Slice GL (§21.12.2;
// R260; D-2981…D-2993): a tag node's mark is any node's tile or dot, in the tag's own colour (`tagColour`, `markPaint`).
import type { GraphEdgeDto, GraphNodeDto, NodeIdDto } from './types';
import { sortKey, type GraphModel, type ModelNode, type NodeKey, type SizeStep } from './graphModel';

export type MarkMode = 'tile' | 'dot';
export type Shape = 'tile' | 'dot';
/** D-2832: tiles up to 14 drawn nodes. */
export const MARK_MODE_LIMIT = 14;
/** R242 sizes in layout units. */
export const TILE = { centre: 38, small: 28, medium: 32, large: 36, default: 28 } as const;
export const DOT = { centre: 16, small: 10, medium: 14, large: 18, default: 10 } as const;
/** CP-2 (D-2881): 3 px outside the mark, 1.5 px `--hl`. */
export const CENTRE_RING = { gap: 3, width: 1.5 } as const;
/** D-2854, R120: the hover ring's distance outside the mark and its width. */
export const HOVER_RING = { tile: 5, dot: 5, width: 2.5 } as const;
/** R244 (D-2832, D-2847): 1 px edges, spoke and rest opacities, the highlight's width and opacity. */
export const EDGE = { width: 1, spoke: 0.5, rest: 0.22, hlWidth: 1.4, hlOpacity: 0.85 } as const;
/** D-2847: the dimmed elements' opacity. */
export const DIM_OPACITY = 0.25;
/** D-2853: no two marks closer than this. */
export const MARK_GAP = 2;
/** The tile's corner radius (board `GraphRedesign` C1). */
export const TILE_RADIUS = 7;

/** "Drawn nodes" counts every drawn node, the centre and tag nodes included (D-2850). */
export function markMode(drawn: number): MarkMode {
  return drawn <= MARK_MODE_LIMIT ? 'tile' : 'dot';
}
/** Every node follows the mode, tag nodes included (R260 Shape, D-2982). */
export function shapeOf(_node: GraphNodeDto, mode: MarkMode): Shape {
  return mode;
}
/** R242: the mark's width and height in layout units. */
export function markSize(step: SizeStep, mode: MarkMode): number {
  return (mode === 'tile' ? TILE : DOT)[step];
}
/** The mark's box in layout units, a tile's or dot's size (R242); `scale` has no effect (D-2851). */
export function markBox(n: ModelNode, _scale: 'full' | 'panel'): { w: number; h: number } {
  return { w: n.size, h: n.size };
}
/** The circumscribed radius plus the gap's share, the collide radius of §19.4.3. Build note (GR-1 BP-2): the share is
 *  MARK_GAP / √2, not MARK_GAP / 2: two circumscribed circles only MARK_GAP apart leave two squares on a diagonal
 *  √2 px apart, below FR-GRP-01 AC-54's 2 px. */
export function collideRadius(n: ModelNode, scale: 'full' | 'panel'): number {
  const b = markBox(n, scale);
  const r = n.shape === 'dot' ? b.w / 2 : Math.hypot(b.w, b.h) / 2;
  return r + MARK_GAP / Math.SQRT2;
}
/** D-2854: the hover ring's shape and box: a rounded square around a tile, a circle around a dot (FR-LNK-12 AC-26). */
export function hoverRing(shape: Shape, box: { w: number; h: number }): { kind: 'rect' | 'circle'; w: number; h: number; rx: number } {
  if (shape !== 'tile' && shape !== 'dot') throw new RangeError(`hoverRing: no such shape: ${String(shape)}`);
  const g = HOVER_RING[shape];
  if (shape === 'dot') return { kind: 'circle', w: box.w + 2 * g, h: box.h + 2 * g, rx: box.w / 2 + g };
  return { kind: 'rect', w: box.w + 2 * g, h: box.h + 2 * g, rx: TILE_RADIUS + g };
}
/** R244 tiers (D-2857): `spoke` between the centre and a depth-1 node, else `rest` (two depth-1 nodes too, AP-2270). */
export function edgeTier(e: GraphEdgeDto, depthOf: (id: NodeIdDto) => number): 'spoke' | 'rest' {
  const a = depthOf(e.a), b = depthOf(e.b);
  return (a === 0 && b === 1) || (a === 1 && b === 0) ? 'spoke' : 'rest';
}
/** The key of an edge in the highlight's set: its two sort keys, `a|b`. */
export const edgeKey = (e: GraphEdgeDto) => `${sortKey(e.a)}|${sortKey(e.b)}`;
/** R244: the highlight of node `n` (selected, else hovered or focused, R120): its edges and its neighbours, `n`
 *  included; null = none. */
export function highlightSets(n: NodeKey | null, model: GraphModel): { nodes: Set<NodeKey>; edges: Set<string> } | null {
  if (n === null) return null;
  const me = model.nodes.find((x) => x.key === n);
  if (!me) return null;
  const bySort = new Map(model.nodes.map((x) => [x.sortKey, x.key]));
  const nodes = new Set<NodeKey>([me.key]);
  const edges = new Set<string>();
  for (const e of model.edges) {
    const a = sortKey(e.a), b = sortKey(e.b);
    if (a !== me.sortKey && b !== me.sortKey) continue;
    const other = bySort.get(a === me.sortKey ? b : a);
    if (other === undefined) continue;
    nodes.add(other);
    edges.add(edgeKey(e));
  }
  return { nodes, edges };
}

// ------------------------------------------------------------------------------------------------ slice GL tags as nodes
// docs/contracts/v1-graph.md §21.12.2 (R260; D-2981…D-2994): a node's colours, one source for the canvas and the tests.

/** D-707: the eight colour keys a tag may carry (the type palette's keys). */
export const TAG_COLOURS = ['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'] as const;
export type TagColour = (typeof TAG_COLOURS)[number];

/** R260 Colour (D-2983, D-2986): the tag's colour key when `node.color` is exactly one of TAG_COLOURS, else null
 *  (no colour, an unknown value such as `magenta`, a virtual tag). Never the Tag type's `color`. null for an object. */
export function tagColour(node: GraphNodeDto): TagColour | null {
  if (node.typeKey !== 'tag') return null;
  return TAG_COLOURS.find((c) => c === node.color) ?? null;
}

/** The CSS values a node is drawn with, as `var(--…)` strings (FR-UX-05 AC-5: tokens only). */
export type MarkPaint = {
  /** The tile's fill and its 1.5 px outline. */
  tileFill: string;
  tileStroke: string;
  /** The tile's icon, and the hovered label's icon in dot mode. */
  icon: string;
  dot: string;
  /** The label's text at the node's depth. */
  label: string;
};
/** R242, R243, R260 (§21.12.2). An object takes its type's colour (`typeColourKey`), its label `--text` at depth 0–1 and
 *  `--muted` deeper. A tag takes its own colour, the label too at every depth (D-2987), or the neutral tokens without one
 *  (D-2986); the Tag type's colour never shows. */
export function markPaint(node: GraphNodeDto, typeColourKey: string): MarkPaint {
  const tag = node.typeKey === 'tag';
  const key = tag ? tagColour(node) : typeColourKey;
  const ink = key === null ? 'var(--muted)' : `var(--type-${key})`;
  return {
    tileFill: key === null ? 'var(--hover)' : `var(--type-${key}-bg)`,
    tileStroke: ink, icon: ink, dot: ink,
    label: tag ? ink : node.depth <= 1 ? 'var(--text)' : 'var(--muted)',
  };
}

// ------------------------------------------------------------------------------------------------ slice GC
// docs/contracts/v1-graph.md §27.4 (D-3428, D-3434). `dotSize` is a stub until the build.
/** No dot is drawn narrower than this on screen (px). */
export const DOT_MIN_SCREEN = 4;
/** Link opacities above 14 drawn nodes: to the centre, and every other. */
export const CLUSTER_EDGE = { spoke: 0.3, rest: 0.2 } as const;
/** A dot's diameter at 100 % by its vault-wide number of links. */
export function dotSize(_degree: number): number { throw new Error('slice GC: not built yet'); }
