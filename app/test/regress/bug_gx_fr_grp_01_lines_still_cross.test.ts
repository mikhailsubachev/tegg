// Owner, 2026-12-24: "current is almost perfect, but sometime on smaller and bigger graph lines are still crossing"
// (FR-GRP-01 AC-96, AC-104; R277; D-3589; v1-graph §21.4.2, §27.9). The final pass gave a crossing away for some spacing
// and moved one note at a time, so even trees kept crossing links; up to 14 notes the notes outside the ring were placed
// without looking at the links. A graph that can be drawn without crossing links is now drawn so, as long as its dots
// keep their room.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildModel } from '../../ui/src/graph/graphModel';
import { layoutWithInfo } from '../../ui/src/graph/layout';
import type { GraphResultDto } from '../../ui/src/graph/types';
import { graphNeighbourhood } from '../../ui/test/fake-graph';
import { CANVAS, crossingPairs, crossings, dotsOnLines, leastGap, rng, toInput, type CanvasName, type Pair, type Pos, type Synth } from '../graph-clusters-data';
import { linksOf } from '../graph-clusters-fixtures';
import { inputOf, laid, lay, load } from '../graph-clusters-run';
import { BIN, graphFiles } from '../graph-data';

const LONG = 120_000;
const SIDES = ['full', 'panel'] as const satisfies readonly CanvasName[];

