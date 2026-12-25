// Owner, 2026-12-24, on three pictures of up to 14 notes: "I noticed that the proposed algorithm has crossing in this pattern.
// for fixing is enough to move central node(s) that causes crossing below the line of side nodes" (FR-GRP-01 AC-104; D-3590;
// v1-graph §21.4.2). A note on the ring under a link between two others had to cross it with its own link to the centre.
// It now sits below that line, nearer the centre; the others stay on the ring.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildModel } from '../../ui/src/graph/graphModel';
import { layoutWithInfo } from '../../ui/src/graph/layout';
import { isPlanar } from '../../ui/src/graph/planar';
import { footprint, labelRect, markRect } from '../../ui/src/graph/room';
import type { GraphResultDto } from '../../ui/src/graph/types';
import { CANVAS, crossingPairs, degrees, rng, type Pair } from '../graph-clusters-data';

const WORDS = ['Porada', 'Rozpočet 2027', 'Jana Nováková', 'Výlet do hor', 'Smlouva', 'Nákup', 'Projekt Beta', 'Kniha', 'Recept na koláč', 'Účty', 'Plán', 'Zápis', 'Cesta', 'Dům'];
const path = (i: number) => `Pages/N/${String(i).padStart(4, '0')}.md`;
/** A centre linked to `n` notes, and links between those. */
function around(n: number, links: [number, number][]) {
  const edges: Pair[] = [...Array.from({ length: n }, (_, i): Pair => [path(0), path(i + 1)]), ...links.map(([a, b]): Pair => [path(a), path(b)])];
  const degree = degrees(edges), keys = Array.from({ length: n + 1 }, (_, i) => path(i));
  const nodes = keys.map((key, i) => ({ id: { path: key }, objectId: null, path: key, title: WORDS[i], typeKey: 'page', depth: i ? 1 : 0, degree: degree.get(key) ?? 0, tagKey: null, color: null }));
  const r = { nodes, edges: edges.map(([a, b]) => ({ a: { path: a }, b: { path: b }, style: 'link', ways: [] })), total: n + 1, unfiltered: n + 1, hidden: 0, truncated: false, typeCounts: [] } as unknown as GraphResultDto;
  return { r, edges };
}
type Pt = { x: number; y: number };
/** Whether the segment ab runs through the box, by the points along it. */
const hits = (a: Pt, b: Pt, r: { l: number; t: number; r: number; b: number }) => {
  for (let i = 0; i <= 400; i++) { const x = a.x + ((b.x - a.x) * i) / 400, y = a.y + ((b.y - a.y) * i) / 400; if (x > r.l && x < r.r && y > r.t && y < r.b) return true; }
  return false;
};
type Canvas = 'full' | 'panel';
function drawn(n: number, links: [number, number][], canvas: Canvas, size: { width: number; height: number } = CANVAS[canvas], titles = WORDS) {
  const { r, edges } = around(n, links), model = buildModel({ ...r, nodes: r.nodes.map((x, i) => ({ ...x, title: titles[i] })) }, { sizeByLinks: true, scale: canvas });
  const { positions: p, info } = layoutWithInfo(model, size, undefined, canvas === 'panel' ? { distance: 72, charge: -150, scale: canvas } : {});
  const c = p.get(path(0))!, ring = info.ring!;
  /** How far out a note is, 1 on the ring. */
  const out = (i: number) => { const q = p.get(path(i))!; return Math.hypot((q.x - c.x) / ring.rx, (q.y - c.y) / ring.ry); };
  const boxes = model.nodes.map((x) => { const f = footprint(x, canvas), q = p.get(x.key)!; return { key: x.key, mark: markRect(q, f), name: labelRect(q, f) }; });
  const covered = boxes.flatMap((a) => boxes.filter((b) => b !== a && a.name.l < b.mark.r && b.mark.l < a.name.r && a.name.t < b.mark.b && b.mark.t < a.name.b).map((b) => `${a.key} under ${b.key}`));
  // a line that runs over a third note reads as a crossing
  const over = edges.flatMap(([a, b]) => boxes.filter((x) => x.key !== a && x.key !== b && hits(p.get(a)!, p.get(b)!, x.mark)).map((x) => `${a} – ${b} over ${x.key}`));
  return { p, c, ring, out, covered, over, crossings: crossingPairs(p, edges).map((x) => x.map((e) => e.join(' – ')).join(' × ')), moved: Array.from({ length: n }, (_, i) => i + 1).filter((i) => out(i) < 0.99) };
}

