// Slice GC (docs/contracts/v1-graph.md §27; D-3423…D-3440; R277…R281): the one layout of every graph above 14 drawn
// nodes, pure and without the DOM, so it runs in a worker. Clusters from the links (Louvain), forces that keep a cluster
// together, then a final pass that moves notes to undo crossings and open the fans. Nodes are indices in here, sorted by
// key, so the order of the input never shows (D-913).
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { GraphModel, NodeKey } from './graphModel';
import { seeded, ZOOM_MIN, type Point } from './geometry';
import { sortKey } from './keys';
import { arrange, isPlanar, spread, straight } from './planar';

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
/** D-3589: where links still cross after that pass. `weight`: what a crossing costs in the pass's rounds from `from` on, run
 *  once more; `never`: the same on a drawing that has none; `clear`: the same when
 *  a mark looks for a free place (a dot on a line costs 400 there too); `rounds`, `gap`: how long and how far that drawing is opened;
 *  `crowded`: how many more of the dots may have less than half the wanted gap; `smaller`: the least zoom it may be shown at, against today's; `hopeless`: it is given up when it
 *  would be shown at less than this before it is drawn together, `slow` for a group of more than `tangled` notes; `largest`: the most notes it is made for;
 *  `many`, `hard`: from this share of crossings to links on it comes first, or not at all in a group of more than `few` notes where some crossings have to stay. */
export const UNCROSS = { weight: 8, from: 20, never: 1e5, clear: 400, rounds: 250, gap: 14, crowded: 0.1, smaller: 0.6, hopeless: 0.4, slow: 0.55, largest: 1500, tangled: 200, many: 0.25, hard: 0.33, few: 60 } as const;
/** D-3435: the camera's margin in every view. */
export const FIT_MARGIN = 24;
/** D-3435: the mean link length (px at 100 %) at which scaling up stops. A first value: the owner sets it from pictures. */
export const LINK_MAX = 120;
/** `GraphCanvas`'s `View`, written out so this module stays free of React. */
export type DrawingView = { zoom: number; panX: number; panY: number; min?: number };

const SEED = 0x7e99;
const TICKS = 400;
const COLLIDE_FROM = 280;
/** The length of a link inside a cluster. */
const LINK = 46;
const TURN = 2 * Math.PI;

type Box = { width: number; height: number };
type Pair = [number, number];
/** A graph by index: radii, links, the links at each node and the pinned node (-1: none). */
type Net = { r: number[]; edges: Pair[]; at: number[][]; pin: number };

const net = (r: number[], edges: Pair[], pin: number): Net => {
  const at: number[][] = r.map(() => []);
  edges.forEach(([a, b], e) => { at[a].push(e); at[b].push(e); });
  return { r, edges, at, pin };
};
const other = (e: Pair, v: number) => (e[0] === v ? e[1] : e[0]);

// ------------------------------------------------------------------------------------------------ the input

export function clusterInput(model: GraphModel, canvas: Box): ClusterInput {
  const bySort = new Map(model.nodes.map((n) => [n.sortKey, n.key]));
  const seen = new Set<string>();
  const edges: [NodeKey, NodeKey][] = [];
  for (const e of model.edges) {
    const a = bySort.get(sortKey(e.a)), b = bySort.get(sortKey(e.b));
    if (a === undefined || b === undefined || a === b) continue;
    const id = a < b ? `${a}\n${b}` : `${b}\n${a}`;
    if (!seen.has(id)) { seen.add(id); edges.push([a, b]); }
  }
  return {
    nodes: model.nodes.map((n) => ({ key: n.key, size: n.size })), edges, canvas: { width: canvas.width, height: canvas.height }, centre: model.centre,
  };
}

