// Slice GC, L1: what the clustered layout looks like, as figures (docs/acceptance/graph-clusters.md R277, R281):
// FR-GRP-01 AC-93…AC-97. Contract docs/contracts/v1-graph.md §27.1. Written from the ACs and the contract only (D-61).
// The limits marked TBF are in `TBF` (graph-clusters-data.ts, D-3433): while one is null its figure is printed as
// `[GC figure] …` and only the exact parts of its criterion are asserted.
//
// Readings: "phone" is both of R281's phone canvases, for K56 the 412 × 760 one only (its layout takes seconds);
// clusters are the generator's known ones, so K56's unlinked notes have none; AC-94's hubs are R281's (three one-link
// notes or more), so K8i's small hubs, whose notes have two links, don't count as hubs in AC-95 (1): the figure with
// them counted is printed too. AC-97 names no canvas: all four are checked.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  CANVASES, TBF, crossings, dist, dotsOnLines, hubsOf, judge, leastGap, mean, median, nearestClusterShare, nearestGaps, nearestHubShare, openness,
  type CanvasName, type Pos,
} from './graph-clusters-data';
import { before } from './graph-clusters-fixtures';
import { laid, synth, type GraphName } from './graph-clusters-run';

const LONG = 600_000;
const canvasesOf = (g: GraphName): CanvasName[] => (g === 'K56' ? ['full', 'panel', 'phone412'] : CANVASES);
const problems = (xs: (string | null)[]) => xs.filter((x): x is string => x !== null);

test('fr_grp_01_ac93_known_clusters_end_up_apart', async () => {
  const bad: (string | null)[] = [];
  for (const name of ['K8', 'K56'] as const) for (const canvas of canvasesOf(name)) {
    const g = synth(name), { final } = await laid(name, canvas), at = (k: string) => final.get(k)!;
    bad.push(judge(`AC-93 (1) ${name} ${canvas}: notes nearest their own cluster`, nearestClusterShare(final, g.cluster), TBF.ac93_nearest_cluster_min, 'min'));
    const inside: number[] = [], between: number[] = [];
    for (const [a, b] of g.edges) (g.cluster.get(a) === g.cluster.get(b) ? inside : between).push(dist(at(a), at(b)));
    if (!(mean(inside) < mean(between))) bad.push(`(2) ${name} ${canvas}: links inside clusters (${mean(inside).toFixed(1)} px) are shorter on average than links between them (${mean(between).toFixed(1)} px)`);
    if (name !== 'K8') continue;
    const own = median(g.nodes.filter((k) => !g.hubs.includes(k)).map((k) => dist(at(k), at(g.hubs[g.cluster.get(k)! - 1]))));
    for (let i = 0; i < g.hubs.length; i++) for (let j = i + 1; j < g.hubs.length; j++) {
      const d = dist(at(g.hubs[i]), at(g.hubs[j]));
      if (d < own) bad.push(`(3) ${canvas}: hubs ${i + 1} and ${j + 1} are ${d.toFixed(1)} px apart, closer than a hub and its leaves (middle ${own.toFixed(1)} px)`);
    }
  }
  assert.deepEqual(problems(bad), [], 'K8\'s and K56\'s clusters end up apart');
}, LONG);

test('fr_grp_01_ac94_one_link_notes_fan_round_their_hub', async () => {
  const bad: (string | null)[] = [];
  for (const name of ['K8', 'Domácnost d2', 'Souhvězdí d2'] as const) {
    const { final, links } = await laid(name, 'full');
    bad.push(judge(`AC-94 (1) ${name}: one-link notes nearest their own hub`, nearestHubShare(final, links), TBF.ac94_one_link_nearest_hub_min, 'min'));
  }
  const g = synth('K8'), { final, quick } = await laid('K8', 'full');
  const open = (pos: Pos) => mean(g.hubs.map((h) => openness(pos, g.edges, h)));
  console.log(`[GC figure] AC-94 (2) K8, quick picture: openness of the hubs: ${open(quick).toFixed(3)}`);
  bad.push(judge('AC-94 (2) K8: mean openness of the hubs', open(final), TBF.ac94_openness_min, 'min'));
  assert.deepEqual(problems(bad), [], 'one-link notes fan round their hub');
}, LONG);

test('fr_grp_01_ac95_index_page_keeps_most_fans', async () => {
  const g = synth('K8i'), { final, links } = await laid('K8i', 'full');
  const hubs = hubsOf(links);
  assert.equal(hubs.length, 9, 'setup: K8i\'s hubs are K8\'s eight and the page');
  const small = g.nodes.filter((k) => /\/Téma \d\d\.md$/.test(k));
  console.log(`[GC figure] AC-95 (1) K8i, the 20 small hubs counted as hubs too: ${nearestHubShare(final, links, [...hubs, ...small]).toFixed(3)}`);
  assert.deepEqual(problems([
    judge('AC-95 (1) K8i: one-link notes nearest their own hub', nearestHubShare(final, links), TBF.ac95_one_link_nearest_hub_min, 'min'),
    judge('AC-95 (2) K8i: crossings', crossings(final, links), TBF.ac95_crossings_max, 'max'),
    judge('AC-95 (3) K8i: notes of K8\'s clusters nearest their own cluster', nearestClusterShare(final, g.cluster), TBF.ac93_nearest_cluster_min, 'min'),
  ]), [], 'the index page keeps most fans');
}, LONG);