for (const canvas of ['full', 'panel'] as const) test(`bug_gy_fr_grp_01_three_linked_neighbours_${canvas}`, () => {
  for (const n of [5, 7, 9]) {
    const d = drawn(n, [[1, 2], [2, 3], [1, 3]], canvas);
    assert.deepEqual(d.crossings, [], `${n} notes: no crossing`);
    assert.deepEqual(d.over, [], `${n} notes: no line over another note`);
    assert.ok(d.moved.every((i) => i <= 3), `${n} notes: the other notes stay on the ring (${d.moved.map((i) => WORDS[i])})`);
    // below the line of its two neighbours: on the centre's side of it
    const low = [1, 2, 3].sort((a, b) => d.out(a) - d.out(b))[0], m = d.p.get(path(low))!, [a, b] = [1, 2, 3].filter((i) => i !== low).map((i) => d.p.get(path(i))!);
    const side = (q: { x: number; y: number }) => Math.sign((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x));
    assert.equal(side(m), side(d.c), 'it lies between that line and the centre');
    assert.deepEqual(d.covered, [], 'every name is clear of the other marks');
  }
});

test('bug_gy_fr_grp_01_the_owners_pictures', () => {
  const eleven = drawn(11, [[11, 4], [11, 6], [11, 5], [1, 7], [7, 8], [5, 2], [2, 3]], 'full');
  assert.deepEqual(eleven.crossings, [], 'Zápis linked to Smlouva, Projekt Beta and Nákup: 4 before');
  assert.equal(eleven.moved.length, 1, 'one note below the line is enough');
  for (const canvas of ['full', 'panel'] as const) {
    const seven = drawn(7, [[1, 4], [1, 6], [4, 6], [1, 2], [4, 2]], canvas);
    assert.deepEqual(seven.crossings, [], `Rozpočet 2027, Smlouva, Projekt Beta and Jana Nováková, ${canvas}: 3 before`);
    assert.deepEqual(seven.over, [], `${canvas}: no line over a note`);
  }
});

