// Slice GR-1 (docs/contracts/v1-graph.md §19.4.1; graph.md R242, R244; D-2832, D-2834, D-2847, D-2850, D-2851, D-2853,
// D-2854): node marks and sizes, edge tiers and the highlight sets, pure. Compile-only stubs: the slice builds them.
import type { GraphEdgeDto, GraphNodeDto, NodeIdDto } from './types';
import type { GraphModel, ModelNode, NodeKey, SizeStep } from './graphModel';

export type MarkMode = 'tile' | 'dot';
export type Shape = 'tile' | 'dot' | 'pill';
export const MARK_MODE_LIMIT = 14;
export const TILE = { centre: 38, small: 28, medium: 32, large: 36, default: 28 } as const;
export const DOT = { centre: 16, small: 10, medium: 14, large: 18, default: 10 } as const;
export const PILL_HEIGHT = { full: 26, panel: 22 } as const;
export const CENTRE_RING = { gap: 3, width: 1.5 } as const;
export const HOVER_RING = { tile: 5, dot: 5, pill: 4, width: 2.5 } as const;
export const EDGE = { width: 1, spoke: 0.5, rest: 0.22, hlWidth: 1.4, hlOpacity: 0.85 } as const;
export const DIM_OPACITY = 0.25;
export const MARK_GAP = 2;

const notYet = (what: string): never => { throw new Error(`graph/marks.${what}: not built yet (slice GR-1)`); };

/** "Drawn nodes" counts every drawn node, the centre and tag pills included (D-2850). */
export function markMode(_drawn: number): MarkMode { return notYet('markMode'); }
export function shapeOf(_node: GraphNodeDto, _mode: MarkMode): Shape { return notYet('shapeOf'); }
/** R242: the mark's width and height in layout units. */
export function markSize(_step: SizeStep, _mode: MarkMode): number { return notYet('markSize'); }
export function markBox(_n: ModelNode, _scale: 'full' | 'panel'): { w: number; h: number } { return notYet('markBox'); }
/** The circumscribed radius + MARK_GAP / 2: the collide radius of §19.4.3. */
export function collideRadius(_n: ModelNode, _scale: 'full' | 'panel'): number { return notYet('collideRadius'); }
/** D-2854: the hover ring's shape and box. */
export function hoverRing(_shape: Shape, _box: { w: number; h: number }): { kind: 'rect' | 'circle'; w: number; h: number; rx: number } { return notYet('hoverRing'); }
/** R244 tiers (D-2857). */
export function edgeTier(_e: GraphEdgeDto, _depthOf: (id: NodeIdDto) => number): 'spoke' | 'rest' { return notYet('edgeTier'); }
/** R244: the highlight of node `n`: its edges and its neighbours; null = none. */
export function highlightSets(_n: NodeKey | null, _model: GraphModel): { nodes: Set<NodeKey>; edges: Set<string> } | null { return notYet('highlightSets'); }
