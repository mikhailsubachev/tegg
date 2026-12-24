// Drawings without crossing links (docs/contracts/v1-graph.md §27.9; D-3589), pure and without the DOM as clusters.ts:
// a planar embedding (the left-right algorithm, Brandes 2009), a straight-line drawing of it (Tutte 1963), then forces
// that open the drawing and never let a note pass through a link. Nodes are indices; every step is deterministic (D-913).
import type { Point } from './geometry';

type Pair = [number, number];

/** A depth-first walk without recursion (a worker's stack is small). `step(v, i)` looks at the i-th of v's `count(v)`
 *  entries: the node to walk to, NEXT to go on, or DONE to go on after `after`. `after(v, i)` runs when the entry is
 *  finished, its walk included; false ends everything. */
const NEXT = -1, DONE = -2;
function walk(root: number, count: (v: number) => number, step: (v: number, i: number) => number, after: (v: number, i: number) => boolean): boolean {
  const path = [root], at = [0];
  while (path.length) {
    const top = path.length - 1, v = path[top], i = at[top];
    if (i < count(v)) {
      const w = step(v, i);
      if (w >= 0) { path.push(w); at.push(0); continue; }
      if (w === DONE && !after(v, i)) return false;
      at[top]++;
    } else {
      path.pop(); at.pop();
      if (top > 0) { if (!after(path[top - 1], at[top - 1])) return false; at[top - 1]++; }
    }
  }
  return true;
}

