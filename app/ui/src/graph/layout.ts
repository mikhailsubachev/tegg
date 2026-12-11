// Slice G1 (docs/contracts/v1-graph.md §4; ADR 0004, D-913): the layout of the full view, pure over d3-force: seeded,
// the centre pinned at the canvas centre, run to rest synchronously; with `previous`, surviving nodes stay where they
// were and new ones start next to their first kept neighbour. Slice GR-1 (§19.4.3; R245; D-2835, D-2852, D-2853): up
// to 14 drawn nodes the depth-1 nodes sit on a ring; no two marks closer than MARK_GAP. Slice GP (§20.4; R254; D-2912,
// D-2922, D-2923): one room rule in every view: every footprint (mark and label) inside the canvas less the margin, the
// ring an ellipse, the fill step and a separation of the footprints, so the first paint is at 100 %.
import { forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { sortKey, type GraphModel, type ModelNode, type NodeKey } from './graphModel';
import { collideRadius, markMode, MARK_GAP } from './marks';
import { FILL_FROM, footprint, footRect, markRect, ringRadii, roomOf, ROOM_MARGIN, type Footprint, type Rect, type RingRadii } from './room';

export type Point = { x: number; y: number };

/** `anchor`: the centre and the ring's nodes, which never move (§19.4.3); a node kept from `previous` is pinned during
 *  the simulation (D-913) but may still be pushed apart by the separation pass. */
export type SimNode = SimulationNodeDatum & { key: NodeKey; r: number; w: number; h: number; anchor: boolean; kept?: boolean };

/** A small deterministic generator (LCG), so the same graph at the same size gives the same picture (D-913). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const TICKS = 300;
/** NFR-PERF-11: up to TICKS_UP_TO drawn nodes the simulation runs TICKS ticks; above, fewer to the same rest (alpha 1 to
 *  d3's alphaMin 0.001), TICKS · (TICKS_UP_TO / n)², never fewer than MIN_TICKS, so a larger graph never costs more than
 *  one of TICKS_UP_TO nodes (the 150-node hub: 60 ticks). Seeded and deterministic as before (D-913). */
const TICKS_UP_TO = 60, MIN_TICKS = 60;
const ticksFor = (n: number) => (n <= TICKS_UP_TO ? TICKS : Math.max(MIN_TICKS, Math.round(TICKS * (TICKS_UP_TO / n) ** 2)));
/** §19.4.3: free nodes stay this far outside the ring. */
const RING_CLEAR = 24;
/** §19.4.3: at most this many separation passes. */
const PASSES = 50;

/** Force settings (§20.4.2); the panel (slice G2, D-1031) passes shorter links and a weaker charge above 14 nodes. */
export type LayoutOpts = {
  /** Default 140 (§19.4.3); the panel 72. */
  distance?: number;
  /** Default −520 (§19.4.3); the panel −150. */
  charge?: number;
  /** The marks' scale (pill heights, §19.4.1); default `full`. */
  scale?: 'full' | 'panel';
  /** The room's margin; default ROOM_MARGIN[scale] (R254). */
  margin?: number;
  /** Slice GL (§21.4.1), tests only: 'auto' (default), 'never' or 'always' run the fill step's fallback to the room. */
  fallback?: 'auto' | 'never' | 'always';
};

/** §19.4.3: the ring's smallest radius (kept for `layoutAmong`, GR-2). */
export const RING_MIN = 110;
/** §19.4.3: a circle's radius for n nodes: max(RING_MIN, (maxDiameter + MARK_GAP) / (2·sin(π / n))) (n ≥ 2); RING_MIN
 *  for n = 1. Since slice GP the graph's ring is an ellipse (`room.ringRadii`); this stays for `layoutAmong` (GR-2). */
export function ringRadius(n: number, maxDiameter: number): number {
  if (n <= 1) return RING_MIN;
  return Math.max(RING_MIN, (maxDiameter + MARK_GAP) / (2 * Math.sin(Math.PI / n)));
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** R121: depth, then vault-wide degree descending, then sort key. */
const positionCmp = (a: ModelNode, b: ModelNode) => a.node.depth - b.node.depth || b.node.degree - a.node.degree || byCode(a.sortKey, b.sortKey);

/** The gap between two mark boxes along the axes (the AABB gap of FR-GRP-01 AC-54). */
const boxGap = (a: SimNode, b: SimNode) => Math.max(Math.abs(a.x! - b.x!) - (a.w + b.w) / 2, Math.abs(a.y! - b.y!) - (a.h + b.h) / 2);

/** A node of the GP layout: its footprint and whether it may move. */
type RoomNode = SimulationNodeDatum & { key: NodeKey; r: number; f: Footprint; fixed: boolean; kept: boolean; ring: boolean; order: number };

/** §20.4.2, §20.4.3 (R254; D-2912, D-2922, D-2923, D-913): positions in canvas coordinates. */
export function layout(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>, opts: LayoutOpts = {}): Map<NodeKey, Point> {
  const distance = opts.distance ?? 140, charge = opts.charge ?? -520;
  const scale = opts.scale ?? 'full';
  const margin = opts.margin ?? ROOM_MARGIN[scale];
  // The layout runs in the centre's frame (the canvas centre at 0, 0) and moves to canvas coordinates at the end: d3's
  // many-body quadtree and the float sums depend on absolute coordinates, so in canvas coordinates an odd canvas side
  // (a centre on a half pixel) gave another picture than its even neighbour (FR-GRP-01 AC-64 on Chromium's 635 px
  // canvas against WebKit's 636 px). Seeded and deterministic as before (D-913).
  const ox = size.width / 2, oy = size.height / 2;
  const canvasRoom = roomOf(size, margin);
  const room: Rect = { l: canvasRoom.l - ox, t: canvasRoom.t - oy, r: canvasRoom.r - ox, b: canvasRoom.b - oy };
  const cx = 0, cy = 0;
  if (previous) previous = new Map([...previous].map(([k, v]) => [k, { x: v.x - ox, y: v.y - oy }]));
  const tiles = markMode(model.nodes.length) === 'tile';
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n]));
  const neighbours = new Map<NodeKey, NodeKey[]>();
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (!a || !b) continue;
    neighbours.set(a.key, [...(neighbours.get(a.key) ?? []), b.key]);
    neighbours.set(b.key, [...(neighbours.get(b.key) ?? []), a.key]);
  }
  const rnd = seeded(0x7e99);
  const foot = new Map(model.nodes.map((n) => [n.key, footprint(n, scale)]));

  // Rule 4 (AF-2): up to 14 drawn nodes the depth-1 nodes in R121's order, clockwise from the top, on one ellipse.
  const ones = tiles ? model.nodes.filter((n) => n.node.depth === 1).sort(positionCmp) : [];
  const deeper = tiles && model.nodes.some((n) => n.node.depth >= 2);
  const { rx, ry } = ones.length ? ringRadii(room, ones.map((n) => foot.get(n.key)!), deeper) : { rx: 0, ry: 0 };
  const ringAt = new Map<NodeKey, Point>(ones.map((n, k) => {
    const a = (-90 + (k * 360) / ones.length) * (Math.PI / 180);
    return [n.key, { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }];
  }));
  // Free nodes keep outside the ellipse grown by RING_CLEAR (rule 5).
  const erx = rx + RING_CLEAR, ery = ry + RING_CLEAR;
  const outside = (n: RoomNode) => {
    if (!ones.length) return;
    const dx = n.x! - cx, dy = n.y! - cy;
    const e = (dx / erx) ** 2 + (dy / ery) ** 2;
    if (e >= 1) return;
    if (e < 1e-9) { n.y = cy - ery; return; }
    const k = 1 / Math.sqrt(e);
    n.x = cx + dx * k; n.y = cy + dy * k;
  };

  const rankOf = new Map([...model.nodes].sort(positionCmp).map((n, i) => [n.key, i]));
  const placed = new Map<NodeKey, Point>();
  const nodes: RoomNode[] = [];
  const ordered = [...model.nodes].sort((a, b) => a.node.depth - b.node.depth);
  ordered.forEach((n, i) => {
    const f = foot.get(n.key)!;
    const s: RoomNode = { key: n.key, r: collideRadius(n, scale), f, fixed: false, kept: false, ring: false, order: rankOf.get(n.key)! };
    const old = previous?.get(n.key);
    const ring = ringAt.get(n.key);
    const pin = (p: Point) => { s.x = s.fx = p.x; s.y = s.fy = p.y; s.fixed = true; };
    if (n.centre) pin({ x: cx, y: cy });
    else if (ring) { pin(ring); s.ring = true; } // a new depth-1 node re-spaces the ring (D-2852): `previous` is ignored for it
    else if (old) { pin(old); s.kept = true; }
    else {
      // A new node starts next to its first placed neighbour (D-913), else on a ring by depth.
      const near = (neighbours.get(n.key) ?? []).map((k) => placed.get(k)).find((p) => !!p);
      const angle = rnd() * 2 * Math.PI;
      const dist = near ? (distance * 6) / 11 : distance * Math.max(1, n.node.depth) + 4 * i;
      const from = near ?? { x: cx, y: cy };
      s.x = from.x + Math.cos(angle) * dist;
      s.y = from.y + Math.sin(angle) * dist;
      outside(s);
    }
    placed.set(n.key, { x: s.x!, y: s.y! });
    nodes.push(s);
  });
  const index = new Map(nodes.map((n) => [n.key, n]));
  const links: SimulationLinkDatum<RoomNode>[] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (a && b) links.push({ source: index.get(a.key)!, target: index.get(b.key)! });
  }
  /** Rule 3 and rule 5: free nodes inside the room (their footRect) and outside the ellipse. */
  const clamp = () => {
    for (const n of nodes) {
      if (n.fixed) continue;
      outside(n);
      inRoom(n, room);
    }
  };
  const free = nodes.filter((n) => !n.fixed);
  if (free.length) {
    const f = forceSimulation(nodes)
      .randomSource(rnd)
      .force('link', forceLink(links).distance(distance).strength(0.6))
      .force('charge', forceManyBody().strength(charge).distanceMax(500))
      .force('collide', forceCollide<RoomNode>((d) => d.r).strength(1).iterations(3))
      .stop();
    // To rest in `ticks` ticks (TICKS's default decay up to TICKS_UP_TO nodes).
    const ticks = ticksFor(nodes.length);
    f.alphaDecay(1 - Math.pow(f.alphaMin(), 1 / ticks));
    for (let i = 0; i < ticks; i++) { f.tick(); for (const n of free) outside(n); }
  }
  for (const n of nodes) { n.x = n.fx ?? n.x; n.y = n.fy ?? n.y; n.fx = undefined; n.fy = undefined; n.vx = 0; n.vy = 0; }
  // Rule 7: the fill step on fresh layouts with FILL_FROM or more drawn nodes.
  const fresh = !previous || ![...previous.keys()].some((k) => index.has(k));
  if (fresh && nodes.length >= FILL_FROM) fill(nodes, room, cx, cy);
  clamp();
  // Rule 8: room for every label where the room allows it, and marks MARK_GAP apart.
  settle(nodes, room, cx, cy, (x, y) => !ones.length || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1);
  return new Map(nodes.map((n) => [n.key, { x: n.x! + ox, y: n.y! + oy }]));
}

