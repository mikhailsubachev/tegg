// Slice GC, L1 / L2: one layout for every view (docs/acceptance/graph-clusters.md R277, R278, R280): FR-GRP-01 AC-91,
// AC-92, AC-98, AC-100, AC-101 (the job's order), AC-103, FR-GRP-04 AC-13, NFR-PERF-11 AC-12 (the job). Contract
// docs/contracts/v1-graph.md §27.1…§27.3, §27.6. Written from the ACs and the contract only (D-61); modules load inside
// the tests and a thrown error is an assertion failure (TS-I1). The quality figures are in graph_gc_quality.ac.test.ts.
//
// Readings: FR-GRP-04 AC-13 (3) "the same ring": with a centre in the largest group the ring's rule holds as without one
// (the centre is pinned, so the coordinates can't be equal). AC-100's "grown by the same factor" and "the crossing count
// is the one before scaling" are checked on `scaleFactor` and `scaleUp` with hand-made positions.
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type { ClusterInput } from '../ui/src/graph/clusters';
import {
  CANVAS, crossings, degrees, dist, groupsOf, hubKey, k8, k8g, leastGap, marksBox, meanLink, nearestGaps, randomGraph, reordered, ringProblems, sizesOf, toInput, toResult, twins,
  type CanvasName, type Pair, type Pos,
} from './graph-clusters-data';
import { fixture, walk } from './graph-clusters-fixtures';
import { PLAN } from './graph-data';
import { call, inputOf, laid, lay, load, positionsOf, samePositions, synth, type GraphName } from './graph-clusters-run';

const LONG = 600_000;
const FIXED_SEED = 20261219;
const propertyScale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const SEEDS = [FIXED_SEED, Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31];
const RUNS = propertyScale >= 100 ? 1000 : 12;
console.log(`graph GC property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);
const HUB = hubKey(1);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-91

test('fr_grp_01_ac91_one_layout_for_every_view', async () => {
  // (2), (3) The full view, the panel (model scale `panel`) and the phone give one input for one canvas, and it holds
  // nothing else than nodes with sizes, links, the canvas and the centre.
  for (const [name, r] of [['Plán d3', await fixture('Plán d3')], ['K8', toResult(k8())], ['K8 with a centre', toResult(k8(), HUB)], ['K8g', toResult(k8g())]] as const) {
    const full = await inputOf(r, CANVAS.panel, 'full');
    const panel = await inputOf(r, CANVAS.panel, 'panel');
    assert.deepEqual(panel, full, `(2) ${name}: equal arguments from the full view's and the panel's model`);
    assert.deepEqual(Object.keys(full).sort(), ['canvas', 'centre', 'edges', 'nodes'], `(3) ${name}: the arguments are the nodes, links, canvas and centre`);
    assert.deepEqual([...new Set(full.nodes.flatMap((n) => Object.keys(n)))].sort(), ['key', 'size'], `(3) ${name}: a node is its key and size`);
    assert.deepEqual(full.canvas, CANVAS.panel, `(3) ${name}: the canvas is the canvas's size`);
    const a = await lay(`${name}, full view's input`, full), b = await lay(`${name}, panel's input`, panel);
    samePositions(`(2) ${name}, quick`, a.quick, b.quick);
    samePositions(`(2) ${name}, final`, a.final, b.final);
  }
  // (4) K8 with and without a centre: the same function, its centre named in the input only.
  const bare = await inputOf(toResult(k8()), CANVAS.full), centred = await inputOf(toResult(k8(), HUB), CANVAS.full);
  assert.equal(bare.centre, null, '(4) the vault graph has no centre');
  assert.equal(centred.centre, HUB, '(4) the local graph\'s centre is its note');
  assert.deepEqual(centred.nodes.map((n) => n.key).sort(), bare.nodes.map((n) => n.key).sort(), '(4) the centre is one of the nodes');
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-92

const distinct = (what: string, pos: Pos) => {
  const at = new Map<string, string>();
  for (const [k, p] of pos) { const id = `${p.x} ${p.y}`; assert.ok(!at.has(id), `${what}: ${k} and ${at.get(id)} share the place ${id}`); at.set(id, k); }
};
async function steady(what: string, input: ClusterInput, seed: number) {
  const a = await lay(what, input);
  distinct(`${what}, quick`, a.quick);
  distinct(`${what}, final`, a.final);
  const b = await lay(`${what}, again`, structuredClone(input));
  samePositions(`${what}, quick, two runs`, a.quick, b.quick);
  samePositions(`${what}, final, two runs`, a.final, b.final);
  const c = await lay(`${what}, reordered`, reordered(input, seed));
  samePositions(`${what}, quick, another order`, a.quick, c.quick);
  samePositions(`${what}, final, another order`, a.final, c.final);
}

