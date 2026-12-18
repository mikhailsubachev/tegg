// Slice VG real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph-vault.md
// - FR-GRP-04 AC-3 (once: the window title `Graph of the vault`);
// - FR-GRP-04 AC-9 (1) (once: a note written by the helper process appears on `graph` within 2 s);
// - FR-STO-07 AC-23 (a relaunch restores `graph.vault`, `graph.full` untouched);
// - FR-SYN-06 AC-70 (the Mac's tour: every vault file keeps its bytes, mtime and inode; ui-state written only for `graph.vault`).
// Always TEGG_TEST=1 with the graph test clock, a temporary Application Support and a temporary copy of the synthetic
// graph fixture (D-62). Interface docs/contracts/v1-graph.md §24. Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { appiumDown, changedPaths, marks, need, palette, press, ready, shown, sleep, tree, waitFor, type Driver } from './helpers/capture.ts';
import { PLAN, cleanupGraph, externalWrite, freshGraph, launchOn, needStarting, noteRoute, quit, uiStateOf, type GraphCtx } from './helpers/graph.ts';
import { realpathSync, writeFileSync } from 'node:fs';

after(appiumDown);
process.on('exit', appiumDown);

const vaultStateOf = (c: GraphCtx, view: 'vault' | 'full' | 'panel') => uiStateOf(c.sup)?.vaults?.[realpathSync(c.vault).normalize('NFC')]?.graph?.[view] ?? null;
const graphReady = (c: GraphCtx, ms = 8000) => waitFor(() => marks(c.log).includes('graph-ready'), ms);
/** The window whose title is `title` (elementType 4 is a window). */
async function windowTitled(d: Driver, title: string, ms = 3000): Promise<boolean> {
  return waitFor(async () => {
    for (const w of await d.$$(`-ios predicate string:elementType == 4 AND title == "${title}"`).catch(() => [] as any[])) if (await w.isDisplayed().catch(() => false)) return true;
    return false;
  }, ms);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-3 (L6 once)

test('fr_grp_04_ac3_vault_graph_page_on_the_mac', { timeout: 300_000 }, async () => {
  await ready();
  const c = freshGraph('vg-ac3', { open: false });
  try {
    const d = await launchOn(c, noteRoute(PLAN));
    palette('Open graph of the vault');
    assert.ok(await waitFor(() => marks(c.log).map((m) => m.normalize('NFC')).includes('route-ready:graph'), 10_000), 'the route graph');
    assert.ok(await graphReady(c), 'the vault graph is drawn');
    assert.ok(await windowTitled(d, 'Graph of the vault', 5000), 'the window title reads `Graph of the vault`');
    assert.ok(await shown(d, 'Graph of the vault: 25 objects', 3000), 'the canvas `Graph of the vault: 25 objects`');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-9 (1) (L6 once)

test('fr_grp_04_ac9_live_updates_keep_places', { timeout: 300_000 }, async () => {
  await ready();
  const c = freshGraph('vg-ac9', { open: false });
  try {
    const d = await launchOn(c, 'graph');
    assert.ok(await graphReady(c), 'the vault graph is drawn');
    assert.ok(await shown(d, 'Graph of the vault: 25 objects', 3000), '25 objects');
    const before = tree(c.vault);
    externalWrite(join(c.vault, 'Pages/Nový most.md'), '---\nid: 01JBGR0000000000000000R040\ntype: page\ntitle: Nový most\n---\n[[Osamělá]] a [[Plán čtvrtletí]].\n');
    const t0 = Date.now();
    assert.ok(await shown(d, 'Graph of the vault: 26 objects', 4000), 'the canvas names 26 objects');
    assert.ok(Date.now() - t0 <= 2500, `within 2 s (+ the accessibility poll): ${Date.now() - t0} ms`);
    assert.ok(await shown(d, 'Nový most, Page', 2000), 'the new node is drawn');
    const changed = changedPaths(before, tree(c.vault)).filter((p) => p !== 'Pages/Nový most.md'.normalize('NFC'));
    assert.deepEqual(changed, [], 'Tegg writes nothing');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-23 (L6)

test('fr_sto_07_ac23_vault_graph_state_is_machine_local', { timeout: 600_000 }, async () => {
  await ready();
  const full = { depth: 2, hiddenTypes: ['osoba'], sizeByLinks: false };
  const c = freshGraph('vg-sto', { open: false });
  try {
    // seed graph.full only
    const s = uiStateOf(c.sup) ?? {};
    s.vaults = { [realpathSync(c.vault).normalize('NFC')]: { graph: { full } } };
    writeFileSync(join(c.sup, 'ui-state.json'), JSON.stringify(s));
    const before = tree(c.vault);
    let d = await launchOn(c, 'graph');
    assert.ok(await graphReady(c), 'drawn');
    assert.ok(await shown(d, 'Graph of the vault: 25 objects', 3000), 'every type shown (graph.full doesn\'t apply)');
    await (await need(d, 'Filters', 3000)).click();
    await (await needStarting(d, 'Types', 'Tags')).click();
    press('escape');
    assert.ok(await waitFor(() => JSON.stringify(vaultStateOf(c, 'vault')) === JSON.stringify({ hiddenTypes: ['tag'], sizeByLinks: true }), 5000), 'graph.vault = { hiddenTypes: ["tag"], sizeByLinks: true }');
    assert.deepEqual(vaultStateOf(c, 'full'), full, 'graph.full unchanged');
    await quit(c);
    d = await launchOn(c, 'graph');
    assert.ok(await graphReady(c), 'after a relaunch');
    assert.ok(await shown(d, 'Graph of the vault: 19 objects', 5000), 'the relaunch restores Tags hidden (19 drawn)');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'no file under the vault changes');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-70 (L6)

test('fr_syn_06_ac70_vault_graph_tour_writes_nothing', { timeout: 900_000 }, async () => {
  await ready();
  const c = freshGraph('vg-tour', { hub: true, open: false });
  try {
    const before = tree(c.vault);
    const d = await launchOn(c, noteRoute(PLAN));
    await (await need(d, 'Graph', 5000)).click();
    assert.ok(await graphReady(c, 20_000), 'the vault graph from the sidebar');
    const ui0 = JSON.stringify(uiStateOf(c.sup));
    palette('Open graph of the vault');
    await sleep(800);
    for (const z of ['Zoom in', 'Zoom out', 'Fit to screen']) { await (await need(d, z, 3000)).click(); await sleep(300); }
    assert.equal(JSON.stringify(uiStateOf(c.sup)), ui0, 'opening, zoom and Fit write no ui-state');
    await (await need(d, 'Filters', 3000)).click();
    for (const t of ['Pages', 'Tasks', 'Tags']) { const b = await needStarting(d, 'Types', t); await b.click(); await sleep(400); await b.click(); await sleep(400); }
    const size = await need(d, 'Size nodes by links', 3000);
    await size.click(); await sleep(300); await size.click();
    press('escape');
    await sleep(800);
    const ui1 = uiStateOf(c.sup);
    const { graph, ...rest } = ui1?.vaults?.[realpathSync(c.vault).normalize('NFC')] ?? {};
    assert.deepEqual(Object.keys(graph ?? {}), ['vault'], 'ui-state holds only graph.vault for this vault');
    void rest;
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'every vault file keeps its bytes, mtime and inode; nothing created');
  } finally { await cleanupGraph(c); }
});