function indexed(input: ClusterInput): { keys: NodeKey[]; net: Net } {
  const size = new Map(input.nodes.map((n) => [n.key, n.size]));
  const keys = [...size.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const ix = new Map(keys.map((k, i) => [k, i]));
  const n = keys.length;
  const pairs = new Set<number>();
  for (const [a, b] of input.edges) {
    const x = ix.get(a), y = ix.get(b);
    if (x !== undefined && y !== undefined && x !== y) pairs.add(Math.min(x, y) * n + Math.max(x, y));
  }
  const edges = [...pairs].sort((a, b) => a - b).map((p): Pair => [Math.floor(p / n), p % n]);
  return { keys, net: net(keys.map((k) => size.get(k)! / 2), edges, input.centre === null ? -1 : ix.get(input.centre) ?? -1) };
}

// ------------------------------------------------------------------------------------------------ groups and clusters

/** The connected groups, the largest first (then by their first node). */
function groupsOf(g: Net): number[][] {
  const seen = new Uint8Array(g.r.length);
  const out: number[][] = [];
  for (let i = 0; i < g.r.length; i++) {
    if (seen[i]) continue;
    seen[i] = 1;
    const ids = [i];
    for (let q = 0; q < ids.length; q++) for (const e of g.at[ids[q]]) {
      const o = other(g.edges[e], ids[q]);
      if (!seen[o]) { seen[o] = 1; ids.push(o); }
    }
    out.push(ids.sort((a, b) => a - b));
  }
  return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
}
function part(g: Net, ids: number[]): Net {
  const ix = new Map(ids.map((k, i) => [k, i]));
  const edges = g.edges.filter(([a]) => ix.has(a)).map(([a, b]): Pair => [ix.get(a)!, ix.get(b)!]);
  return net(ids.map((i) => g.r[i]), edges, ix.get(g.pin) ?? -1);
}

/** Louvain (modularity, local moves then merging) without the pinned node; its own number is -1. */
function louvain(g: Net): number[] {
  const of = g.r.map((_, i) => i);
  let links: Map<number, number>[] = g.r.map(() => new Map());
  for (const [a, b] of g.edges) if (a !== g.pin && b !== g.pin) { links[a].set(b, 1); links[b].set(a, 1); }
  for (let level = 0; level < 10; level++) {
    const weight = links.map((m) => { let s = 0; for (const v of m.values()) s += v; return s; });
    const all = weight.reduce((a, b) => a + b, 0) || 1;
    const home = links.map((_, i) => i), total = [...weight];
    let merged = false;
    for (let round = 0; round < 30; round++) {
      let moved = false;
      for (let i = 0; i < links.length; i++) {
        const to = new Map<number, number>();
        for (const [j, v] of links[i]) if (j !== i) to.set(home[j], (to.get(home[j]) ?? 0) + v);
        total[home[i]] -= weight[i];
        let best = home[i], gain = (to.get(best) ?? 0) - (total[best] * weight[i]) / all;
        for (const [c, v] of to) { const x = v - (total[c] * weight[i]) / all; if (x > gain + 1e-9) { gain = x; best = c; } }
        total[best] += weight[i];
        if (best !== home[i]) { home[i] = best; moved = merged = true; }
      }
      if (!moved) break;
    }
    if (!merged) break;
    const name = new Map<number, number>();
    for (const c of home) if (!name.has(c)) name.set(c, name.size);
    for (let i = 0; i < of.length; i++) of[i] = name.get(home[of[i]])!;
    const next: Map<number, number>[] = Array.from({ length: name.size }, () => new Map());
    links.forEach((m, i) => { const a = name.get(home[i])!; for (const [j, v] of m) { const b = name.get(home[j])!; next[a].set(b, (next[a].get(b) ?? 0) + v); } });
    links = next;
  }
  if (g.pin >= 0) of[g.pin] = -1;
  return of;
}
/** Cluster number per node, from the links alone; the centre is left out (not in the map). */
export function clustersOf(input: ClusterInput): Map<NodeKey, number> {
  const { keys, net: g } = indexed(input);
  const of = louvain(g);
  return new Map(keys.flatMap((k, i) => (i === g.pin ? [] : [[k, of[i]] as const])));
}

// ------------------------------------------------------------------------------------------------ the forces

/** How far from a note with `n` links its links have spread enough that a dot between two of them touches neither. */
const reach = (n: number) => (n * 7.5) / TURN;
/** The wanted distance of a one-link note from its hub with `n` links. */
const leafLength = (n: number) => Math.max(LINK * 0.55 + Math.sqrt(n) * 5, reach(n));

type Body = SimulationNodeDatum & { i: number };
type Spring = SimulationLinkDatum<Body> & { length: number; strength: number };

type Disc = { x: number; y: number; r: number };
/** Where the clusters start: each a disc as large as its notes need, laid out by the links between clusters, several
 *  times from different places; the arrangement whose links cross least is kept. */
function* clusterPlaces(g: Net, cluster: number[], rand: () => number): Generator<void, Map<number, Disc>, void> {
  const size = new Map<number, number>();
  for (const c of cluster) if (c >= 0) size.set(c, (size.get(c) ?? 0) + 1);
  const ids = [...size.keys()], ix = new Map(ids.map((c, i) => [c, i]));
  const hub = new Map<number, number>();
  cluster.forEach((c, i) => { if (c >= 0) hub.set(c, Math.max(hub.get(c) ?? 0, reach(g.at[i].length))); });
  const r = ids.map((c) => Math.max(LINK * 0.6 * Math.sqrt(size.get(c)!), hub.get(c)!));
  if (ids.length === 1) return new Map([[ids[0], { x: 0, y: 0, r: r[0] }]]);
  const weight = new Map<string, number>();
  for (const [a, b] of g.edges) {
    const x = ix.get(cluster[a]), y = ix.get(cluster[b]);
    if (x !== undefined && y !== undefined && x !== y) { const k = `${Math.min(x, y)} ${Math.max(x, y)}`; weight.set(k, (weight.get(k) ?? 0) + 1); }
  }
  const pairs = [...weight].map(([k, w]) => { const [a, b] = k.split(' ').map(Number); return { a, b, w }; });
  const wide = Math.sqrt(r.reduce((s, x) => s + x * x, 0));
  let best: Point[] = [], least = Infinity;
  for (let t = 0; t < STARTS && least > 0; t++) {
    const bodies: Body[] = ids.map((_, i) => { const a = rand() * TURN, d = wide * Math.sqrt(rand()); return { i, x: Math.cos(a) * d, y: Math.sin(a) * d }; });
    const springs = pairs.map(({ a, b, w }): Spring => ({ source: a, target: b, length: r[a] + r[b] + LINK, strength: Math.min(1, 0.3 + w * 0.1) }));
    const sim = forceSimulation(bodies).randomSource(rand)
      .force('link', forceLink<Body, Spring>(springs).distance((l) => l.length).strength((l) => l.strength))
      .force('charge', forceManyBody<Body>().strength((b) => -6 * r[b.i]))
      .force('x', forceX<Body>(0).strength(0.02)).force('y', forceY<Body>(0).strength(0.02)).stop();
    sim.alphaDecay(1 - Math.pow(0.001, 1 / 300));
    for (let k = 0; k < 300; k++) { if (k === 200) sim.force('collide', forceCollide<Body>((b) => r[b.i] + 6)); sim.tick(); if (k % 10 === 0) yield; }
    const p = bodies.map((b) => ({ x: b.x!, y: b.y! }));
    let c = 0;
    for (let i = 0; i < pairs.length; i++) {
      const { a, b } = pairs[i];
      for (let j = i + 1; j < pairs.length; j++) { const { a: u, b: v } = pairs[j]; if (u !== a && u !== b && v !== a && v !== b && cross(p[a], p[b], p[u], p[v])) c += Math.min(pairs[i].w, 5) * Math.min(pairs[j].w, 5); }
      for (let k = 0; k < p.length; k++) if (k !== a && k !== b) { const d = toSegment(p[k], p[a], p[b]); if (d < r[k]) c += 4 * (1 - d / r[k]); }
      if (i % 20 === 0) yield;
    }
    if (c < least) { least = c; best = p; }
  }
  return new Map(ids.map((c, i) => [c, { ...best[i], r: r[i] * 0.8 }]));
}
const STARTS = 10;

/** One connected group: its nodes about (0, 0), the pinned one at it. Yields after each tick. */
function* forces(g: Net, aspect: number): Generator<void, Point[], void> {
  const n = g.r.length;
  if (n === 1) return [{ x: 0, y: 0 }];
  const degree = g.at.map((l) => l.length);
  const cluster = louvain(g);
  const rand = seeded(SEED);
  const start = yield* clusterPlaces(g, cluster, rand);
  const bodies: Body[] = g.r.map((_, i) => {
    if (i === g.pin) return { i, x: 0, y: 0, fx: 0, fy: 0 };
    const c = start.get(cluster[i])!, a = rand() * TURN, d = c.r * Math.sqrt(rand());
    return { i, x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d };
  });
  const springs = g.edges.map(([a, b]): Spring => {
    const few = Math.min(degree[a], degree[b]), many = Math.max(degree[a], degree[b]);
    if (few === 1) return { source: a, target: b, length: leafLength(many), strength: 1 };
    const same = a === g.pin || b === g.pin || cluster[a] === cluster[b];
    return { source: a, target: b, length: Math.max(LINK * (same ? 1 : 2.2) + Math.sqrt(few) * 4, reach(many) * 1.1), strength: (same ? 1 : 0.35) / few };
  });
  const sim = forceSimulation(bodies).randomSource(rand)
    .force('link', forceLink<Body, Spring>(springs).distance((l) => l.length).strength((l) => l.strength))
    .force('charge', forceManyBody<Body>().strength((b) => -90 * (1 + Math.min(4, Math.sqrt(degree[b.i]) / 2))).theta(0.7))
    .force('x', forceX<Body>(0).strength(0.035 / aspect)).force('y', forceY<Body>(0).strength(0.035 * aspect))
    .stop();
  sim.alphaDecay(1 - Math.pow(0.001, 1 / TICKS));
  for (let t = 0; t < TICKS; t++) {
    if (t === COLLIDE_FROM) sim.force('collide', forceCollide<Body>((b) => g.r[b.i] + 4).iterations(2));
    sim.tick();
    yield;
  }
  return bodies.map((b) => ({ x: b.x!, y: b.y! }));
}

// ------------------------------------------------------------------------------------------------ the final pass

/** Indices by square cell, so a cost looks only at what is near. */
class Cells {
  private cells = new Map<number, number[]>();
  constructor(private side: number) {}
  box(x0: number, y0: number, x1: number, y1: number, out: number[] = []): number[] {
    const s = this.side;
    for (let x = Math.floor(x0 / s); x <= Math.floor(x1 / s); x++) for (let y = Math.floor(y0 / s); y <= Math.floor(y1 / s); y++) out.push((x + 50000) * 100000 + y + 50000);
    return out;
  }
  /** The cells along a segment (some twice, where two pieces meet). */
  along(a: Point, b: Point): number[] {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / this.side)), out: number[] = [];
    for (let i = 0; i < n; i++) {
      const x0 = a.x + ((b.x - a.x) * i) / n, y0 = a.y + ((b.y - a.y) * i) / n, x1 = a.x + ((b.x - a.x) * (i + 1)) / n, y1 = a.y + ((b.y - a.y) * (i + 1)) / n;
      this.box(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), out);
    }
    return out;
  }
  in(cell: number): number[] | undefined { return this.cells.get(cell); }
  add(i: number, cells: number[]) { for (const c of cells) { const l = this.cells.get(c); if (l) l.push(i); else this.cells.set(c, [i]); } }
  remove(i: number, cells: number[]) { for (const c of cells) { const l = this.cells.get(c)!; l[l.indexOf(i)] = l[l.length - 1]; l.pop(); } }
}
const turns = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const cross = (a: Point, b: Point, c: Point, d: Point) => turns(a, b, c) * turns(a, b, d) < 0 && turns(c, d, a) * turns(c, d, b) < 0;
function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
/** The largest radius a dot has (R279), and how near a line may pass a dot without a cost. */
const MOST_R = 10;
const CLEAR = 5;