/** Keeps a node's footRect inside `room` (centred when it doesn't fit). */
function inRoom(n: RoomNode, room: Rect) {
  const half = Math.max(n.f.w, n.f.lw) / 2;
  const lo = room.l + half, hi = room.r - half;
  n.x = lo <= hi ? Math.min(hi, Math.max(lo, n.x!)) : (room.l + room.r) / 2;
  const top = room.t + n.f.top, bottom = room.b - n.f.bottom - n.f.lbelow;
  n.y = top <= bottom ? Math.min(bottom, Math.max(top, n.y!)) : (room.t + room.b) / 2;
}

/** Rule 7: stretches the free nodes about the centre, each half-axis by its own factor, until the union of footRects
 *  reaches the room's edge on each side that has a free node (never shrinks). */
function fill(nodes: RoomNode[], room: Rect, cx: number, cy: number) {
  const free = nodes.filter((n) => !n.fixed);
  const side = (pick: (n: RoomNode) => number, reach: (n: RoomNode) => number, edge: number, apply: (n: RoomNode, k: number) => void) => {
    let k = Infinity;
    for (const n of free) {
      const d = pick(n);
      if (d <= 0.5) continue;
      k = Math.min(k, (edge - reach(n)) / d);
    }
    if (!Number.isFinite(k) || k <= 1) return;
    for (const n of free) if (pick(n) > 0) apply(n, k);
  };
  const half = (n: RoomNode) => Math.max(n.f.w, n.f.lw) / 2;
  side((n) => n.x! - cx, half, room.r - cx, (n, k) => { n.x = cx + (n.x! - cx) * k; });
  side((n) => cx - n.x!, half, cx - room.l, (n, k) => { n.x = cx - (cx - n.x!) * k; });
  side((n) => n.y! - cy, (n) => n.f.bottom + n.f.lbelow, room.b - cy, (n, k) => { n.y = cy + (n.y! - cy) * k; });
  side((n) => cy - n.y!, (n) => n.f.top, cy - room.t, (n, k) => { n.y = cy - (cy - n.y!) * k; });
}

