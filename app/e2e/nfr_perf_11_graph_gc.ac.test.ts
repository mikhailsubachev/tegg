// Slice GC: NFR-PERF-11 AC-10 and AC-11, the parts in the built app (docs/acceptance/graph-clusters.md; D-3425): from
// `perfMark('graph-request')` to `graph-ready` (the quick picture) and to `graph-settled` (the final one; D-3437), p95 of
// 20 runs on the reference machine: AC-10 at depth 2 round the reference vault's most linked object whose graph has at
// most 150 nodes (300 and 1,500 ms); AC-11 for Rozcestník at depth 3 and for the vault graph of a generated vault of
// 1,000 objects (3 and 15 s), and the 5,000-note vault reported with no target. Full view and panel. Enforced on the
// reference machine (TEGG_PERF_REF=1), reported elsewhere. Runs in the `app-perf` step with the owner's OK (D-382). The
// layout alone is in app/test/graph_gc_perf.ac.test.ts. Contract docs/contracts/v1-graph.md §6, §27.5. Synthetic data
// only (D-62). Written from the ACs and the contract only (D-61).
//
// Reading (AC-11, "whether the pass ran"): the canvas says it in `data-graph-pass` (§27.5), which L5 reads
// (graph_gc.ac.test.ts); Appium's mac2 driver sees no DOM attributes and no perf mark carries it. So here the line judges
// by the time between the two marks: the glide alone takes 240 ms, so less than 500 ms is reported as "without the pass".
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { EXE, generateVault, p95, panelCentre, readMarks } from './perf_graph.ts';
import { REPO, appiumDown, need, needInGroup, support, tmp, waitFor, type Driver } from './helpers/capture.ts';
import { cleanupGraph, freshGraph, graphRoute, launchOn, noteRoute, quit, type GraphCtx } from './helpers/graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const enforce = process.env.TEGG_PERF_REF === '1';
type Times = { first: number; final: number };
/** `graph-request` → `graph-ready` and → `graph-settled` of the last request since mark `from` that drew a picture (null
 *  until all are there). A live refresh with an equal result marks its request and draws nothing (D-980, D-3448). */
function twoSteps(log: string, from = 0): Times | null {
  const m = readMarks(log).slice(from);
  for (const req of m.filter((x) => x.mark === 'graph-request').reverse()) {
    const ready = m.find((x) => x.mark === 'graph-ready' && x.ms >= req.ms), settled = m.find((x) => x.mark === 'graph-settled' && x.ms >= req.ms);
    if (ready && settled) return { first: ready.ms - req.ms, final: settled.ms - req.ms };
  }
  return null;
}
async function timed(c: GraphCtx, from: number, what: string, ms = 60_000): Promise<Times> {
  await waitFor(() => twoSteps(c.log, from) !== null, ms);
  const t = twoSteps(c.log, from);
  assert.ok(t, `${what}: graph-request, graph-ready and graph-settled are marked (got ${[...new Set(readMarks(c.log).slice(from).map((m) => m.mark).filter((m) => m.startsWith('graph-')))].join(', ') || 'none'})`);
  return t!;
}
function report(what: string, ts: Times[], limit: Times | null) {
  const f = p95(ts.map((t) => t.first)), l = p95(ts.map((t) => t.final));
  const line = `${what}: first picture p95 ${f.toFixed(0)} ms, final picture p95 ${l.toFixed(0)} ms of ${ts.length} runs (${ts.map((t) => `${t.first.toFixed(0)}/${t.final.toFixed(0)}`).join(', ')} ms)`;
  console.log(line);
  if (limit && enforce) {
    assert.ok(f < limit.first, `${line}: the first picture under ${limit.first} ms`);
    assert.ok(l < limit.final, `${line}: the final picture under ${limit.final} ms`);
  } else console.log(`${what}: reported only${limit ? ', not the reference machine (TEGG_PERF_REF=1)' : ' (no target)'}`);
}
type View = 'full' | 'panel';
/** One step of the depth: the full view's buttons, the panel's stepper. */
const press = async (d: Driver, view: View, to: 1 | 2 | 3, from: 1 | 2 | 3) => (await (view === 'panel' ? need(d, to > from ? 'More depth' : 'Less depth', 5000) : needInGroup(d, 'Depth', String(to)))).click();
/** 20 runs of `low` → `high`; each step waits for its final picture. */
async function depthRuns(c: GraphCtx, d: Driver, view: View, low: 1 | 2, high: 2 | 3, what: string): Promise<Times[]> {
  const out: Times[] = [];
  for (let i = 0; i < 20; i++) {
    let from = readMarks(c.log).length;
    await press(d, view, high, low);
    out.push(await timed(c, from, `${what}, run ${i + 1}`));
    from = readMarks(c.log).length;
    await press(d, view, low, high);
    await timed(c, from, `${what}, run ${i + 1}, back`);
  }
  return out;
}
function ctx(base: string, name: string, vault: string, view: View | 'vault'): GraphCtx {
  // Its own folder for the perf logs: they are named by run, so two vaults in one folder would share them (D-3448).
  const own = join(base, `logs-${name}`);
  mkdirSync(own, { recursive: true });
  return { base: own, vault, sup: support(base, { name: `sup-${name}`, ui: { rightPanel: { open: view === 'panel', tab: 'graph' } } }), log: join(own, 'perf-0.jsonl'), runs: 0 };
}