/** The last rounds, which clear the dots still on other notes' lines. */
const LATE = 10;
/** About 10 s on the reference Mac; a graph of 1,000 notes in clusters needs a third of it (D-3425). */
const MOST_WORK = 3e8;
/** The same for clearing the marks at the end, in places looked at times notes and links: some seconds. */
const MOST_CLEARING = 1e9;

/** The room under the centre's mark for its name, the only one shown at rest (FR-GRP-01 AC-71), px on screen: a name of
 *  ordinary length, as names are cut at 22 characters. `top`: the ring round the mark. */
const NAME = { half: 62, height: 21, top: 5 };
/** One connected group: 40 rounds that move a note, with its one-link notes, where the cost of D-3431 is lower. A later run
 *  gives a crossing another cost, starts at a later round and does at most `most` work. */
function* tune(g: Net, from: Point[], perPx: number, crossing: number = SPACING.crossing, first = 0, most = MOST_WORK): Generator<void, Point[], void> {
  const { r, edges, at } = g, n = r.length, W = { ...SPACING, crossing };
  const p = from.map((q) => ({ x: q.x, y: q.y }));
  if (n < 3) return p;
  const rand = seeded(SEED);
  const lines = new Cells(60), dots = new Cells(40);
  const lineAt = edges.map(([a, b]) => lines.along(p[a], p[b]));
  lineAt.forEach((c, e) => lines.add(e, c));
  const dotAt = p.map((q) => dots.box(q.x, q.y, q.x, q.y));
  dotAt.forEach((c, i) => dots.add(i, c));
  const seenLine = new Int32Array(edges.length), seenDot = new Int32Array(n);
  const moving = new Uint8Array(n), movingLine = new Uint8Array(edges.length);
  let stamp = 0;
  /** Dots and lines looked at so far: a tangle without clusters stops early, at the same step every time. */
  let work = 0;
  /** What a dot touching another note's line costs on top, more in the last rounds, when the picture has settled. */
  let touch = 1.5;
  const near = (s: number) => (s < CLEAR ? W.line * (1 - Math.max(s, -CLEAR) / CLEAR) + (s < 1 ? touch : 0) : 0);
  const gapCost = (angle: number, ideal: number) => { if (angle >= ideal) return 0; const t = 1 - angle / ideal; return W.angle * t * t; };
  const idealAngle = (k: number) => Math.min(0.6, (TURN / k) * 0.8);
  // the centre's name (NAME), a little larger than `perPx` gives, as the drawing's final size isn't known yet
  const pin = g.pin, nameHalf = NAME.half * perPx * 1.5 + CLEAR, nameEnd = NAME.height * perPx * 1.5 + CLEAR;
  const underName = (i: number) => {
    const x = Math.abs(p[i].x - p[pin].x) - r[i], y = p[i].y - p[pin].y - r[pin] - NAME.top;
    return x < nameHalf && y > -r[i] - CLEAR && y < nameEnd + r[i];
  };
  const angles = (i: number, skipMoving: boolean) => {
    const out: number[] = [];
    for (const e of at[i]) { const o = other(edges[e], i); if (!skipMoving || !moving[o]) out.push(Math.atan2(p[o].y - p[i].y, p[o].x - p[i].x)); }
    return out.sort((a, b) => a - b);
  };
  const around = (a: number[], ideal: number) => {
    if (a.length < 2) return 0;
    let c = gapCost(a[0] + TURN - a[a.length - 1], ideal);
    for (let k = 1; k < a.length; k++) c += gapCost(a[k] - a[k - 1], ideal);
    return c;
  };
  /** Whether the dot touches a line that doesn't end at it, or one of its lines another dot. */
  const touches = (v: number): boolean => {
    const by = r[v] + 1;
    for (const cell of lines.box(p[v].x - by, p[v].y - by, p[v].x + by, p[v].y + by)) for (const e of lines.in(cell) ?? []) {
      const [a, b] = edges[e];
      if (a !== v && b !== v && toSegment(p[v], p[a], p[b]) < by) return true;
    }
    return at[v].some((e) => { const [a, b] = edges[e]; return p.some((q, i) => i !== a && i !== b && toSegment(q, p[a], p[b]) < r[i] + 1); });
  };
  /** The spokes of a hub that stays, sorted: adding one only changes the gap it falls into. */
  type Fan = { hub: number; spoke: number; rest: number[]; base: number; ideal: number };

  const cost = (group: number[], own: number[], fans: Fan[], turning: number[], limit: number): number => {
    let c = 0;
    for (const e of own) { const [a, b] = edges[e]; c += (W.length * Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y)) / LINK; }
    for (const i of group) {
      const q = p[i], far = W.want + r[i] + MOST_R;
      if (pin >= 0 && underName(i)) c += 8;
      for (const cell of dots.box(q.x - far, q.y - far, q.x + far, q.y + far)) {
        const l = dots.in(cell);
        if (l) work += l.length;
        if (l) for (const j of l) if (!moving[j]) {
          const s = Math.hypot(q.x - p[j].x, q.y - p[j].y) - r[i] - r[j];
          if (s < W.want) { const z = 1 - s / W.want; c += W.gap * z * z; if (s < W.least + 0.5) c += 1 + W.least - s; }
        }
      }
      stamp++;
      const by = r[i] + CLEAR;
      for (const cell of lines.box(q.x - by, q.y - by, q.x + by, q.y + by)) {
        const l = lines.in(cell);
        if (l) work += l.length;
        if (l) for (const e of l) if (!movingLine[e] && seenLine[e] !== stamp) {
          seenLine[e] = stamp;
          const [a, b] = edges[e];
          if (a !== i && b !== i) c += near(toSegment(q, p[a], p[b]) - r[i]);
        }
      }
    }
    if (c > limit) return c;
    for (const f of fans) {
      if (!f.rest.length) continue;
      const a = Math.atan2(p[f.spoke].y - p[f.hub].y, p[f.spoke].x - p[f.hub].x);
      let lo = 0, hi = f.rest.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (f.rest[m] < a) lo = m + 1; else hi = m; }
      const before = lo ? f.rest[lo - 1] : f.rest[f.rest.length - 1] - TURN, after = lo < f.rest.length ? f.rest[lo] : f.rest[0] + TURN;
      c += f.base + gapCost(a - before, f.ideal) + gapCost(after - a, f.ideal) - (f.rest.length > 1 ? gapCost(after - before, f.ideal) : 0);
    }
    for (const i of turning) c += around(angles(i, false), idealAngle(at[i].length));
    if (c > limit) return c;
    for (let x = 0; x < own.length; x++) {
      const [a, b] = edges[own[x]], A = p[a], B = p[b];
      const mark = ++stamp;
      for (const cell of lines.along(A, B)) {
        const l = lines.in(cell);
        if (l) work += l.length;
        if (l) for (const f of l) {
          if (movingLine[f] || seenLine[f] === mark) continue;
          seenLine[f] = mark;
          const [u, v] = edges[f];
          if (u !== a && u !== b && v !== a && v !== b && cross(A, B, p[u], p[v])) c += W.crossing;
        }
      }
      const by = MOST_R + CLEAR, vx = Math.abs(A.x - B.x) >= Math.abs(A.y - B.y) ? 0 : by, vy = by - vx;
      // the dots beside the line: its cells, and those of the same line moved by `by` to either side
      for (const s of [-1, 0, 1]) for (const cell of dots.along({ x: A.x + s * vx, y: A.y + s * vy }, { x: B.x + s * vx, y: B.y + s * vy })) {
        const l = dots.in(cell);
        if (l) for (const j of l) {
          if (moving[j] || j === a || j === b || seenDot[j] === mark) continue;
          seenDot[j] = mark;
          c += near(toSegment(p[j], A, B) - r[j]);
        }
      }
      for (let y = x + 1; y < own.length; y++) { const [u, v] = edges[own[y]]; if (u !== a && u !== b && v !== a && v !== b && cross(A, B, p[u], p[v])) c += W.crossing; }
      if (c > limit) return c;
    }
    return c;
  };

  for (let round = first; round < ROUNDS && work < most; round++) {
    const heat = 1 - round / ROUNDS;
    const late = round >= ROUNDS - LATE;
    if (late) touch = round >= ROUNDS - 4 ? 30 : 8;
    let moved = false;
    for (let v = 0; v < n; v++) {
      const links = at[v].length;
      if (v === g.pin || !links || work >= most) continue;
      yield;
      const group = [v];
      // every third round a note goes alone, else with its one-link notes
      if (links > 1 && round % 3 !== 2) for (const e of at[v]) { const o = other(edges[e], v); if (at[o].length === 1 && o !== g.pin) group.push(o); }
      for (const i of group) moving[i] = 1;
      const own = group.length === 1 ? at[v] : [...new Set(group.flatMap((i) => at[i]))];
      for (const e of own) movingLine[e] = 1;
      const fixed = at[v].map((e) => other(edges[e], v)).filter((o) => !moving[o]);
      const fans = fixed.map((hub): Fan => { const rest = angles(hub, true), ideal = idealAngle(at[hub].length); return { hub, spoke: v, rest, base: around(rest, ideal), ideal }; });
      const turning = links > 1 ? [v] : [];
      const was = group.map((i) => ({ x: p[i].x, y: p[i].y }));
      const { x, y } = was[0];
      const ring = (cx: number, cy: number, least: number, wide: number) => { const a = rand() * TURN, d = least + rand() * wide; return { x: cx + Math.cos(a) * d - x, y: cy + Math.sin(a) * d - y }; };
      const tries: Point[] = [];
      if (fixed.length) {
        if (links > 1) {
          const mx = fixed.reduce((s, o) => s + p[o].x, 0) / fixed.length, my = fixed.reduce((s, o) => s + p[o].y, 0) / fixed.length;
          for (let k = 0; k < 6; k++) tries.push(ring(mx, my, 15, 90));
        }
        const hub = fixed[Math.floor(rand() * fixed.length)];
        const least = Math.max(r[hub] + 18 + Math.sqrt(at[hub].length) * 4, reach(at[hub].length));
        for (let k = 0; k < (links > 1 ? 4 : 10); k++) tries.push(ring(p[hub].x, p[hub].y, least, 28 + reach(at[hub].length) * 0.5));
      }
      for (let k = 0; k < 6; k++) tries.push(ring(x, y, 3, 50 * (0.2 + heat)));
      if (late && links < 20 && touches(v)) for (let k = 0; k < 40; k++) tries.push(ring(x, y, 3, 120));
      let best = cost(group, own, fans, turning, Infinity), to: Point | null = null;
      for (const d of tries) {
        group.forEach((i, k) => { p[i].x = was[k].x + d.x; p[i].y = was[k].y + d.y; });
        const c = cost(group, own, fans, turning, best);
        if (c < best - 1e-6) { best = c; to = d; }
      }
      group.forEach((i, k) => { p[i].x = was[k].x + (to?.x ?? 0); p[i].y = was[k].y + (to?.y ?? 0); });
      for (const i of group) moving[i] = 0;
      for (const e of own) movingLine[e] = 0;
      if (!to) continue;
      moved = true;
      for (const i of group) { dots.remove(i, dotAt[i]); dotAt[i] = dots.box(p[i].x, p[i].y, p[i].x, p[i].y); dots.add(i, dotAt[i]); }
      for (const e of own) { lines.remove(e, lineAt[e]); lineAt[e] = lines.along(p[edges[e][0]], p[edges[e][1]]); lines.add(e, lineAt[e]); }
    }
    if (!moved) break;
  }
  return p;
}