/** For each node its neighbours in their order round it in a drawing without crossings; null when there is none. */
export function embed(n: number, edges: Pair[]): number[][] | null {
  if (n > 2 && edges.length > 3 * n - 6) return null;
  const beside: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) { beside[a].push(b); beside[b].push(a); }
  // a directed link v → w is the number v · n + w; -1 is none
  const id = (v: number, w: number) => v * n + w, tail = (e: number) => Math.floor(e / n), head = (e: number) => e % n;
  const height = new Int32Array(n).fill(-1), parent: number[] = new Array(n).fill(-1), out: number[][] = beside.map(() => []);
  /** The lowest height a link leads back to, the second lowest, and the order in which a node's links are looked at. */
  const low = new Map<number, number>(), low2 = new Map<number, number>(), nest = new Map<number, number>();
  const roots: number[] = [];
  for (let r = 0; r < n; r++) {
    if (height[r] >= 0) continue;
    height[r] = 0; roots.push(r);
    walk(r, (v) => beside[v].length, (v, i) => {
      const w = beside[v][i], e = id(v, w);
      if (low.has(e) || low.has(id(w, v))) return NEXT;
      out[v].push(w); low.set(e, height[v]); low2.set(e, height[v]);
      if (height[w] < 0) { parent[w] = e; height[w] = height[v] + 1; return w; }
      low.set(e, height[w]);
      return DONE;
    }, (v, i) => {
      const e = id(v, beside[v][i]), up = parent[v], l = low.get(e)!, l2 = low2.get(e)!;
      nest.set(e, 2 * l + (l2 < height[v] ? 1 : 0));
      if (up < 0) return true;
      const u = low.get(up)!;
      if (l < u) { low2.set(up, Math.min(u, l2)); low.set(up, l); } else low2.set(up, Math.min(low2.get(up)!, l > u ? l : l2));
      return true;
    });
  }
  const byNest = () => out.forEach((l, v) => l.sort((a, b) => nest.get(id(v, a))! - nest.get(id(v, b))! || a - b));
  byNest();

  // the links leading back, as pairs of spans that must lie on different sides
  type Span = { lo: number; hi: number };
  type Sides = { l: Span; r: Span };
  const none = (): Span => ({ lo: -1, hi: -1 }), empty = (s: Span) => s.lo < 0 && s.hi < 0;
  const stack: Sides[] = [], bottom = new Map<number, Sides | undefined>(), lowEdge = new Map<number, number>();
  const ref = new Map<number, number>(), side = new Map<number, number>();
  const top = (): Sides | undefined => stack[stack.length - 1];
  const flip = (s: Sides) => { const t = s.l; s.l = s.r; s.r = t; };
  const against = (s: Span, e: number) => !empty(s) && low.get(s.hi)! > low.get(e)!;
  const lowest = (s: Sides) => (empty(s.l) ? low.get(s.r.lo)! : empty(s.r) ? low.get(s.l.lo)! : Math.min(low.get(s.l.lo)!, low.get(s.r.lo)!));
  const constrain = (e: number, up: number): boolean => {
    const p: Sides = { l: none(), r: none() };
    do {
      const q = stack.pop()!;
      if (!empty(q.l)) flip(q);
      if (!empty(q.l)) return false;
      if (low.get(q.r.lo)! > low.get(up)!) {
        if (empty(p.r)) p.r.hi = q.r.hi; else ref.set(p.r.lo, q.r.hi);
        p.r.lo = q.r.lo;
      } else ref.set(q.r.lo, lowEdge.get(up)!);
    } while (top() !== bottom.get(e));
    for (let q = top(); q && (against(q.l, e) || against(q.r, e)); q = top()) {
      stack.pop();
      if (against(q.r, e)) flip(q);
      if (against(q.r, e)) return false;
      if (p.r.lo >= 0) ref.set(p.r.lo, q.r.hi);
      if (q.r.lo >= 0) p.r.lo = q.r.lo;
      if (empty(p.l)) p.l.hi = q.l.hi; else ref.set(p.l.lo, q.l.hi);
      p.l.lo = q.l.lo;
    }
    if (!empty(p.l) || !empty(p.r)) stack.push(p);
    return true;
  };
  /** Forgets the links that lead back to where link `e` starts. */
  const trim = (e: number) => {
    const u = tail(e);
    for (let s = top(); s && lowest(s) === height[u]; s = top()) { stack.pop(); if (s.l.lo >= 0) side.set(s.l.lo, -1); }
    const s = top();
    if (!s) return;
    while (s.l.hi >= 0 && head(s.l.hi) === u) s.l.hi = ref.get(s.l.hi) ?? -1;
    if (s.l.hi < 0 && s.l.lo >= 0) { ref.set(s.l.lo, s.r.lo); side.set(s.l.lo, -1); s.l.lo = -1; }
    while (s.r.hi >= 0 && head(s.r.hi) === u) s.r.hi = ref.get(s.r.hi) ?? -1;
    if (s.r.hi < 0 && s.r.lo >= 0) { ref.set(s.r.lo, s.l.lo); side.set(s.r.lo, -1); s.r.lo = -1; }
    if (low.get(e)! < height[u]) { const l = s.l.hi, r = s.r.hi; ref.set(e, l >= 0 && (r < 0 || low.get(l)! > low.get(r)!) ? l : r); }
  };
  for (const r of roots) {
    const fits = walk(r, (v) => out[v].length, (v, i) => {
      const w = out[v][i], e = id(v, w);
      bottom.set(e, top());
      if (e === parent[w]) return w;
      lowEdge.set(e, e); stack.push({ l: none(), r: { lo: e, hi: e } });
      return DONE;
    }, (v, i) => {
      const e = id(v, out[v][i]);
      if (e === parent[out[v][i]]) trim(e);
      if (low.get(e)! >= height[v]) return true;
      if (i > 0) return constrain(e, parent[v]);
      lowEdge.set(parent[v], lowEdge.get(e)!);
      return true;
    });
    if (!fits) return null;
  }

  const sign = (e: number): number => {
    const chain: number[] = [];
    for (let x = e; (ref.get(x) ?? -1) >= 0; x = ref.get(x)!) chain.push(x);
    for (const x of chain.reverse()) { side.set(x, (side.get(x) ?? 1) * (side.get(ref.get(x)!) ?? 1)); ref.delete(x); }
    return side.get(e) ?? 1;
  };
  for (const e of nest.keys()) nest.set(e, sign(e) * nest.get(e)!);
  byNest();
  const round = out.map((l) => [...l]), left = new Int32Array(n), right = new Int32Array(n);
  for (const r of roots) walk(r, (v) => out[v].length, (v, i) => {
    const w = out[v][i], e = id(v, w);
    if (e === parent[w]) { round[w].unshift(v); left[v] = right[v] = w; return w; }
    if ((side.get(e) ?? 1) === 1) round[w].splice(round[w].indexOf(right[w]) + 1, 0, v);
    else { round[w].splice(round[w].indexOf(left[w]), 0, v); left[w] = v; }
    return NEXT;
  }, () => true);
  return round;
}
export const isPlanar = (n: number, edges: Pair[]): boolean => embed(n, edges) !== null;