test('fr_grp_01_ac96_crossings_within_fixed_limits', async () => {
  const was = before();
  const bad: (string | null)[] = [], rows: string[] = [];
  let quickTotal = 0, finalTotal = 0, finalRest = 0, n = 0;
  const wasRest = Object.entries(was.crossings).filter(([k]) => !k.startsWith('K8i ')).reduce((a, [, x]) => a + x, 0);
  for (const name of ['K8', 'K8i', 'K8g', 'Plán d3', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'] as const) for (const canvas of CANVASES) {
    const id = `${name} ${canvas}`;
    assert.ok(Number.isInteger(was.crossings[id]), `setup: the count before GC of ${id}`);
    const { quick, final, links } = await laid(name, canvas);
    const q = crossings(quick, links), f = crossings(final, links);
    quickTotal += q; finalTotal += f; n++;
    if (name !== 'K8i') finalRest += f;
    rows.push(`${id}: before GC ${was.crossings[id]}, quick ${q}, final ${f}`);
    assert.ok(id in TBF.ac96_crossings_max, `setup: a limit (or null) for ${id}`);
    bad.push(judge(`AC-96 (1) ${id}: crossings`, f, TBF.ac96_crossings_max[id], 'max'));
  }
  assert.equal(n, Object.keys(was.crossings).length, 'setup: the same graphs as before GC');
  console.log(`[GC figure] AC-96 crossings\n${rows.join('\n')}\ntotals: before GC ${was.total}, quick ${quickTotal}, final ${finalTotal}`);
  assert.deepEqual(problems(bad), [], '(1) at most the fixed limit per graph and canvas');
  assert.ok(finalTotal < was.total, `(2) fewer crossings in total (${finalTotal}) than before GC (${was.total})`);
  assert.ok(finalRest < wasRest, `(2) fewer without K8i too, which is 87 % of that total (${finalRest}, before GC ${wasRest})`);
  assert.ok(finalTotal <= quickTotal, `(3) the final picture has no more crossings in total (${finalTotal}) than the quick one (${quickTotal})`);
}, LONG);

test('fr_grp_01_ac97_dots_apart_and_off_other_lines', async () => {
  const bad: (string | null)[] = [];
  for (const name of ['K8', 'K8g', 'Rozcestník d2'] as const) for (const canvas of CANVASES) {
    const { final, sizes, links } = await laid(name, canvas);
    const least = leastGap(final, sizes), on = dotsOnLines(final, sizes, links);
    if (!(least.gap >= 8 - 1e-6)) bad.push(`(1) ${name} ${canvas}: at least 8 px between any two dots (${least.gap.toFixed(2)} px: ${least.key} / ${least.other})`);
    if (on.length) bad.push(`(2) ${name} ${canvas}: no dot touches a link that doesn't end at it (${on.length}: ${on.slice(0, 3).join('; ')})`);
    bad.push(judge(`AC-97 (3) ${name} ${canvas}: middle of the nearest gaps`, median(nearestGaps(final, sizes).map((g) => g.gap)), TBF.ac97_median_gap_min, 'min'));
  }
  for (const name of ['K8i', 'K56'] as const) {
    const { final, sizes, links } = await laid(name, 'full'), limit = TBF.ac97_large[name];
    bad.push(judge(`AC-97 ${name}: the least gap`, leastGap(final, sizes).gap, limit.least_gap_min, 'min'));
    bad.push(judge(`AC-97 ${name}: dots on other notes' lines`, dotsOnLines(final, sizes, links).length, limit.dots_on_lines_max, 'max'));
    bad.push(judge(`AC-97 ${name}: middle of the nearest gaps`, median(nearestGaps(final, sizes).map((g) => g.gap)), limit.median_gap_min, 'min'));
  }
  for (const name of ['K8', 'K8i', 'K8g', 'K56', 'Plán d3', 'Třicítka d1', 'Domácnost d2', 'Souhvězdí d2', 'Rozcestník d2'] as const) {
    const { final, sizes } = await laid(name, 'full'), least = leastGap(final, sizes);
    if (least.gap < 0) bad.push(`${name}: no two marks overlap (${least.key} / ${least.other}: ${least.gap.toFixed(2)} px)`);
  }
  assert.deepEqual(problems(bad), [], 'dots keep apart and off other notes\' lines');
}, LONG);