// ------------------------------------------------------------------------------------------------ putting groups together

const aspectOf = (c: Box) => Math.min(1.8, Math.max(1 / 1.8, c.width / c.height || 1));
const middle = (p: Point[]): Point => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length });
const moved = (p: Point[], dx: number, dy: number) => p.map((q) => ({ x: q.x + dx, y: q.y + dy }));

/** D-3427: the largest group in the middle, the smaller ones and the unlinked notes on an ellipse outside all of it. */
function* together(g: Net, groups: number[][], drawn: Point[][], aspect: number): Generator<void, Point[], void> {
  const out: Point[] = new Array(g.r.length);
  const put = (ids: number[], p: Point[]) => ids.forEach((i, k) => { out[i] = p[k]; });
  const home = middle(drawn[0]), main = groups[0].includes(g.pin) ? drawn[0] : moved(drawn[0], -home.x, -home.y);
  put(groups[0], main);
  if (groups.length > 1) {
    const high = Math.max(40, ...main.map((q) => Math.hypot(q.x / aspect, q.y))), wide = high * aspect;
    const small = groups.slice(1).map((ids, i) => {
      const m = middle(drawn[i + 1]), p = moved(drawn[i + 1], -m.x, -m.y);
      return { ids, p, r: Math.max(...p.map((q, j) => Math.hypot(q.x, q.y) + g.r[ids[j]])) + 6 };
    });
    // each taken circle in every cell where the middle of another one could meet it
    const CELL = 64, reachOf = Math.max(...small.map((s) => s.r)) + 8, taken = new Map<string, { x: number; y: number; r: number }[]>();
    const cell = (v: number) => Math.floor(v / CELL);
    const take = (t: { x: number; y: number; r: number }) => {
      for (let x = cell(t.x - t.r - reachOf); x <= cell(t.x + t.r + reachOf); x++) for (let y = cell(t.y - t.r - reachOf); y <= cell(t.y + t.r + reachOf); y++) {
        const key = `${x},${y}`, list = taken.get(key);
        if (list) list.push(t); else taken.set(key, [t]);
      }
    };
    /** Per radius, how far out each direction is full already (many unlinked notes have the same one). */
    const full = new Map<number, number[]>();
    for (const { ids, p, r } of small) {
      yield;
      const from = full.get(r) ?? [];
      full.set(r, from);
      let best: Point = { x: 0, y: 0 }, least = Infinity;
      for (let deg = 0; deg < 360; deg += 2) {
        const ux = Math.cos((deg * Math.PI) / 180), uy = Math.sin((deg * Math.PI) / 180), edge = 1 / Math.hypot(ux / wide, uy / high);
        let d = from[deg] ?? edge + r + 20;
        for (; d / edge < least - 1e-9; d += 6) {
          const x = ux * d, y = uy * d;
          if ((taken.get(`${cell(x)},${cell(y)}`) ?? []).every((t) => Math.hypot(t.x - x, t.y - y) >= t.r + r + 8)) { least = d / edge; best = { x, y }; break; }
        }
        from[deg] = d;
      }
      put(ids, moved(p, best.x, best.y));
      take({ ...best, r });
    }
  }
  // the centre is at (0, 0) whichever group holds it
  if (g.pin >= 0 && !groups[0].includes(g.pin)) { const c = out[g.pin]; return moved(out, -c.x, -c.y); }
  return out;
}

