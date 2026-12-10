// Slice GP (docs/contracts/v1-graph.md §20.4.1; graph.md R254; D-2912, D-2922…D-2924): the layout's room — the fit
// margins, the fill measure, the ring's ellipse radii, the node footprints with their labels and the glide after a
// canvas size change. STUB for the red tests: the constants are the contract's, every function throws until the build.
import type { ModelNode } from './graphModel';
import type { Point } from './layout';

export const ROOM_MARGIN = { full: 24, panel: 12 } as const;
export const FILL_MIN = 0.8;
export const FILL_FROM = 5;
export const RING_SHARE = 0.55;
export const RELAYOUT_DELAY = 150;
export const GLIDE_MS = 240;

export type Rect = { l: number; t: number; r: number; b: number };
export type Footprint = { w: number; top: number; bottom: number; lw: number; lbelow: number };

const stub = (name: string): never => { throw new Error(`graph/room.ts ${name}: not built yet (slice GP stub)`); };

export function footprint(_n: ModelNode, _scale: 'full' | 'panel'): Footprint { return stub('footprint'); }
export function markRect(_p: Point, _f: Footprint): Rect { return stub('markRect'); }
export function labelRect(_p: Point, _f: Footprint): Rect { return stub('labelRect'); }
export function footRect(_p: Point, _f: Footprint): Rect { return stub('footRect'); }
export function roomOf(_size: { width: number; height: number }, _margin: number): Rect { return stub('roomOf'); }
export function ringRadii(_room: Rect, _ring: Footprint[], _deeper: boolean): { rx: number; ry: number } { return stub('ringRadii'); }
export function fillOf(_boxes: Rect[], _canvas: Rect, _margin: number): { width: number; height: number; inside: boolean } { return stub('fillOf'); }
export function glide(_from: Point, _to: Point, _ms: number): Point { return stub('glide'); }
