// Slice GR-1 real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph.md part four
// "Real-app tests" — FR-GRP-02 AC-40 (1) on the built app (bytes, mtime and inode of `.tegg/graph.yml`), FR-UX-08 AC-33
// (3) and FR-GRP-07 AC-6 across a relaunch, and FR-SYN-06 AC-62's tour (old `view` / `hiddenKinds` state and old kinds
// lines read without a write). Keys go only to Tegg (D-799). Always TEGG_TEST=1 with the graph test clock, a temporary
// Application Support (seeded `ui-state.json`) and a temporary copy of the synthetic graph fixture plus
// tests/fixtures/graph-presets (D-62). Interface docs/contracts/v1-graph.md §19.9. Written from the ACs and the contract
// only (D-61). Shared helpers: app/e2e/helpers/capture.ts, app/e2e/helpers/graph.ts.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  REPO, appiumDown, changedPaths, marks, need, needMenuItem, paste, press, ready, shown, sleep, support, tmp, tree, typeAscii, waitFor,
} from './helpers/capture.ts';
import { PLAN, cleanupGraph, graphCopy, graphRoute, graphStateOf, launchOn, noteRoute, quit, textShown, type GraphCtx } from './helpers/graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const YML = '.tegg/graph.yml';
const PRESETS = join(REPO, 'tests/fixtures/graph-presets');
const fx = (name: string) => readFileSync(join(PRESETS, name), 'utf8');