// ------------------------------------------------------------------------------------------------ scaling and the camera

type Extent = { l: number; t: number; r: number; b: number };
function extent(positions: Positions, size: (key: NodeKey) => number, factor = 1): Extent {
  const e = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  for (const [k, p] of positions) {
    const r = size(k) / 2, x = p.x * factor, y = p.y * factor;
    if (x - r < e.l) e.l = x - r;
    if (x + r > e.r) e.r = x + r;
    if (y - r < e.t) e.t = y - r;
    if (y + r > e.b) e.b = y + r;
  }
  return e;
}
/** Summed in the order of the sorted links, so the rounding is the same whatever the order of the input. */
function meanLink(input: ClusterInput, positions: Positions): number {
  const { keys, net: g } = indexed(input);
  let sum = 0, n = 0;
  for (const [a, b] of g.edges) { const p = positions.get(keys[a]), q = positions.get(keys[b]); if (p && q) { sum += Math.hypot(p.x - q.x, p.y - q.y); n++; } }
  return n ? sum / n : 0;
}
/** R278: the factor (≥ 1, the same for both axes) that `scaleUp` multiplies every position with. */
export function scaleFactor(input: ClusterInput, positions: Positions): number {
  const link = meanLink(input, positions);
  if (positions.size < 2 || !link) return 1;
  const size = new Map(input.nodes.map((n) => [n.key, n.size]));
  const w = input.canvas.width - 2 * FIT_MARGIN, h = input.canvas.height - 2 * FIT_MARGIN;
  const fits = (f: number) => { const e = extent(positions, (k) => size.get(k) ?? 0, f); return e.r - e.l <= w && e.b - e.t <= h; };
  let lo = 1, hi = LINK_MAX / link;
  if (hi <= 1 || !fits(1)) return 1;
  if (fits(hi)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
  return lo;
}
/** R278: `positions` about (0, 0) times `scaleFactor`. The layouts below return positions already scaled; scaling those again
 *  gives the factor 1 (± 0.1 %). */
export function scaleUp(input: ClusterInput, positions: Positions): Positions {
  const f = scaleFactor(input, positions);
  return new Map([...positions].map(([k, p]) => [k, { x: p.x * f, y: p.y * f }]));
}
/** The box round all marks centred on the canvas (D-3432), zoom at most 1. */
export function fitDrawing(positions: Positions, sizes: Map<NodeKey, number>, canvas: Box): DrawingView {
  if (!positions.size || !(canvas.width > 0) || !(canvas.height > 0)) return { zoom: 1, panX: 0, panY: 0 };
  const e = extent(positions, (k) => sizes.get(k) ?? 0);
  const room = (side: number) => Math.max(1, side - 2 * FIT_MARGIN);
  const zoom = Math.min(1, room(canvas.width) / (e.r - e.l || 1), room(canvas.height) / (e.b - e.t || 1));
  return { zoom, panX: -zoom * ((e.l + e.r) / 2), panY: -zoom * ((e.t + e.b) / 2), ...(zoom < ZOOM_MIN ? { min: zoom } : {}) };
}

// ------------------------------------------------------------------------------------------------ the layouts

const toMap = (keys: NodeKey[], p: Point[]): Positions => new Map(keys.map((k, i) => [k, p[i]]));
function run<T>(steps: Generator<void, T, void>): T { for (;;) { const s = steps.next(); if (s.done) return s.value; } }

/** `quickLayout` in slices, for the UI thread (§27.2). */
export function* quickSteps(input: ClusterInput): Generator<void, Positions, void> {
  const { keys, net: g } = indexed(input);
  if (!keys.length) return new Map();
  const groups = groupsOf(g), aspect = aspectOf(input.canvas), drawn: Point[][] = [];
  for (const ids of groups) drawn.push(yield* forces(part(g, ids), aspect));
  return scaleUp(input, toMap(keys, yield* together(g, groups, drawn, aspect)));
}
/** The forces' picture, outer ring included. */
export function quickLayout(input: ClusterInput): Positions { return run(quickSteps(input)); }

/** How many links cross each link; the count ends soon after `most` crossings (thousands of links take seconds). */
function crossed(g: Net, p: Point[], most = Infinity): number[] {
  const out = g.edges.map(() => 0);
  for (let i = 0, all = 0; i < g.edges.length && all <= most; i++) {
    const [a, b] = g.edges[i], A = p[a], B = p[b], l = Math.min(A.x, B.x), r = Math.max(A.x, B.x), t = Math.min(A.y, B.y), d = Math.max(A.y, B.y);
    for (let j = i + 1; j < g.edges.length; j++) {
      const [u, v] = g.edges[j], U = p[u], V = p[v];
      if ((U.x < l && V.x < l) || (U.x > r && V.x > r) || (U.y < t && V.y < t) || (U.y > d && V.y > d)) continue;
      if (u !== a && u !== b && v !== a && v !== b && cross(A, B, U, V)) { out[i]++; out[j]++; all++; }
    }
  }
  return out;
}
const crossings = (g: Net, p: Point[], most?: number) => crossed(g, p, most).reduce((a, b) => a + b, 0) / 2;
/** Crossing links and dots that touch a line which doesn't end at them: one reads as badly as the other. */
function faults(g: Net, p: Point[]): number {
  let c = crossings(g, p);
  for (const [a, b] of g.edges) {
    const A = p[a], B = p[b], l = Math.min(A.x, B.x) - MOST_R, r = Math.max(A.x, B.x) + MOST_R, t = Math.min(A.y, B.y) - MOST_R, d = Math.max(A.y, B.y) + MOST_R;
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      if (q.x >= l && q.x <= r && q.y >= t && q.y <= d && i !== a && i !== b && toSegment(q, A, B) <= g.r[i]) c++;
    }
  }
  return c;
}
/** The share of the dots with less than half the wanted gap to another one. */
function crowded(g: Net, p: Point[]): number {
  const order = p.map((_, i) => i).sort((a, b) => p[a].x - p[b].x || a - b), tight = new Uint8Array(p.length), gap = SPACING.want / 2;
  order.forEach((i, k) => {
    for (let l = k + 1; l < order.length && p[order[l]].x - p[i].x < 2 * MOST_R + gap; l++) {
      const j = order[l];
      if (Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) < g.r[i] + g.r[j] + gap) tight[i] = tight[j] = 1;
    }
  });
  return tight.reduce((a, b) => a + b, 0) / p.length;
}
/** The drawing turned about (0, 0) as it fits the canvas best. */
function turned(p: Point[], canvas: Box): Point[] {
  let best = p, least = Infinity;
  for (let deg = 0; deg < 180; deg += 5) {
    const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), q = p.map(({ x, y }) => ({ x: x * c - y * s, y: x * s + y * c }));
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const { x, y } of q) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    const size = Math.max((r - l) / (canvas.width || 1), (b - t) / (canvas.height || 1));
    if (size < least - 1e-9) { least = size; best = q; }
  }
  return best;
}
/** D-3589: one connected group drawn anew without crossing links, or with only those of links that no such drawing has room
 *  for (the ones crossed most today); then the pass again, which now never adds a crossing. `null` where the new drawing
 *  would not be taken anyway: a large group that has to keep crossings, or one that needs far more space. */
