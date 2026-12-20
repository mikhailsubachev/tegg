// Slice GC real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph-clusters.md
// - FR-GRP-01 AC-103 (once): a note written, then deleted by another program while the graph of Plán at depth 3 is shown;
// - NFR-PERF-11 AC-12 (once): with K56 a click on *Filters* opens it before the final picture.
// Always TEGG_TEST=1 with the graph test clock, a temporary Application Support and temporary synthetic vaults (D-62).
// Contract docs/contracts/v1-graph.md §27.5, §27.6. Written from the ACs and the contract only (D-61).
//
// Readings: a node's place is its accessibility frame's centre (as graph_gl). The longest UI block itself is measured in
// L5 (graph_gc.ac.test.ts); in the built app the click is the check, so `graph-settled` must not be marked when the click
// is done. The button's place comes from a first launch and the popover may be seen later: finding anything among K56's
// 1,000 nodes in the accessibility tree takes longer than the final pass (D-3447).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hubKey, k56, toFiles } from '../test/graph-clusters-data.ts';
import { FX, appiumDown, changedPaths, marks, need, needInGroup, palette, ready, shown, sleep, support, tmp, tree, waitFor, waitMark } from './helpers/capture.ts';
import { PLAN, cleanupGraph, external, externalWrite, freshGraph, graphRoute, launchOn, noteRoute, quit, type GraphCtx } from './helpers/graph.ts';
import { nodeCentres, windowTo } from './helpers/graph_gl.ts';

after(appiumDown);
process.on('exit', appiumDown);

const NOVA = 'Pages/Nová zastávka.md';
const KEPT = ['Plán čtvrtletí', 'Shrnutí', 'Výdaje 2026'];

test('fr_grp_01_ac103_live_updates_keep_places', { timeout: 300_000 }, async () => {
  await ready();
  const c = freshGraph('gc-ac103', { open: false });
  try {
    const d = await launchOn(c, graphRoute(PLAN));
    windowTo(1440, 980);
    await sleep(1500); // the resize lays out again (D-2924)
    const from = marks(c.log).length;
    await (await needInGroup(d, 'Depth', '3', 5000)).click();
    assert.ok(await waitMark(c.log, 'graph-settled', 20_000, from), 'Plán at depth 3 reaches its final picture (graph-settled)');
    const before = await nodeCentres(d, KEPT);
    assert.deepEqual(KEPT.filter((t) => !before[t]), [], 'setup: the nodes have accessibility frames');
    const files = tree(c.vault);
    const same = async (what: string) => {
      const now = await nodeCentres(d, KEPT);
      assert.deepEqual(KEPT.filter((t) => !now[t] || Math.abs(now[t].x - before[t].x) > 1 || Math.abs(now[t].y - before[t].y) > 1), [], `${what}: the others stay (± 0.5 px and the frames' rounding)`);
    };
    externalWrite(join(c.vault, NOVA), '---\nid: 01JBGC0000000000000000R103\ntype: page\ntitle: Nová zastávka\n---\nViz [[Plán čtvrtletí]].\n');
    const t0 = Date.now();
    assert.ok(await shown(d, 'Nová zastávka, Page', 4000), '(1) the new note is drawn');
    assert.ok(Date.now() - t0 <= 2500, `(1) within 2 s (and the accessibility poll): ${Date.now() - t0} ms`);
    await sleep(500);
    await same('(1) a new note');
    external('delete', join(c.vault, NOVA));
    assert.ok(await waitFor(async () => !(await shown(d, 'Nová zastávka, Page', 100)), 4000), '(2) the deleted note goes');
    await sleep(500);
    await same('(2) a deleted note');
    assert.deepEqual(changedPaths(files, tree(c.vault)), [], 'Tegg writes nothing');
  } finally { await cleanupGraph(c); }
});

test('nfr_perf_11_ac12_no_long_block_of_the_ui', { timeout: 600_000 }, async () => {
  await ready();
  const base = tmp('gc-ac12'), vault = join(base, 'Shluky');
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  for (const [path, text] of Object.entries(toFiles(k56()))) { mkdirSync(dirname(join(vault, path)), { recursive: true }); writeFileSync(join(vault, path), text); }
  const c: GraphCtx = { base, vault, sup: support(base, { ui: { rightPanel: { open: false, tab: 'backlinks' } } }), log: join(base, 'perf-0.jsonl'), runs: 0 };
  try {
    let d = await launchOn(c, noteRoute(hubKey(1)));
    await sleep(3000); // the first index build
    palette('Open graph of the vault');
    assert.ok(await waitMark(c.log, 'graph-settled', 90_000), 'setup: K56 drawn once');
    const r = await d.getElementRect((await need(d, 'Filters', 30_000)).elementId);
    const at = { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    await quit(c);
    d = await launchOn(c, noteRoute(hubKey(1)));
    await sleep(1500);
    palette('Open graph of the vault');
    assert.ok(await waitMark(c.log, 'graph-ready', 30_000), 'the quick picture of K56');
    await d.execute('macos: click', at);
    assert.ok(!marks(c.log).includes('graph-settled'), 'the click comes before the final picture');
    assert.ok(await shown(d, 'Size nodes by links', 30_000), 'a click on Filters opens it');
    assert.ok(await waitMark(c.log, 'graph-settled', 60_000), 'the final picture follows');
  } finally { await cleanupGraph(c); }
});
