// Up to 14 drawn nodes (v1-graph §21.4.2): two steps against crossing links, both only where links still cross.
// `belowLines` (D-3590): a ring note under a link between two others crosses it with its own link to the centre; it moves
// towards the centre, below that line. `untie` (D-3589): the notes outside the ring were placed without looking at the
// links; where one crosses, they look for places with fewer. The centre never moves. Deterministic (D-913).
import { seeded, type Point } from './geometry';
import { MARK_GAP } from './marks';
import { boxGap as rectGap, footRect, LABEL_CLEAR, labelRect, markRect, type Footprint, type Rect } from './room';

/** A drawn note about the centre at (0, 0); `fixed`: it stays where it is. */
export type Tile = { x?: number; y?: number; f: Footprint; fixed: boolean };
export type TileLink = [Tile, Tile];
/** How many places may still be looked at: the same number for the same graph, so the picture stays deterministic (D-913). */
export type Work = { left: number };

/** Whether the segments a–b and c–d meet, touching included: a link through the centre's middle meets the centre's links. */
function meet(ax: number, ay: number, bx: number, by: number, c: Tile, d: Tile): boolean {
  const cx = c.x!, cy = c.y!, dx = d.x!, dy = d.y!, E = 1e-6;
  // apart along an axis: two links on one line don't meet either
  if (Math.max(ax, bx) < Math.min(cx, dx) - E || Math.max(cx, dx) < Math.min(ax, bx) - E || Math.max(ay, by) < Math.min(cy, dy) - E || Math.max(cy, dy) < Math.min(ay, by) - E) return false;
  const s1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), s2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if ((s1 > E && s2 > E) || (s1 < -E && s2 < -E)) return false;
  const s3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), s4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return !((s3 > E && s4 > E) || (s3 < -E && s4 < -E));
}
const apart = ([a, b]: TileLink, [u, v]: TileLink) => a !== u && a !== v && b !== u && b !== v;
const crossing = (l: TileLink, k: TileLink) => apart(l, k) && meet(l[0].x!, l[0].y!, l[1].x!, l[1].y!, k[0], k[1]);
/** Whether the segment a–b comes within `by` px of the rectangle. */
export function runsOver(ax: number, ay: number, bx: number, by: number, r: Rect, near: number): boolean {
  const l = r.l - near, t = r.t - near, R = r.r + near, b = r.b + near;
  if ((ax < l && bx < l) || (ax > R && bx > R) || (ay < t && by < t) || (ay > b && by > b)) return false;
  const dx = bx - ax, dy = by - ay;
  let lo = 0, hi = 1;
  if (Math.abs(dx) >= 1e-9) { const u = (l - ax) / dx, v = (R - ax) / dx; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); if (lo > hi) return false; }
  if (Math.abs(dy) >= 1e-9) { const u = (t - ay) / dy, v = (b - ay) / dy; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
  return lo <= hi;
}
/** What a place costs: a name under another note's mark (rule 8 comes first: never more of them than before), a
 *  crossing, a link over a mark, two names with no room for both, a link across a name, a link close by a mark; and 1
 *  for each UNTIE.px px from where the forces put the note and of its links. `work`: how many places `untie` looks at, shared
 *  among the graph's links (a place costs more with more of them), so the UI never waits for it (NFR-PERF-11). */
const UNTIE = { under: 3000, crossing: 1000, over: 200, name: 80, across: 12, close: 6, px: 60, near: 2, clear: 8, apart: 16, places: 700, rounds: 8, again: 6, work: 400_000 } as const;
/** Notes this far apart, names included, cost each other nothing. */
const FAR = Math.max(LABEL_CLEAR, MARK_GAP) + 0.01;
/** Moves the free tiles to places with fewer crossings and links over marks; `allowed` says where one may be, `spots` gives
 *  the places to try, `starts` pictures to try first where one is left, then `tries` random ones; `clear`: how far a
 *  link keeps from marks where it can, `prefer`: what a place costs on top; it stops
 *  when `work` is used up. Changes nothing where the fixed tiles alone account for all of them. */
