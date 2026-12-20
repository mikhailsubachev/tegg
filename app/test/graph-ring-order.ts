// The order of the ring of up to 14 drawn nodes (FR-GRP-01 AC-104; D-3443, D-3444; docs/contracts/v1-graph.md §21.4.2),
// checked the same way by every ring test. The old order (R121's, with heavy nodes in slots ⌊j·n/h⌋) stays when no link
// crosses in it; otherwise the drawn order has strictly fewer crossings, or is the old one when none better was found.
// Crossings are counted here by plain geometry, independently of the app's code.
// The core's answer, only as far as it is read here (no import from ui/: the real-app tests run this file with Node).
type NodeId = { path: string } | { tag: string };
type GraphEdgeDto = { a: NodeId; b: NodeId };
type GraphResultDto = { nodes: { id: NodeId; path?: string | null; tagKey?: string | null; depth: number }[]; edges: GraphEdgeDto[] };

const nodeIdKey = (id: NodeId) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);

type Pt = { x: number; y: number };
/** Slot k of n on the unit circle. The ring's ellipse is this circle stretched on its axes, which keeps every crossing. */
const slotAt = (k: number, n: number): Pt => { const t = ((-90 + (k * 360) / n) * Math.PI) / 180; return { x: Math.cos(t), y: Math.sin(t) }; };
/** Which side of a→b the point c is on: 1, −1, or 0 when it lies on the line. */
const side = (a: Pt, b: Pt, c: Pt) => { const v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); return Math.abs(v) < 1e-9 ? 0 : Math.sign(v); };
const between = (a: Pt, b: Pt, p: Pt) => (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) <= 1e-9;
/** Whether the closed segments ab and cd meet (AC-96: "share no end and their segments meet"). Touching counts: a link
 *  between two opposite slots runs through the centre, so it meets the centre's links. */
function meet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const s1 = side(a, b, c), s2 = side(a, b, d), s3 = side(c, d, a), s4 = side(c, d, b);
  if (s1 * s2 < 0 && s3 * s4 < 0) return true;
  return (s1 === 0 && between(a, b, c)) || (s2 === 0 && between(a, b, d)) || (s3 === 0 && between(c, d, a)) || (s4 === 0 && between(c, d, b));
}

/** The pairs of links, between ring nodes and from them to the centre, that share no end and whose segments meet (AC-96). */
export function ringCrossings(vm: any, order: string[]): number {
  const at = new Map<string, Pt>(order.map((k, i) => [k, slotAt(i, order.length)]));
  at.set(vm.centre, { x: 0, y: 0 });
  const keyOfId = new Map<string, string>(vm.nodes.map((n: any) => [nodeIdKey(n.node.id), n.key as string]));
  const links = new Map<string, [string, string]>();
  for (const e of vm.edges as GraphEdgeDto[]) {
    const a = keyOfId.get(nodeIdKey(e.a)), b = keyOfId.get(nodeIdKey(e.b));
    if (a && b && a !== b && at.has(a) && at.has(b)) links.set([a, b].sort().join('|'), [a, b]);
  }
  const ls = [...links.values()];
  let count = 0;
  for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
    const [a, b] = ls[i], [c, d] = ls[j];
    if (a === c || a === d || b === c || b === d) continue;
    if (meet(at.get(a)!, at.get(b)!, at.get(c)!, at.get(d)!)) count++;
  }
  return count;
}

/** The depth-1 nodes as drawn: clockwise, from the one nearest the top (slot 0 is at −90°). */
export function drawnOrder(vm: any, pos: Map<string, Pt>): string[] {
  const c = pos.get(vm.centre) ?? { x: NaN, y: NaN };
  const turn = (k: string) => { const p = pos.get(k) ?? { x: NaN, y: NaN }; return ((Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 450) % 360; };
  const ones = (vm.nodes as any[]).filter((n) => n.node.depth === 1).map((n) => ({ k: n.key as string, t: turn(n.key) })).sort((a, b) => a.t - b.t);
  // The top node may sit a hair left of −90°, so it comes last in the sort: bring it to the front.
  const last = ones[ones.length - 1];
  if (last && 360 - last.t < ones[0].t) ones.unshift(ones.pop()!);
  return ones.map((x) => x.k);
}

/** What is wrong with `actual` as the ring's order, where `old` is the order before D-3444; empty when it holds. */
export function orderProblems(name: string, vm: any, actual: string[], old: string[]): string[] {
  const ones = (vm.nodes as any[]).filter((n) => n.node.depth === 1).map((n) => n.key as string);
  const label = (k: string) => { const n = (vm.nodes as any[]).find((x) => x.key === k); return n ? nodeIdKey(n.node.id) : k; };
  const list = (ks: string[]) => JSON.stringify(ks.map(label));
  const sorted = (ks: string[]) => JSON.stringify([...ks].sort());
  if (sorted(old) !== sorted(ones)) return [`${name}: setup, the old order ${list(old)} holds the depth-1 nodes ${list(ones)}`];
  if (sorted(actual) !== sorted(ones)) return [`${name}: the ring holds each depth-1 node once (got ${list(actual)}, want ${list(ones)} in any order)`];
  if (JSON.stringify(actual) === JSON.stringify(old)) return [];
  const was = ringCrossings(vm, old), is = ringCrossings(vm, actual);
  if (was === 0) return [`${name}: no link crosses in the old order, so it stays (got ${list(actual)}, want ${list(old)})`];
  if (is >= was) return [`${name}: another order than the old one has strictly fewer crossings (got ${is} in ${list(actual)}, the old order ${list(old)} has ${was})`];
  return [];
}

/** For the browser tests, which see the page and the core's answer: the checks above on page keys (an NFC path, or
 *  `tag:<key>`). `pos` is where the page drew the nodes; returns the drawn order and what is wrong with it. */
export function drawnRing(name: string, result: unknown, pos: Record<string, Pt>, old: readonly string[]): { order: string[]; problems: string[] } {
  const r = result as GraphResultDto;
  const nodes = r.nodes.map((node) => ({ key: node.tagKey ? `tag:${node.tagKey.normalize('NFC')}` : (node.path ?? nodeIdKey(node.id)).normalize('NFC'), node }));
  const vm = { centre: nodes.find((n) => n.node.depth === 0)?.key, nodes, edges: r.edges };
  const order = drawnOrder(vm, new Map(Object.entries(pos)));
  return { order, problems: orderProblems(name, vm, order, old.map((k) => k.normalize('NFC'))) };
}
