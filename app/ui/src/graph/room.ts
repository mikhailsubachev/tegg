// Slice GP (docs/contracts/v1-graph.md §20.4.1; graph.md R254; D-2912, D-2922…D-2924): the layout's room — the fit
// margins, the fill measure, the ring's ellipse radii, the node footprints with their labels and the glide after a
// canvas size change. Pure: L1 tests it without the DOM (label widths then use 0.55 em per UTF-16 unit).
import type { ModelNode } from './graphModel';
import type { Point } from './layout';
import { cutTitle, LABEL } from './labels';
import { CENTRE_RING, markBox, MARK_GAP } from './marks';

/** R254's fit margins. */
export const ROOM_MARGIN = { full: 24, panel: 12 } as const;
/** D-2912: the drawing covers at least this share of the canvas's width and height. */
export const FILL_MIN = 0.8;
/** D-2922: drawn nodes from which the fill is required. */
export const FILL_FROM = 5;
/** The ring's share of the room when deeper nodes are drawn (≤ 14); tunable (§20.4.3). */
export const RING_SHARE = 0.75;
/** D-2924: the relayout runs this long (ms) after the last size change. */
export const RELAYOUT_DELAY = 150;
/** D-2924: the glide to the new positions lasts this long (ms, ≤ 300). */
export const GLIDE_MS = 240;

export type Rect = { l: number; t: number; r: number; b: number };
/** The node's footprint at 100 % (layout units = px). `w`, `top`, `bottom`: the mark with the centre ring; `lw`: the
 *  label's width (R243's cut, halo included, shown or not; 0 for a tag pill); `lbelow`: gap + line height below the mark. */
export type Footprint = { w: number; top: number; bottom: number; lw: number; lbelow: number };

let measure: CanvasRenderingContext2D | null | undefined;
let family: string | null = null;
/** The width of a text in px at a font size and weight: an offscreen canvas with the label's font in a browser, 0.55 em
 *  per UTF-16 unit without a DOM, so the layout and the drawing agree (§20.4.1). */
export function textWidth(text: string, px: number, weight: number): number {
  if (measure === undefined) measure = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (!measure) return text.length * px * 0.55;
  family ??= (typeof getComputedStyle === 'function' && document.body ? getComputedStyle(document.body).fontFamily : '') || 'sans-serif';
  measure.font = `${weight} ${px}px ${family}`;
  return measure.measureText(text).width;
}

/** The line a label takes below its mark: the gap and 1.4 lines of the label's font (R243). */
export const LABEL_BELOW = LABEL.gap + LABEL.font * 1.4;

export function footprint(n: ModelNode, scale: 'full' | 'panel'): Footprint {
  const b = markBox(n, scale);
  if (n.node.typeKey === 'tag') return { w: b.w, top: b.h / 2, bottom: b.h / 2, lw: 0, lbelow: 0 };
  const text = cutTitle(n.node.title, n.node.depth);
  const lw = textWidth(text, LABEL.font, n.node.depth <= 1 ? LABEL.weightNear : LABEL.weightFar) + 2 * LABEL.halo;
  const ring = n.centre ? CENTRE_RING.gap + CENTRE_RING.width : 0;
  return { w: b.w + 2 * ring, top: b.h / 2 + ring, bottom: b.h / 2 + ring, lw, lbelow: LABEL_BELOW };
}

export function markRect(p: Point, f: Footprint): Rect {
  return { l: p.x - f.w / 2, t: p.y - f.top, r: p.x + f.w / 2, b: p.y + f.bottom };
}
/** Empty (l = r) for a pill. */
export function labelRect(p: Point, f: Footprint): Rect {
  if (f.lw <= 0) return { l: p.x, t: p.y + f.bottom, r: p.x, b: p.y + f.bottom };
  return { l: p.x - f.lw / 2, t: p.y + f.bottom, r: p.x + f.lw / 2, b: p.y + f.bottom + f.lbelow };
}
/** markRect ∪ labelRect. */
export function footRect(p: Point, f: Footprint): Rect {
  const m = markRect(p, f);
  if (f.lw <= 0) return m;
  const half = Math.max(f.w, f.lw) / 2;
  return { l: p.x - half, t: m.t, r: p.x + half, b: p.y + f.bottom + f.lbelow };
}

/** The canvas less `margin` on each side, in the canvas's coordinates (0,0 top left). */
export function roomOf(size: { width: number; height: number }, margin: number): Rect {
  return { l: margin, t: margin, r: size.width - margin, b: size.height - margin };
}

/** §20.4.3 rule 4 (AF-2): the ellipse's radii for the depth-1 footprints `ring`: half the room less the widest
 *  half-footprint across, half the room less the deepest one down; times RING_SHARE when deeper nodes are drawn; never
 *  below the radius that keeps adjacent ring marks MARK_GAP apart. The count only enters that floor. */