test('bug_gy_fr_grp_01_the_side_panel_finds_the_picture_without_crossings', () => {
  // D-3591, the real app's picture of 2026-12-24: the panel kept one crossing the full view didn't have. The retry went to the
  // smallest rings, which have no room for it. The graph is 28 px narrower than the panel: 260 px in the usual one
  type Size = [number, number];
  const usual: Size[] = [[260, 640], [260, 800], [260, 950]], wider: Size[] = [[275, 800], [288, 640], [288, 800], [300, 800], [320, 800], [340, 800], [372, 910], [452, 900]];
  const cases: [string, string[], Size[]][] = [
    ['short names', ['Porada', 'Rozpočet', 'Jana', 'Výlet', 'Smlouva', 'Nákup', 'Beta', 'Kniha'], [[240, 800], [250, 800], ...usual, ...wider]],
    // with long names some crossings stay on a narrow panel, the usual one included (D-3591): these names have some at 240 and
    // 250 px, and at 260 px they had none before either
    ['long names', WORDS, wider],
    // names the larger rings help at 260 px; at 640 px of height only 7 of 64 sets come out clean (docs/plans/open-items.md)
    ['longer names', ['Výlet do hor', 'Porada', 'Auto', 'Čtenářský deník', 'Plán', 'Petr', 'Dům', 'Rezervace letenek'], usual],
    ['a long centre', ['Rozpočet 2027', 'Nákup', 'Smlouva', 'Porada', 'Dům', 'Rezervace letenek', 'Účty', 'Petr'], usual],
    ['four long names', ['Výlet do hor', 'Nákup', 'Rezervace letenek', 'Účty', 'Plán', 'Jana Nováková', 'Auto', 'Recept na koláč'], usual],
  ];
  const bad: string[] = [];
  for (const [what, names, sizes] of cases) for (const [width, height] of sizes) {
    const d = drawn(7, [[1, 4], [1, 6], [4, 6], [1, 2], [4, 2]], 'panel', { width, height }, names), at = `${what}, ${width} × ${height}`;
    if (d.crossings.length) bad.push(`${at}: ${d.crossings.length} crossings`);
    if (d.over.length) bad.push(`${at}: ${d.over}`);
    if (d.covered.length) bad.push(`${at}: ${d.covered}`);
    // the limits hold for the larger ring too: a third of the notes inside, 5 times as tall as wide
    const inside = [1, 2, 3, 4, 5, 6, 7].filter((i) => d.out(i) < 0.85).length;
    if (inside > 3) bad.push(`${at}: ${inside} of 7 notes clearly inside the ring`);
    if (d.ring.ry > 5 * d.ring.rx + 0.01) bad.push(`${at}: a ring of ${Math.round(d.ring.rx)} × ${Math.round(d.ring.ry)}`);
  }
  assert.deepEqual(bad, []);
});

test('bug_gy_fr_grp_01_a_ring_without_crossings_stays', () => {
  for (const links of [[], [[1, 2]], [[1, 2], [2, 3], [3, 4]], [[1, 5], [2, 6]]] as [number, number][][]) {
    const d = drawn(9, links, 'full');
    assert.deepEqual([d.crossings, d.moved], [[], []], `${JSON.stringify(links)}: every note on the ring`);
  }
});

/** Links between neighbours of a random order and, over one or two notes, inside it: some order draws them without a crossing. */
function links(n: number, seed: number): [number, number][] {
  const rand = rng(seed), order = Array.from({ length: n }, (_, i) => i + 1).sort((a, b) => ((a * 7919 * seed) % 101) - ((b * 7919 * seed) % 101) || a - b), out: [number, number][] = [];
  for (let i = 0; i + 1 < n; i++) {
    if (rand() < 0.45) out.push([order[i], order[i + 1]]);
    if (i + 2 < n && i % 3 === 0 && rand() < 0.6) out.push([order[i], order[i + 2]]);
  }
  return out;
}
test('bug_gy_fr_grp_01_generated_rings_have_no_crossing_links', () => {
  const bad: string[] = [];
  let over = 0;
  for (const n of [5, 7, 9, 11, 13]) for (let seed = 1; seed <= 12; seed++) {
    const ls = links(n, seed), d = drawn(n, ls, 'full');
    if (d.moved.length) over++;
    if (d.crossings.length) bad.push(`${n} notes, seed ${seed}: ${d.crossings.length} crossings (${JSON.stringify(ls)})`);
    if (d.over.length) bad.push(`${n} notes, seed ${seed}: ${d.over.length} lines over notes`);
    if (d.covered.length) bad.push(`${n} notes, seed ${seed}: ${d.covered.length} names under marks`);
  }
  assert.ok(over >= 5, `setup: some rings need a note below a line (${over})`);
  assert.deepEqual(bad, []);
}, 60_000);

