// Slice GC (docs/acceptance/graph-clusters.md R281; docs/contracts/v1-graph.md §27.8): the seeded synthetic graphs K8,
// K8i, K8g and K56 as ClusterInput builders, as graph answers and as vault files, the limits still to be fixed (TBF),
// and measures of a drawing written from the criteria alone. No app module is imported at run time, so L1, L5 and L6
// tests share it. Names are made up (R281). "Hub" is a note with at least three one-link notes (R281).
import assert from 'node:assert/strict';

export type Pt = { x: number; y: number };
export type Pos = Map<string, Pt>;
export type Size = { width: number; height: number };
export type Pair = [string, string];
/** §27.1's `ClusterInput` in plain types: the L6 tests load this file too, and e2e/tsconfig.json (NodeNext) rejects the
 *  app's imports without extensions, type-only ones too. The L1 tests use the app's own type (the compiler compares them). */
export type ClusterInput = { nodes: { key: string; size: number }[]; edges: Pair[]; canvas: Size; centre: string | null };
/** A graph answer as `ui/src/graph/types.ts` has it, in plain types for the same reason. */
type NodeDto = { id: { path: string }; objectId: null; path: string; title: string; typeKey: string; depth: number; degree: number; tagKey: null; color: null };
type EdgeDto = { a: { path: string }; b: { path: string }; style: 'link'; ways: { kind: 'link'; from: { path: string }; key: null }[] };
export type ResultDto = { nodes: NodeDto[]; edges: EdgeDto[]; total: number; unfiltered: number; hidden: number; truncated: boolean; typeCounts: [string, number][] };
/** The canvases of R281; the phone has two. */
export const CANVAS = {
  full: { width: 900, height: 640 }, panel: { width: 288, height: 640 }, phone412: { width: 412, height: 760 }, phone360: { width: 360, height: 640 },
} as const;
export type CanvasName = keyof typeof CANVAS;
export const CANVASES = Object.keys(CANVAS) as CanvasName[];

// ------------------------------------------------------------------------------------------------ limits to be fixed

/** TBF (D-3433, D-3439): `null` until the first working build is measured on R281's graphs and the owner approves the
 *  figures. With `null` a test prints its figure and asserts only the exact parts of its criterion. Do not fill in a
 *  number without the owner's approval. Shares are 0…1, lengths drawing units (px at 100 %). */