export function ringRadii(room: Rect, ring: Footprint[], deeper: boolean): { rx: number; ry: number } {
  let half = 0, down = 0;
  for (const f of ring) {
    half = Math.max(half, Math.max(f.lw, f.w) / 2);
    down = Math.max(down, f.top, f.bottom + f.lbelow);
  }
  const share = deeper ? RING_SHARE : 1;
  let rx = Math.max(0, ((room.r - room.l) / 2 - half) * share);
  let ry = Math.max(0, ((room.b - room.t) / 2 - down) * share);
  // The floor: adjacent ring marks (in the given order) at least MARK_GAP apart (their boxes, FR-GRP-01 AC-54); a pair
  // too close grows rx or ry, whichever needs the smaller factor.
  const n = ring.length;
  /** The smallest growth that separates the first adjacent pair too close: rx or ry, whichever needs less. */
  const grow = (): boolean => {
    for (let k = 0; k < n; k++) {
      const a = (-90 + (k * 360) / n) * (Math.PI / 180), b = (-90 + (((k + 1) % n) * 360) / n) * (Math.PI / 180);
      const f = ring[k], g = ring[(k + 1) % n];
      const ux = Math.abs(Math.cos(a) - Math.cos(b)), uy = Math.abs(Math.sin(a) - Math.sin(b));
      const needX = (f.w + g.w) / 2 + MARK_GAP + 0.01, needY = (f.top + f.bottom + g.top + g.bottom) / 2 + MARK_GAP + 0.01;
      if (rx * ux >= needX - 0.01 || ry * uy >= needY - 0.01) continue;
      const kx = ux > 1e-9 ? needX / (rx * ux) : Infinity, ky = uy > 1e-9 ? needY / (ry * uy) : Infinity;
      if (kx <= ky) rx *= kx; else ry *= ky;
      return true;
    }
    return false;
  };
  if (n >= 2) {
    rx = Math.max(rx, 1); ry = Math.max(ry, 1);
    for (let i = 0; i < 4 * n && grow(); i++);
  }
  return { rx, ry };
}

/** R254's measure: the union of `boxes` as fractions of the canvas's width and height, and whether it lies inside the
 *  canvas less `margin` (± 0.5 px). */
export function fillOf(boxes: Rect[], canvas: Rect, margin: number): { width: number; height: number; inside: boolean } {
  if (!boxes.length) return { width: 0, height: 0, inside: true };
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const x of boxes) { l = Math.min(l, x.l); t = Math.min(t, x.t); r = Math.max(r, x.r); b = Math.max(b, x.b); }
  const inside = l >= canvas.l + margin - 0.5 && t >= canvas.t + margin - 0.5 && r <= canvas.r - margin + 0.5 && b <= canvas.b - margin + 0.5;
  return { width: (r - l) / (canvas.r - canvas.l), height: (b - t) / (canvas.b - canvas.t), inside };
}

/** §20.4.7: ease-out (cubic) position between `from` and `to` at `ms` after the start; `to` at `ms ≥ GLIDE_MS`. */
export function glide(from: Point, to: Point, ms: number): Point {
  if (ms >= GLIDE_MS) return { x: to.x, y: to.y };
  if (ms <= 0) return { x: from.x, y: from.y };
  const k = 1 - (1 - ms / GLIDE_MS) ** 3;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

// ------------------------------------------------------------------------------------------------ slice GL stubs
// Slice GL (docs/contracts/v1-graph.md §21.2; R257, R259; D-2944…D-2972): names and signatures only, so the red tests
// compile and fail on behaviour. The build replaces these bodies and `ringRadii`'s signature.

/** R259, D-2947: ringMin = clamp(RING_MIN_SHARE × the canvas's shorter side, RING_MIN_LO, RING_MIN_HI). */
export const RING_MIN_SHARE = 0.25;
export const RING_MIN_LO = 90;
export const RING_MIN_HI = 140;
/** R259, D-2948: the box gap between adjacent depth-1 footprints and between each and the centre's. */
export const LABEL_CLEAR = 8;
/** R259, D-2944, D-2949: the longer side (or radius) at most ASPECT_MAX × the shorter. */
export const ASPECT_MAX = 1.4;
/** D-2956, D-2966: below this canvas width (px) the width doesn't bind. */
export const NARROW_WIDTH = 260;

/** §21.2. Stub. */
export function ringMin(_size: { width: number; height: number }): number {
  throw new Error('ringMin: not implemented (slice GL)');
}
/** §21.2. Stub. */
export function boxGap(_a: Rect, _b: Rect): number {
  throw new Error('boxGap: not implemented (slice GL)');
}
/** §21.2, R257's capped room. Stub. */
export function cappedRoom(_room: Rect, _size: { width: number; height: number }): Rect {
  throw new Error('cappedRoom: not implemented (slice GL)');
}
/** §21.2. Stub. */
export function ringClear(_ring: Footprint[], _rx: number, _ry: number, _centre?: Footprint): boolean {
  throw new Error('ringClear: not implemented (slice GL)');
}
/** §21.2, the natural radius. Stub. */
export function naturalRadius(_ring: Footprint[], _centre: Footprint, _lower: number): number {
  throw new Error('naturalRadius: not implemented (slice GL)');
}
/** §21.2: R257's radii (the build gives `ringRadii` this result and the options `{ centre, lower, size }`). */
export type RingRadii = { r: number; capX: number; capY: number; rx: number; ry: number };