test('fr_grp_01_ac92_same_input_same_picture_generated_graphs', async () => {
  const canvases: CanvasName[] = ['full', 'panel', 'phone412', 'phone360'];
  for (const seed of SEEDS) {
    try {
      await fc.assert(fc.asyncProperty(fc.integer({ min: 15, max: 150 }), fc.integer({ min: 1, max: 2 ** 31 - 1 }), fc.constantFrom(...canvases), fc.boolean(), async (n, s, canvas, withCentre) => {
        const g = randomGraph(n, s);
        await steady(`${g.name} on ${canvas}${withCentre ? ' with a centre' : ''}`, toInput(g, CANVAS[canvas], withCentre ? g.nodes[0] : null), s);
      }), { seed, numRuns: RUNS });
    } catch (e) { assert.fail(`seed = ${seed}: ${(e as Error).message}`); }
  }
}, LONG);

for (const name of ['K8', 'K8i', 'K8g', 'K56', 'Plán d3', 'Třicítka d1', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'] as GraphName[]) {
  test(`fr_grp_01_ac92_same_input_same_picture_${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_').toLowerCase()}`, async () => {
    const input = name.startsWith('K') ? toInput(synth(name), CANVAS.full) : await inputOf(await fixture(name as never), CANVAS.full);
    await steady(name, input, FIXED_SEED);
  }, LONG);
}

test('fr_grp_01_ac92_same_input_same_picture_odd_links_ignored', async () => {
  // §27.1: a link to itself, a repeated pair and an end that isn't a node are ignored; an empty graph gives an empty map.
  const input = toInput(k8(), CANVAS.full);
  const [a, b] = input.edges[0];
  const odd: ClusterInput = { ...input, edges: [...input.edges, [a, a], [b, a], [a, b], [a, 'Pages/Není.md']] };
  const x = await lay('K8', input), y = await lay('K8 with odd links', odd);
  samePositions('odd links, quick', x.quick, y.quick);
  samePositions('odd links, final', x.final, y.final);
  const none = await lay('an empty graph', { nodes: [], edges: [], canvas: { ...CANVAS.full }, centre: null });
  assert.equal(none.final.size, 0, 'an empty graph gives an empty map');
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-98

test('fr_grp_01_ac98_centre_pinned_and_drawing_centred', async () => {
  const c = await load('clusters', ['clustersOf', 'fitDrawing']);
  const input = toInput(k8(), CANVAS.full, HUB);
  const { quick, final, sizes } = await lay('K8 with a centre', input);
  for (const [what, pos] of [['quick', quick], ['final', final]] as const) {
    const p = pos.get(HUB)!;
    assert.ok(Math.abs(p.x) <= 0.01 && Math.abs(p.y) <= 0.01, `${what}: the centre lies at (0, 0) (± 0.01 px; ${p.x}, ${p.y})`);
  }
  // The clusters with and without the centre's links are the same partition; the centre is in none.
  const parts = (i: ClusterInput) => {
    const of = call('clustersOf', () => c.clustersOf(i) as Map<string, number>);
    assert.deepEqual([...of.keys()].sort(), i.nodes.map((n) => n.key).filter((k) => k !== i.centre).sort(), 'clustersOf: every node but the centre');
    const by = new Map<number, string[]>();
    for (const [k, n] of of) by.set(n, [...(by.get(n) ?? []), k]);
    return [...by.values()].map((g) => g.sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  assert.deepEqual(parts({ ...input, edges: input.edges.filter((e) => !e.includes(HUB)) }), parts(input), 'the same clusters with and without the centre\'s links');
  // The camera: the box round all marks centred on the canvas, all of it inside the margin, never above 100 %.
  for (const [name, canvas] of Object.entries(CANVAS)) for (const [what, pos] of [['quick', quick], ['final', final]] as const) {
    const v = call('fitDrawing', () => c.fitDrawing(pos, sizes, { ...canvas }) as { zoom: number; panX: number; panY: number });
    const b = marksBox(pos, sizes);
    const on = { l: canvas.width / 2 + v.panX + v.zoom * b.l, r: canvas.width / 2 + v.panX + v.zoom * b.r, t: canvas.height / 2 + v.panY + v.zoom * b.t, b: canvas.height / 2 + v.panY + v.zoom * b.b };
    assert.ok(v.zoom > 0 && v.zoom <= 1, `${name}, ${what}: a zoom of at most 1 (${v.zoom})`);
    assert.ok(Math.abs((on.l + on.r) / 2 - canvas.width / 2) <= 2 && Math.abs((on.t + on.b) / 2 - canvas.height / 2) <= 2, `${name}, ${what}: the box is centred on the canvas (± 2 px; ${JSON.stringify(on)})`);
    assert.ok(on.l >= 0 && on.t >= 0 && on.r <= canvas.width && on.b <= canvas.height, `${name}, ${what}: the box lies inside the canvas (${JSON.stringify(on)})`);
  }
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-100

test('fr_grp_01_ac100_small_drawings_scaled_up_evenly', async () => {
  const c = await load('clusters', ['FIT_MARGIN', 'fitDrawing']);
  for (const name of ['Plán d3', 'Třicítka d1'] as const) {
    const { final, quick, sizes, links } = await laid(name, 'full');
    assert.equal(c.FIT_MARGIN, 24, 'one margin of 24 px (D-3435)');
    assert.ok(Number.isFinite(c.LINK_MAX), `clusters.ts exports LINK_MAX, the mean link length that stops the scaling (D-3435, §27.3; got ${c.LINK_MAX})`);
    for (const [what, pos] of [['quick', quick], ['final', final]] as const) {
      const b = marksBox(pos, sizes), w = b.r - b.l, h = b.b - b.t, link = meanLink(pos, links);
      const reaches = w >= CANVAS.full.width - 48 - 2 || h >= CANVAS.full.height - 48 - 2;
      assert.ok(reaches || link >= c.LINK_MAX * 0.999, `${name}, ${what}: the marks' box (${w.toFixed(1)} × ${h.toFixed(1)}) reaches the canvas less 24 px in one direction, or the mean link (${link.toFixed(1)}) is at the cap ${c.LINK_MAX}`);
    }
  }
}, LONG);

/** Hand-made drawings: a name, positions, links, and what limits the scaling on the full canvas. */
const path12 = Array.from({ length: 12 }, (_, i) => [`U${String(i + 1).padStart(2, '0')}`, 50 * i - 100, i % 2 ? 12 : -12] as const);
const DRAWN: [string, (readonly [string, number, number])[], Pair[], 'link' | 'canvas' | 'none'][] = [
  ['a small crossed square', [['A', 0, 0], ['B', 30, 25], ['C', 30, 0], ['D', 0, 25]], [['A', 'B'], ['C', 'D'], ['A', 'C']], 'link'],
  ['a long path off the middle', [...path12, ['X', 25, 40], ['Y', 25, -40]], [...path12.slice(1).map(([k], i) => [path12[i][0], k] as Pair), ['X', 'Y']], 'canvas'],
  ['a drawing wider than the canvas', [['A', -700, 0], ['B', 700, 10], ['C', 0, -50], ['D', 10, 50]], [['A', 'B'], ['C', 'D']], 'none'],
  ['links longer than the cap', [['A', -150, 0], ['B', 150, 0], ['C', 0, -150], ['D', 0, 150]], [['A', 'B'], ['C', 'D']], 'none'],
];

test('fr_grp_01_ac100_small_drawings_scaled_up_evenly_by_one_factor', async () => {
  const c = await load('clusters', ['scaleFactor', 'scaleUp', 'LINK_MAX', 'FIT_MARGIN']);
  for (const [what, drawing, edges, limit] of DRAWN) {
    const pos: Pos = new Map(drawing.map(([k, x, y]) => [k, { x, y }]));
    const input: ClusterInput = { nodes: drawing.map(([key]) => ({ key, size: 12 })), edges, canvas: { ...CANVAS.full }, centre: null };
    const f = call(`scaleFactor(${what})`, () => c.scaleFactor(input, pos) as number);
    assert.ok(Number.isFinite(f) && f >= 1, `${what}: a factor of at least 1 (${f})`);
    const up = call(`scaleUp(${what})`, () => c.scaleUp(input, pos) as Pos);
    positionsOf(`scaleUp(${what})`, input, up);
    const near = (got: number, want: number) => Math.abs(got - want) <= 0.001 * Math.abs(want) + 1e-9;
    for (const [a, x, y] of drawing) {
      assert.ok(near(up.get(a)!.x, f * x) && near(up.get(a)!.y, f * y), `${what}: ${a} lies at its place times the factor, in both directions`);
      for (const [b] of drawing) if (a < b) assert.ok(near(dist(up.get(a)!, up.get(b)!), f * dist(pos.get(a)!, pos.get(b)!)), `${what}: ${a} – ${b} grew by the one factor ${f} (± 0.1 %)`);
    }
    assert.equal(crossings(pos, edges), 1, `setup: ${what} has one crossing`);
    assert.equal(crossings(up, edges), 1, `${what}: the crossings are those before scaling`);
    // what stopped it: the canvas less its margin, or the cap on the mean link; a drawing already past one stays
    const b = marksBox(up, sizesOf(input)), w = CANVAS.full.width - 2 * c.FIT_MARGIN - (b.r - b.l), h = CANVAS.full.height - 2 * c.FIT_MARGIN - (b.b - b.t), link = meanLink(up, edges);
    if (limit === 'none') assert.ok(near(f, 1), `${what}: not scaled (${f})`);
    else {
      assert.ok(f > 1.001, `${what}: scaled up (${f})`);
      assert.ok(Math.min(w, h) >= -2 && link <= c.LINK_MAX * 1.001, `${what}: within the canvas less its margin and the cap (${w.toFixed(1)}, ${h.toFixed(1)} px left; mean link ${link.toFixed(1)})`);
      assert.ok(limit === 'link' ? near(link, c.LINK_MAX) : Math.min(w, h) <= 2, `${what}: stopped by the ${limit === 'link' ? 'mean link' : 'canvas'} (${w.toFixed(1)}, ${h.toFixed(1)} px left; mean link ${link.toFixed(1)})`);
    }
    const again = call(`scaleFactor(${what}, scaled)`, () => c.scaleFactor(input, up) as number);
    assert.ok(Math.abs(again - 1) <= 0.001, `${what}: scaling again gives 1 (${again})`);
  }
  // the layouts' results are scaled already
  for (const name of ['Plán d3', 'Třicítka d1', 'K8'] as const) for (const canvas of ['full', 'panel'] as const) {
    const { input, quick, final } = await laid(name, canvas);
    for (const [step, pos] of [['quick', quick], ['final', final]] as const) {
      const f = call(`scaleFactor(${name})`, () => c.scaleFactor(input, pos) as number);
      assert.ok(Math.abs(f - 1) <= 0.001, `${name} ${canvas}, ${step}: scaling the result again gives 1 (${f})`);
    }
  }
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-103

const NEW = 'Pages/Nový uzel.md';
test('fr_grp_01_ac103_live_updates_keep_places', async () => {
  const c = await load('clusters', ['placeNew']);
  for (const name of ['Plán d3', 'Souhvězdí d2', 'K8g'] as const) {
    const { input, final } = await laid(name, 'full');
    const place = (what: string, i: ClusterInput) => {
      const pos = call(`placeNew(${name}, ${what})`, () => c.placeNew(i, final) as Pos);
      positionsOf(`placeNew(${name}, ${what})`, i, pos);
      for (const n of i.nodes) if (final.has(n.key)) assert.deepEqual({ ...pos.get(n.key)! }, { ...final.get(n.key)! }, `${name}, ${what}: ${n.key} keeps its place`);
      return pos;
    };
    // (1) a new note linked to the most linked one, then three at once: placed clear of every mark
    const d = degrees(input.edges as Pair[]);
    const hub = [...d].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    for (const count of [1, 3]) {
      const fresh = Array.from({ length: count }, (_, i) => NEW.replace('.md', ` ${i + 1}.md`));
      const more: ClusterInput = { ...input, nodes: [...input.nodes, ...fresh.map((key) => ({ key, size: 12 }))], edges: [...input.edges, ...fresh.map((k) => [k, hub] as Pair)] };
      const pos = place(`${count} new`, more);
      const hit = nearestGaps(pos, sizesOf(more)).filter((g) => fresh.includes(g.key) && g.gap < 0);
      assert.deepEqual(hit, [], `${name}: ${count} new: a new node overlaps no mark`);
      samePositions(`${name}, ${count} new, twice`, pos, place(`${count} new again`, more));
    }
    // (2) a deleted note goes
    const gone = input.nodes.map((n) => n.key).filter((k) => k !== input.centre && k !== hub).sort()[0];
    place('one deleted', { ...input, nodes: input.nodes.filter((n) => n.key !== gone), edges: input.edges.filter((e) => !e.includes(gone)) });
    // (3), (4) the same nodes: nothing moves
    samePositions(`${name}, an equal result`, place('equal', structuredClone(input)), final);
  }
}, LONG);

// ------------------------------------------------------------------------------------------------ the job (§27.2)

type On = { what: 'quick' | 'final'; pos: Pos; late: boolean };
async function job(input: ClusterInput, o: { cancelAt?: 'start' | 'quick'; ms: number }): Promise<On[]> {
  const j = await load('layoutJob', ['runLayout']);
  const got: On[] = [];
  let back = false, done = () => {};
  const finished = new Promise<void>((r) => { done = r; });
  const handle = call('runLayout', () => j.runLayout(input, {
    quick: (pos: Pos) => { got.push({ what: 'quick', pos, late: back }); if (o.cancelAt === 'quick') handle.cancel(); },
    final: (pos: Pos) => { got.push({ what: 'final', pos, late: back }); done(); },
  }) as { cancel(): void });
  back = true;
  assert.equal(typeof handle?.cancel, 'function', 'runLayout returns a job with cancel()');
  if (o.cancelAt === 'start') handle.cancel();
  await Promise.race([finished, new Promise((r) => setTimeout(r, o.ms))]);
  await new Promise((r) => setTimeout(r, 50));
  return got;
}

test('fr_grp_01_ac101_quick_picture_then_one_glide_job_order', async () => {
  const input = toInput(k8(), CANVAS.full);
  const got = await job(input, { ms: 60_000 });
  assert.deepEqual(got.map((g) => g.what), ['quick', 'final'], 'quick then final, each once');
  assert.deepEqual(got.map((g) => g.late), [true, true], 'both asynchronous');
  const { quick, final } = await lay('K8', input);
  samePositions('the job\'s quick picture', got[0].pos, quick);
  samePositions('the job\'s final picture', got[1].pos, final);
  assert.deepEqual(await job(input, { cancelAt: 'start', ms: 4000 }), [], 'nothing after cancel()');
  assert.deepEqual((await job(input, { cancelAt: 'quick', ms: 8000 })).map((g) => g.what), ['quick'], 'no final after a cancel() at the quick picture');
}, LONG);

test('nfr_perf_11_ac12_no_long_block_of_the_ui_pass_in_slices', async () => {
  const c = await load('clusters', ['finalSteps', 'quickLayout', 'finalLayout']);
  const input = toInput(k8(), CANVAS.full);
  const { quick, final } = await lay('K8', input);
  const steps = call('finalSteps(K8)', () => c.finalSteps(input, quick) as Generator<void, Pos, void>);
  let n = 0, longest = 0, pos: Pos | null = null;
  for (;;) {
    const t = performance.now();
    const r = call('finalSteps(K8).next()', () => steps.next());
    longest = Math.max(longest, performance.now() - t);
    if (r.done) { pos = r.value; break; }
    n++;
  }
  console.log(`[GC figure] finalSteps(K8): ${n} slices, the longest ${longest.toFixed(1)} ms`);
  assert.ok(n >= 2, `the pass is cut into slices (${n})`);
  samePositions('finalSteps run to its end is finalLayout', pos!, final);
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-13

test('fr_grp_04_ac13_small_groups_and_unlinked_notes_outside', async () => {
  const g = k8g();
  assert.deepEqual(groupsOf(g.nodes, g.edges).map((x) => x.length), [136, 5, 4, 3, 1, 1, 1, 1, 1, 1], 'setup: K8g\'s groups');
  for (const canvas of ['full', 'panel', 'phone412', 'phone360'] as const) {
    const { quick, final } = await laid('K8g', canvas);
    assert.deepEqual(ringProblems(quick, g.nodes, g.edges), [], `(1) K8g on ${canvas}, quick`);
    assert.deepEqual(ringProblems(final, g.nodes, g.edges), [], `(1) K8g on ${canvas}, final`);
  }
  // (3) the same model with a centre
  const local = await lay('K8g with a centre', toInput(g, CANVAS.full, HUB));
  assert.deepEqual(ringProblems(local.quick, g.nodes, g.edges), [], '(3) K8g with a centre, quick');
  assert.deepEqual(ringProblems(local.final, g.nodes, g.edges), [], '(3) K8g with a centre, final');
  // (4) one group: no node without a link, so no ring
  const one = k8(), d = degrees(one.edges);
  assert.equal(groupsOf(one.nodes, one.edges).length, 1, '(4) K8 is one group');
  assert.deepEqual(one.nodes.filter((k) => !d.get(k)), [], '(4) each of its nodes has a link');
  // (5) two groups of one size
  const t = twins();
  assert.deepEqual(groupsOf(t.nodes, t.edges).map((x) => x.length), [13, 13], 'setup: two groups of 13');
  await steady('two equal groups', toInput(t, CANVAS.full), FIXED_SEED);
}, LONG);

test('fr_grp_04_ac13_small_groups_and_unlinked_notes_outside_marks_apart', async () => {
  // The ring's marks stand clear of the rest (R281's "no two marks overlap") with a local graph's model of K8g too.
  const g = k8g();
  const { final, sizes } = await lay('K8g with a centre', toInput(g, CANVAS.full, HUB));
  const least = leastGap(final, sizes);
  assert.ok(least.gap >= 0, `no two marks overlap (${least.key} / ${least.other}: ${least.gap.toFixed(2)} px)`);
}, LONG);

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-8

test('fr_grp_07_ac8_dots_grow_smoothly_with_a_minimum', async () => {
  const marks = await load('marks', ['dotSize', 'DOT_MIN_SCREEN', 'TILE']), gm = await load('graphModel', ['buildModel']);
  const size = Array.from({ length: 201 }, (_, n) => call(`dotSize(${n})`, () => marks.dotSize(n) as number));
  const want = (n: number) => 10 + 8 * Math.sqrt(Math.min(n, 20) / 20); // D-3434
  assert.deepEqual(size.flatMap((s, n) => (Math.abs(s - want(n)) <= 0.1 ? [] : [`${n}: ${s} instead of ${want(n)}`])), [], '(1) the formula\'s sizes (± 0.1 px)');
  assert.deepEqual(size.flatMap((s, n) => (n && s < size[n - 1] ? [n] : [])), [], '(1) never smaller with more links, 0 to 200');
  assert.deepEqual(size.flatMap((s, n) => (n >= 1 && n <= 20 && !(s > size[n - 1]) ? [n] : [])), [], '(1) each of 1 to 20 links larger than one fewer');
  assert.equal(marks.DOT_MIN_SCREEN, 4, 'no dot under 4 px on screen');
  const r = await fixture('Plán d3');
  for (const scale of ['full', 'panel'] as const) {
    const on = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale })).nodes as { node: { degree: number; title: string }; centre: boolean; size: number }[];
    assert.deepEqual(on.flatMap((n) => (Math.abs(n.size - (n.centre ? 16 : want(n.node.degree))) <= 0.1 ? [] : [`${n.node.title} (${n.node.degree} links): ${n.size}`])), [], `(1) Plán d3, ${scale}: the formula with the vault's links, the centre 16 px`);
    const off = call('buildModel', () => gm.buildModel(r, { sizeByLinks: false, scale })).nodes as typeof on;
    assert.deepEqual(off.flatMap((n) => (n.size === (n.centre ? 16 : 10) ? [] : [`${n.node.title}: ${n.size}`])), [], `(2) Plán d3, ${scale}, switch off: 10 px, the centre 16 px`);
  }
  // (4) tiles keep their steps
  const d1 = await walk(PLAN, 1);
  const small = call('buildModel', () => gm.buildModel(d1, { sizeByLinks: true, scale: 'full' })).nodes as { node: { degree: number }; centre: boolean; size: number; mode: string }[];
  const tile = (n: { node: { degree: number }; centre: boolean }) => (n.centre ? 38 : n.node.degree >= 20 ? 36 : n.node.degree >= 5 ? 32 : 28);
  assert.deepEqual(small.map((n) => [n.mode, n.size]), small.map((n) => ['tile', tile(n)]), '(4) Plán d1 (10 nodes): tiles of 38, 28, 32 and 36 px');
}, LONG);

test('fr_grp_01_ac101_quick_picture_then_one_glide_length', async () => {
  // R280, D-3437: the glide is at most 300 ms, and the quick picture's layout is another one than the final.
  const room = await load('room', ['GLIDE_MS']);
  assert.ok(room.GLIDE_MS > 0 && room.GLIDE_MS <= 300, `the glide takes at most 300 ms (${room.GLIDE_MS})`);
  const { quick, final } = await laid('Souhvězdí d2', 'full');
  assert.ok([...final].some(([k, p]) => Math.hypot(p.x - quick.get(k)!.x, p.y - quick.get(k)!.y) > 1), 'Souhvězdí d2: the final pass moves nodes');
}, LONG);