export const TBF: {
  ac93_nearest_cluster_min: number | null;
  ac94_one_link_nearest_hub_min: number | null;
  ac94_openness_min: number | null;
  ac95_one_link_nearest_hub_min: number | null;
  ac95_crossings_max: number | null;
  /** AC-96 (1): `<graph> <canvas>` → the most crossings. */
  ac96_crossings_max: Record<string, number | null>;
  ac97_median_gap_min: number | null;
  /** AC-97 on K8i and K56: the same three figures. */
  ac97_large: Record<'K8i' | 'K56', { least_gap_min: number | null; dots_on_lines_max: number | null; median_gap_min: number | null }>;
  /** NFR-PERF-11 AC-12 (D-3439): the longest time the UI thread answers no timer, ms. */
  perf_ac12_ui_block_max_ms: number | null;
} = {
  ac93_nearest_cluster_min: null,
  ac94_one_link_nearest_hub_min: null,
  ac94_openness_min: null,
  ac95_one_link_nearest_hub_min: null,
  ac95_crossings_max: null,
  ac96_crossings_max: Object.fromEntries(['K8', 'K8i', 'K8g', 'Plán d3', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'].flatMap((g) => CANVASES.map((c) => [`${g} ${c}`, null]))),
  ac97_median_gap_min: null,
  ac97_large: {
    K8i: { least_gap_min: null, dots_on_lines_max: null, median_gap_min: null },
    K56: { least_gap_min: null, dots_on_lines_max: null, median_gap_min: null },
  },
  perf_ac12_ui_block_max_ms: null,
};
/** Prints a measured figure; a problem text when it breaks a fixed limit, null when it keeps it or the limit is TBF. */
export function judge(what: string, figure: number, limit: number | null, side: 'min' | 'max'): string | null {
  const text = `${what}: ${Number.isInteger(figure) ? figure : figure.toFixed(3)} (${limit === null ? 'limit TBF' : `${side} ${limit}`})`;
  console.log(`[GC figure] ${text}`);
  if (!Number.isFinite(figure)) return `${what}: a finite figure (${figure})`;
  if (limit === null) return null;
  return (side === 'min' ? figure >= limit : figure <= limit) ? null : text;
}

// ------------------------------------------------------------------------------------------------ the graphs

export type Synth = {
  name: string;
  /** Keys: NFC paths, in a seeded order. */
  nodes: string[];
  /** One per linked pair, the order and the direction seeded. */
  edges: Pair[];
  /** The known cluster of a note; notes outside K8's clusters (the index page's own, stars, unlinked) aren't in it. */
  cluster: Map<string, number>;
  /** The hubs of the known clusters. */
  hubs: string[];
};
export const SEED = 20261219;
/** A small seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const two = (n: number) => String(n).padStart(2, '0');
const path = (title: string) => `Pages/Shluky/${title}.md`.normalize('NFC');
export const titleOf = (key: string) => key.replace(/^.*\//, '').replace(/\.md$/, '');
export const hubKey = (n: number) => path(`Uzel ${two(n)}`);
/** Leaf 1…16 of a hub: `List 01-a` … `List 01-p`. */
export const leafKey = (n: number, leaf: number) => path(`List ${two(n)}-${String.fromCharCode(96 + leaf)}`);
export const INDEX_PAGE = path('Přehled');

type Parts = { nodes: string[]; edges: Pair[]; cluster: Map<string, number>; hubs: string[] };
/** `n` clusters of R281's K8 kind: a hub, 16 leaves, leaves 1…6 in a path; the hubs in a ring. */
function clusters(n: number): Parts {
  const p: Parts = { nodes: [], edges: [], cluster: new Map(), hubs: [] };
  for (let c = 1; c <= n; c++) {
    const hub = hubKey(c);
    p.hubs.push(hub); p.nodes.push(hub); p.cluster.set(hub, c);
    for (let l = 1; l <= 16; l++) { const leaf = leafKey(c, l); p.nodes.push(leaf); p.cluster.set(leaf, c); p.edges.push([hub, leaf]); }
    for (let l = 1; l < 6; l++) p.edges.push([leafKey(c, l), leafKey(c, l + 1)]);
  }
  for (let c = 1; c <= n; c++) p.edges.push([hubKey(c), hubKey((c % n) + 1)]);
  return p;
}
function finish(name: string, p: Parts, nodes: number, links: number, seed = SEED): Synth {
  const rand = rng(seed);
  const g: Synth = {
    name, cluster: p.cluster, hubs: p.hubs, nodes: shuffled(p.nodes, rand),
    edges: shuffled(p.edges, rand).map(([a, b]) => (rand() < 0.5 ? [a, b] : [b, a]) as Pair),
  };
  assert.equal(new Set(g.nodes).size, nodes, `setup: ${name} has ${nodes} nodes (R281)`);
  assert.equal(new Set(g.edges.map(([a, b]) => [a, b].sort().join('|'))).size, links, `setup: ${name} has ${links} links (R281)`);
  assert.equal(g.nodes.length, nodes, `setup: ${name} repeats no node`);
  assert.equal(g.edges.length, links, `setup: ${name} repeats no link`);
  return g;
}
export function k8(): Synth { return finish('K8', clusters(8), 136, 176); }
export function k8i(): Synth {
  const p = clusters(8);
  p.nodes.push(INDEX_PAGE);
  const link = (key: string) => p.edges.push([INDEX_PAGE, key]);
  for (let c = 1; c <= 8; c++) { link(hubKey(c)); for (let l = 1; l <= 6; l++) link(leafKey(c, l)); }
  for (let n = 1; n <= 120; n++) { const k = path(`Záznam ${String(n).padStart(3, '0')}`); p.nodes.push(k); link(k); }
  for (let s = 1; s <= 20; s++) {
    const small = path(`Téma ${two(s)}`);
    p.nodes.push(small); link(small);
    for (let l = 1; l <= 6; l++) { const k = path(`Téma ${two(s)}-${String.fromCharCode(96 + l)}`); p.nodes.push(k); p.edges.push([small, k]); link(k); }
  }
  const g = finish('K8i', p, 397, 612);
  assert.equal(degrees(g.edges).get(INDEX_PAGE), 316, 'setup: K8i\'s index page is linked to 316 of the other 396 (R281)');
  return g;
}
export function k8g(): Synth {
  const p = clusters(8);
  for (const n of [3, 4, 5]) {
    const hub = path(`Hvězdička ${n}`);
    p.nodes.push(hub);
    for (let l = 1; l < n; l++) { const k = path(`Hvězdička ${n}-${String.fromCharCode(96 + l)}`); p.nodes.push(k); p.edges.push([hub, k]); }
  }
  for (let n = 1; n <= 6; n++) p.nodes.push(path(`Osamělý ${n}`));
  return finish('K8g', p, 154, 185);
}
export function k56(): Synth {
  const p = clusters(56);
  for (let n = 1; n <= 48; n++) p.nodes.push(path(`Osamělý ${two(n)}`));
  return finish('K56', p, 1000, 1232);
}
/** Two separate groups of one size (FR-GRP-04 AC-13 (5)): two hubs with 12 leaves each, names that don't order them. */
export function twins(): Synth {
  const p: Parts = { nodes: [], edges: [], cluster: new Map(), hubs: [] };
  for (const [c, name] of ['Západ', 'Východ'].entries()) {
    const hub = path(name);
    p.nodes.push(hub); p.hubs.push(hub); p.cluster.set(hub, c);
    for (let l = 1; l <= 12; l++) { const k = path(`${name} ${two(l)}`); p.nodes.push(k); p.cluster.set(k, c); p.edges.push([hub, k]); }
  }
  return finish('twins', p, 26, 24);
}
/** A generated graph of `n` nodes with 0…3 links drawn per node (AC-92). */
export function randomGraph(n: number, seed: number): Synth {
  const rand = rng(seed);
  const nodes = Array.from({ length: n }, (_, i) => path(`Náhodný ${String(i + 1).padStart(3, '0')}`));
  const seen = new Map<string, Pair>();
  for (let i = 0; i < n; i++) for (let l = Math.floor(rand() * 4); l > 0; l--) {
    const j = Math.floor(rand() * n);
    if (j !== i) seen.set([nodes[i], nodes[j]].sort().join('|'), [nodes[i], nodes[j]]);
  }
  return { name: `random(${n}, ${seed})`, nodes: shuffled(nodes, rand), edges: shuffled([...seen.values()], rand), cluster: new Map(), hubs: [] };
}

/** Links per node among `edges`. */
export function degrees(edges: readonly Pair[]): Map<string, number> {
  const d = new Map<string, number>();
  for (const [a, b] of edges) { d.set(a, (d.get(a) ?? 0) + 1); d.set(b, (d.get(b) ?? 0) + 1); }
  return d;
}
/** R279, D-3434: the formula, written out from the decision. */
export const wantedDot = (links: number) => 10 + 8 * Math.sqrt(Math.min(links, 20) / 20);
export const CENTRE_DOT = 16;
export function toInput(g: Synth, canvas: Size, centre: string | null = null): ClusterInput {
  const d = degrees(g.edges);
  return {
    nodes: g.nodes.map((key) => ({ key, size: key === centre ? CENTRE_DOT : wantedDot(d.get(key) ?? 0) })),
    edges: g.edges.map(([a, b]) => [a, b] as Pair), canvas: { ...canvas }, centre,
  };
}
/** The same input with the order of nodes and links and the links' directions changed. */
export function reordered(input: ClusterInput, seed: number): ClusterInput {
  const rand = rng(seed);
  return { ...input, nodes: shuffled(input.nodes, rand), edges: shuffled(input.edges, rand).map(([a, b]) => (rand() < 0.5 ? [a, b] : [b, a])) };
}
/** The graph as the core answers it (no object IDs, so a node's key in the model is its path): `graph_vault` without a centre; with one, `graph_neighbourhood`'s depths. */
export function toResult(g: Synth, centre: string | null = null): ResultDto {
  const d = degrees(g.edges);
  const depth = new Map<string, number>();
  if (centre) {
    depth.set(centre, 0);
    for (let front = [centre], at = 1; front.length; at++) {
      const next: string[] = [];
      for (const [a, b] of g.edges) for (const [x, y] of [[a, b], [b, a]]) if (front.includes(x) && !depth.has(y)) { depth.set(y, at); next.push(y); }
      front = next;
    }
  }
  const nodes: NodeDto[] = g.nodes.map((key) => ({
    id: { path: key }, objectId: null, path: key, title: titleOf(key), typeKey: 'page', depth: centre ? depth.get(key) ?? 3 : 1, degree: d.get(key) ?? 0, tagKey: null, color: null,
  }));
  const edges: EdgeDto[] = g.edges.map(([a, b]) => ({ a: { path: a }, b: { path: b }, style: 'link', ways: [{ kind: 'link', from: { path: a }, key: null }] }));
  return { nodes, edges, total: nodes.length, unfiltered: nodes.length, hidden: 0, truncated: false, typeCounts: [['page', nodes.length]] };
}
const idOf = (i: number) => `01JBGC${'0'.repeat(15)}${String(i).padStart(5, '0')}`;
/** The graph as notes of a vault: each link is a wikilink in one of its two notes. Runtime only, never committed. */
export function toFiles(g: Synth): Record<string, string> {
  const out = new Map<string, string[]>(g.nodes.map((k) => [k, []]));
  for (const [a, b] of g.edges) out.get(a)!.push(`[[${titleOf(b)}]]`);
  return Object.fromEntries(g.nodes.map((k, i) => [k,
    `---\nid: ${idOf(i)}\ntype: page\ntitle: ${titleOf(k)}\ncreated: 2026-10-01T10:00:00+02:00\nmodified: 2026-10-01T10:00:00+02:00\n---\n${out.get(k)!.join(' ') || 'Konec.'}\n`]));
}

// ------------------------------------------------------------------------------------------------ measures

const at = (pos: Pos, k: string): Pt => { const p = pos.get(k); assert.ok(p, `${k} has a position`); return p!; };
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const median = (xs: readonly number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
export const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const side = (a: Pt, b: Pt, c: Pt) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
const within = (a: Pt, b: Pt, p: Pt) => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
/** Whether the closed segments ab and cd meet. */
export function segmentsMeet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const s1 = side(a, b, c), s2 = side(a, b, d), s3 = side(c, d, a), s4 = side(c, d, b);
  if (s1 !== s2 && s3 !== s4) return true;
  return (s1 === 0 && within(a, b, c)) || (s2 === 0 && within(a, b, d)) || (s3 === 0 && within(c, d, a)) || (s4 === 0 && within(c, d, b));
}
/** AC-96: pairs of links that share no end and whose segments meet. */
export function crossingPairs(pos: Pos, edges: readonly Pair[]): [Pair, Pair][] {
  const out: [Pair, Pair][] = [];
  const s = edges.map((e) => ({ e, a: at(pos, e[0]), b: at(pos, e[1]) }));
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    const [p, q] = [s[i], s[j]];
    if (p.e.includes(q.e[0]) || p.e.includes(q.e[1])) continue;
    if (segmentsMeet(p.a, p.b, q.a, q.b)) out.push([p.e, q.e]);
  }
  return out;
}
export const crossings = (pos: Pos, edges: readonly Pair[]) => crossingPairs(pos, edges).length;
/** AC-93 (1): the share of clustered notes whose nearest cluster middle (mean position of its notes) is their own. */
export function nearestClusterShare(pos: Pos, cluster: ReadonlyMap<string, number>): number {
  const sum = new Map<number, { x: number; y: number; n: number }>();
  for (const [k, c] of cluster) { const s = sum.get(c) ?? { x: 0, y: 0, n: 0 }; const p = at(pos, k); s.x += p.x; s.y += p.y; s.n++; sum.set(c, s); }
  const mid = [...sum].map(([c, s]) => ({ c, x: s.x / s.n, y: s.y / s.n }));
  let own = 0;
  for (const [k, c] of cluster) { const p = at(pos, k); if (mid.reduce((a, b) => (dist(p, b) < dist(p, a) ? b : a)).c === c) own++; }
  return own / cluster.size;
}
/** One-link notes → the note they link to, for notes whose neighbour has more than one link. */
export function oneLinkNotes(edges: readonly Pair[]): Map<string, string> {
  const d = degrees(edges), out = new Map<string, string>();
  for (const [a, b] of edges) { if (d.get(a) === 1 && d.get(b)! > 1) out.set(a, b); if (d.get(b) === 1 && d.get(a)! > 1) out.set(b, a); }
  return out;
}
/** R281: the notes with at least three one-link notes. */
export function hubsOf(edges: readonly Pair[]): string[] {
  const n = new Map<string, number>();
  for (const hub of oneLinkNotes(edges).values()) n.set(hub, (n.get(hub) ?? 0) + 1);
  return [...n].filter(([, x]) => x >= 3).map(([k]) => k).sort();
}
/** AC-94 (1): the share of the hubs' one-link notes whose nearest hub is their own (`among`: other hubs to count). */
export function nearestHubShare(pos: Pos, edges: readonly Pair[], among: readonly string[] = hubsOf(edges)): number {
  const own = [...oneLinkNotes(edges)].filter(([, h]) => among.includes(h));
  assert.ok(own.length > 0, 'setup: one-link notes with a hub');
  const right = own.filter(([k, h]) => { const p = at(pos, k), d = dist(p, at(pos, h)); return among.every((o) => o === h || dist(p, at(pos, o)) > d); });
  return right.length / own.length;
}
/** AC-94 (2): the mean of the smaller half of the angles between neighbouring links, ÷ the angle of an even spread. */
export function openness(pos: Pos, edges: readonly Pair[], node: string): number {
  const c = at(pos, node);
  const a = edges.filter((e) => e.includes(node)).map(([x, y]) => { const p = at(pos, x === node ? y : x); return Math.atan2(p.y - c.y, p.x - c.x); }).sort((x, y) => x - y);
  assert.ok(a.length >= 5, `setup: ${node} has five or more links`);
  const gaps = a.map((x, i) => (i + 1 < a.length ? a[i + 1] - x : a[0] + 2 * Math.PI - x)).sort((x, y) => x - y);
  return mean(gaps.slice(0, Math.floor(gaps.length / 2))) / ((2 * Math.PI) / a.length);
}
export type Sizes = ReadonlyMap<string, number>;
export const sizesOf = (input: ClusterInput): Sizes => new Map(input.nodes.map((n) => [n.key, n.size]));
/** The gap from each dot's edge to its nearest dot's edge (negative: they overlap). */
export function nearestGaps(pos: Pos, sizes: Sizes): { key: string; other: string; gap: number }[] {
  const d = [...sizes].map(([key, s]) => ({ key, r: s / 2, p: at(pos, key) }));
  return d.map((a) => {
    let other = '', gap = Infinity;
    for (const b of d) if (b !== a) { const g = dist(a.p, b.p) - a.r - b.r; if (g < gap) { gap = g; other = b.key; } }
    return { key: a.key, other, gap };
  });
}
export const leastGap = (pos: Pos, sizes: Sizes) => nearestGaps(pos, sizes).reduce((a, b) => (b.gap < a.gap ? b : a));
export function segmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
/** AC-97 (2): dots that touch a link that doesn't end at them. */
export function dotsOnLines(pos: Pos, sizes: Sizes, edges: readonly Pair[]): string[] {
  const out: string[] = [];
  for (const [k, s] of sizes) for (const [a, b] of edges) {
    if (a !== k && b !== k && segmentDistance(at(pos, k), at(pos, a), at(pos, b)) <= s / 2) out.push(`${titleOf(k)} on ${titleOf(a)} – ${titleOf(b)}`);
  }
  return out;
}
export function convexHull(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (xs: Pt[]) => {
    const h: Pt[] = [];
    for (const q of xs) { while (h.length > 1 && side(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    return h.slice(0, -1);
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}
export const outsideHull = (p: Pt, hull: readonly Pt[]) => hull.some((a, i) => side(a, hull[(i + 1) % hull.length], p) < 0);
/** The connected groups, the largest first. */
export function groupsOf(nodes: readonly string[], edges: readonly Pair[]): string[][] {
  const to = new Map<string, string[]>(nodes.map((k) => [k, []]));
  for (const [a, b] of edges) { to.get(a)!.push(b); to.get(b)!.push(a); }
  const seen = new Set<string>(), out: string[][] = [];
  for (const k of nodes) {
    if (seen.has(k)) continue;
    seen.add(k);
    const g = [k];
    for (const x of g) for (const y of to.get(x)!) if (!seen.has(y)) { seen.add(y); g.push(y); }
    out.push(g);
  }
  return out.sort((a, b) => b.length - a.length);
}
/** FR-GRP-04 AC-13 (1): nodes of the smaller groups inside the largest group's hull, and crossings between groups. */
export function ringProblems(pos: Pos, nodes: readonly string[], edges: readonly Pair[]): string[] {
  const [main, ...rest] = groupsOf(nodes, edges);
  const hull = convexHull(main.map((k) => at(pos, k)));
  const bad = rest.flat().filter((k) => !outsideHull(at(pos, k), hull)).map((k) => `${titleOf(k)} lies outside the largest group's hull`);
  const group = new Map([main, ...rest].flatMap((g, i) => g.map((k) => [k, i] as const)));
  for (const [p, q] of crossingPairs(pos, edges)) if (group.get(p[0]) !== group.get(q[0])) bad.push(`${p.map(titleOf).join(' – ')} crosses ${q.map(titleOf).join(' – ')} of another group`);
  return bad;
}
export type Box = { l: number; t: number; r: number; b: number };
/** The box round all marks, in drawing units. */
export function marksBox(pos: Pos, sizes: Sizes): Box {
  const b = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  for (const [k, s] of sizes) { const p = at(pos, k); b.l = Math.min(b.l, p.x - s / 2); b.r = Math.max(b.r, p.x + s / 2); b.t = Math.min(b.t, p.y - s / 2); b.b = Math.max(b.b, p.y + s / 2); }
  return b;
}
export const meanLink = (pos: Pos, edges: readonly Pair[]) => mean(edges.map(([a, b]) => dist(at(pos, a), at(pos, b))));