function improved(nodes: Tile[], links: TileLink[], room: Rect, allowed: (n: Tile, x: number, y: number) => boolean, spots: (n: Tile) => Point[],
  { starts = [], tries = UNTIE.again, clear = UNTIE.clear, prefer = () => 0, work }: { starts?: Map<Tile, Point>[]; tries?: number; clear?: number; prefer?: (x: number, y: number) => number; work: Work }): void {
  const free = nodes.filter((n) => !n.fixed);
  if (!free.length) return;
  /** Round a mark, `clear` px wider, and its name: a link that stays out of it touches neither. */
  const round = (m: Rect, t: Rect): Rect => {
    const l = m.l - clear, u = m.t - clear, r = m.r + clear, b = m.b + clear;
    return t.r > t.l ? { l: Math.min(l, t.l), t: Math.min(u, t.t), r: Math.max(r, t.r), b: Math.max(b, t.b) } : { l, t: u, r, b };
  };
  // the boxes of every note where it lies now, by its place in `nodes`: they are read some 100,000 times
  const index = new Map(nodes.map((n, i) => [n, i])), box: { m: Rect; f: Rect; t: Rect; all: Rect }[] = [], mark = (n: Tile) => box[index.get(n)!].m, foot = (n: Tile) => box[index.get(n)!].f, name = (n: Tile) => box[index.get(n)!].t;
  const put = (n: Tile, p: Point) => { const m = markRect(p, n.f), t = labelRect(p, n.f); n.x = p.x; n.y = p.y; box[index.get(n)!] = { m, f: footRect(p, n.f), t, all: round(m, t) }; };
  for (const n of nodes) put(n, { x: n.x!, y: n.y! });
  const hides = (label: Rect, m: Rect) => label.r > label.l && rectGap(label, m) < 0.01;
  /** The crossings and the links over marks among these notes and links. */
  const lines = (ns: Tile[], ls: TileLink[], near: number = UNTIE.near) => {
    let c = 0;
    ls.forEach((l, i) => {
      const [a, b] = l;
      for (let j = i + 1; j < ls.length; j++) if (crossing(l, ls[j])) c += UNTIE.crossing;
      for (const n of ns) if (n !== a && n !== b && runsOver(a.x!, a.y!, b.x!, b.y!, mark(n), near)) c += UNTIE.over;
    });
    return c;
  };
  const under = () => { let c = 0; for (const a of nodes) for (const b of nodes) if (a !== b && hides(name(a), mark(b))) c++; return c; };
  const names = () => { let c = 0; for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (rectGap(foot(nodes[i]), foot(nodes[j])) < MARK_GAP) c += UNTIE.name; return c; };
  // `must`: what no place of the free notes can change
  const still = nodes.filter((n) => n.fixed), held = links.filter(([a, b]) => a.fixed && b.fixed);
  if (lines(nodes, links, 0) <= lines(still, held, 0)) return;
  const must = lines(still, held), hidden = under();
  let bad = lines(nodes, links);
  // each free note's links, by their other end `o` and the links they may cross; and the links of the others
  const own = new Map(free.map((n) => [n, links.filter((l) => l.includes(n)).map((l) => ({ o: l[0] === n ? l[1] : l[0], others: links.filter((k) => apart(l, k)) }))])), rest = new Map(free.map((n) => [n, links.filter((l) => !l.includes(n))]));
  const home = new Map(free.map((n) => [n, { x: n.x!, y: n.y! }]));
  // of the note's own links at a place: their lengths, in UNTIE.px, and how many links each of them crosses
  const long: number[] = [], met: number[] = [];
  /** From `limit` on it stops counting: the place is out already. */
  const cost = (n: Tile, x: number, y: number, limit: number): number => {
    if (!allowed(n, x, y)) return Infinity;
    work.left--;
    const p = { x, y }, f = footRect(p, n.f), from = home.get(n)!;
    if (f.l < room.l - 0.01 || f.r > room.r + 0.01 || f.t < room.t - 0.01 || f.b > room.b + 0.01) return Infinity;
    const m = markRect(p, n.f), t = labelRect(p, n.f);
    let c = Math.hypot(x - from.x, y - from.y) / UNTIE.px + prefer(x, y);
    if (c >= limit) return c;
    for (let i = 0; i < nodes.length; i++) {
      const o = nodes[i], b = box[i];
      if (o === n || rectGap(f, b.f) >= FAR) continue;
      if (rectGap(m, b.m) < MARK_GAP + 0.01) return Infinity;
      if (hides(t, b.m) || hides(b.t, m)) c += UNTIE.under;
      // LABEL_CLEAR from the ring, so that a live update keeps the place (§21.4.6)
      if (rectGap(f, b.f) < (o.fixed ? LABEL_CLEAR : MARK_GAP) + 0.01) c += UNTIE.name;
    }
    if (c >= limit) return c;
    // its own links' lengths and crossings first: most places are out for these alone
    const mine = own.get(n)!;
    let least = c;
    for (let i = 0; i < mine.length; i++) { const { o } = mine[i]; least += long[i] = Math.hypot(o.x! - x, o.y! - y) / UNTIE.px; met[i] = 0; }
    if (least >= limit) return least;
    for (let i = 0; i < mine.length; i++) for (const k of mine[i].others) if (meet(x, y, mine[i].o.x!, mine[i].o.y!, k[0], k[1])) { met[i]++; if ((least += UNTIE.crossing) >= limit) return least; }
    const all = round(m, t);
    for (const [a, b] of rest.get(n)!) {
      if (!runsOver(a.x!, a.y!, b.x!, b.y!, all, 0)) continue;
      if (runsOver(a.x!, a.y!, b.x!, b.y!, m, clear)) c += runsOver(a.x!, a.y!, b.x!, b.y!, m, UNTIE.near) ? UNTIE.over : UNTIE.close;
      if (t.r > t.l && runsOver(a.x!, a.y!, b.x!, b.y!, t, 0)) c += UNTIE.across;
      if (c >= limit) return c;
    }
    for (let j = 0; j < mine.length; j++) {
      const { o } = mine[j];
      c += long[j] + UNTIE.crossing * met[j];
      if (c >= limit) return c;
      for (let i = 0; i < nodes.length; i++) {
        const q = nodes[i], { m: r, t: u } = box[i];
        if (q === n || q === o || !runsOver(x, y, o.x!, o.y!, box[i].all, 0)) continue;
        if (runsOver(x, y, o.x!, o.y!, r, clear)) c += runsOver(x, y, o.x!, o.y!, r, UNTIE.near) ? UNTIE.over : UNTIE.close;
        if (u.r > u.l && runsOver(x, y, o.x!, o.y!, u, 0)) c += UNTIE.across;
      }
    }
    return c;
  };
  const places = new Map(free.map((n) => [n, spots(n)]));
  /** Each free note in turn goes to its best place, until none finds a better one. */
  const improve = () => {
    for (let round = 0, moved = true; moved && round < UNTIE.rounds && work.left > 0; round++) {
      moved = false;
      for (const n of free) {
        if (work.left <= 0) break;
        let least = cost(n, n.x!, n.y!, Infinity), to: Point | null = null;
        const see = (x: number, y: number) => { const c = cost(n, x, y, least); if (c < least - 1e-6) { least = c; to = { x, y }; } };
        see(home.get(n)!.x, home.get(n)!.y);
        for (const q of places.get(n)!) see(q.x, q.y);
        for (let s = 8; s >= 2 && to; s /= 2) { const { x, y }: Point = to; for (let k = 0; k < 8; k++) see(x + s * Math.cos((k * Math.PI) / 4), y + s * Math.sin((k * Math.PI) / 4)); }
        if (to) { put(n, to); moved = true; }
      }
    }
  };
  let best = [...home.values()], least = bad + names();
  const back = () => free.forEach((n, i) => put(n, best[i]));
  const rnd = seeded(0x7e99);
  for (let again = 0; again <= starts.length + tries && (again === 0 || (bad > must && work.left > 0)); again++) {
    back();
    const start = starts[again - 1];
    if (start) { for (const [n, q] of start) if (!n.fixed) put(n, q); }
    // about half of the notes start from another place
    else if (again) for (const n of free) if (rnd() < 0.5) { const at = places.get(n)!, q = at[Math.floor(rnd() * at.length)]; if (q && cost(n, q.x, q.y, Infinity) < Infinity) put(n, q); }
    improve();
    const w = lines(nodes, links), c = w + names();
    if (c < least && under() <= hidden) { least = c; bad = w; best = free.map((n) => ({ x: n.x!, y: n.y! })); }
  }
  back();
}