test('bug_gy_fr_grp_01_the_ui_never_waits_for_a_small_graph', () => {
  // NFR-PERF-11: up to 14 notes are laid out on the UI thread. Where the crossings can't all go, the search had no end:
  // 3.6 s for one ring note and twelve notes behind it, all linked to each other
  const all = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => Array.from({ length: i }, (_, j): [number, number] => [from + j, from + i])).flat();
  const behind = (ring: number, n: number): [number, number][] => [...Array.from({ length: ring }, (_, i): [number, number] => [0, i + 1]), ...Array.from({ length: n - ring - 1 }, (_, i): [number, number] => [1 + (i % ring), ring + 1 + i]), ...all(ring + 1, n - 1)];
  const slow: string[] = [];
  // D-3591: in these two a crossing stays in both canvases although they could be drawn without, so both searches run to their
  // ends. The second was found by making the slowest of 2,800 random graphs slower step by step
  const kept: [number, number][] = [[10, 8], [13, 1], [5, 13], [4, 5], [6, 7], [9, 1], [7, 13], [13, 9], [12, 10], [12, 8], [12, 3], [3, 11], [7, 4], [12, 11], [5, 2], [8, 6]];
  const outer: [number, number][] = [[7, 6], [4, 5], [9, 5], [2, 8], [6, 4], [4, 9], [9, 10], [2, 11], [9, 12], [5, 13], [1, 13], [3, 13], [3, 5]];
  /** Whether the graph can be drawn without crossings, the notes behind its ring as one place. */
  const planar = (ring: number, ls: [number, number][]) => isPlanar(ring + 2, [...new Set(ls.map((l) => l.map((i) => Math.min(i, ring + 1)).sort((a, b) => a - b)).filter(([a, b]) => a !== b).map(String))].map((l) => l.split(',').map(Number) as [number, number]));
  // the last: how many notes the ring has, where both searches run
  for (const [what, n, ls, both] of [['a crossing stays', 14, [...behind(13, 14), ...kept], 13], ['4 behind the ring', 14, [...behind(9, 10), ...outer], 9], ['7 behind one', 9, behind(1, 9)], ['12 behind one', 14, behind(1, 14)], ['10 behind three', 14, behind(3, 14)], ['14 all linked', 14, all(0, 13)]] as [string, number, [number, number][], number?][]) for (const canvas of ['full', 'panel'] as const) {
    const { r } = around(0, []), near = new Set(ls.flatMap(([a, b]) => (a === 0 ? [b] : [])));
    const nodes = Array.from({ length: n }, (_, i) => ({ ...r.nodes[0], id: { path: path(i) }, path: path(i), title: WORDS[i], depth: i ? (near.has(i) ? 1 : 2) : 0, degree: ls.filter((l) => l.includes(i)).length }));
    const model = buildModel({ ...r, nodes, edges: ls.map(([a, b]) => ({ a: { path: path(a) }, b: { path: path(b) }, style: 'link', ways: [] })), total: n, unfiltered: n } as unknown as GraphResultDto, { sizeByLinks: true, scale: canvas });
    let least = Infinity, left = 0;
    for (let i = 0; i < 3; i++) {
      const t = performance.now(), { positions } = layoutWithInfo(model, CANVAS[canvas], undefined, canvas === 'panel' ? { distance: 72, charge: -150, scale: canvas } : {});
      least = Math.min(least, performance.now() - t); left = crossingPairs(positions, ls.map(([a, b]): Pair => [path(a), path(b)])).length;
    }
    if (both) assert.ok(left && planar(both, ls), `setup, ${what}, ${canvas}: a crossing stays in a graph that can do without`);
    // 0.1 s at most on the reference machine; the gate runs this beside other tests
    if (least > 400) slow.push(`${what}, ${canvas}: ${Math.round(least)} ms`);
  }
  assert.deepEqual(slow, []);
}, 60_000);

test('bug_gy_fr_grp_01_a_rename_moves_nothing', () => {
  const { r } = around(9, [[1, 2], [2, 3], [1, 3]]), size = CANVAS.full, titled = (title: string) => buildModel({ ...r, nodes: r.nodes.map((n, i) => (i === 2 ? { ...n, title } : n)) }, { sizeByLinks: true, scale: 'full' });
  const before = layoutWithInfo(titled('Jana Nováková'), size).positions, after = layoutWithInfo(titled('Jana'), size, before).positions;
  assert.deepEqual([...after].sort(), [...before].sort(), 'the note below the line and every other one stay');
});
