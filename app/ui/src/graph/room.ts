// Slice GP (docs/contracts/v1-graph.md §20.4.1; graph.md R254; D-2912, D-2922…D-2924): the layout's room — the fit
// margins, the fill measure, the ring's ellipse radii, the node footprints with their labels and the glide after a
// canvas size change. Pure: L1 tests it without the DOM (label widths then use 0.55 em per UTF-16 unit).
import type { ModelNode } from './graphModel';
import type { Point } from './layout';
import { LABEL, labelText } from './labels';
import { CENTRE_RING, markBox } from './marks';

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
 *  label's width (R243's cut, halo included, shown or not); `lbelow`: gap + line height below the mark. */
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

/** One rule for every node, tag nodes included (§21.12.7, FR-GRP-01 AC-85). */
export function footprint(n: ModelNode, scale: 'full' | 'panel'): Footprint {
  const b = markBox(n, scale);
  const lw = textWidth(labelText(n.node), LABEL.font, n.node.depth <= 1 ? LABEL.weightNear : LABEL.weightFar) + 2 * LABEL.halo;
  const ring = n.centre ? CENTRE_RING.gap + CENTRE_RING.width : 0;
  return { w: b.w + 2 * ring, top: b.h / 2 + ring, bottom: b.h / 2 + ring, lw, lbelow: LABEL_BELOW };
}

export function markRect(p: Point, f: Footprint): Rect {
  return { l: p.x - f.w / 2, t: p.y - f.top, r: p.x + f.w / 2, b: p.y + f.bottom };
}
/** Empty (l = r) without a label width. */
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

// ------------------------------------------------------------------------------------------------ slice GL
// Slice GL (docs/contracts/v1-graph.md §21.2; R257, R259; D-2944, D-2947…D-2950, D-2956, D-2960): the ring keeps a
// natural size (its footprints 8 px apart, at least ringMin), the canvas only caps it, and its aspect is at most 1.4.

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

/** ringMin for a canvas (D-2947). */
export function ringMin(size: { width: number; height: number }): number {
  return Math.min(RING_MIN_HI, Math.max(RING_MIN_LO, RING_MIN_SHARE * Math.min(size.width, size.height)));
}

/** The box gap of two rectangles: max(b.l − a.r, a.l − b.r, b.t − a.b, a.t − b.b); negative when they overlap. */
export function boxGap(a: Rect, b: Rect): number {
  return Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
}

/** R257's capped room: centred on the room's centre, its longer side cut to ASPECT_MAX × its shorter side; `room` itself
 *  when it is within that already. Below NARROW_WIDTH: the room's height tall and that height ÷ ASPECT_MAX wide (D-2966). */
export function cappedRoom(room: Rect, size: { width: number; height: number }): Rect {
  const W = room.r - room.l, H = room.b - room.t;
  const cx = (room.l + room.r) / 2, cy = (room.t + room.b) / 2;
  let w = W, h = H;
  if (size.width < NARROW_WIDTH) w = H / ASPECT_MAX;
  else if (W > ASPECT_MAX * H) w = ASPECT_MAX * H;
  else if (H > ASPECT_MAX * W) h = ASPECT_MAX * W;
  else return room;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}

const slotAngle = (k: number, n: number) => (-90 + (k * 360) / n) * (Math.PI / 180);

/** Whether the depth-1 footprints `ring` (slot order) on the ellipse (rx, ry) around (0, 0) keep LABEL_CLEAR between
 *  adjacent footRects and, with `centre`, from the centre's footRect (§21.2). */
export function ringClear(ring: Footprint[], rx: number, ry: number, centre?: Footprint): boolean {
  const n = ring.length;
  const need = LABEL_CLEAR - 0.01;
  const rects = ring.map((f, k) => footRect({ x: rx * Math.cos(slotAngle(k, n)), y: ry * Math.sin(slotAngle(k, n)) }, f));
  const pairs = n === 2 ? 1 : n >= 3 ? n : 0;
  for (let k = 0; k < pairs; k++) if (boxGap(rects[k], rects[(k + 1) % n]) < need) return false;
  if (centre) {
    const c = footRect({ x: 0, y: 0 }, centre);
    for (const r of rects) if (boxGap(r, c) < need) return false;
  }
  return true;
}

/** The smallest radius (± 0.01 px) at which `test` holds, searched up from `lo` (doubling, then bisecting); null when it
 *  doesn't hold even at `max`. `test` is monotone. */
function smallest(lo: number, max: number, test: (r: number) => boolean): number | null {
  if (test(lo)) return lo;
  let a = lo, b = Math.min(max, Math.max(lo * 2, lo + 1)); // never past `max` (D-3068)
  while (!test(b)) {
    if (b >= max) return null;
    a = b; b = Math.min(max, b * 2);
  }
  while (b - a > 0.01) {
    const m = (a + b) / 2;
    if (test(m)) b = m; else a = m;
  }
  return b;
}

/** The natural radius (R257, D-2944, D-2948): the smallest r ≥ `lower` with ringClear(ring, r, r, centre). */
export function naturalRadius(ring: Footprint[], centre: Footprint, lower: number): number {
  return smallest(lower, 100_000, (r) => ringClear(ring, r, r, centre)) ?? 100_000;
}

