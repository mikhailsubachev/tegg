// Slice GC (docs/contracts/v1-graph.md §27; D-3423…D-3440; R277…R281): the one layout of every graph above 14 drawn
// nodes, pure and without the DOM. Stubs: the interface only, until the build.
import type { GraphModel, NodeKey } from './graphModel';
import type { Point } from './layout';
import type { View } from './GraphCanvas';

/** The whole input (D-3430): no view name, distance or charge. `size` is the dot's diameter in px at 100 %. */
export type ClusterInput = {
  nodes: { key: NodeKey; size: number }[];
  /** One per linked pair, both ends in `nodes`. */
  edges: [NodeKey, NodeKey][];
  canvas: { width: number; height: number };
  centre: NodeKey | null;
};
/** Node centres in drawing units (px at 100 %); the centre, when there is one, is at (0, 0). Already scaled up (R278). */
export type Positions = Map<NodeKey, Point>;

/** D-3431: spacing B. */
export const SPACING = { crossing: 1, length: 0.25, gap: 2, want: 30, least: 8, angle: 3, line: 1 } as const;
export const ROUNDS = 40;
/** D-3435: the camera's margin in every view. */
export const FIT_MARGIN = 24;

const todo = (): never => { throw new Error('slice GC: not built yet'); };

export function clusterInput(_model: GraphModel, _canvas: { width: number; height: number }): ClusterInput { return todo(); }
/** Cluster number per node, from the links alone; the centre is left out (not in the map). */
export function clustersOf(_input: ClusterInput): Map<NodeKey, number> { return todo(); }
/** The forces' picture, outer ring included. */
export function quickLayout(_input: ClusterInput): Positions { return todo(); }
/** The final pass in slices; the return value is the result. */
// eslint-disable-next-line require-yield
export function* finalSteps(_input: ClusterInput, _quick: Positions): Generator<void, Positions, void> { return todo(); }
export function finalLayout(_input: ClusterInput, _quick: Positions): Positions { return todo(); }
/** Live update (D-980): kept nodes stay; each new node gets a free place near its first kept neighbour. */
export function placeNew(_input: ClusterInput, _kept: Positions): Positions { return todo(); }
/** The box round all marks centred on the canvas (D-3432), zoom at most 1. */
export function fitDrawing(_positions: Positions, _sizes: Map<NodeKey, number>, _canvas: { width: number; height: number }): View { return todo(); }
