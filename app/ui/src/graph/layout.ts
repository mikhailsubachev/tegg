// Slice G1 (docs/contracts/v1-graph.md §4; ADR 0004, D-913): the layout of the full view, pure over d3-force: seeded,
// the centre pinned at the canvas centre, run to rest synchronously; with `previous`, surviving nodes stay where they
// were and new ones start next to their first kept neighbour (all of them when only labels changed, §21.12.8). Slice GR-1 (§19.4.3; R245; D-2835, D-2852, D-2853): up
// to 14 drawn nodes the depth-1 nodes sit on a ring; no two marks closer than MARK_GAP. Slice GP (§20.4; R254; D-2912,
// D-2922, D-2923): one room rule in every view: every footprint (mark and label) inside the canvas less the margin, the
// ring an ellipse, the fill step and a separation of the footprints, so the first paint is at 100 %.
import { seeded, type Point } from './geometry';
import { forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { sortKey, type GraphModel, type ModelNode, type NodeKey } from './graphModel';
import { labelPlan, labelRanks, labelShift, tieOrder } from './labels';
import { collideRadius, markMode, MARK_GAP } from './marks';
import { ASPECT_MAX, boxGap as rectGap, cappedRoom, drawingArea, FILL_FROM, footprint, footRect, LABEL_CLEAR, labelRect, markRect, NARROW_WIDTH, pairRadii, ringMin, ringRadii, RING_SHARE, roomOf, ROOM_MARGIN, type Footprint, type Rect, type RingRadii } from './room';
import { isPlanar } from './planar';
import { belowLines, runsOver, untie, type Tile, type TileLink, type Work } from './untie';

export type { Point };

/** `anchor`: the centre and the ring's nodes, which never move (§19.4.3); a node kept from `previous` is pinned during
 *  the simulation (D-913) but may still be pushed apart by the separation pass. */
export type SimNode = SimulationNodeDatum & { key: NodeKey; r: number; w: number; h: number; anchor: boolean; kept?: boolean };

/** A small deterministic generator (LCG), so the same graph at the same size gives the same picture (D-913). */
export { seeded };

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
  /** The room's margin, `ROOM_MARGIN[scale]`; marks are the same at both (D-2851, D-2982). Default `full`. */
  scale?: 'full' | 'panel';
  /** The room's margin; default ROOM_MARGIN[scale] (R254). */
  margin?: number;
  /** Slice GL (§21.4.1), tests only: 'auto' (default), 'never' or 'always' run the fill step's fallback to the room. */
  fallback?: 'auto' | 'never' | 'always';
  /** §21.12.8 (D-2992): false when `previous` isn't this drawing's own picture (`sameDrawing`), so its positions aren't
   *  kept as a whole. Default true: the node keys alone decide. */
  sameDrawing?: boolean;
};

/** §21.12.8 (D-2992): the picture a view last laid out: its positions around the centre, its nodes' depths, the canvas
 *  size and the view's filters. */
export type Drawn = { positions: Map<NodeKey, Point>; depths: Map<NodeKey, number>; size: { width: number; height: number }; filters: string;
  /** Slice GC: false for a quick picture whose final one hasn't come yet. */
  settled?: boolean };
export function drawnOf(model: GraphModel, positions: Map<NodeKey, Point>, size: { width: number; height: number }, filters: string): Drawn {
  return { positions, depths: new Map(model.nodes.map((n) => [n.key, n.node.depth])), size: { width: size.width, height: size.height }, filters };
}
/** Whether `model` is a live update of `drawn` with every node at its depth: the same canvas size and filters too. */
export function sameDrawing(drawn: Drawn | null | undefined, model: GraphModel, size: { width: number; height: number }, filters: string): boolean {
  return !!drawn && drawn.filters === filters && drawn.size.width === size.width && drawn.size.height === size.height
    && drawn.depths.size === model.nodes.length && model.nodes.every((n) => drawn.depths.get(n.key) === n.node.depth);
}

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
/** `hub`: a node of the hub ring (§21.4.3): pinned in the simulation, scaled by the fill step, fixed in `settle`. */
type RoomNode = SimulationNodeDatum & { key: NodeKey; r: number; f: Footprint; fixed: boolean; kept: boolean; ring: boolean; hub: boolean; order: number };

/** §20.4.2, §20.4.3, §21.4 (R254, R257, R258): positions in canvas coordinates; `layoutWithInfo(…).positions`. */
export function layout(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>, opts: LayoutOpts = {}): Map<NodeKey, Point> {
  return layoutWithInfo(model, size, previous, opts).positions;
}

const NO_FOOT: Footprint = { w: 0, top: 0, bottom: 0, lw: 0, lbelow: 0 };