/** R257's radii. */
export type RingRadii = { r: number; capX: number; capY: number; rx: number; ry: number };

/** R257's Ring, Natural radius, Caps and Aspect rows for the depth-1 footprints `ring` in slot order (§21.2): the natural
 *  radius, capped by 0.13.1's radii from the room (× RING_SHARE with deeper nodes; no width cap below NARROW_WIDTH), the
 *  longer radius cut to ASPECT_MAX × the shorter, and, when a cap left adjacent labels touching, the other radius grown
 *  until they don't, up to its cap (D-2960). */
export function ringRadii(room: Rect, ring: Footprint[], deeper: boolean,
  o: { centre: Footprint; lower: number; size: { width: number; height: number } }): RingRadii {
  const r = naturalRadius(ring, o.centre, o.lower);
  let half = 0, down = 0;
  for (const f of ring) {
    half = Math.max(half, Math.max(f.lw, f.w) / 2);
    down = Math.max(down, f.top, f.bottom + f.lbelow);
  }
  const share = deeper ? RING_SHARE : 1;
  const capX = o.size.width < NARROW_WIDTH ? Infinity : Math.max(0, ((room.r - room.l) / 2 - half) * share);
  const capY = Math.max(0, ((room.b - room.t) / 2 - down) * share);
  let rx = Math.min(r, capX), ry = Math.min(r, capY);
  const cutX = rx < r, cutY = ry < r;
  if (!cutX && !cutY) return { r, capX, capY, rx: r, ry: r };
  // Aspect: the longer radius at most ASPECT_MAX × the shorter.
  let aspectX = false, aspectY = false;
  if (rx > ASPECT_MAX * ry) { rx = ASPECT_MAX * ry; aspectX = true; }
  else if (ry > ASPECT_MAX * rx) { ry = ASPECT_MAX * rx; aspectY = true; }
  // Labels first (D-2960): the radius no cap shortened (both capped: the one the aspect step shortened) grows.
  if (!ringClear(ring, rx, ry)) {
    const growX = cutX && cutY ? aspectX : cutY;
    const growY = cutX && cutY ? aspectY : cutX;
    if (growX) {
      const fy = ry, cap = Number.isFinite(capX) ? capX : 100_000;
      const v = cap > rx ? smallest(rx, cap, (x) => ringClear(ring, x, fy)) : null;
      rx = v ?? (Number.isFinite(capX) ? Math.max(rx, capX) : rx);
    } else if (growY) {
      const fx = rx;
      const v = capY > ry ? smallest(ry, capY, (y) => ringClear(ring, fx, y)) : null;
      ry = v ?? Math.max(ry, capY);
    }
  }
  return { r, capX, capY, rx, ry };
}

/** D-3600: the least distance (px) of the link between a ring's only two notes from the centre's mark. */
const PAIR_CLEAR = 2;

/** D-3600: the radii for a ring's only two notes, linked to each other: the first at the top, the second a third of the way round.
 *  On a narrow canvas the ring is as wide as the second note's name lets it be (the first lies above the centre), then as tall as
 *  the names need; notes further out go above and below it. Only a very wide name leaves no room for the link beside the
 *  centre's mark: the ring is then wider, and the first view may zoom out a little for it. */
export function pairRadii(room: Rect, [first, second]: Footprint[], deeper: boolean,
  o: { centre: Footprint; lower: number; size: { width: number; height: number } }): RingRadii {
  const ring = [first, second, { w: 0, top: 0, bottom: 0, lw: 0, lbelow: 0 }], q = ringRadii(room, ring, deeper, o);
  const wide = ((room.r - room.l) / 2 - Math.max(second.lw, second.w) / 2) / Math.cos(slotAngle(1, 3));
  const asWide = Math.max(q.rx, Math.min(q.r, wide));
  const ry = q.capY > q.ry ? smallest(q.ry, q.capY, (y) => ringClear(ring, asWide, y, o.centre)) ?? q.capY : q.ry;
  // where the link passes the top of the centre's mark it is this share of the second note's x away from the middle
  const share = (ry - o.centre.top) / (1.5 * ry);
  const beside = share > 0 ? (o.centre.w / 2 + PAIR_CLEAR) / share / Math.cos(slotAngle(1, 3)) : 0;
  const rx = Math.max(asWide, Math.min(q.r, beside));
  return { ...q, rx, ry };
}

/** Slice GT (R263, D-3143; contract v1-graph §22.4): above LARGE_FROM drawn nodes the drawing gets AREA_PER_NODE px² each. */
const LARGE_FROM = 150, AREA_PER_NODE = 1500;

/** The area the graph of `n` nodes is laid out on, about the canvas's centre: both sides × k above LARGE_FROM. */
export function drawingArea(n: number, size: { width: number; height: number }): { width: number; height: number } {
  if (n <= LARGE_FROM || size.width <= 0 || size.height <= 0) return size;
  const k = Math.sqrt((AREA_PER_NODE * n) / (size.width * size.height));
  return k <= 1 ? size : { width: Math.round(size.width * k), height: Math.round(size.height * k) };
}
