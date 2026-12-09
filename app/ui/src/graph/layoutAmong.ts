// Slice GR-2 (docs/contracts/v1-views.md part six §57.3; R247; D-2841, D-2867, D-2868, D-2890; v1-graph §19.4.3): the
// layout of a Graph display on a type-page view, pure over d3-force: seeded with v1-graph's LCG (seed 0x7e99),
// synchronous, no centre and no `previous` (CP-5). The linked results are one force-directed cluster centred on the
// canvas centre; the unlinked results sit on one circle around it, in the view's order, the first at the top and
// clockwise (D-2867). Every mark is at least MARK_GAP from every other (v1-graph §19.4.3).
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum } from 'd3-force';
import { sortKey, type GraphModel, type NodeKey } from './graphModel';
import { collideRadius, markBox, MARK_GAP } from './marks';
import { ringRadius, seeded, separate, type Point, type SimNode } from './layout';

/** §57.3 forces. */
const DISTANCE = 140, CHARGE = -520, CENTRE_PULL = 0.06, TICKS = 300;
/** §57.3 (D-2867): the unlinked circle stays this far outside the cluster. */
const UNLINKED_CLEAR = 48;

export type AmongLayoutOpts = { scale?: 'full' | 'panel' };

/** `model.nodes` are in the view's order (`amongModel`); positions are keyed by node key. */
export function layoutAmong(model: GraphModel, size: { width: number; height: number }, opts: AmongLayoutOpts = {}): Map<NodeKey, Point> {
  const scale = opts.scale ?? 'full';
  const cx = size.width / 2, cy = size.height / 2;
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n]));
  const linkedKeys = new Set<NodeKey>();
  const pairs: [NodeKey, NodeKey][] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (!a || !b || a.key === b.key) continue;
    linkedKeys.add(a.key); linkedKeys.add(b.key);
    pairs.push([a.key, b.key]);
  }
  const out = new Map<NodeKey, Point>();
  const rnd = seeded(0x7e99);

  // 1. The linked results: d3-force over them only, initial positions from the seed in the view's order.
  const linked = model.nodes.filter((n) => linkedKeys.has(n.key));
  let rLinked = 0;
  if (linked.length) {
    const nodes: SimNode[] = linked.map((n) => {
      const b = markBox(n, scale);
      const angle = rnd() * 2 * Math.PI, dist = DISTANCE * (0.5 + rnd());
      return { key: n.key, r: collideRadius(n, scale), w: b.w, h: b.h, anchor: false, x: cx + Math.cos(angle) * dist, y: cy + Math.sin(angle) * dist };
    });
    const index = new Map(nodes.map((n) => [n.key, n]));
    const links: SimulationLinkDatum<SimNode>[] = pairs.map(([a, b]) => ({ source: index.get(a)!, target: index.get(b)! }));
    const f = forceSimulation(nodes)
      .randomSource(rnd)
      .force('link', forceLink(links).distance(DISTANCE))
      .force('charge', forceManyBody().strength(CHARGE))
      .force('x', forceX<SimNode>(cx).strength(CENTRE_PULL))
      .force('y', forceY<SimNode>(cy).strength(CENTRE_PULL))
      .force('collide', forceCollide<SimNode>((d) => d.r))
      .stop();
    for (let i = 0; i < TICKS; i++) f.tick();
    separate(nodes, () => undefined);
    // The cluster's bounding box (the marks') centred on the canvas centre.
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const n of nodes) {
      l = Math.min(l, n.x! - n.w / 2); r = Math.max(r, n.x! + n.w / 2);
      t = Math.min(t, n.y! - n.h / 2); b = Math.max(b, n.y! + n.h / 2);
    }
    const dx = cx - (l + r) / 2, dy = cy - (t + b) / 2;
    for (const n of nodes) {
      const p = { x: n.x! + dx, y: n.y! + dy };
      out.set(n.key, p);
      // The far edge of the mark from the canvas centre (its circumscribed circle).
      rLinked = Math.max(rLinked, Math.hypot(p.x - cx, p.y - cy) + Math.hypot(n.w, n.h) / 2);
    }
  }

  // 2. The unlinked results (D-2867): one circle around the canvas centre, in the view's order, the first at −90°,
  // clockwise, every 360°/u; radius max(R_linked + 48, ringRadius(u, d)).
  const loose = model.nodes.filter((n) => !linkedKeys.has(n.key));
  if (loose.length) {
    const maxD = loose.reduce((m, n) => Math.max(m, 2 * collideRadius(n, scale) - MARK_GAP), 0);
    const R = Math.max(rLinked + UNLINKED_CLEAR, ringRadius(loose.length, maxD));
    loose.forEach((n, k) => {
      const a = (-90 + (k * 360) / loose.length) * (Math.PI / 180);
      out.set(n.key, { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
    });
  }
  return out;
}