/** A temp vault copy with `presets` as `.tegg/graph.yml` (null: none) and a `ui-state.json` holding `graph` for it. */
function fresh(name: string, presets: string | null, o: { graph?: Record<string, unknown>; tab?: 'graph' | 'backlinks'; hub?: boolean } = {}): GraphCtx {
  const base = tmp(`gr1-${name}`);
  const vault = graphCopy(base, { hub: o.hub });
  if (presets !== null) writeFileSync(join(vault, YML), presets);
  const vaults = o.graph ? { vaults: { [realpathSync(vault).normalize('NFC')]: { graph: o.graph } } } : {};
  const sup = support(base, { ui: { rightPanel: { open: true, tab: o.tab ?? 'graph' }, preview: { mode: 'click' }, ...vaults } });
  return { base, vault, sup, log: join(base, 'perf-0.jsonl'), runs: 0 };
}
const fullOf = (c: GraphCtx) => graphStateOf(c.sup, c.vault, 'full');
const panelOf = (c: GraphCtx) => graphStateOf(c.sup, c.vault, 'panel');
const graphReady = (c: GraphCtx, ms = 5000) => waitFor(() => marks(c.log).includes('graph-ready'), ms);
type D = Awaited<ReturnType<typeof launchOn>>;
async function apply(d: D, current: string, name: string) {
  await (await need(d, `Preset: ${current}`, 5000)).click();
  await sleep(300);
  await (await needMenuItem(d, name === 'Default' ? 'Default built-in' : name)).click();
  await sleep(500);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-40 (1)

test('fr_grp_02_ac40_update_keeps_the_kinds_line', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac40', fx('valid.yml'));
  try {
    const d = await launchOn(c, graphRoute(PLAN));
    assert.ok(await graphReady(c), 'the full view draws Plán\'s graph');
    await apply(d, 'Default', 'Jen vztahy');
    // D-2904 (BP-23): the full view's type checkbox by its full label (`Tags <n>`: 2 under Jen vztahy at Plán), not the
    // sidebar's `Tags` entry.
    await (await need(d, 'Tags 2', 3000)).click();
    await sleep(300);
    const before = tree(c.vault);
    await (await need(d, 'Update', 3000)).click();
    const want = fx('expected-gr/valid-after-update-jen-vztahy.yml');
    assert.ok(await waitFor(() => readFileSync(join(c.vault, YML), 'utf8') === want, 3000), 'graph.yml byte-identical to expected-gr/valid-after-update-jen-vztahy.yml');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [YML], 'one file changed: .tegg/graph.yml');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-33 (3)

test('fr_ux_08_ac33_no_list_view', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac33', null, { graph: { full: { depth: 1, view: 'list' }, panel: { view: 'list' } } });
  try {
    const before = tree(c.vault);
    const d = await launchOn(c, graphRoute(PLAN));
    assert.ok(await graphReady(c), 'a stored view: list draws the canvas');
    assert.ok(!(await shown(d, 'Local graph as a list', 800)), 'no List tree');
    assert.ok(!(await shown(d, 'List', 500)), 'no List button');
    void d;
    assert.deepEqual(fullOf(c), { depth: 1, view: 'list' }, 'opening writes nothing');
    await (await need(d, '2', 3000)).click();
    assert.ok(await waitFor(() => fullOf(c)?.depth === 2, 3000), `a depth change writes graph.full (${JSON.stringify(fullOf(c))})`);
    assert.equal('view' in (fullOf(c) ?? {}), false, 'with no view key');
    assert.deepEqual(panelOf(c), { view: 'list' }, 'the panel\'s entry as it was');
    await quit(c);
    await launchOn(c, graphRoute(PLAN));
    assert.ok(await graphReady(c), 'after a relaunch: the canvas, depth 2');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'no vault file written');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-6

test('fr_grp_07_ac6_size_by_links_off_is_remembered_per_view', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac6', null);
  try {
    const d = await launchOn(c, graphRoute(PLAN));
    assert.ok(await graphReady(c), 'Plán\'s graph');
    await (await need(d, 'Size nodes by links', 3000)).click();
    assert.ok(await waitFor(() => fullOf(c)?.sizeByLinks === false, 3000), `graph.full.sizeByLinks: false (${JSON.stringify(fullOf(c))})`);
    assert.equal(panelOf(c), null, 'graph.panel isn\'t written by the full view');
    await quit(c);
    const d2 = await launchOn(c, graphRoute(PLAN));
    const box = await need(d2, 'Size nodes by links', 3000);
    assert.equal(String(await box.getAttribute('value')), '0', 'after a relaunch: unticked');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-62

test('fr_syn_06_ac62_gr1_reads_old_state_without_writing', { timeout: 600_000 }, async () => {
  await ready();
  const c = fresh('ac62', fx('unknown-keys.yml'), { hub: true, graph: { full: { depth: 2, view: 'list', hiddenKinds: ['relation'] }, panel: { view: 'list', hiddenKinds: ['tag'] } } });
  try {
    const before = tree(c.vault);
    const ui0 = readFileSync(join(c.sup, 'ui-state.json'), 'utf8');
    let d = await launchOn(c, graphRoute(PLAN));
    assert.ok(await graphReady(c), 'the full view on Plán');
    assert.ok(await textShown(d, '19', 3000), 'stored hiddenKinds ignored: Plán at depth 2 draws 19 nodes');
    for (const k of ['right', 'right', 'down']) { press(k); await sleep(150); }
    for (let i = 0; i < 2; i++) { await (await need(d, 'Zoom in', 3000)).click(); await sleep(150); }
    await sleep(500);
    for (const route of [graphRoute('Pages/Hub/Rozcestník.md'), graphRoute('Pages/Osamělá.md'), noteRoute(PLAN)]) {
      await quit(c);
      d = await launchOn(c, route);
      await sleep(800);
    }
    assert.equal(readFileSync(join(c.sup, 'ui-state.json'), 'utf8'), ui0, 'ui-state.json isn\'t written by reading, the arrows, zoom or relaunches');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'every vault file keeps its bytes, mtime and inode; nothing is created');
    // Save as writes .tegg/graph.yml exactly once.
    await (await need(d, 'Depth and filters', 5000)).click();
    await sleep(300);
    await (await need(d, 'Preset: Default', 3000)).click();
    await (await needMenuItem(d, 'Save as new preset…')).click();
    await (await need(d, 'Name')).click();
    paste('Nový výběr');
    press('enter');
    await sleep(800);
    const after = tree(c.vault);
    assert.deepEqual(changedPaths(before, after), [YML], 'Save as writes only .tegg/graph.yml');
    assert.ok(!readFileSync(join(c.vault, YML), 'utf8').split('\n').slice(-3).some((l) => l.includes('hidden-kinds')), 'the new item has no hidden-kinds line');
    void typeAscii;
  } finally { await cleanupGraph(c); }
});