/** The faces of an embedding, each as the nodes met going round it. */
export function facesOf(round: number[][]): number[][] {
  const n = round.length, at = round.map((l) => new Map(l.map((w, i) => [w, i]))), seen = new Set<number>(), out: number[][] = [];
  for (let v = 0; v < n; v++) for (const w of round[v]) {
    const face: number[] = [];
    for (let a = v, b = w; !seen.has(a * n + b);) {
      seen.add(a * n + b); face.push(a);
      const next = round[b][(at[b].get(a)! + 1) % round[b].length];
      a = b; b = next;
    }
    if (face.length) out.push(face);
  }
  return out;
}

/** The links by block (indices): two links share one when a ring of links holds both. */
function blocksOf(n: number, edges: Pair[]): number[][] {
  const at: number[][] = Array.from({ length: n }, () => []);
  edges.forEach(([a, b], e) => { at[a].push(e); at[b].push(e); });
  const order = new Int32Array(n).fill(-1), low = new Int32Array(n), used = new Uint8Array(edges.length), open: number[] = [], out: number[][] = [];
  const far = (v: number, i: number) => { const [a, b] = edges[at[v][i]]; return a === v ? b : a; };
  let t = 0;
  for (let r = 0; r < n; r++) {
    if (order[r] >= 0) continue;
    order[r] = low[r] = t++;
    walk(r, (v) => at[v].length, (v, i) => {
      const e = at[v][i], w = far(v, i);
      if (used[e]) return NEXT;
      used[e] = 1; open.push(e);
      if (order[w] >= 0) { low[v] = Math.min(low[v], order[w]); return NEXT; }
      order[w] = low[w] = t++;
      return w;
    }, (v, i) => {
      const w = far(v, i);
      low[v] = Math.min(low[v], low[w]);
      if (low[w] >= order[v]) out.push(open.splice(open.lastIndexOf(at[v][i])));
      return true;
    });
  }
  return out;
}

/** An embedding of a connected planar graph in which its blocks lie beside each other: what hangs on a block lies in the
 *  largest face there, and what hangs on one note keeps the order it has round it in the drawing `p`. */
export function arrange(n: number, edges: Pair[], p: Point[]): number[][] {
  const parts = blocksOf(n, edges).map((es) => {
    const nodes = [...new Set(es.flatMap((e) => edges[e]))].sort((a, b) => a - b), ix = new Map(nodes.map((v, i) => [v, i]));
    const round = embed(nodes.length, es.map((e): Pair => [ix.get(edges[e][0])!, ix.get(edges[e][1])!]))!;
    return { nodes, round: new Map(nodes.map((v, i) => [v, round[i].map((w) => nodes[w])])), faces: facesOf(round).map((f) => f.map((w) => nodes[w])) };
  });
  const round: number[][] = Array.from({ length: n }, () => []);
  if (!parts.length) return round;
  const of: number[][] = round.map(() => []);
  parts.forEach((b, i) => b.nodes.forEach((v) => of[v].push(i)));
  // the blocks from the largest one outwards, each with the note it hangs on, and how many notes hang on a note
  const root = parts.reduce((m, b, i) => (b.nodes.length > parts[m].nodes.length ? i : m), 0), seen = new Uint8Array(parts.length), order = [{ part: root, up: -1 }];
  seen[root] = 1;
  for (let q = 0; q < order.length; q++) for (const v of parts[order[q].part].nodes) for (const c of of[v]) if (!seen[c]) { seen[c] = 1; order.push({ part: c, up: v }); }
  const hangs = new Float64Array(n);
  for (let q = order.length - 1; q > 0; q--) { const { part, up } = order[q]; for (const v of parts[part].nodes) if (v !== up) hangs[up] += 1 + hangs[v]; }
  const largest = (faces: number[][]) => {
    const room = (f: number[]) => f.reduce((s, v) => s + 1 + hangs[v], 0);
    return faces.reduce((a, b) => (room(b) > room(a) ? b : a));
  };
  const angle = (v: number, l: number[]) => {
    let x = 0, y = 0;
    for (const w of l) { const d = Math.hypot(p[w].x - p[v].x, p[w].y - p[v].y) || 1; x += (p[w].x - p[v].x) / d; y += (p[w].y - p[v].y) / d; }
    return Math.atan2(y, x);
  };
  /** Per note its neighbours block by block, the block nearest the root first, each opened at the face for the others. */
  const lists: number[][][] = round.map(() => []);
  for (const { part, up } of order) {
    const b = parts[part], outer = largest(up < 0 ? b.faces : b.faces.filter((f) => f.includes(up)));
    for (const v of b.nodes) {
      const face = outer.includes(v) ? outer : largest(b.faces.filter((f) => f.includes(v)));
      // `facesOf` turns from the link it came by to the one after it, so the face lies between these two
      const l = b.round.get(v)!, from = face[(face.indexOf(v) + face.length - 1) % face.length], k = l.indexOf(from) + 1;
      lists[v].push([...l.slice(k), ...l.slice(0, k)]);
    }
  }
  lists.forEach((l, v) => {
    const first = l.length ? angle(v, l[0]) : 0, turn = (x: number[]) => (angle(v, x) - first + 4 * Math.PI) % (2 * Math.PI);
    round[v] = [l[0] ?? [], ...l.slice(1).map((x) => ({ x, t: turn(x) })).sort((a, b) => a.t - b.t).map((o) => o.x)].flat();
  });
  return round;
}