test('nfr_perf_11_ac10_local_first_300_ms_final_1500_ms', { timeout: 60 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const base = tmp('gc-ac10');
  try {
    const vault = generateVault(join(base, 'ref'));
    assert.ok(vault, 'the reference vault (tools/gen-vault --seed 1 --small-images)');
    const centre = panelCentre(vault!, 150);
    assert.ok(centre, 'an object whose depth-2 graph has at most 150 nodes');
    for (const view of ['full', 'panel'] as const) {
      const c = ctx(base, view, vault!, view);
      const d = await launchOn(c, view === 'panel' ? noteRoute(centre!.path) : graphRoute(centre!.path));
      await timed(c, 0, `${view}: the graph at depth 1`);
      const ts = await depthRuns(c, d, view, 1, 2, `NFR-PERF-11 AC-10, ${view}`);
      report(`NFR-PERF-11 AC-10, ${view}, depth 2 round ${centre!.path} (about ${centre!.total} nodes)`, ts, { first: 300, final: 1500 });
      await quit(c);
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

const ROZCESTNIK = 'Pages/Hub/Rozcestník.md';
for (const view of ['full', 'panel'] as const) {
  test(`nfr_perf_11_ac11_a_thousand_objects_first_3_s_final_15_s_${view}`, { timeout: 60 * 60_000 }, async () => {
    assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
    const c = freshGraph(`gc-ac11-${view}`, { hub: true, tab: 'graph', open: view === 'panel' });
    try {
      const d = await launchOn(c, view === 'panel' ? noteRoute(ROZCESTNIK) : graphRoute(ROZCESTNIK));
      await timed(c, 0, `${view}: the graph at depth 1`);
      const from = readMarks(c.log).length;
      await press(d, view, 2, 1);
      await timed(c, from, `${view}: the graph at depth 2`);
      report(`NFR-PERF-11 AC-11, ${view}, Rozcestník at depth 3 (1,000 drawn)`, await depthRuns(c, d, view, 2, 3, `NFR-PERF-11 AC-11, ${view}`), { first: 3000, final: 15_000 });
    } finally { await cleanupGraph(c); }
  });
}

test('nfr_perf_11_ac11_a_thousand_objects_first_3_s_final_15_s_vault', { timeout: 90 * 60_000 }, async () => {
  assert.ok(existsSync(EXE), `app not built: ${EXE} missing (cd app && npm run app:build)`);
  const base = tmp('gc-ac11-vault');
  const gen = (out: string, extra: string[]) => execFileSync('cargo', ['run', '--release', '--quiet', '--manifest-path', join(REPO, 'tools/gen-vault/Cargo.toml'), '--', '--seed', '1', '--small-images', ...extra, '--out', out], { stdio: 'ignore' });
  const runs = async (c: GraphCtx, n: number, what: string): Promise<Times[]> => {
    const out: Times[] = [];
    for (let i = 0; i < n; i++) { await launchOn(c, 'graph'); out.push(await timed(c, 0, `${what}, run ${i + 1}`, 180_000)); await quit(c); }
    return out;
  };
  try {
    // as NFR-PERF-11 AC-9: these counts give 1,000 to 1,050 objects
    const vault = join(base, 'Tisíc');
    gen(vault, ['--notes', '900', '--images', '50', '--tags', '60']);
    const c = ctx(base, 'tisic', vault, 'vault');
    await runs(c, 1, 'warm-up');
    report('NFR-PERF-11 AC-11, the vault graph of a generated vault of 1,000 objects', await runs(c, 20, 'the vault graph of 1,000 objects'), { first: 3000, final: 15_000 });
    const ref = join(base, 'Reference');
    gen(ref, []);
    const big = ctx(base, 'ref', ref, 'vault');
    await runs(big, 1, 'the 5,000-note vault, warm-up');
    const ts = await runs(big, 3, 'the 5,000-note vault');
    report('NFR-PERF-11 AC-11, the 5,000-note vault', ts, null);
    console.log(`NFR-PERF-11 AC-11, the 5,000-note vault: laid out ${p95(ts.map((t) => t.final - t.first)) < 500 ? 'without' : 'with'} the final pass, judged by the time between the marks`);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