const CELL = 64;
/** The search step of `settle` (px) and its angular spacing along a search circle (px of arc). */
const STEP = 4, ARC = 6;
/** How far `settle` looks for room for a whole footprint before it settles for room for the mark (px). */
const SEARCH = 200;

/** A 64 px bucket grid of rectangles (NFR-PERF-11): numeric cell keys, no allocation per query. */
class Buckets {
  private cells = new Map<number, Rect[]>();
  private static key(x: number, y: number) { return (x + 32768) * 65536 + (y + 32768); }
  add(r: Rect) {
    for (let x = Math.floor(r.l / CELL), x1 = Math.floor(r.r / CELL); x <= x1; x++) {
      for (let y = Math.floor(r.t / CELL), y1 = Math.floor(r.b / CELL); y <= y1; y++) {
        const k = Buckets.key(x, y), l = this.cells.get(k);
        if (l) l.push(r); else this.cells.set(k, [r]);
      }
    }
  }
  /** Whether the rectangle (l, t, r, b) comes closer than `gap` to a stored rectangle. */
  near(l: number, t: number, r: number, b: number, gap: number): boolean {
    const gl = l - gap, gt = t - gap, gr = r + gap, gb = b + gap;
    for (let x = Math.floor(gl / CELL), x1 = Math.floor(gr / CELL); x <= x1; x++) {
      for (let y = Math.floor(gt / CELL), y1 = Math.floor(gb / CELL); y <= y1; y++) {
        const list = this.cells.get(Buckets.key(x, y));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i];
          if (o.l < gr && gl < o.r && o.t < gb && gt < o.b) return true;
        }
      }
    }
    return false;
  }
}