function* uncrossed(g: Net, now: Point[], perPx: number, canvas: Box): Generator<void, Point[] | null, void> {
  const n = g.r.length;
  if (n > UNCROSS.largest) return null;
  let edges = g.edges;
  if (!isPlanar(n, edges)) {
    if (n > UNCROSS.tangled) return null;
    const c = crossed(g, now);
    edges = g.edges.filter((_, e) => !c[e]);
    for (const e of g.edges.map((_, e) => e).filter((e) => c[e]).sort((a, b) => c[a] - c[b] || a - b)) {
      yield;
      if (isPlanar(n, [...edges, g.edges[e]])) edges.push(g.edges[e]);
    }
  }
  yield;
  const flat = straight(arrange(n, edges, now));
  const open = yield* spread(flat, g.r, edges, edges.map((e) => wanted(g, e, 1.2)), g.pin, UNCROSS.rounds, UNCROSS.gap);
  const fit = turned(open, canvas), sizes = new Map(g.r.map((x, i) => [String(i), 2 * x])), zoom = (p: Point[]) => fitDrawing(new Map(p.map((q, i) => [String(i), q])), sizes, canvas).zoom;
  return zoom(fit) < zoom(now) * (n > UNCROSS.tangled ? UNCROSS.slow : UNCROSS.hopeless) ? null : yield* tune(g, fit, perPx, UNCROSS.never, 0, MOST_WORK / 2);
}

/** The final pass in slices; the return value is the result. Where no link crosses after D-3431's pass, that is the result.
 *  Else (D-3589) the same pass goes on with a higher cost for a crossing, then each group is drawn anew without crossings; the
 *  other way round for a large group or many crossings, where the graph can do without any, and a larger tangle never anew. A later
 *  drawing is taken only when it has fewer faults, its dots keep their room and it isn't shown much smaller. */
export function* finalSteps(input: ClusterInput, quick: Positions): Generator<void, Positions, void> {
  const { keys, net: g } = indexed(input);
  if (!keys.length) return new Map();
  const groups = groupsOf(g), aspect = aspectOf(input.canvas), subs = groups.map((ids) => part(g, ids)), px: number[] = [];
  let drawn: Point[][] = [];
  for (const [i, ids] of groups.entries()) {
    const sub = subs[i], p = ids.map((i) => quick.get(keys[i]) ?? { x: 0, y: 0 });
    const c = sub.pin >= 0 ? p[sub.pin] : middle(p);
    const k = natural(sub, p);
    // px of the drawing per px on screen, about as the final picture will be shown
    const wide = new Map(p.map((q, i) => [String(i), q])), shown = fitDrawing(wide, new Map(sub.r.map((x, i) => [String(i), 2 * x])), input.canvas).zoom;
    px.push(k / shown);
    drawn.push(yield* tune(sub, p.map((q) => ({ x: (q.x - c.x) * k, y: (q.y - c.y) * k })), k / shown));
  }
  const points = (q: Positions) => keys.map((k) => q.get(k)!);
  let best = yield* finished(input, keys, g, groups, drawn, aspect, CROSSED);
  const today = crossings(g, points(best), g.edges.length);
  // a tangle with more crossings than links stays one, however long it is worked on
  if (!today || today > g.edges.length) return best;
  let least = faults(g, points(best));
  const sizes = new Map(input.nodes.map((n) => [n.key, n.size])), zoom = (q: Positions) => fitDrawing(q, sizes, input.canvas).zoom;
  const room = crowded(g, points(best)) + UNCROSS.crowded, small = zoom(best) * UNCROSS.smaller;
  // drawn anew, a group that can do without crossings has none; the second pass seldom gets there in a large group or where
  // many links cross. Where many cross and some have to stay, drawing anew takes the longest and gains the least.
  const crossing = subs.filter((sub, i) => crossings(sub, drawn[i], 0) > 0), clean = new Set(crossing.filter((sub) => sub.r.length <= UNCROSS.largest && isPlanar(sub.r.length, sub.edges)));
  const share = today / g.edges.length, first = [...clean].some((sub) => sub.r.length > UNCROSS.tangled) || (clean.size === crossing.length && share > UNCROSS.many);
  const hard = new Set(subs.filter((sub, i) => crossing.includes(sub) && !clean.has(sub) && sub.r.length > UNCROSS.few && crossings(sub, drawn[i], sub.edges.length) > UNCROSS.hard * sub.edges.length));
  const ways = first ? (['anew', 'again'] as const) : (['again', 'anew'] as const);
  for (const way of ways) {
    const next = [...drawn];
    let other = false;
    for (const [i, sub] of subs.entries()) {
      yield;
      if (!crossings(sub, drawn[i], 0) || (way === 'anew' && hard.has(sub))) continue;
      const p = yield* way === 'again' ? tune(sub, drawn[i], px[i], UNCROSS.weight, UNCROSS.from, MOST_WORK / 3) : uncrossed(sub, drawn[i], px[i], input.canvas);
      if (p) { next[i] = p; other = true; }
    }
    // no group crosses its own links: they came with the clearing, which now keeps off them
    if (!other && (crossing.length || way === 'anew')) continue;
    const q = yield* finished(input, keys, g, groups, next, aspect, UNCROSS.clear), c = faults(g, points(q));
    if (c < least && crowded(g, points(q)) <= room && zoom(q) >= small) { best = q; least = c; drawn = next; }
    if (!least) break;
  }
  return best;
}
/** What a crossing costs when a mark looks for a free place, against 400 for a dot on a line and 1 for each px. */
const CROSSED = 20;
/** The groups put together, scaled up, and every mark cleared. */
function* finished(input: ClusterInput, keys: NodeKey[], g: Net, groups: number[][], drawn: Point[][], aspect: number, crossing: number): Generator<void, Positions, void> {
  let out = scaleUp(input, toMap(keys, yield* together(g, groups, drawn, aspect)));
  yield;
  const left = { work: MOST_CLEARING };
  for (let again = 0; again < 10 && left.work > 0; again++) {
    const p = keys.map((k) => out.get(k)!);
    if (!(yield* clearMarks(input, g, p, left, crossing))) break;
    out = scaleUp(input, toMap(keys, p));
  }
  return out;
}
/** The least gap the last step leaves between two dots, as between the squares round them (FR-GRP-04 AC-4), and between
 *  a dot and the centre's name. */