/** A straight-line drawing of a connected graph's embedding, in the unit circle: every face is filled with a ring of
 *  helper points, the largest one's ring lies on the circle, and every other point at the mean of its neighbours. */
export function straight(round: number[][]): Point[] {
  const faces = facesOf(round), outer = faces.reduce((m, f, i) => (f.length > faces[m].length ? i : m), 0);
  const to: number[][] = round.map((l) => [...l]), fixed = new Map<number, Point>();
  const link = (a: number, b: number) => { to[a].push(b); to[b].push(a); };
  faces.forEach((f, i) => {
    const k = f.length, first = to.length;
    for (let j = 0; j < k; j++) to.push([]);
    for (let j = 0; j < k; j++) { link(first + j, f[j]); link(first + j, f[(j + 1) % k]); if (k > 2 || !j) link(first + j, first + ((j + 1) % k)); }
    if (i === outer) for (let j = 0; j < k; j++) { const a = (2 * Math.PI * j) / k; fixed.set(first + j, { x: Math.cos(a), y: Math.sin(a) }); }
    else { to.push([]); for (let j = 0; j < k; j++) link(first + k, first + j); }
  });
  const n = to.length, free = to.map((_, i) => i).filter((i) => !fixed.has(i));
  /** Conjugate gradients along one axis. */
  const solve = (of: (p: Point) => number): Float64Array => {
    const x = new Float64Array(n), rest = new Float64Array(n), dir = new Float64Array(n), out = new Float64Array(n);
    for (const [i, p] of fixed) x[i] = of(p);
    let size = 0;
    for (const i of free) { for (const j of to[i]) rest[i] += x[j]; size += (rest[i] * rest[i]) / to[i].length; }
    for (const i of free) dir[i] = rest[i] / to[i].length;
    for (let t = 0; t < 4 * n && size > 1e-30; t++) {
      let slope = 0;
      for (const i of free) { let s = to[i].length * dir[i]; for (const j of to[i]) s -= dir[j]; out[i] = s; slope += s * dir[i]; }
      if (!(slope > 0)) break;
      const by = size / slope, was = size;
      size = 0;
      for (const i of free) { x[i] += by * dir[i]; rest[i] -= by * out[i]; size += (rest[i] * rest[i]) / to[i].length; }
      for (const i of free) dir[i] = rest[i] / to[i].length + (size / was) * dir[i];
    }
    return x;
  };
  const x = solve((p) => p.x), y = solve((p) => p.y);
  return round.map((_, i) => ({ x: x[i], y: y[i] }));
}

/** Opens a drawing: links towards their wanted lengths `want`, notes (radii `r`) `gap` px apart and off other notes' links.
 *  A note and a link move less than half the way to each other, along the line that joins them, so a drawing without
 *  crossing links stays one. `pin` (-1: none) goes to (0, 0). Yields after each round. */