/** Rule 8 (§20.4.3): a deterministic placement in R121's order. Fixed nodes (the centre, the ring, kept nodes) stay;
 *  each free node keeps its position when its footRect (mark and label) is inside the room and at least MARK_GAP from
 *  every placed footRect, else it takes the nearest position that is (searched on circles of growing radius, outward
 *  first); when the room has no such place, the nearest position whose mark keeps MARK_GAP from every placed mark
 *  (FR-GRP-01 AC-54), its label then left to the label plan (R243). `ok` adds the ellipse rule (rule 5). The
 *  candidate tests work on numbers (no rectangle per candidate; NFR-PERF-11), with the same bounds as `footRect` and
 *  `markRect`. */
function settle(nodes: RoomNode[], room: Rect, cx: number, cy: number, ok: (x: number, y: number) => boolean) {
  const feet = new Buckets(), marks = new Buckets();
  const gap = MARK_GAP + 0.01;
  const put = (n: RoomNode) => { const p = { x: n.x!, y: n.y! }; feet.add(footRect(p, n.f)); marks.add(markRect(p, n.f)); };
  for (const n of nodes) if (n.fixed) put(n);
  const free = nodes.filter((n) => !n.fixed).sort((a, b) => a.order - b.order);
  const maxR = Math.hypot(room.r - room.l, room.b - room.t);
  const rl = room.l - 0.01, rr = room.r + 0.01, rt = room.t - 0.01, rb = room.b + 0.01;
  for (const n of free) {
    const f = n.f;
    // footRect's and markRect's extents about the node's position (room.ts).
    const fh = f.lw <= 0 ? f.w / 2 : Math.max(f.w, f.lw) / 2, fb = f.lw <= 0 ? f.bottom : f.bottom + f.lbelow, mh = f.w / 2;
    const inside = (x: number, y: number) => x - fh >= rl && x + fh <= rr && y - f.top >= rt && y + fb <= rb;
    const footFree = (x: number, y: number) => inside(x, y) && ok(x, y) && !feet.near(x - fh, y - f.top, x + fh, y + fb, gap);
    const markFree = (x: number, y: number) => inside(x, y) && ok(x, y) && !marks.near(x - mh, y - f.top, x + mh, y + f.bottom, gap);
    const markOnly = (x: number, y: number) => inside(x, y) && !marks.near(x - mh, y - f.top, x + mh, y + f.bottom, gap);
    const best = search(n.x!, n.y!, cx, cy, footFree, SEARCH) ?? search(n.x!, n.y!, cx, cy, markFree, maxR) ?? search(n.x!, n.y!, cx, cy, markOnly, maxR);
    if (best) { n.x = best.x; n.y = best.y; }
    put(n);
  }
}