const TIGHT = 2.5;
const FEW = 40;
/** `marks.ts`'s DOT_MIN_SCREEN, which the worker can't import. */
const LEAST_DOT = 4;
/** Below this zoom the room for the centre's name stops growing: there it would push the drawing ever wider. */
const NAME_FROM = 0.4;
/** Moves each dot that nearly touches another, lies under the centre's name or (when only a FEW are left) on a line, to a free place close by, the one with the
 *  fewest crossing links, each at the cost `crossing`. Changes `p`; whether any moved. */
function* clearMarks(input: ClusterInput, g: Net, p: Point[], left: { work: number }, crossing: number): Generator<void, boolean, void> {
  const { at, edges, pin } = g, n = p.length;
  const zoom = fitDrawing(new Map(p.map((q, i) => [String(i), q])), new Map(g.r.map((x, i) => [String(i), 2 * x])), input.canvas).zoom;
  // a dot is never drawn under LEAST_DOT px wide on screen, so far out it is larger than its size (D-3434)
  const r = g.r.map((x) => Math.max(x, (1.05 * LEAST_DOT) / 2 / zoom)), far = Math.max(zoom, NAME_FROM);
  const name = pin >= 0 ? NAME : null;
  const onName = (q: Point, i: number) => {
    if (!name) return false;
    const x = Math.abs(q.x - p[pin].x), y = q.y - p[pin].y, m = r[i] + TIGHT;
    return x < name.half / far + m && y > r[pin] + name.top - m && y < r[pin] + name.top + name.height / far + m;
  };
  const clear = (q: Point, i: number, o: Point, j: number) => Math.max(Math.abs(o.x - q.x), Math.abs(o.y - q.y)) >= r[i] + r[j] + TIGHT;
  const most = 2 * Math.max(...r) + SPACING.least;
  // the dots by cells of the widest reach two of them have, so that a place is compared with its neighbours only
  const cells = new Map<number, Map<number, number[]>>(), cell = (v: number) => Math.floor(v / most);
  const put = (i: number) => {
    const x = cell(p[i].x), y = cell(p[i].y), column = cells.get(x) ?? new Map<number, number[]>(), list = column.get(y);
    cells.set(x, column);
    if (list) list.push(i); else column.set(y, [i]);
  };
  const take = (i: number) => { const list = cells.get(cell(p[i].x))!.get(cell(p[i].y))!; list.splice(list.indexOf(i), 1); };
  p.forEach((_, i) => put(i));
  const apart = (q: Point, i: number) => {
    const cx = cell(q.x), cy = cell(q.y);
    for (let x = cx - 1; x <= cx + 1; x++) {
      const column = cells.get(x);
      if (column) for (let y = cy - 1; y <= cy + 1; y++) for (const j of column.get(y) ?? []) if (j !== i && !clear(q, i, p[j], j)) return false;
    }
    return true;
  };
  const order = p.map((_, i) => i).sort((a, b) => p[a].x - p[b].x || a - b);
  const bad = new Set<number>(), few = new Set<number>();
  for (let k = 0; k < n; k++) {
    const i = order[k];
    if (i !== pin && onName(p[i], i)) bad.add(i);
    for (let l = k + 1; l < n && p[order[l]].x - p[i].x < most; l++) {
      const j = order[l];
      const near = Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) < r[i] + r[j] + SPACING.least;
      if (clear(p[i], i, p[j], j)) { if (near) for (const k of [i, j]) if (k !== pin) few.add(k); continue; }
      bad.add(j === pin || (i !== pin && at[i].length <= at[j].length) ? i : j);
    }
  }
  yield;
  // gaps under SPACING.least and dots on other notes' lines, when few are left: the dot, or an end of the line
  for (let i = 0; i < n && few.size <= FEW; i++) { if (i % 100 === 0) yield; for (const [a, b] of edges) {
    if (a === i || b === i || toSegment(p[i], p[a], p[b]) >= r[i] + 1) continue;
    for (const k of [i, a, b]) if (k !== pin && at[k].length <= 4) few.add(k);
  } }
  if (few.size <= FEW) for (const i of few) bad.add(i);
  yield;
  // the places and the box round each line as plain numbers, so that `harm` passes over the far ones quickly
  const xs = Float64Array.from(p, (q) => q.x), ys = Float64Array.from(p, (q) => q.y);
  const [west, east, north, south] = [0, 1, 2, 3].map(() => new Float64Array(edges.length));
  const box = (l: number) => {
    const A = p[edges[l][0]], B = p[edges[l][1]];
    west[l] = Math.min(A.x, B.x); east[l] = Math.max(A.x, B.x); north[l] = Math.min(A.y, B.y); south[l] = Math.max(A.y, B.y);
  };
  edges.forEach((_, l) => box(l));
  /** What a place costs besides its distance: crossing links, dots on lines (its own dot and those its links would meet) and
   *  gaps under SPACING.least. From `limit` on it stops counting: the place is out already. */
  const harm = (i: number, q: Point, limit: number) => {
    let c = 0;
    for (let j = 0; j < n; j++) {
      const m = r[i] + r[j] + SPACING.least, x = xs[j] - q.x, y = ys[j] - q.y;
      if (x < m && x > -m && y < m && y > -m && j !== i && Math.hypot(x, y) < m && (c += 400) >= limit) return c;
    }
    const m = r[i] + 1;
    for (let l = 0; l < edges.length; l++) {
      if (east[l] < q.x - m || west[l] > q.x + m || south[l] < q.y - m || north[l] > q.y + m) continue;
      const [a, b] = edges[l];
      if (a !== i && b !== i && toSegment(q, p[a], p[b]) < m && (c += 400) >= limit) return c;
    }
    for (const e of at[i]) {
      const o = other(edges[e], i), O = p[o];
      const x0 = Math.min(q.x, O.x), x1 = Math.max(q.x, O.x), y0 = Math.min(q.y, O.y), y1 = Math.max(q.y, O.y);
      for (let l = 0; l < edges.length; l++) {
        if (east[l] < x0 || west[l] > x1 || south[l] < y0 || north[l] > y1) continue;
        const [a, b] = edges[l];
        if (a !== i && b !== i && a !== o && b !== o && cross(q, O, p[a], p[b]) && (c += crossing) >= limit) return c;
      }
      for (let j = 0; j < n; j++) {
        const d = r[j] + 1;
        if (xs[j] < x0 - d || xs[j] > x1 + d || ys[j] < y0 - d || ys[j] > y1 + d) continue;
        if (j !== i && j !== o && toSegment(p[j], q, O) < d && (c += 400) >= limit) return c;
      }
    }
    return c;
  };
  let moved = false;
  for (const i of [...bad].sort((a, b) => a - b)) {
    if (left.work <= 0) break;
    const fine = !onName(p[i], i) && apart(p[i], i);
    let best: Point | null = null, least = fine ? harm(i, p[i], Infinity) : Infinity, found = Infinity;
    if (fine && least < 200) continue;
    for (let d = 4; d <= 600 && d < least && d <= found + 200 && left.work > 0; d += 4) { yield; for (let k = 0; k < 24; k++) {
      const a = ((k + d * 0.1) * TURN) / 24, q = { x: p[i].x + Math.cos(a) * d, y: p[i].y + Math.sin(a) * d };
      left.work -= n;
      if (onName(q, i) || !apart(q, i)) continue;
      left.work -= (1 + at[i].length) * (n + edges.length);
      found = Math.min(found, d);
      const cost = d + harm(i, q, least - d);
      if (cost < least) { least = cost; best = q; }
    } }
    if (best) { take(i); p[i] = best; put(i); xs[i] = best.x; ys[i] = best.y; at[i].forEach(box); moved = true; }
    yield;
  }
  return moved;
}
/** The wanted length of a link, one between notes with more links `by` times LINK and more. */
function wanted(g: Net, [a, b]: Pair, by: number): number {
  const few = Math.min(g.at[a].length, g.at[b].length), many = Math.max(g.at[a].length, g.at[b].length);
  return few === 1 ? leafLength(many) : Math.max(LINK * by + Math.sqrt(few) * 4, reach(many) * 1.1);
}
/** The spacing's lengths are px before R278's scaling up: a scaled drawing goes back to about its links' wanted length. */
function natural(g: Net, p: Point[]): number {
  let want = 0, have = 0;
  for (const e of g.edges) { const [a, b] = e; want += wanted(g, e, 1.3); have += Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y); }
  return have > 0 ? Math.min(1, (want * STRETCH) / have) : 1;
}
/** How much longer than wanted the forces leave links. */
const STRETCH = 1.35;
export function finalLayout(input: ClusterInput, quick: Positions): Positions { return run(finalSteps(input, quick)); }

