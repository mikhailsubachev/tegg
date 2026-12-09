// Slice G1 (docs/contracts/v1-graph.md §4; ADR 0004, D-913): the layout of the full view, pure over d3-force: seeded,
// the centre pinned at the canvas centre, run to rest synchronously; with `previous`, surviving nodes stay where they
// were and new ones start next to their first kept neighbour. Slice GR-1 (§19.4.3; R245; D-2835, D-2852, D-2853): up
// to 14 drawn nodes the depth-1 nodes sit on a ring; no two marks closer than MARK_GAP.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { sortKey, type GraphModel, type ModelNode, type NodeKey } from './graphModel';
import { collideRadius, markBox, markMode, MARK_GAP } from './marks';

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
/** §19.4.3: free nodes stay this far outside the ring. */
const RING_CLEAR = 24;
/** §19.4.3: at most this many separation passes. */
const PASSES = 50;

/** Force settings; the panel (slice G2, D-1031) draws a tighter picture than the full view above 14 nodes. */
export type LayoutOpts = {
  /** Default 140 (§19.4.3): longer links above 14 drawn nodes. */
  distance?: number;
  /** Default −520 (§19.4.3): stronger repulsion. */
  charge?: number;
  /** Slice G2 (D-1031): keep every force-placed node's box inside the canvas with `margin`, pulled towards the centre
   *  line (`squeeze`, the narrow panel), so the first paint fits at 100 % whenever it can. Ring nodes are not moved. */
  bounds?: { margin: number; box: (key: NodeKey) => { w: number; top: number; bottom: number }; squeeze?: number };
  ringRadius?: (n: number, maxDiameter: number) => number;
  /** The marks' scale (pill heights, §19.4.1); default `full`, whose boxes contain the panel's. */
  scale?: 'full' | 'panel';
};

/** §19.4.3: the ring's smallest radius. */
export const RING_MIN = 110;
/** §19.4.3: the ring's radius for n depth-1 nodes: max(RING_MIN, (maxDiameter + MARK_GAP) / (2·sin(π / n))) (n ≥ 2);
 *  RING_MIN for n = 1. */