/** `settle`'s search: (x0, y0) when it passes `test`, else the first passing point on circles of growing radius (STEP
 *  apart, up to `reach`), each from the outward direction first, then alternately either side of it. */
function search(x0: number, y0: number, cx: number, cy: number, test: (x: number, y: number) => boolean, reach: number): Point | null {
  if (test(x0, y0)) return { x: x0, y: y0 };
  const out = Math.atan2(y0 - cy, x0 - cx) || 0;
  const co = Math.cos(out), so = Math.sin(out);
  for (let r = STEP; r <= reach; r += STEP) {
    const k = Math.max(8, Math.ceil((2 * Math.PI * r) / ARC));
    const { c, s } = turns(k);
    for (let i = 0; i < k; i++) {
      // The direction `out` turned by the i-th step (cos and sin of a sum).
      const x = x0 + r * (co * c[i] - so * s[i]), y = y0 + r * (so * c[i] + co * s[i]);
      if (test(x, y)) return { x, y };
    }
  }
  return null;
}

/** The cos and sin of the k turns j·2π/k that `search` tries on a circle, in its order (j = 0, 1, −1, 2, −2, …); kept. */
const TURNS = new Map<number, { c: Float64Array; s: Float64Array }>();
function turns(k: number): { c: Float64Array; s: Float64Array } {
  let t = TURNS.get(k);
  if (!t) {
    t = { c: new Float64Array(k), s: new Float64Array(k) };
    for (let i = 0; i < k; i++) {
      const j = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      t.c[i] = Math.cos((j * 2 * Math.PI) / k); t.s[i] = Math.sin((j * 2 * Math.PI) / k);
    }
    TURNS.set(k, t);
  }
  return t;
}

/** §19.4.3: a deterministic separation pass over pairs in sort-key order (the nodes' order) that pushes free nodes
 *  apart along their centre line until every pair of mark boxes is at least MARK_GAP apart (FR-GRP-01 AC-54); fixed
 *  nodes (the centre, the ring, nodes kept from `previous`, FR-GRP-01 AC-20) never move; at most PASSES passes. */