/** Live update (D-980): kept nodes stay; each new node gets a free place near its first kept neighbour. */
export function placeNew(input: ClusterInput, kept: Positions): Positions {
  const { keys, net: g } = indexed(input);
  const place: (Point | undefined)[] = keys.map((k) => { const p = kept.get(k); return p && { x: p.x, y: p.y }; });
  // the placed notes by cells, so that many new ones at once stay quick
  const widest = 2 * Math.max(0, ...g.r) + SPACING.want, cells = new Map<string, number[]>();
  const cell = (v: number) => Math.floor(v / widest);
  const put = (i: number, q: Point) => {
    place[i] = q;
    const key = `${cell(q.x)},${cell(q.y)}`, list = cells.get(key);
    if (list) list.push(i); else cells.set(key, [i]);
  };
  place.forEach((p, i) => { if (p) put(i, p); });
  /** `gap` at most SPACING.want. */
  const free = (q: Point, i: number, gap: number) => {
    for (let x = cell(q.x) - 1; x <= cell(q.x) + 1; x++) for (let y = cell(q.y) - 1; y <= cell(q.y) + 1; y++) {
      for (const j of cells.get(`${x},${y}`) ?? []) if (Math.hypot(place[j]!.x - q.x, place[j]!.y - q.y) < g.r[i] + g.r[j] + gap) return false;
    }
    return true;
  };
  const settle = (i: number, at: Point, from: number) => {
    for (let d = from; ; d += 12) for (let k = 0; k < 24; k++) {
      const a = -Math.PI / 2 + (k * TURN) / 24, q = { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d };
      if (free(q, i, SPACING.least)) { put(i, q); return; }
    }
  };
  /** Places inside the box round the drawing, which the camera shows, the ones nearest its corners first. */
  let spots: Point[] | null = null;
  const corners = () => {
    const at = place.filter((p): p is Point => !!p);
    if (at.length < 2) return [];
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const p of at) { l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); }
    const w = r - l, h = b - t, step = Math.max(SPACING.want, Math.sqrt((w * h) / 3000)), out: Point[] = [];
    for (let x = l; x <= r; x += step) for (let y = t; y <= b; y += step) out.push({ x, y });
    const far = (p: Point) => ((2 * p.x - l - r) / (w || 1)) ** 2 + ((2 * p.y - t - b) / (h || 1)) ** 2;
    return out.filter((p) => far(p) >= 1).sort((p, q) => far(p) - far(q));
  };
  const inCorner = (i: number): boolean => {
    spots ??= corners();
    for (let q = spots.pop(); q; q = spots.pop()) {
      const p = q;
      if (free(p, i, SPACING.want) && g.edges.every(([a, b]) => !place[a] || !place[b] || toSegment(p, place[a]!, place[b]!) >= g.r[i] + SPACING.least)) { put(i, p); return true; }
    }
    return false;
  };
  // first those beside a placed neighbour, then theirs; what is linked to nothing placed goes into a corner of the
  // drawing, or outside it when the corners are full
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < keys.length; i++) {
      if (place[i]) continue;
      const hub = g.at[i].map((e) => other(g.edges[e], i)).find((o) => place[o]);
      if (hub !== undefined) { settle(i, place[hub]!, LINK); again = true; }
    }
    if (again) continue;
    const i = place.findIndex((p) => !p);
    if (i < 0) break;
    again = true;
    if (inCorner(i)) continue;
    const drawn = place.filter((p): p is Point => !!p);
    const c = drawn.length ? middle(drawn) : { x: 0, y: 0 };
    settle(i, c, drawn.length ? Math.max(...drawn.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) + LINK : 0);
  }
  return toMap(keys, place as Point[]);
}
