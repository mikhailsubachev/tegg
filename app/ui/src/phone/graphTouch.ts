// Slice AND-5a (docs/contracts/android-graph.md §4.1…§4.4, §8.4; FR-GRP-01 AC-63, AC-64, FR-GRP-03 AC-12, FR-GRP-06
// AC-13; D-3006, D-3009, D-3018, D-3019, D-3027): touch on the phone's graph. Pure functions, and `installGraphTouch`,
// the only DOM code here: one finger pans, two pinch, a tap selects the nearest mark within 24 px.
import { fitted, zoomAround } from '../graph/canvasInput';
import { screenExtent, type NodeBox, type View } from '../graph/GraphCanvas';
import type { NodeKey } from '../graph/graphModel';
import type { Rect } from '../graph/labels';
import type { Point } from '../graph/layout';
import { LARGE_FROM, LEAST_LARGE } from '../graph/room';
import { ZOOM_MAX, ZOOM_MIN } from '../graph/viewState';

export const TAP_SLOP = 8;
export const TAP_MAX_MS = 500;
export const HIT_RADIUS = 24;
export const FIT_MARGIN = 24;
/** A click within this long after a pointer sequence handled here is that sequence's own click. */
const CLICK_AFTER_MS = 700;

export type Gesture = 'tap' | 'pan' | 'longPress' | 'pinch' | 'multiTap';
export type Pt = { x: number; y: number };
export type HitMark = { key: NodeKey; rect: Rect };
export type Size = { width: number; height: number };

/** §4.1: one gesture from the first `pointerdown` to the last `pointerup`. */
export function classifyGesture(g: { pointers: number; maxMove: number; ms: number }): Gesture {
  if (g.pointers >= 2) return g.maxMove >= TAP_SLOP ? 'pinch' : 'multiTap';
  if (g.maxMove >= TAP_SLOP) return 'pan';
  return g.ms >= TAP_MAX_MS ? 'longPress' : 'tap';
}

/** 0 inside or on the edge of `r`, else the distance to its nearest edge or corner. */
export function rectDistance(p: Pt, r: Rect): number {
  const dx = p.x < r.left ? r.left - p.x : p.x > r.right ? p.x - r.right : 0;
  const dy = p.y < r.top ? r.top - p.y : p.y > r.bottom ? p.y - r.bottom : 0;
  return Math.hypot(dx, dy);
}

/** The nearest mark within `radius`; ties keep the earlier mark (R121's order); null when none is within it. */
export function hitNode(p: Pt, marks: readonly HitMark[], radius = HIT_RADIUS): NodeKey | null {
  let best: NodeKey | null = null;
  let bestD = Infinity;
  for (const m of marks) {
    const d = rectDistance(p, m.rect);
    if (d <= radius && d < bestD) { best = m.key; bestD = d; }
  }
  return best;
}

export function panView(v: View, dx: number, dy: number): View {
  return { ...v, panX: v.panX + dx, panY: v.panY + dy };
}

const clamp = (z: number, min = ZOOM_MIN) => Math.min(ZOOM_MAX, Math.max(min, z));
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Two fingers from `from` to `to` (canvas-local): the zoom follows the fingers' distance, clamped; the layout point
 *  under from's midpoint is drawn under to's midpoint. */
export function pinchView(start: View, from: readonly [Pt, Pt], to: readonly [Pt, Pt], size: Size): View {
  const d0 = dist(from[0], from[1]);
  const zoom = clamp(d0 > 0 ? start.zoom * (dist(to[0], to[1]) / d0) : start.zoom, start.min);
  const a = mid(from[0], from[1]), b = mid(to[0], to[1]);
  const v = zoomAround(start, zoom, a, size);
  return { ...v, panX: v.panX + (b.x - a.x), panY: v.panY + (b.y - a.y) };
}

/** The zoom buttons (§4.3, FR-GRP-01 AC-63): × `f` around the canvas centre, clamped to 25 % (or the fit below it, `min`)…400 %. As `zoomCentre`
 *  but without its 4-decimal rounding, so one step is exactly × 1.25 from a fitted (non-round) zoom. */
export function zoomStep(v: View, f: number, _size: Size): View {
  const z = clamp(v.zoom * f, v.min);
  const k = z / v.zoom;
  return { ...v, zoom: z, panX: k * v.panX, panY: k * v.panY };
}

/** §4.4 (RT-10, D-3035): `positions` as `layout()` returns them (the canvas centre at `size / 2`); the largest zoom ≤
 *  `max` at which every box fits inside the canvas less `margin` a side, never below ZOOM_MIN (LEAST_LARGE above LARGE_FROM nodes, R263); the extent centred. */