export function ringRadius(n: number, maxDiameter: number): number {
  if (n <= 1) return RING_MIN;
  return Math.max(RING_MIN, (maxDiameter + MARK_GAP) / (2 * Math.sin(Math.PI / n)));
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** R121: depth, then vault-wide degree descending, then sort key. */
const positionCmp = (a: ModelNode, b: ModelNode) => a.node.depth - b.node.depth || b.node.degree - a.node.degree || byCode(a.sortKey, b.sortKey);

/** The gap between two mark boxes along the axes (the AABB gap of FR-GRP-01 AC-54). */
const boxGap = (a: SimNode, b: SimNode) => Math.max(Math.abs(a.x! - b.x!) - (a.w + b.w) / 2, Math.abs(a.y! - b.y!) - (a.h + b.h) / 2);

export function layout(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>, opts: LayoutOpts = {}): Map<NodeKey, Point> {
  const distance = opts.distance ?? 140, charge = opts.charge ?? -520;
  const scale = opts.scale ?? 'full';
  const radiusOf = opts.ringRadius ?? ringRadius;
  const cx = size.width / 2, cy = size.height / 2;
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
  const placed = new Map<NodeKey, Point>();
  const nodes: SimNode[] = [];
  const sim = (n: ModelNode): SimNode => {
    const b = markBox(n, scale);
    return { key: n.key, r: collideRadius(n, scale), w: b.w, h: b.h, anchor: false };
  };
  const pin = (s: SimNode, p: Point, anchor: boolean) => { s.x = s.fx = p.x; s.y = s.fy = p.y; s.anchor = anchor; };

  // The ring (§19.4.3): up to 14 drawn nodes, the depth-1 nodes in R121's order, clockwise from the top.
  const ones = tiles ? model.nodes.filter((n) => n.node.depth === 1).sort(positionCmp) : [];
  // The largest collide diameter less the gap's share: adjacent ring marks end up as far apart as two collide circles.
  const maxD = ones.reduce((m, n) => Math.max(m, 2 * collideRadius(n, scale) - MARK_GAP), 0);
  const R = ones.length ? radiusOf(ones.length, maxD) : 0;
  const ringAt = new Map<NodeKey, Point>(ones.map((n, k) => {
    const a = (-90 + (k * 360) / ones.length) * (Math.PI / 180);
    return [n.key, { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) }];
  }));

  const ordered = [...model.nodes].sort((a, b) => a.node.depth - b.node.depth);
  ordered.forEach((n, i) => {
    const s = sim(n);
    const old = previous?.get(n.key);
    const ring = ringAt.get(n.key);
    if (n.centre) pin(s, { x: cx, y: cy }, true);
    else if (ring) pin(s, ring, true); // a new depth-1 node re-spaces the ring (D-2852): `previous` is ignored for it
    else if (old) { pin(s, old, false); s.kept = true; }
    else {
      // A new node starts next to its first placed neighbour (D-913), else on a ring by depth.
      const near = (neighbours.get(n.key) ?? []).map((k) => placed.get(k)).find((p) => !!p);
      const angle = rnd() * 2 * Math.PI;
      const dist = near ? (distance * 6) / 11 : distance * Math.max(1, n.node.depth) + 4 * i;
      const from = near ?? { x: cx, y: cy };
      s.x = from.x + Math.cos(angle) * dist;
      s.y = from.y + Math.sin(angle) * dist;
      // Outside the ring from the start (FR-GRP-01 AC-52 (2)).
      if (R && Math.hypot(s.x - cx, s.y - cy) < R + RING_CLEAR) {
        const d = Math.hypot(s.x - cx, s.y - cy) || 1;
        s.x = cx + ((s.x - cx) / d) * (R + RING_CLEAR + 4 * i);
        s.y = cy + ((s.y - cy) / d) * (R + RING_CLEAR + 4 * i);
      }
    }
    placed.set(n.key, { x: s.x!, y: s.y! });
    nodes.push(s);
  });
  const index = new Map(nodes.map((n) => [n.key, n]));
  const links: SimulationLinkDatum<SimNode>[] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (a && b) links.push({ source: index.get(a.key)!, target: index.get(b.key)! });
  }
  const b = opts.bounds;
  const clamp = () => {
    for (const n of nodes) {
      if (n.fx !== undefined && n.fx !== null) continue;
      if (R) {
        const d = Math.hypot(n.x! - cx, n.y! - cy);
        if (d < R + RING_CLEAR) {
          const ux = d ? (n.x! - cx) / d : 0, uy = d ? (n.y! - cy) / d : -1;
          n.x = cx + ux * (R + RING_CLEAR);
          n.y = cy + uy * (R + RING_CLEAR);
        }
      }
      if (!b) continue;
      const box = b.box(n.key);
      const lo = b.margin + box.w / 2, hi = size.width - b.margin - box.w / 2;
      const top = b.margin + box.top, bottom = size.height - b.margin - box.bottom;
      if (lo <= hi) n.x = Math.min(hi, Math.max(lo, n.x!)); else n.x = cx;
      if (top <= bottom) n.y = Math.min(bottom, Math.max(top, n.y!)); else n.y = cy;
    }
  };
  if (nodes.some((n) => n.fx === undefined)) {
    clamp();
    const f = forceSimulation(nodes)
      .randomSource(rnd)
      .force('link', forceLink(links).distance(distance).strength(0.6))
      .force('charge', forceManyBody().strength(charge).distanceMax(500))
      .force('collide', forceCollide<SimNode>((d) => d.r).strength(1).iterations(3))
      .stop();
    if (b?.squeeze) f.force('x', forceX<SimNode>(cx).strength(b.squeeze)).force('y', forceY<SimNode>(cy).strength(b.squeeze / 6));
    for (let i = 0; i < TICKS; i++) { f.tick(); clamp(); }
  }
  for (const n of nodes) { n.x = n.fx ?? n.x; n.y = n.fy ?? n.y; if (!n.anchor) { n.fx = undefined; n.fy = undefined; } }
  separate(nodes, clamp);
  return new Map(nodes.map((n) => [n.key, { x: n.x!, y: n.y! }]));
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