export function* spread(from: Point[], r: number[], edges: Pair[], want: number[], pin: number, rounds: number, gap: number): Generator<void, Point[], void> {
  const n = from.length, m = edges.length, dx = new Float64Array(n), dy = new Float64Array(n), share = new Float64Array(n);
  const A = Int32Array.from(edges, (e) => e[0]), B = Int32Array.from(edges, (e) => e[1]);
  let have = 0, wish = 0;
  edges.forEach(([a, b], e) => { have += Math.hypot(from[a].x - from[b].x, from[a].y - from[b].y); wish += want[e]; });
  const scale = have ? wish / have : 1, home = pin >= 0 ? from[pin] : { x: 0, y: 0 }, mean = wish / (m || 1), reach = 5 * mean;
  const X = Float64Array.from(from, (q) => (q.x - home.x) * scale), Y = Float64Array.from(from, (q) => (q.y - home.y) * scale);
  for (let t = 0; t < rounds; t++) {
    yield;
    const step = Math.max(1.5, mean * 0.5 * (1 - t / rounds)), far = Math.max(2.1 * step, gap + 12);
    dx.fill(0); dy.fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const x = X[i] - X[j], y = Y[i] - Y[j];
      if (x > reach || x < -reach || y > reach || y < -reach) continue;
      const d = Math.sqrt(x * x + y * y) || 1e-12, s = d - r[i] - r[j], f = Math.min(step, (mean * mean * 0.12) / d + (s < gap ? (gap - s) * 0.4 : 0)) / d;
      dx[i] += x * f; dy[i] += y * f; dx[j] -= x * f; dy[j] -= y * f;
    }
    for (let e = 0; e < m; e++) {
      const a = A[e], b = B[e], x = X[b] - X[a], y = Y[b] - Y[a], d = Math.sqrt(x * x + y * y) || 1e-12, f = ((d - want[e]) / d) * 0.35;
      dx[a] += x * f; dy[a] += y * f; dx[b] -= x * f; dy[b] -= y * f;
    }
    // every note near a link: which, the direction to the link's nearest point, and how far either may go along it
    const note: number[] = [], line: number[] = [], ux: number[] = [], uy: number[] = [], may: number[] = [];
    for (let e = 0; e < m; e++) {
      const a = A[e], b = B[e], ex = X[b] - X[a], ey = Y[b] - Y[a], long = ex * ex + ey * ey || 1e-24;
      const x0 = Math.min(X[a], X[b]) - far, x1 = Math.max(X[a], X[b]) + far, y0 = Math.min(Y[a], Y[b]) - far, y1 = Math.max(Y[a], Y[b]) + far;
      for (let v = 0; v < n; v++) {
        if (X[v] < x0 || X[v] > x1 || Y[v] < y0 || Y[v] > y1 || v === a || v === b) continue;
        const u = Math.max(0, Math.min(1, ((X[v] - X[a]) * ex + (Y[v] - Y[a]) * ey) / long)), x = X[a] + u * ex - X[v], y = Y[a] + u * ey - Y[v], d = Math.sqrt(x * x + y * y) || 1e-15;
        if (d >= far) continue;
        // never closer than it needs, and not at all when it is closer already
        note.push(v); line.push(e); ux.push(x / d); uy.push(y / d); may.push(Math.max(0, Math.min(0.45 * d, (d - r[v] - 2) / 2)));
        const s = r[v] + gap - d;
        if (s <= 0 || u <= 0 || u >= 1) continue;
        const f = (Math.min(step, s) * 0.5) / d, fx = x * f, fy = y * f;
        dx[v] -= fx; dy[v] -= fy; dx[a] += fx * (1 - u); dy[a] += fy * (1 - u); dx[b] += fx * u; dy[b] += fy * u;
      }
    }
    if (pin >= 0) dx[pin] = dy[pin] = 0;
    for (let i = 0; i < n; i++) { const d = Math.hypot(dx[i], dy[i]); if (d > step) { dx[i] *= step / d; dy[i] *= step / d; } }
    // what goes too far slides along the link, then what still does is shortened
    for (let again = 0; again < 3; again++) for (let c = 0; c < note.length; c++) {
      const x = ux[c], y = uy[c], v = note[c], over = dx[v] * x + dy[v] * y - may[c];
      if (over > 0) { dx[v] -= over * x; dy[v] -= over * y; }
      for (const a of [A[line[c]], B[line[c]]]) { const o = -(dx[a] * x + dy[a] * y) - may[c]; if (o > 0) { dx[a] += o * x; dy[a] += o * y; } }
    }
    share.fill(1);
    for (let c = 0; c < note.length; c++) {
      const x = ux[c], y = uy[c], v = note[c], along = dx[v] * x + dy[v] * y;
      if (along > may[c]) share[v] = Math.min(share[v], may[c] / along);
      for (const a of [A[line[c]], B[line[c]]]) { const o = -(dx[a] * x + dy[a] * y); if (o > may[c]) share[a] = Math.min(share[a], may[c] / o); }
    }
    for (let i = 0; i < n; i++) { X[i] += dx[i] * share[i]; Y[i] += dy[i] * share[i]; }
  }
  return from.map((_, i) => ({ x: X[i], y: Y[i] }));
}