export function separate(nodes: SimNode[], clamp: () => void) {
  const order = [...nodes].sort((a, b) => byCode(a.key, b.key));
  const need = MARK_GAP + 0.01;
  for (let pass = 0; pass < PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < order.length; i++) {
      const a = order[i];
      for (let j = i + 1; j < order.length; j++) {
        const c = order[j];
        const fa = a.anchor || !!a.kept, fc = c.anchor || !!c.kept;
        if (fa && fc) continue;
        if (boxGap(a, c) >= MARK_GAP) continue;
        let dx = c.x! - a.x!, dy = c.y! - a.y!;
        let d = Math.hypot(dx, dy);
        if (d < 1e-6) { const ang = ((i * 7 + j * 13) % 360) * (Math.PI / 180); dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
        const ux = dx / d, uy = dy / d;
        // The distance t along the centre line that opens the gap on one axis.
        const tx = Math.abs(ux) > 1e-9 ? ((a.w + c.w) / 2 + need - Math.abs(c.x! - a.x!)) / Math.abs(ux) : Infinity;
        const ty = Math.abs(uy) > 1e-9 ? ((a.h + c.h) / 2 + need - Math.abs(c.y! - a.y!)) / Math.abs(uy) : Infinity;
        const t = Math.max(0, Math.min(tx, ty));
        if (!(t > 0) || !Number.isFinite(t)) continue;
        const ka = fa ? 0 : fc ? 1 : 0.5, kc = fc ? 0 : fa ? 1 : 0.5;
        a.x = a.x! - ux * t * ka; a.y = a.y! - uy * t * ka;
        c.x = c.x! + ux * t * kc; c.y = c.y! + uy * t * kc;
        moved = true;
      }
    }
    clamp();
    if (!moved) break;
  }
}

// ------------------------------------------------------------------------------------------------ slice GL stubs
// Slice GL (docs/contracts/v1-graph.md §21.3, §21.4; R258, R259; D-2944…D-2972): names and signatures only, so the red
// tests compile and fail on behaviour. The build replaces these bodies.

/** R259, D-2951: heavy = drawn degree ≥ HEAVY_MIN_LINKS and among the first max(1, ⌈HEAVY_SHARE × (N − 1)⌉). */
export const HEAVY_MIN_LINKS = 6;
export const HEAVY_SHARE = 0.1;
/** R259, D-2952: repulsion × min(CHARGE_MAX, √d) in hub mode. */
export const CHARGE_MAX = 4;
/** R259, D-2952: link length factors and strengths in hub mode; LINK_STRENGTH is 0.13.1's strength of every link. */
export const HUB_LINK = 2.5;
export const LEAF_LINK = 0.6;
export const LEAF_STRENGTH = 0.9;
export const LINK_STRENGTH = 0.6;
/** R259, D-2953: HUB_ARC = HUB_ARC_SHARE × distance per heavy depth-1 node. */
export const HUB_ARC_SHARE = 2.2;

/** §21.3: each drawn node's drawn degree. Stub. */
export function drawnDegrees(_model: GraphModel): Map<NodeKey, number> {
  throw new Error('drawnDegrees: not implemented (slice GL)');
}
/** §21.3, R258 Heavy (D-2951). Stub: no heavy node. */
export function heavyNodes(_model: GraphModel): NodeKey[] {
  return [];
}
export type ForceLink = { a: NodeKey; b: NodeKey; distance: number; strength: number };
/** §21.3: the simulation's settings for a model and options. */
export type ForceConfig = {
  hubMode: boolean;
  heavy: NodeKey[];
  distance: number;
  charge: number;
  strength: Map<NodeKey, number>;
  links: ForceLink[];
  collide: Map<NodeKey, number>;
  ticks: number;
};
/** §21.3. Stub. */
export function forceConfig(_model: GraphModel, _opts?: LayoutOpts): ForceConfig {
  throw new Error('forceConfig: not implemented (slice GL)');
}
/** §21.4.1: which room the fill step used. */
export type LayoutFill = 'none' | 'capped' | 'room';
export type LayoutInfo = {
  fill: LayoutFill;
  hubMode: boolean;
  heavy: NodeKey[];
  ring: (RingRadii & { slots: NodeKey[] }) | null;
  hubRing: { radius: number; slots: NodeKey[] } | null;
};
/** §21.4.1. Stub: today's positions and an empty report. */
export function layoutWithInfo(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>,
  opts: LayoutOpts = {}): { positions: Map<NodeKey, Point>; info: LayoutInfo } {
  return { positions: layout(model, size, previous, opts), info: { fill: 'none', hubMode: false, heavy: [], ring: null, hubRing: null } };
}