/** The notes outside the ring (the ones not `fixed`), over the room outside the ellipse. */
export function untie(nodes: Tile[], links: TileLink[], room: Rect, outside: (x: number, y: number) => boolean): void {
  const step = Math.max(12, Math.sqrt(((room.r - room.l) * (room.b - room.t)) / UNTIE.places)), places: Point[] = [];
  for (let y = room.t + step / 2; y < room.b; y += step) for (let x = room.l + step / 2; x < room.r; x += step) if (outside(x, y)) places.push({ x, y });
  improved(nodes, links, room, (_, x, y) => outside(x, y), () => places, { work: { left: Math.ceil(UNTIE.work / links.length) } });
}

/** Where a note may go inside the ring: `SECTOR` of the way to its neighbours' directions, so the ring's order stays. */
const SECTOR = 0.45;
/** `ring`: the ring's notes in slot order, on the ellipse `rx`, `ry` about the centre; `out`: how many links each has to
 *  notes outside the ring. Moves the notes that cross a line of two others; returns how many crossings are left,
 *  a link that runs over a mark (it can't be seen there) counted as one. `tries`: how often it starts again where one is left;
 *  `share`: the part of the work for the notes under the lines alone, the rest stays for moving the lines' ends as well. */
export function belowLines(centre: Tile | null, ring: Tile[], links: TileLink[], out: Map<Tile, number>, room: Rect, { rx, ry }: { rx: number; ry: number }, tries: number, work: Work, share = 1): number {
  // a link outwards ends at a mark-less stub far out, so that a note below a line pays for the crossing it gets there
  const none: Footprint = { w: 0, top: 0, bottom: 0, lw: 0, lbelow: 0 }, stubs: Tile[] = [], all = [...links];
  for (const [n, k] of out) for (let i = 0; i < k; i++) { const s: Tile = { x: 3 * n.x!, y: 3 * n.y!, f: none, fixed: true }; stubs.push(s); all.push([n, s]); }
  const crossed = () => { const l: TileLink[][] = []; all.forEach((a, i) => { for (let j = i + 1; j < all.length; j++) if (crossing(a, all[j])) l.push([a, all[j]]); }); return l; };
  let pairs = crossed();
  if (!pairs.length) return 0;
  const tiles = [...(centre ? [centre] : []), ...ring, ...stubs], onRing = new Set(ring);
  const turn = (x: number, y: number) => Math.atan2(y / ry, x / rx), slot = (2 * Math.PI) / ring.length;
  const angle = new Map(ring.map((n) => [n, turn(n.x!, n.y!)])), spot = (a: number, s: number): Point => ({ x: rx * s * Math.cos(a), y: ry * s * Math.sin(a) });
  const away = (n: Tile, x: number, y: number) => { const d = Math.abs(turn(x, y) - angle.get(n)!); return Math.min(d, 2 * Math.PI - d); };
  const inside = (n: Tile, x: number, y: number) => (x / rx) ** 2 + (y / ry) ** 2 <= 1 + 1e-6 && (!centre || away(n, x, y) <= SECTOR * slot + 1e-6);
  const spots = (n: Tile): Point[] => {
    const l: Point[] = [], a = angle.get(n)!;
    if (centre) { for (let s = 1; s > 0.2; s -= 0.08) for (const by of [0, 0.2, -0.2, 0.4, -0.4]) l.push(spot(a + by * slot, s)); }
    else for (let s = 0.9; s >= 0; s -= 0.15) for (let k = 0; k < 16; k++) l.push(spot(a + (k * Math.PI) / 8, s));
    return l;
  };
  // Several notes under one line, linked to each other, only gain when all of them are below it: each straight in, under the
  // longest lines first, the line's ends drawn together by `by` of a slot.
  const index = new Map(ring.map((n, k) => [n, k]));
  const lines = links.filter((l) => l[0] !== centre && l[1] !== centre).map((l) => {
    const [i, j] = l.map((x) => index.get(x)!).sort((a, b) => a - b), short = 2 * (j - i) <= ring.length;
    return { ends: short ? [ring[i], ring[j]] : [ring[j], ring[i]], under: ring.filter((_, k) => k !== i && k !== j && (k > i && k < j) === short) };
  }).filter((l) => l.under.length).sort((a, b) => b.under.length - a.under.length);
  const below = (by: number) => {
    const to = new Map<Tile, Point>(), now = (x: Tile) => to.get(x) ?? { x: x.x!, y: x.y! };
    for (const { ends, under } of lines) {
      ends.forEach((x, k) => { if (by && !to.has(x) && !x.fixed) to.set(x, spot(angle.get(x)! + (k ? -by : by) * slot, 1)); });
      const [a, b] = ends.map(now);
      for (const x of under) {
        if (x.fixed) continue;
        const p = now(x), q = angle.get(x)!;
        for (let s = Math.hypot(p.x / rx, p.y / ry); s > 0.2; s -= 0.04) {
          const c = spot(q, s), side = (y: Point) => (a.x - b.x) * (y.y - b.y) - (a.y - b.y) * (y.x - b.x);
          if (side(c) * side({ x: 0, y: 0 }) > 0 && !runsOver(a.x, a.y, b.x, b.y, footRect(c, x.f), UNTIE.near)) { to.set(x, c); break; }
        }
      }
    }
    return to;
  };
  const overs = () => { let c = 0; for (const [a, b] of links) for (const n of tiles) if (n !== a && n !== b && runsOver(a.x!, a.y!, b.x!, b.y!, markRect({ x: n.x!, y: n.y! }, n.f), 0)) c++; return c; };
  const crossedAtFirst = pairs, given = Math.ceil(work.left * share), first: Work = { left: given };
  // First only the notes whose own link to the centre is crossed; where that isn't enough, the ends of the lines too.
  for (const ends of [false, true]) {
    if (ends && !pairs.length && !overs()) break;
    const free = new Set<Tile>();
    for (const pair of ends ? crossedAtFirst : pairs) {
      const spokes = pair.filter((l) => centre && l.includes(centre));
      for (const l of spokes.length && !ends ? spokes : pair) for (const n of l) if (onRing.has(n)) free.add(n);
    }
    for (const n of ring) n.fixed = !free.has(n);
    // on the ring where it can be: 1 for each UNTIE.apart px inside it
    const prefer = (x: number, y: number) => ((1 - Math.hypot(x / rx, y / ry)) * Math.min(rx, ry)) / UNTIE.apart;
    improved(tiles, all, room, inside, spots, { starts: centre ? (ends ? [below(0.2), below(0.4)] : [below(0)]) : [], tries, clear: UNTIE.apart, prefer: centre ? prefer : undefined, work: ends ? work : first });
    if (!ends) work.left -= given - first.left;
    pairs = crossed();
  }
  return pairs.length + overs();
}