for (const canvas of SIDES) {
  test(`bug_gx_fr_grp_01_known_graphs_have_no_crossing_links_${canvas}`, async () => {
    const bad: string[] = [];
    // each of them can be drawn without a crossing; Rozcestník d2 is a tree and had 28
    for (const name of ['K8', 'K8g', 'Plán d3', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'] as const) {
      const { final, links, sizes } = await laid(name, canvas), c = crossings(final, links), gap = leastGap(final, sizes).gap;
      if (c) bad.push(`${name}: ${c} crossings`);
      if (gap < 8 - 1e-6) bad.push(`${name}: two dots ${gap.toFixed(1)} px apart`);
      const on = dotsOnLines(final, sizes, links);
      if (on.length) bad.push(`${name}: ${on.length} dots on other notes' lines`);
    }
    assert.deepEqual(bad, []);
  }, LONG);

  test(`bug_gx_fr_grp_01_every_note_of_the_sample_vault_${canvas}`, async () => {
    const files = graphFiles(), bad: string[] = [];
    let small = 0, large = 0;
    for (const path of Object.keys(files).filter((p) => p.endsWith('.md') && !/^[_.]/.test(p))) for (const depth of [1, 2, 3] as const) {
      const r = graphNeighbourhood(files, { centre: path, depth, hiddenTypes: [], cap: 1000, showAll: false }, BIN) as GraphResultDto;
      if (r.nodes.length < 4) continue;
      const size = CANVAS[canvas], links = linksOf(r);
      let pos: Pos;
      if (r.nodes.length > 14) { pos = (await lay(path, await inputOf(r, size, canvas))).final; large++; } else {
        pos = layoutWithInfo(buildModel(r, { sizeByLinks: true, scale: canvas }), size, undefined, canvas === 'panel' ? { distance: 72, charge: -150, scale: canvas } : {}).positions;
        small++;
      }
      const c = crossings(pos, links);
      if (c) bad.push(`${path} depth ${depth} (${r.nodes.length} notes): ${c} crossings`);
    }
    assert.ok(small >= 20 && large >= 10, `setup: small and large graphs (${small}, ${large})`);
    assert.deepEqual(bad, []);
  }, LONG);
}

/** A tree of `n` notes with links between neighbours on the same note: it can be drawn without a crossing. */
function clean(n: number, seed: number): Synth {
  const rand = rng(seed), key = (i: number) => `Pages/Čistý/${String(i).padStart(3, '0')}.md`, kids: number[][] = Array.from({ length: n }, () => []), edges: Pair[] = [];
  for (let i = 1; i < n; i++) { const up = Math.floor(Math.min(rand(), rand()) * i); kids[up].push(i); edges.push([key(up), key(i)]); }
  for (const list of kids) for (let i = 1; i < list.length; i++) if (rand() < 0.45) edges.push([key(list[i - 1]), key(list[i])]);
  return { name: `clean(${n}, ${seed})`, nodes: Array.from({ length: n }, (_, i) => key(i)), edges, cluster: new Map(), hubs: [] };
}
test('bug_gx_fr_grp_01_generated_graphs_have_no_crossing_links', async () => {
  const bad: string[] = [], narrow: string[] = [];
  for (const canvas of SIDES) for (const n of [18, 30, 45, 70, 110]) for (const seed of [1, 2, 3, 4]) {
    const g = clean(n, seed), { final } = await lay(`${g.name} ${canvas}`, toInput(g, CANVAS[canvas], seed % 2 ? null : g.nodes[0])), c = crossingPairs(final, g.edges).length;
    if (c) (canvas === 'full' ? bad : narrow).push(`${g.name}, ${canvas}: ${c} crossings`);
  }
  assert.deepEqual(bad, []);
  // on the narrow panel two of them would be shown at less than 0.6 of the size without their one crossing (D-3589)
  assert.ok(narrow.length <= 2, `the panel: at most 2 of 20 (${narrow.join('; ')})`);
}, LONG);

/** A tree of `n` notes, a few of them with most of the links, and `more` links between any two. */
function sparse(n: number, more: number, seed: number): Synth {
  const rand = rng(seed), key = (i: number) => `Pages/Řídký/${String(i).padStart(3, '0')}.md`, edges = new Map<string, Pair>(), pick = () => Math.floor(rand() * n);
  const add = (a: number, b: number) => { if (a !== b) edges.set(`${Math.min(a, b)} ${Math.max(a, b)}`, [key(a), key(b)]); };
  for (let i = 1; i < n; i++) add(Math.floor(rand() ** (1 + (seed % 3)) * i), i);
  for (let k = 0; k < more; k++) add(pick(), pick());
  return { name: `sparse(${n}, ${more}, ${seed})`, nodes: Array.from({ length: n }, (_, i) => key(i)), edges: [...edges.values()], cluster: new Map(), hubs: [] };
}
test('bug_gx_fr_grp_01_a_narrow_panel_seldom_keeps_a_crossing', async () => {
  // a drawing without crossings needs more width; it was given up before the last pass had drawn it together
  const { isPlanar } = await load('planar', ['isPlanar']), left: string[] = [];
  let graphs = 0;
  for (const n of [40, 60, 90, 120]) for (let seed = 1; seed <= 10; seed++) {
    const g = sparse(n, seed % 5, seed), ix = new Map(g.nodes.map((k, i) => [k, i]));
    if (!isPlanar(n, g.edges.map(([a, b]) => [ix.get(a)!, ix.get(b)!]))) continue;
    graphs++;
    const { final } = await lay(g.name, toInput(g, CANVAS.panel)), c = crossings(final, g.edges);
    if (c) left.push(`${g.name}: ${c}`);
  }
  assert.ok(graphs >= 25, `setup: graphs that can do without (${graphs})`);
  // those would be shown at less than 0.6 of the size (D-3589); 13 before
  assert.ok(left.length <= 3, `at most 3 of ${graphs} graphs keep a crossing (${left.length}: ${left.join('; ')})`);
}, LONG);

test('bug_gx_fr_grp_01_an_index_page_and_a_thousand_notes_cross_far_less', async () => {
  // 147 and 58 before. Without any crossing K8i's dots would be squeezed and K56, a ring of 56 clusters, would be a
  // circle shown at half the size, so both keep some (D-3589)
  for (const [name, most] of [['K8i', 80], ['K56', 30]] as const) {
    const { final, links } = await laid(name, 'full'), c = crossings(final, links);
    assert.ok(c <= most, `${name}: at most ${most} crossings (${c})`);
  }
}, LONG);

test('bug_gx_fr_grp_01_the_embedding_is_right', async () => {
  const { embed, arrange, facesOf, isPlanar } = await load('planar', ['embed', 'arrange', 'facesOf', 'isPlanar']);
  const all = (n: number) => Array.from({ length: n }, (_, i) => Array.from({ length: i }, (_, j) => [j, i])).flat();
  const both = (a: number, b: number) => Array.from({ length: a * b }, (_, i) => [i % a, a + Math.floor(i / a)]);
  const petersen = [0, 1, 2, 3, 4].flatMap((i) => [[i, (i + 1) % 5], [i, i + 5], [i + 5, ((i + 2) % 5) + 5]]);
  assert.deepEqual([isPlanar(4, all(4)), isPlanar(5, all(5)), isPlanar(5, all(5).slice(1)), isPlanar(6, both(3, 3)), isPlanar(6, both(3, 3).slice(1)), isPlanar(10, petersen)],
    [true, false, true, false, true, false], 'K4, K5, K5 less a link, K3,3, K3,3 less a link, Petersen');
  assert.equal(embed(5, all(5)), null);
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const n = 10 + seed * 9, g = clean(n, seed), ix = new Map(g.nodes.map((k, i) => [k, i])), edges = g.edges.map(([a, b]) => [ix.get(a)!, ix.get(b)!]);
    const round = arrange(n, edges, g.nodes.map((_, i) => ({ x: Math.cos(i), y: Math.sin(i) }))) as number[][];
    const want = Array.from({ length: n }, (_, v) => edges.filter((e) => e.includes(v)).map(([a, b]) => (a === v ? b : a)).sort((a, b) => a - b));
    assert.deepEqual(round.map((l) => [...l].sort((a, b) => a - b)), want, `${g.name}: every note keeps its links`);
    assert.equal(n - edges.length + facesOf(round).length, 2, `${g.name}: Euler's formula`);
  }
});