/** §21.4 (R257, R258; D-2944…D-2972): the layout and its report (which room the fill step used, hub mode, the ring). */
export function layoutWithInfo(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>,
  opts: LayoutOpts = {}): { positions: Map<NodeKey, Point>; info: LayoutInfo } {
  const cfg = forceConfig(model, opts);
  const distance = cfg.distance;
  const scale = opts.scale ?? 'full';
  const margin = opts.margin ?? ROOM_MARGIN[scale];
  const fallback = opts.fallback ?? 'auto';
  // The layout runs in the centre's frame (the canvas centre at 0, 0) and moves to canvas coordinates at the end: d3's
  // many-body quadtree and the float sums depend on absolute coordinates, so in canvas coordinates an odd canvas side
  // (a centre on a half pixel) gave another picture than its even neighbour (FR-GRP-01 AC-64 on Chromium's 635 px
  // canvas against WebKit's 636 px). Seeded and deterministic as before (D-913, D-2940).
  const ox = size.width / 2, oy = size.height / 2;
  const canvasRoom = roomOf(size, margin);
  const room: Rect = { l: canvasRoom.l - ox, t: canvasRoom.t - oy, r: canvasRoom.r - ox, b: canvasRoom.b - oy };
  const cx = 0, cy = 0;
  const before = previous;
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
  // Slice GS (§26.1, D-3401): a mark-only footprint for a dot other than the centre, whose name shows only when pointed or selected.
  const foot = new Map(model.nodes.map((n) => [n.key, bareFoot(n) ? { ...footprint(n, scale), lw: 0, lbelow: 0 } : footprint(n, scale)]));
  const heavySet = new Set(cfg.heavy);
  const keepsNode = !!previous && model.nodes.some((n) => previous!.has(n.key));
  const fresh = !keepsNode;

  // §21.4.2 (R257 Order): up to 14 drawn nodes the depth-1 nodes on one ellipse, clockwise from the top, in R121's order;
  // with h ≥ 2 heavy depth-1 nodes those take slots ⌊j·n/h⌋.
  const ones = tiles ? model.nodes.filter((n) => n.node.depth === 1).sort(positionCmp) : [];
  const heavyOnes = ones.filter((n) => heavySet.has(n.key));
  let slots = ones;
  if (heavyOnes.length >= 2) {
    const n = ones.length, h = heavyOnes.length;
    const at: (ModelNode | null)[] = Array(n).fill(null);
    heavyOnes.forEach((x, j) => { at[Math.floor((j * n) / h)] = x; });
    const rest = ones.filter((x) => !heavySet.has(x.key));
    for (let i = 0; i < n; i++) if (!at[i]) at[i] = rest.shift()!;
    slots = at as ModelNode[];
  }
  const deeper = tiles && model.nodes.some((n) => n.node.depth >= 2);
  const hubArc = HUB_ARC_SHARE * distance;
  const centreFoot = model.centre ? foot.get(model.centre) ?? NO_FOOT : NO_FOOT;
  /** The ring's places in this order, clockwise from the top; a note that has to cross a line of two others lies below it
   *  (D-3590), unless `most`, the places looked at for it, is 0. `left`: the crossings and the lines over a mark that stay. */
  const ringLinks = drawnEdges(model);
  /** D-3599: a ring's only two notes, linked to each other round a centre, take two of three places: opposite each other their
   *  link would run along their links to the centre and behind its mark. */
  const paired = !!model.centre && ones.length === 2 && ringLinks.some((l) => l.includes(ones[0].key) && l.includes(ones[1].key));
  const seats = paired ? 3 : ones.length;
  let sinks = 0, share = 1;
  const placedRing = (order: ModelNode[], q: RingRadii, most: number, share = 1): { at: Map<NodeKey, Point>; left: number } => {
    const tile = new Map<NodeKey, Tile>(order.map((n, k) => {
      const a = (-90 + (k * 360) / seats) * (Math.PI / 180);
      return [n.key, { x: cx + q.rx * Math.cos(a), y: cy + q.ry * Math.sin(a), f: foot.get(n.key)!, fixed: true }];
    }));
    const ringTiles = [...tile.values()], centre: Tile | null = model.centre ? { x: cx, y: cy, f: centreFoot, fixed: true } : null;
    if (centre) tile.set(model.centre!, centre);
    const inner: TileLink[] = [], out = new Map<Tile, number>();
    for (const [a, b] of ringLinks) {
      const A = tile.get(a), B = tile.get(b);
      if (A && B) inner.push([A, B]); else for (const t of [A, B]) if (t && t !== centre) out.set(t, (out.get(t) ?? 0) + 1);
    }
    const work: Work = { left: most }, left = !most ? 0 : belowLines(centre, ringTiles, inner, out, room, q, RING_TRIES, work, share);
    return { at: new Map(order.map((n) => { const t = tile.get(n.key)!; return [n.key, { x: t.x!, y: t.y! }]; })), left };
  };
  // §21.12.8 (D-2992): the same nodes (a rename, a colour, a degree) stay where they are, so no order is looked for
  // (D-3599: unless the link between a ring's two notes has come since, and lies behind the centre)
  const behind = () => {
    const [a, b] = ones.map((n) => previous!.get(n.key)!), c = previous!.get(model.centre!)!;
    return runsOver(a.x, a.y, b.x, b.y, markRect(c, centreFoot), 0);
  };
  const kept = !!before && (opts.sameDrawing ?? true) && before.size === model.nodes.length && model.nodes.every((n) => before.has(n.key)) && !(paired && behind());
  let ring: RingRadii | null = null;
  if (slots.length) {
    const lower = Math.max(ringMin(size), heavyOnes.length >= 2 ? (heavyOnes.length * hubArc) / (2 * Math.PI) : 0);
    const radii = (order: ModelNode[]) => (paired ? pairRadii : ringRadii)(room, order.map((n) => foot.get(n.key)!), deeper, { centre: centreFoot, lower, size });
    /** The ring `grow` times as large as far as the room (its caps, §21.2) and ASPECT_MAX let it; a narrow canvas
     *  has room only above and below, so there it may be `tall` times as tall as it is wide. */
    const grown = (order: ModelNode[], grow: number, tall: number = RING_TALL): RingRadii => {
      const q = radii(order);
      if (grow === 1) return q;
      const half = Math.max(...order.map((n) => { const f = foot.get(n.key)!; return Math.max(f.lw, f.w) / 2; }));
      const rx = Math.max(q.rx, Math.min(q.rx * grow, q.capX, (room.r - room.l) / 2 - half)), ry = Math.max(q.ry, Math.min(q.ry * grow, q.capY));
      return { ...q, rx: Math.max(q.rx, Math.min(rx, ASPECT_MAX * ry)), ry: Math.max(q.ry, Math.min(ry, tall * rx)) };
    };
    const usual = slots;
    const crossing = ringCrossings(usual, neighbours, !!model.centre);
    if (!kept) slots = uncrossed(usual, crossing);
    ring = radii(slots);
    const tags = new Set(model.nodes.filter((n) => n.node.tagKey).map((n) => n.key));
    const ranks = labelRanks({ model, centre: model.centre, selected: null, hovered: null, order: tieOrder });
    /** What a picture of the ring costs, and how many names lie under another mark in it. */
    const judged = (order: ModelNode[], q: RingRadii, { at, left } = placedRing(order, q, 0)) => {
      const all = order.map((n) => ({ p: at.get(n.key)!, f: foot.get(n.key)! }));
      if (model.centre) all.push({ p: { x: cx, y: cy }, f: centreFoot });
      // names as the canvas shows them (R243, D-3404): moved inside it, a lower ranked one hidden where two meet
      const names = all.map(({ p, f }, i) => {
        const m = markRect(p, f), l = labelRect(p, f), box = { left: l.l, top: l.t, right: l.r, bottom: l.b };
        const by = labelShift(box, { left: m.l, top: m.t, right: m.r, bottom: m.b }, { left: cx - size.width / 2, top: cy - size.height / 2, right: cx + size.width / 2, bottom: cy + size.height / 2 });
        const key = order[i]?.key ?? model.centre!;
        return { key, rank: ranks.get(key)!, box: { left: box.left + by.dx, top: box.top + by.dy, right: box.right + by.dx, bottom: box.bottom + by.dy } };
      });
      const shown = labelPlan(names, model.centre ? [model.centre] : []);
      let cost = Math.max(q.rx, q.ry) / 40 + 1000 * left, covered = 0;
      for (const n of names) if (!shown.has(n.key)) cost += (tags.has(n.key) ? 260 : 300) - 8 * n.rank; // the least important one, a tag's before a note's
      for (let i = 0; i < all.length; i++) for (let j = 0; j < all.length; j++) {
        if (i === j) continue;
        const m = markRect(all[j].p, all[j].f), b = names[i].box;
        if (b.left < m.r && m.l < b.right && b.top < m.b && m.t < b.bottom) { cost += 100; covered++; }
        if (j < i && rectGap(footRect(all[i].p, all[i].f), footRect(all[j].p, all[j].f)) < LABEL_CLEAR - 0.01) cost += 0.5;
      }
      return { cost, covered };
    };
    const score = (order: ModelNode[], q: RingRadii) => judged(order, q).cost;
    /** The order turned and mirrored, its first node at the top first. */
    const turnsOf = (order: ModelNode[]) => {
      const top = order.indexOf(usual[0]), turns = [...order.slice(top), ...order.slice(0, top)], mirrored = [turns[0], ...turns.slice(1).reverse()];
      return turns.flatMap((_, k) => [turns, mirrored].map((base) => [...base.slice(k), ...base.slice(0, k)]));
    };
    const most = kept ? 0 : crossing(slots);
    if (most) {
      // D-3590: links cross on the ring in every order found: the order and the turn in which the most of them can be drawn
      // below the lines; where some can't, on a larger ring.
      const first = slots, at = new Map(ones.map((n, i) => [n.key, i])), C = ones.length, OUT = C + 1;
      // the links as numbers, each once: the ring's notes, the centre C, and OUT for all the notes further out
      const place = (k: NodeKey) => at.get(k) ?? (k === model.centre ? C : OUT), outwards = new Set(ringLinks.flatMap(([a, b]) => [[a, b], [b, a]]).filter(([a, b]) => at.has(a) && place(b) === OUT).map(([a]) => at.get(a)!));
      const near = ringLinks.map(([a, b]): [number, number] => [place(a), place(b)]).filter(([a, b]) => a !== OUT && b !== OUT), flat = isPlanar(OUT, near);
      // by what the search expects to be left, then the smaller ring
      const grows = flat ? RING_GROWS : ([1] as const), more = flat ? 6 : 3;
      const planned = (grows: readonly number[], orders = ORDER_WORK, tall: number = RING_TALL, turns: number = ROTATIONS) => grows.flatMap((grow) => {
        const below = crossingsBelow(usual, neighbours, grown(first, grow, tall), foot, centreFoot);
        // the usual order as it is, before it is turned
        return sinkable(usual, first, crossing, below, { left: Math.ceil(orders / grows.length / ringLinks.length) }).flatMap((order) => (order === usual ? [[order], turnsOf(order)] : [turnsOf(order)])).map((orders) => {
          const ways = orders.map((o) => ({ o, c: below(o) })).sort((a, b) => a.c - b.c).slice(0, turns);
          return { grow, ways, c: Math.floor(ways[0].c / 10) };
        });
      }).sort((a, b) => a.c - b.c || a.grow - b.grow);
      // Each of them with a little work, until one is clean; then the best few again with more.
      type Try = { o: ModelNode[]; q: RingRadii; m: number; cost: number; work: number; share: number; clean: boolean };
      const tried: Try[] = [], little = Math.ceil(RING_WORK / ringLinks.length), hidden = Math.min(...turnsOf(first).map((o) => judged(o, radii(o)).covered));
      const take = (o: ModelNode[], q: RingRadii, work: number, share = 1): Try => {
        const got = placedRing(o, q, work, share), fits = [...got.at].every(([k, p]) => within(footRect(p, foot.get(k)!), room, 0.5));
        // a gain, a clear one where the graph can't be drawn without crossings, and round a centre the ring stays one: at most a third of its notes are clearly inside it
        const inside = [...got.at.values()].filter((p) => Math.hypot(p.x / q.rx, p.y / q.ry) < 0.85).length;
        const worth = (flat ? got.left < most : got.left <= most / 2) && (!model.centre || inside <= Math.ceil(o.length / 3));
        // rule 8 comes first: no more names under a mark than before
        const { cost, covered } = judged(o, q, got), good = fits && worth && covered <= hidden;
        return { o, q, m: good ? cost : cost + 1e6, cost, work, share, clean: good && !got.left };
      };
      const done = (x: Try) => x.m < 100, best = (l: Try[]) => l.reduce((a, b) => (b.m < a.m - 1 ? b : a)), keep = (x: Try) => { tried.push(x); return done(x); };
      if (!planned(grows).some(({ grow, ways }) => ways.slice(0, Math.max(0, RING_PLANS - tried.length)).map(({ o }) => keep(take(o, grown(o, grow), little))).some((x) => x))) {
        for (const x of [...tried].sort((a, b) => a.m - b.m).slice(0, RING_AGAIN)) if (keep(take(x.o, x.q, more * little))) break;
      }
      let chosen = best(tried);
      // D-3591: still a crossing in a graph that can do without, its links outwards included: larger rings, the best of each
      // size again with more work, some of it kept for the lines' ends. Only a picture without any crossing is worth it; else
      // the one above stays.
      if (flat && !chosen.clean && chosen.cost < LARGER.from * 1000 && isPlanar(OUT + 1, [...near, ...[...outwards].map((k): [number, number] => [k, OUT])])) {
        const larger: (Try & { grow: number })[] = [];
        /** Draws them in turn until one is clean with every name; whether any is clean. */
        const some = (l: { o: ModelNode[]; grow: number }[], work: number) => {
          for (const { o, grow } of l) { const x = take(o, grown(o, grow, LARGER.tall), work, LARGER.share); larger.push({ ...x, grow }); if (done(x)) break; }
          return larger.some((x) => x.clean);
        };
        const ways = planned(RING_LARGER, LARGER.orders, LARGER.tall, LARGER.turns).flatMap(({ grow, ways }) => ways.map(({ o }) => ({ o, grow }))), each: typeof ways = [], seen = new Set<string>();
        // where the room ends, two sizes are the same ring: an order is drawn once on it
        const anew = ({ o, grow }: (typeof ways)[number]) => { const q = grown(o, grow, LARGER.tall), id = [q.rx, q.ry, ...o.map((n) => n.key)].join('|'); return !seen.has(id) && !!seen.add(id); };
        for (const grow of RING_LARGER) { let n = 0; for (const x of ways) if (x.grow === grow && n < LARGER.tries && anew(x)) { each.push(x); n++; } }
        if (some(each, little) || some(RING_LARGER.flatMap((grow) => larger.filter((x) => x.grow === grow && x.cost < LARGER.near * 1000).sort((a, b) => a.cost - b.cost).slice(0, LARGER.again)), LARGER.more * little)) chosen = best(larger.filter((x) => x.clean));
      }
      if (chosen.m < 1e6) { slots = chosen.o; ring = chosen.q; sinks = chosen.work; share = chosen.share; }
    }
    if (!kept && !sinks && slots !== usual) {
      // Turned or mirrored, the ring crosses as little: the one in which the most names show and none covers a mark,
      // then one clearly smaller or roomier; else R121's first node stays at the top, clockwise.
      let least = Infinity;
      for (const order of turnsOf(slots)) {
        const q = radii(order), m = score(order, q);
        if (m < least - 1) { least = m; slots = order; ring = q; }
      }
      // A name still hidden or covering a mark: two notes change places or one moves, turned each way, while that crosses no
      // more links (at most some 2,000 orders, about 20 ms).
      if (least >= 100) search: for (const base of reordered(slots)) {
        if (crossing(base) > most) continue;
        for (let k = 0; k < base.length; k++) {
          const order = [...base.slice(k), ...base.slice(0, k)], q = radii(order), m = score(order, q);
          if (m < least - 1) { least = m; slots = order; ring = q; }
          if (least < 100) break search;
        }
      }
    }
  }
  const rx = ring?.rx ?? 0, ry = ring?.ry ?? 0;
  const ringAt = ring ? placedRing(slots, ring, sinks, share).at : new Map<NodeKey, Point>();
  const ringFeet = slots.map((n) => footRect(ringAt.get(n.key)!, foot.get(n.key)!));

  // §21.12.8 (D-2992): the same nodes at the same depths (a rename, a colour, a degree): every position stays.
  if (before && kept) {
    return {
      positions: new Map(model.nodes.map((n) => [n.key, { ...before.get(n.key)! }])),
      info: { fill: 'none', hubMode: cfg.hubMode, heavy: cfg.heavy, ring: ring ? keptRing(ring, slots.map((n) => n.key), previous!, seats) : null, hubRing: null },
    };
  }

  // §21.4.3 rule 2 (D-2953, CP-3): above 14, on a fresh layout, h ≥ 2 heavy depth-1 nodes pinned on a circle.
  let hubRing: { radius: number; slots: NodeKey[] } | null = null;
  const hubAt = new Map<NodeKey, Point>();
  if (!tiles && fresh) {
    const hubs = model.nodes.filter((n) => n.node.depth === 1 && heavySet.has(n.key)).sort(positionCmp);
    if (hubs.length >= 2) {
      const capped = cappedRoom(room, size);
      let half = 0, down = 0;
      for (const n of hubs) {
        const f = foot.get(n.key)!;
        half = Math.max(half, Math.max(f.lw, f.w) / 2);
        down = Math.max(down, f.top, f.bottom + f.lbelow);
      }
      const capX = Math.max(0, ((capped.r - capped.l) / 2 - half) * RING_SHARE);
      const capY = Math.max(0, ((capped.b - capped.t) / 2 - down) * RING_SHARE);
      const Rh = Math.max(ringMin(size), (hubs.length * hubArc) / (2 * Math.PI));
      const R = Math.min(Rh, capX, capY);
      hubs.forEach((n, j) => {
        const a = (-90 + (j * 360) / hubs.length) * (Math.PI / 180);
        hubAt.set(n.key, { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
      });
      hubRing = { radius: R, slots: hubs.map((n) => n.key) };
    }
  }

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
  /** §21.4.6 (D-2962): a deeper node of `previous` keeps its place up to 14 only outside the new ellipse and
   *  LABEL_CLEAR from every ring footprint. */
  const keepable = (n: ModelNode, p: Point) => {
    if (!ones.length) return true;
    if (((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 <= 1) return false;
    const fr = footRect(p, foot.get(n.key)!);
    return ringFeet.every((g) => rectGap(fr, g) >= LABEL_CLEAR);
  };

  const rankOf = new Map([...model.nodes].sort(positionCmp).map((n, i) => [n.key, i]));
  const placed = new Map<NodeKey, Point>();
  const nodes: RoomNode[] = [];
  const ordered = [...model.nodes].sort((a, b) => a.node.depth - b.node.depth);
  ordered.forEach((n, i) => {
    const f = foot.get(n.key)!;
    const s: RoomNode = { key: n.key, r: cfg.collide.get(n.key)!, f, fixed: false, kept: false, ring: false, hub: false, order: rankOf.get(n.key)! };
    const old = previous?.get(n.key);
    const pin = (p: Point) => { s.x = s.fx = p.x; s.y = s.fy = p.y; s.fixed = true; };
    const atRing = ringAt.get(n.key), atHub = hubAt.get(n.key);
    if (n.centre) pin({ x: cx, y: cy });
    else if (atRing) { pin(atRing); s.ring = true; } // a depth-1 node takes a fresh layout's ring slot (D-2958)
    else if (atHub) { pin(atHub); s.hub = true; }
    else if (old && keepable(n, old)) { pin(old); s.kept = true; }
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
  type SimLink = SimulationLinkDatum<RoomNode> & { d: number; s: number };
  const links: SimLink[] = cfg.links.map((l) => ({ source: index.get(l.a)!, target: index.get(l.b)!, d: l.distance, s: l.strength }));
  const free = nodes.filter((n) => !n.fixed);
  if (free.length) {
    const f = forceSimulation(nodes)
      .randomSource(rnd)
      .force('link', forceLink<RoomNode, SimLink>(links).distance((l) => l.d).strength((l) => l.s))
      .force('charge', forceManyBody<RoomNode>().strength((n) => cfg.strength.get(n.key)!).distanceMax(500))
      .force('collide', forceCollide<RoomNode>((d) => d.r).strength(1).iterations(3))
      .stop();
    // To rest in `ticks` ticks (TICKS's default decay up to TICKS_UP_TO nodes).
    const ticks = cfg.ticks;
    f.alphaDecay(1 - Math.pow(f.alphaMin(), 1 / ticks));
    for (let i = 0; i < ticks; i++) { f.tick(); for (const n of free) outside(n); }
  }
  for (const n of nodes) { n.x = n.fx ?? n.x; n.y = n.fy ?? n.y; n.fx = undefined; n.fy = undefined; n.vx = 0; n.vy = 0; }
  /** Rule 3 and rule 5: free nodes inside `r` (their footRect) and outside the ellipse. */
  const clamp = (r: Rect) => {
    for (const n of nodes) {
      if (n.fixed) continue;
      outside(n);
      inRoom(n, r);
    }
  };
  const ellipse = (x: number, y: number) => !ones.length || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1;
  // Hub mode (D-2945, D-2957; build point of slice GL): `settle` prefers places that keep the clusters the forces made.
  // A node whose drawn links all go to heavy nodes: linked to one, it stays nearer it than any other heavy node; linked
  // to several, nearer each of them than they are to each other. `settle` looks for such a place with footprint room,
  // then with mark room (the label then left to R243's plan), and only where the room has none searches as before.
  const heavyNodesOf = new Map<RoomNode, RoomNode[]>();
  if (cfg.hubMode) {
    for (const n of nodes) {
      if (n.fixed || heavySet.has(n.key)) continue;
      const ns = neighbours.get(n.key) ?? [];
      if (!ns.length || !ns.every((k) => heavySet.has(k))) continue;
      heavyNodesOf.set(n, [...new Set(ns)].map((k) => index.get(k)!));
    }
  }
  const heavyRoom = nodes.filter((n) => heavySet.has(n.key));
  const cluster = (n: RoomNode): ((x: number, y: number) => boolean) | null => {
    const hs = heavyNodesOf.get(n);
    return hs ? (x, y) => inCluster(hs, x, y) : null;
  };
  const inCluster = (hs: RoomNode[], x: number, y: number) => {
    const d2 = (h: RoomNode) => (h.x! - x) ** 2 + (h.y! - y) ** 2;
    if (hs.length === 1) {
      const own = d2(hs[0]);
      for (const h of heavyRoom) if (h !== hs[0] && d2(h) <= own) return false;
      return true;
    }
    let apart = Infinity;
    for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) apart = Math.min(apart, (hs[i].x! - hs[j].x!) ** 2 + (hs[i].y! - hs[j].y!) ** 2);
    for (const h of hs) if (d2(h) >= apart) return false;
    return true;
  };
  const prefer = heavyNodesOf.size ? cluster : undefined;
  let fillUsed: LayoutFill = 'none';
  if (!tiles && fresh && nodes.length >= FILL_FROM) {
    // §21.4.4: the fill step to the capped room; `settle` over the room; the fallback to the room when it must.
    const capped = cappedRoom(room, size);
    const narrow = size.width < NARROW_WIDTH;
    const moving = nodes.filter((n) => !n.fixed || n.hub);
    const snap = moving.map((n) => ({ n, x: n.x!, y: n.y! }));
    fill(nodes, capped, cx, cy);
    clamp(capped);
    const lost = settle(nodes, narrow ? capped : room, cx, cy, ellipse, prefer);
    let back = fallback === 'always';
    if (fallback === 'auto' && capped !== room && !narrow) {
      back = lost > 0 || nodes.some((n) => !n.fixed && !within(footRect({ x: n.x!, y: n.y! }, n.f), capped, 0.5));
    }
    if (back) {
      for (const s of snap) { s.n.x = s.x; s.n.y = s.y; }
      fill(nodes, room, cx, cy);
      clamp(room);
      settle(nodes, room, cx, cy, ellipse, prefer);
      fillUsed = 'room';
    } else fillUsed = 'capped';
  } else {
    clamp(room);
    // Rule 8: room for every label where the room allows it, and marks MARK_GAP apart.
    settle(nodes, room, cx, cy, ellipse, prefer);
    if (tiles) untie(nodes, drawnEdges(model).map(([a, b]) => [index.get(a)!, index.get(b)!]), room, ellipse);
  }
  const positions = new Map(nodes.map((n) => [n.key, { x: n.x! + ox, y: n.y! + oy }]));
  return {
    positions,
    info: {
      fill: fillUsed, hubMode: cfg.hubMode, heavy: cfg.heavy,
      ring: ring ? { ...ring, slots: slots.map((n) => n.key) } : null,
      hubRing,
    },
  };
}

/** What a ring order costs; from `limit` on it stops counting. */
type OrderCost = (order: ModelNode[], limit?: number) => number;
/** `pair` for each two links between ring notes that cross, and `under` for each note with a link inwards (`spoke`) on the
 *  shorter side of such a link: `a` < `b` the link's slots, `k` the note's, `i` its place in `slots`. */
function orderCost(slots: ModelNode[], neighbours: Map<NodeKey, NodeKey[]>, spoke: (n: ModelNode) => boolean, pair: number, under: (a: number, b: number, k: number, i: number) => number): OrderCost {
  const n = slots.length, index = new Map(slots.map((x, i) => [x.key, i])), inwards = slots.map(spoke);
  const chords = slots.flatMap((x, i) => [...new Set(neighbours.get(x.key) ?? [])].filter((k) => index.has(k) && x.key < k).map((k) => [i, index.get(k)!]));
  const place: number[] = slots.map(() => 0), lo: number[] = chords.map(() => 0), hi: number[] = chords.map(() => 0), id: number[] = slots.map(() => 0);
  return (order, limit = Infinity) => {
    if (n < 4 || !chords.length) return 0;
    for (let k = 0; k < n; k++) { const i = index.get(order[k].key)!; id[k] = i; place[i] = k; }
    let sum = 0;
    for (let i = 0; i < chords.length; i++) {
      const p = place[chords[i][0]], q = place[chords[i][1]], a = Math.min(p, q), b = Math.max(p, q), inside = 2 * (b - a) <= n;
      lo[i] = a; hi[i] = b;
      for (let k = 0; k < n; k++) if (k !== a && k !== b && inwards[id[k]] && (k > a && k < b) === inside) sum += under(a, b, k, id[k]);
      for (let j = 0; j < i; j++) if ((a < lo[j] && lo[j] < b && b < hi[j]) || (lo[j] < a && a < hi[j] && hi[j] < b)) sum += pair;
      if (sum >= limit) return sum;
    }
    return sum;
  };
}
/** How many links cross in a ring order (D-3443): a link between two ring nodes crosses the centre's links on its shorter
 *  side and every other such link it separates. */
function ringCrossings(slots: ModelNode[], neighbours: Map<NodeKey, NodeKey[]>, centre: boolean): OrderCost {
  const ring = new Set(slots.map((x) => x.key));
  return orderCost(slots, neighbours, (x) => centre && (neighbours.get(x.key) ?? []).some((k) => !ring.has(k)), 1, () => 1);
}
/** Every order with two nodes swapped or one moved. */
function* reordered(order: ModelNode[]): Generator<ModelNode[]> {
  for (let i = 0; i < order.length; i++) for (let j = 0; j < order.length; j++) {
    if (i === j) continue;
    if (i < j) { const swapped = [...order]; [swapped[i], swapped[j]] = [order[j], order[i]]; yield swapped; }
    const moved = order.filter((_, k) => k !== i); moved.splice(j, 0, order[i]);
    yield moved;
  }
}
/** D-3590: what an order leaves once its notes lie below the lines over them: 10 for each pair of lines that cross and each
 *  note that can't go below a line (it has notes outside the ring, or the line runs too close to the centre), 1 for each
 *  that can, 3 when the line's ends have to draw together for it. `at` a typical ring. */
function crossingsBelow(slots: ModelNode[], neighbours: Map<NodeKey, NodeKey[]>, at: RingRadii, foot: Map<NodeKey, Footprint>, centre: Footprint): OrderCost {
  const n = slots.length, ring = new Set(slots.map((x) => x.key));
  const inwards = (x: ModelNode) => (neighbours.get(x.key) ?? []).filter((k) => !ring.has(k)).length, outer = slots.map((x) => inwards(x) > (centre.w ? 1 : 0));
  const tall = Math.max(...slots.map((x) => { const f = foot.get(x.key)!; return f.top + f.bottom + f.lbelow; })), wide = Math.max(...slots.map((x) => foot.get(x.key)!.w));
  const spot = (k: number): Point => { const a = (-90 + (k * 360) / n) * (Math.PI / 180); return { x: at.rx * Math.cos(a), y: at.ry * Math.sin(a) }; };
  /** Whether a mark and its name fit between the centre and the line from slot a to slot b, on the way to slot k. */
  const fits = (a: number, b: number, k: number) => {
    const A = spot(a), B = spot(b), q = spot(k), d = (B.x - A.x) * -q.y - (B.y - A.y) * -q.x;
    if (Math.abs(d) < 1e-9) return false;
    const t = ((B.x - A.x) * -A.y - (B.y - A.y) * -A.x) / d, far = Math.hypot(q.x, q.y), up = Math.abs(q.y) / far;
    const need = up * (tall + (q.y < 0 ? centre.top : centre.bottom + centre.lbelow)) + (1 - up) * (wide + centre.w / 2) + LABEL_CLEAR;
    return t * far >= need;
  };
  // by the slots a < b of the line and k of the note under it, on the line's shorter side
  const price = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => Array.from({ length: n }, (_, k) => {
    if (a >= b || k === a || k === b) return 0;
    const by = 2 * (b - a) <= n ? 0.4 : -0.4;
    return fits(a, b, k) ? 1 : fits(a + by, b - by, k) ? 3 : 10;
  })));
  return orderCost(slots, neighbours, (x) => inwards(x) > 0, 10, (a, b, k, i) => (outer[i] ? 10 : price[a][b][k]));
}
/** D-3590: at most ORDERS orders with the fewest crossings below the lines, the best first: found from the usual order, the
 *  one with the fewest on the ring and a few shuffled ones. An order other than the usual one has fewer crossings on the ring
 *  as well (D-3444). */
const SHUFFLED = 8, ORDERS = 3;
/** Of such an order turned or mirrored, this many are drawn and compared; the chosen one starts again RING_TRIES times where a
 *  crossing is left; the ring grows to RING_GROWS times its radii, as far as the room allows; to
 *  RING_LARGER times, and on a narrow canvas taller, where only that leaves no crossing. */
const ROTATIONS = 4, RING_TRIES = 2, RING_GROWS = [1, 1.25, 1.5, 1.8] as const, RING_LARGER = [1.35, 1.8, 2.4] as const, RING_TALL = 2.4;
/** RING_WORK places, shared among the graph's links, are looked at for each of the RING_PLANS first; the RING_AGAIN best get
 *  six times as many, three where the graph can't do without crossings. ORDER_WORK orders, shared among the links and the
 *  ring's sizes, are compared before. The RING_LARGER rings, at most LARGER.tall times as tall as wide, are tried where
 *  fewer than LARGER.from crossings are left: as many places for LARGER.tries of each size, LARGER.turns of one order at
 *  most, then the LARGER.again best of each with fewer than LARGER.near crossings get LARGER.more times as many,
 *  LARGER.share of them for the notes under the lines alone. Counted, not timed (D-913); together some 0.1 s at most
 *  (NFR-PERF-11). */
const RING_WORK = 12_000, RING_PLANS = 16, RING_AGAIN = 4, ORDER_WORK = 600_000, LARGER = { orders: 120_000, turns: 6, tries: 8, from: 8, near: 4, again: 4, more: 4, share: 0.6, tall: 5 } as const;
function sinkable(usual: ModelNode[], fewest: ModelNode[], crossing: OrderCost, below: OrderCost, work: Work): ModelNode[][] {
  const most = crossing(usual), rand = seeded(0x7e99), found = new Map<number, { o: ModelNode[]; c: number }>([[below(usual) + most / 1000, { o: usual, c: below(usual) }]]);
  for (let i = 0; i < 2 + SHUFFLED; i++) {
    const from = i === 0 ? usual : i === 1 ? fewest : usual.map((n) => ({ n, r: rand() })).sort((a, b) => a.r - b.r).map((x) => x.n);
    const o = uncrossed(from, below, work), c = below(o), id = c + crossing(o) / 1000;
    // the same two numbers: as a rule the same order turned
    if (crossing(o) < most && !found.has(id)) found.set(id, { o, c });
    if (c <= 1 || work.left <= 0) break;
  }
  return [...found.values()].sort((a, b) => a.c - b.c).slice(0, ORDERS).map((x) => x.o);
}
/** Slice GC (FR-GRP-01 AC-104, D-3443, D-3444): R121's order, unless links cross in it: then swaps and moves of one node
 *  while each leaves fewer crossings. */
function uncrossed(slots: ModelNode[], crossing: OrderCost, work: Work = { left: Infinity }): ModelNode[] {
  let order = slots, least = crossing(slots);
  for (let better = true; better && least > 0 && work.left > 0;) {
    better = false;
    let next = order;
    for (const o of reordered(order)) { work.left--; const f = crossing(o, least); if (f < least) { least = f; next = o; better = true; } }
    order = next;
  }
  return order;
}

/** §21.12.8: the report of a ring whose positions `at` (around the centre) were kept: its slots as they are drawn,
 *  clockwise from the top, and the radii they lie on (`ring`'s where no slot shows one). */
function keptRing(ring: RingRadii, keys: NodeKey[], at: Map<NodeKey, Point>, seats: number): RingRadii & { slots: NodeKey[] } {
  const turn = (k: NodeKey) => { const p = at.get(k)!; const a = Math.atan2(p.x, -p.y); return a < -1e-6 ? a + 2 * Math.PI : a; };
  const slots = [...keys].sort((a, b) => turn(a) - turn(b));
  let { rx, ry } = ring, cos = 1e-6, sin = 1e-6;
  const angle = (k: number) => (-90 + (k * 360) / seats) * (Math.PI / 180);
  // a note below a line lies inside the ring (D-3590): the radii come from the others
  const most = (of: (p: Point, a: number) => [number, number]) => Math.max(...slots.map((key, k) => { const [x, c] = of(at.get(key)!, angle(k)); return Math.abs(c) > 0.1 ? Math.abs(x / c) : 0; }));
  const wide = most((p, a) => [p.x, Math.cos(a)]), high = most((p, a) => [p.y, Math.sin(a)]);
  slots.forEach((key, k) => {
    const a = angle(k), p = at.get(key)!, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    if (c > cos && Math.abs(p.x) / c > 0.98 * wide) { cos = c; rx = Math.abs(p.x) / c; }
    if (s > sin && Math.abs(p.y) / s > 0.98 * high) { sin = s; ry = Math.abs(p.y) / s; }
  });
  return { ...ring, rx, ry, slots };
}

/** The node boxes a first camera fits: without the names the layout gave no room. */
export function fitBoxes<B extends { lw?: number; lbelow?: number }>(m: GraphModel, box: (n: ModelNode) => B): Map<NodeKey, B> {
  return new Map(m.nodes.map((n) => [n.key, bareFoot(n) ? { ...box(n), lw: 0, lbelow: 0 } : box(n)]));
}
/** §26.1 (D-3401): whether a node takes room for its mark alone: a dot other than the centre (its name is hidden at rest,
 *  D-3354; a shown one stays inside the canvas by `labelShift`, D-3404). */
const bareFoot = (n: ModelNode) => n.mode === 'dot' && !n.centre;

/** Slice GT (R263, D-3143): `layoutWithInfo` on the drawing area of the model's nodes, the positions (and `previous`) in
 *  the canvas's coordinates, about the same centre. Up to LARGE_FROM nodes it is `layoutWithInfo` itself. */
export function layoutOnArea(model: GraphModel, size: { width: number; height: number }, previous?: Map<NodeKey, Point>,
  opts: LayoutOpts = {}): { positions: Map<NodeKey, Point>; info: LayoutInfo } {
  const area = drawingArea(model.nodes.length, size);
  if (area.width === size.width && area.height === size.height) return layoutWithInfo(model, size, previous, opts);
  const dx = (area.width - size.width) / 2, dy = (area.height - size.height) / 2;
  const shift = (m: Map<NodeKey, Point>, s: 1 | -1) => new Map([...m].map(([k, p]) => [k, { x: p.x + s * dx, y: p.y + s * dy }] as const));
  const out = layoutWithInfo(model, area, previous && shift(previous, 1), opts);
  return { positions: shift(out.positions, -1), info: out.info };
}

const within = (x: Rect, c: Rect, tol: number) => x.l >= c.l - tol && x.t >= c.t - tol && x.r <= c.r + tol && x.b <= c.b + tol;

/** Keeps a node's footRect inside `room` (centred when it doesn't fit). */
function inRoom(n: RoomNode, room: Rect) {
  const half = Math.max(n.f.w, n.f.lw) / 2;
  const lo = room.l + half, hi = room.r - half;
  n.x = lo <= hi ? Math.min(hi, Math.max(lo, n.x!)) : (room.l + room.r) / 2;
  const top = room.t + n.f.top, bottom = room.b - n.f.bottom - n.f.lbelow;
  n.y = top <= bottom ? Math.min(bottom, Math.max(top, n.y!)) : (room.t + room.b) / 2;
}

/** Rule 7 (§21.4.4): stretches the free nodes and the hub ring's about the centre, each half-axis by its own factor,
 *  until the union of footRects reaches `room`'s edge on each side that has such a node (never shrinks). */
function fill(nodes: RoomNode[], room: Rect, cx: number, cy: number) {
  const free = nodes.filter((n) => !n.fixed || n.hub);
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
/** Hub mode (slice GL): above TICKS_UP_TO drawn nodes `settle` looks this far, not SEARCH, for a place in the node's
 *  cluster with footprint room, as the ticks shrink there (NFR-PERF-11 AC-6). */
const SEARCH_HUB = 120;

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
 *  `markRect`. Returns how many free nodes with label room got none (they took the mark-only search, §21.4.4; §26.1). */
function settle(nodes: RoomNode[], room: Rect, cx: number, cy: number, ok: (x: number, y: number) => boolean,
  prefer?: (n: RoomNode) => ((x: number, y: number) => boolean) | null): number {
  let lost = 0;
  const feet = new Buckets(), marks = new Buckets();
  const gap = MARK_GAP + 0.01;
  const put = (n: RoomNode) => { const p = { x: n.x!, y: n.y! }; feet.add(footRect(p, n.f)); marks.add(markRect(p, n.f)); };
  for (const n of nodes) if (n.fixed) put(n);
  const free = nodes.filter((n) => !n.fixed).sort((a, b) => a.order - b.order);
  const maxR = Math.hypot(room.r - room.l, room.b - room.t);
  const rl = room.l - 0.01, rr = room.r + 0.01, rt = room.t - 0.01, rb = room.b + 0.01;
  for (const n of free) {
    const f = n.f;
    // §26.1 (D-2949, D-3401): only a node with room for its label can lose it; a mark-only node never calls the fallback.
    const named = f.lw > 0 ? 1 : 0;
    // footRect's and markRect's extents about the node's position (room.ts).
    const fh = f.lw <= 0 ? f.w / 2 : Math.max(f.w, f.lw) / 2, fb = f.lw <= 0 ? f.bottom : f.bottom + f.lbelow, mh = f.w / 2;
    const inside = (x: number, y: number) => x - fh >= rl && x + fh <= rr && y - f.top >= rt && y + fb <= rb;
    const footFree = (x: number, y: number) => inside(x, y) && ok(x, y) && !feet.near(x - fh, y - f.top, x + fh, y + fb, gap);
    const markFree = (x: number, y: number) => inside(x, y) && ok(x, y) && !marks.near(x - mh, y - f.top, x + mh, y + f.bottom, gap);
    const markOnly = (x: number, y: number) => inside(x, y) && !marks.near(x - mh, y - f.top, x + mh, y + f.bottom, gap);
    let best: Point | null = null;
    const own = prefer?.(n);
    if (own) {
      // One pass (SEARCH; SEARCH_HUB above TICKS_UP_TO nodes) finds the first place in this node's cluster with footprint room, and remembers the first in
      // its cluster with mark room and the first with footprint room outside it.
      let markOwn: Point | null = null, anyFoot: Point | null = null;
      best = search(n.x!, n.y!, cx, cy, (x, y) => {
        if (footFree(x, y)) {
          anyFoot ??= { x, y };
          if (own(x, y)) return true;
        } else if (!markOwn && own(x, y) && markFree(x, y)) markOwn = { x, y };
        return false;
      }, nodes.length <= TICKS_UP_TO ? SEARCH : SEARCH_HUB);
      if (!best) markOwn ??= search(n.x!, n.y!, cx, cy, (x, y) => own(x, y) && markFree(x, y), maxR);
      if (!best && markOwn) { best = markOwn; lost += named; }
      best ??= anyFoot;
      if (!best) { lost += named; best = search(n.x!, n.y!, cx, cy, markFree, maxR) ?? search(n.x!, n.y!, cx, cy, markOnly, maxR); }
      if (best) { n.x = best.x; n.y = best.y; }
      put(n);
      continue;
    }
    best ??= search(n.x!, n.y!, cx, cy, footFree, SEARCH);
    if (!best) { lost += named; best = search(n.x!, n.y!, cx, cy, markFree, maxR) ?? search(n.x!, n.y!, cx, cy, markOnly, maxR); }
    if (best) { n.x = best.x; n.y = best.y; }
    put(n);
  }
  return lost;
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

// ------------------------------------------------------------------------------------------------ slice GL
// Slice GL (docs/contracts/v1-graph.md §21.3; R258, R259; D-2951…D-2954): heavy nodes and hub mode.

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

/** The model's edges whose both ends are drawn, one per pair (D-902), as node keys in the model's edge order. */
function drawnEdges(model: GraphModel): [NodeKey, NodeKey][] {
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n.key]));
  const seen = new Set<string>();
  const out: [NodeKey, NodeKey][] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (!a || !b || a === b) continue;
    const pair = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    out.push([a, b]);
  }
  return out;
}

/** §21.3: each drawn node's drawn degree (not the vault-wide `node.degree`, R121, D-975). */
export function drawnDegrees(model: GraphModel): Map<NodeKey, number> {
  const d = new Map<NodeKey, number>(model.nodes.map((n) => [n.key, 0]));
  for (const [a, b] of drawnEdges(model)) { d.set(a, d.get(a)! + 1); d.set(b, d.get(b)! + 1); }
  return d;
}

/** §21.3, R258 Heavy (D-2951): the non-centre nodes by drawn degree descending, ties by R121's order (the model's
 *  order); the first max(1, ⌈HEAVY_SHARE × (N − 1)⌉) of them with drawn degree ≥ HEAVY_MIN_LINKS. */
export function heavyNodes(model: GraphModel): NodeKey[] {
  const N = model.nodes.length;
  if (N <= 1) return [];
  const d = drawnDegrees(model);
  const order = model.nodes.map((n, i) => ({ n, i })).filter((x) => !x.n.centre && x.n.key !== model.centre);
  order.sort((a, b) => d.get(b.n.key)! - d.get(a.n.key)! || a.i - b.i);
  const q = Math.max(1, Math.ceil(HEAVY_SHARE * (N - 1)));
  return order.slice(0, q).filter((x) => d.get(x.n.key)! >= HEAVY_MIN_LINKS).map((x) => x.n.key);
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
/** §21.3 (R258): 0.13.1's forces without a heavy node (D-2954); in hub mode degree-scaled repulsion, long hub links and
 *  short leaf links (D-2952). The simulation is built from exactly this object. */
export function forceConfig(model: GraphModel, opts: LayoutOpts = {}): ForceConfig {
  const distance = opts.distance ?? 140, charge = opts.charge ?? -520;
  const scale = opts.scale ?? 'full';
  const heavy = heavyNodes(model);
  const hubMode = heavy.length > 0;
  const deg = drawnDegrees(model);
  const hv = new Set(heavy);
  const centre = model.centre ?? model.nodes.find((n) => n.centre)?.key ?? null;
  const strength = new Map<NodeKey, number>(model.nodes.map((n) => [n.key, hubMode ? charge * Math.min(CHARGE_MAX, Math.sqrt(Math.max(1, deg.get(n.key)!))) : charge]));
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n.key]));
  const links: ForceLink[] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (!a || !b) continue;
    let dist = distance, s = LINK_STRENGTH;
    if (hubMode) {
      if ((hv.has(a) && hv.has(b)) || (a === centre && hv.has(b)) || (b === centre && hv.has(a))) dist = HUB_LINK * distance;
      else if (deg.get(a) === 1 || deg.get(b) === 1) { dist = LEAF_LINK * distance; s = LEAF_STRENGTH; }
    }
    links.push({ a, b, distance: dist, strength: s });
  }
  const collide = new Map<NodeKey, number>(model.nodes.map((n) => [n.key, collideRadius(n, scale)]));
  return { hubMode, heavy, distance, charge, strength, links, collide, ticks: ticksFor(model.nodes.length) };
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

/** §21.6: the canvas `svg`'s attributes for the drawn positions' report (none without a layout). */
export function layoutAttrs(info: LayoutInfo | null | undefined): Record<string, string> | undefined {
  return info ? { 'data-layout-fill': info.fill, 'data-hub-mode': info.hubMode ? 'on' : 'off' } : undefined;
}