export function fitCamera(positions: Map<NodeKey, Point>, boxes: Map<NodeKey, NodeBox>, size: Size, o: { margin?: number; max?: number } = {}): View {
  const margin = o.margin ?? FIT_MARGIN;
  // Slice GT (R263): a graph drawn on a larger area may need less than 25 % to show all of it.
  const least = positions.size > LARGE_FROM ? LEAST_LARGE : ZOOM_MIN;
  const max = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, o.max ?? 1));
  const rel = new Map<NodeKey, Point>();
  for (const [k, p] of positions) rel.set(k, { x: p.x - size.width / 2, y: p.y - size.height / 2 });
  const at = (z: number) => screenExtent(rel, boxes, z);
  const ok = (z: number) => { const e = at(z); return !!e && e.r - e.l <= size.width - 2 * margin && e.b - e.t <= size.height - 2 * margin; };
  let zoom: number;
  if (ok(max)) zoom = max;
  else if (!ok(least)) zoom = least;
  else { let lo = least, hi = max; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } zoom = lo; }
  const e = at(zoom);
  return fitted(e ? { zoom, panX: -(e.l + e.r) / 2, panY: -(e.t + e.b) / 2 } : { zoom, panX: 0, panY: 0 });
}

/** D-3019: a mark whose bottom is lower than `sheetTop − margin` lifts the view by the difference (zoom unchanged). */
export function liftAboveSheet(v: View, markBottom: number, sheetTop: number, margin = 24): View {
  const limit = sheetTop - margin;
  return markBottom > limit ? { ...v, panY: v.panY - (markBottom - limit) } : v;
}

/** §8.4: pointer input on the phone's canvas. Returns the uninstaller. */
export function installGraphTouch(o: {
  svg: () => SVGSVGElement | null;
  view: () => View;
  setView: (v: View) => void;
  marks: () => HitMark[];
  onTap: (key: NodeKey | null) => void;
}): () => void {
  const svg = o.svg();
  if (!svg) return () => {};
  type P = { down: Pt; cur: Pt; client: Pt };
  const pts = new Map<number, P>();
  let g: { t0: number; most: number; maxMove: number; start: View; pinch: { start: View; from: [Pt, Pt]; ids: [number, number] } | null } | null = null;
  let handledAt = -Infinity;
  let handledPt: Pt = { x: NaN, y: NaN };
  const local = (e: PointerEvent): Pt => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const size = (): Size => ({ width: svg.clientWidth || svg.getBoundingClientRect().width, height: svg.clientHeight || svg.getBoundingClientRect().height });

  const down = (e: PointerEvent) => {
    const p = local(e);
    if (!g) g = { t0: performance.now(), most: 0, maxMove: 0, start: o.view(), pinch: null };
    pts.set(e.pointerId, { down: p, cur: p, client: { x: e.clientX, y: e.clientY } });
    g.most = Math.max(g.most, pts.size);
    try { svg.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer may not be capturable */ }
    if (pts.size === 2 && !g.pinch) {
      const [[ia, a], [ib, b]] = [...pts.entries()];
      g.pinch = { start: o.view(), from: [a.cur, b.cur], ids: [ia, ib] };
    }
  };
  const move = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p || !g) return;
    e.preventDefault();
    p.cur = local(e);
    p.client = { x: e.clientX, y: e.clientY };
    g.maxMove = Math.max(g.maxMove, dist(p.cur, p.down));
    if (g.pinch) {
      const a = pts.get(g.pinch.ids[0]), b = pts.get(g.pinch.ids[1]);
      if (a && b) o.setView(pinchView(g.pinch.start, g.pinch.from, [a.cur, b.cur], size()));
      return;
    }
    if (g.most === 1 && g.maxMove >= TAP_SLOP) o.setView(panView(g.start, p.cur.x - p.down.x, p.cur.y - p.down.y));
  };
  const up = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p || !g) return;
    pts.delete(e.pointerId);
    // Lifting one finger ends the pinch; the other doesn't pan until it goes down again.
    if (g.pinch && (e.pointerId === g.pinch.ids[0] || e.pointerId === g.pinch.ids[1])) g.pinch = null;
    if (pts.size > 0) return;
    const kind = classifyGesture({ pointers: g.most, maxMove: g.maxMove, ms: performance.now() - g.t0 });
    g = null;
    handledAt = performance.now();
    handledPt = { x: e.clientX, y: e.clientY };
    if (kind === 'tap' && e.type === 'pointerup') o.onTap(hitNode(p.client, o.marks()));
  };
  // The click that follows a sequence handled here is that sequence's: dropped wherever it lands (a tap that opens the
  // preview sheet must not click the sheet's button drawn under the finger). A bare click (TalkBack's activation)
  // reaches the node's own handler.
  const click = (e: MouseEvent) => {
    // Only the click the browser makes from that sequence: soon after it, where the finger lifted.
    if (performance.now() - handledAt < CLICK_AFTER_MS && dist({ x: e.clientX, y: e.clientY }, handledPt) <= TAP_SLOP) {
      handledAt = -Infinity;
      e.stopPropagation();
      e.preventDefault();
    }
  };
  const ctx = (e: Event) => e.preventDefault();
  svg.addEventListener('pointerdown', down);
  svg.addEventListener('pointermove', move, { passive: false });
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  window.addEventListener('click', click, true);
  svg.addEventListener('contextmenu', ctx);
  return () => {
    svg.removeEventListener('pointerdown', down);
    svg.removeEventListener('pointermove', move);
    svg.removeEventListener('pointerup', up);
    svg.removeEventListener('pointercancel', up);
    window.removeEventListener('click', click, true);
    svg.removeEventListener('contextmenu', ctx);
  };
}
