// Slice GP real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph.md part five "Real-app
// tests" — FR-GRP-02 AC-46 (4) (the bytes of `.tegg/graph.yml` through a session and a relaunch; no file created), AC-48
// (the relaunch), FR-SYN-03 AC-50 (the helper process), FR-SYN-06 AC-66 (the Mac's GP tour, in part), FR-STO-07 AC-21 (3)
// (SIGKILL during depth steps), FR-FMT-07 AC-45 (Mac), FR-UX-03 AC-69 (1…3). Keys go only to Tegg (D-799). Always
// TEGG_TEST=1 with the graph test clock, a temporary Application Support (seeded `ui-state.json`) and a temporary copy of
// the synthetic graph fixture plus tests/fixtures/graph-presets as inputs (D-62). Interface docs/contracts/v1-graph.md
// §20.9. Written from the ACs and the contract only (D-61). Shared helpers: app/e2e/helpers/capture.ts, helpers/graph.ts.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { focusedLabel } from './helpers/import.ts';
import { EXE, REPO, appiumDown, palette, changedPaths, marks, need, press, ready, shown, sleep, support, tmp, tree, waitFor } from './helpers/capture.ts';
import { PLAN, cleanupGraph, external, externalWrite, graphCopy, graphRoute, graphStateOf, launchOn, needStarting, noteRoute, quit, uiStateOf, type GraphCtx } from './helpers/graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const YML = '.tegg/graph.yml';
const PRESETS = join(REPO, 'tests/fixtures/graph-presets');
const fx = (name: string) => readFileSync(join(PRESETS, `${name}.yml`));

function fresh(name: string, presets: Buffer | string | null, o: { graph?: Record<string, unknown>; open?: boolean; hub?: boolean; preview?: string } = {}): GraphCtx {
  const base = tmp(`gp-${name}`);
  const vault = graphCopy(base, { hub: o.hub });
  if (presets !== null) writeFileSync(join(vault, YML), presets);
  const vaults = o.graph ? { vaults: { [realpathSync(vault).normalize('NFC')]: { graph: o.graph } } } : {};
  const sup = support(base, { ui: { rightPanel: { open: o.open ?? true, tab: 'graph' }, preview: { mode: o.preview ?? 'click' }, ...vaults } });
  return { base, vault, sup, log: join(base, 'perf-0.jsonl'), runs: 0 };
}
const fullOf = (c: GraphCtx) => graphStateOf(c.sup, c.vault, 'full');
const panelOf = (c: GraphCtx) => graphStateOf(c.sup, c.vault, 'panel');
const graphReady = (c: GraphCtx, ms = 5000) => waitFor(() => marks(c.log).includes('graph-ready'), ms);
const graphReadies = (c: GraphCtx) => marks(c.log).filter((m) => m === 'graph-ready').length;
/** SHA-256, size, mtime (ns) and inode of a file. */
function stamp(p: string): string | null {
  if (!existsSync(p)) return null;
  const s = statSync(p, { bigint: true });
  const sha = execFileSync('shasum', ['-a', '256', p], { encoding: 'utf8' }).split(' ')[0];
  return `${sha} ${s.size} ${s.mtimeNs} ${s.ino}`;
}
const tempFiles = (vault: string) => (existsSync(join(vault, '.tegg')) ? readdirSync(join(vault, '.tegg')).filter((n) => /^\.graph\.yml\..*\.tegg-tmp$/.test(n) || n === 'graph.yml') : []);
type D = Awaited<ReturnType<typeof launchOn>>;
async function stepMore(d: D, n = 1) { for (let i = 0; i < n; i++) { await (await need(d, 'More depth', 3000)).click(); await sleep(250); } }
async function stepLess(d: D, n = 1) { for (let i = 0; i < n; i++) { await (await need(d, 'Less depth', 3000)).click(); await sleep(250); } }

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-46 (4)

test('fr_grp_02_ac46_graph_yml_never_read_or_written', { timeout: 600_000 }, async () => {
  await ready();
  for (const file of [fx('valid'), null]) {
    const c = fresh(`ac46-${file ? 'valid' : 'none'}`, file);
    try {
      const s0 = stamp(join(c.vault, YML));
      let d = await launchOn(c, noteRoute(PLAN));
      assert.ok(await graphReady(c), 'the panel draws Plán\'s graph');
      await stepMore(d);
      await (await need(d, 'Filters', 3000)).click();
      await (await needStarting(d, 'Types', 'Tags')).click(); // D-2941: the row by its prefix (`Tags 5` at depth 2)
      press('escape');
      press('g', ['command', 'shift']);
      await sleep(1000);
      await (await need(d, '3', 3000)).click();
      await sleep(500);
      assert.equal(stamp(join(c.vault, YML)), s0, `${file ? 'valid' : 'no file'}: graph.yml keeps its SHA-256, size, mtime and inode through the session`);
      assert.deepEqual(tempFiles(c.vault), file ? ['graph.yml'] : [], 'no .graph.yml.*.tegg-tmp and no new graph.yml');
      await quit(c);
      d = await launchOn(c, noteRoute(PLAN));
      assert.ok(await graphReady(c), 'after a relaunch');
      assert.ok(await shown(d, 'More depth', 3000), 'the panel has the depth stepper (R252)');
      assert.equal(stamp(join(c.vault, YML)), s0, 'and through the relaunch');
      assert.deepEqual(tempFiles(c.vault), file ? ['graph.yml'] : [], 'still no temp file');
    } finally { await cleanupGraph(c); }
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-48 (the relaunch), FR-STO-07 AC-21 (1), (2) in the built app

test('fr_grp_02_ac48_latest_setup_per_graph_across_restarts', { timeout: 600_000 }, async () => {
  await ready();
  const c = fresh('ac48', null);
  try {
    const vaultYml = readFileSync(join(c.vault, '.tegg/vault.yml'), 'utf8');
    let d = await launchOn(c, noteRoute(PLAN));
    assert.ok(await graphReady(c), 'the panel on Plán');
    await stepMore(d);
    await (await need(d, 'Filters', 3000)).click();
    await (await needStarting(d, 'Types', 'Tags')).click(); // D-2941: the row by its prefix (`Tags 5` at depth 2)
    await (await need(d, 'Size nodes by links', 3000)).click();
    press('escape');
    assert.ok(await waitFor(() => JSON.stringify(panelOf(c)) === JSON.stringify({ depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }), 3000), `(1) graph.panel: ${JSON.stringify(panelOf(c))}`);
    assert.equal(fullOf(c), null, '(1) no graph.full');
    press('backslash', ['command']); // D-2941: the helper's key name
    await sleep(400);
    press('g', ['command', 'shift']);
    await sleep(1200);
    await (await need(d, '3', 3000)).click();
    await sleep(500);
    await (await need(d, 'Filters', 3000)).click(); // D-3155: the full view's filters are behind the button
    await (await needStarting(d, 'Types', 'Projekty')).click(); // D-2941: the row by its prefix
    assert.ok(await waitFor(() => fullOf(c)?.depth === 3 && JSON.stringify(fullOf(c)?.hiddenTypes) === '["projekt"]', 3000), `(2) graph.full: ${JSON.stringify(fullOf(c))}`);
    assert.deepEqual(panelOf(c), { depth: 2, hiddenTypes: ['tag'], sizeByLinks: false }, '(2) graph.panel unchanged');
    // D-2941: the panel was closed by ⌘\ before the quit, so it is reopened after the relaunch (which writes
    // rightPanel.open); "(3) wrote nothing" compares the graph state only.
    const graphOf = () => JSON.stringify(uiStateOf(c.sup)?.vaults?.[realpathSync(c.vault).normalize('NFC')]?.graph ?? null);
    const g0 = graphOf();
    await quit(c);
    d = await launchOn(c, noteRoute(PLAN));
    press('backslash', ['command']);
    assert.ok(await graphReady(c), '(3) after a relaunch');
    assert.ok(await shown(d, 'Depth 2', 3000), '(3) the panel shows `Depth 2`');
    press('g', ['command', 'shift']);
    await sleep(1500);
    await (await need(d, 'Filters', 3000)).click(); // D-3155: the full view's filters are behind the button
    // D-2941: the Tags row at depth 2 is `Tags 5`; found by its prefix
    assert.ok(await shown(d, 'Tags 5', 3000) || await needStarting(d, 'Types', 'Tags', 1000).then(() => true, () => false), '(3) the full view: Tags shown (its own filters)');
    assert.equal(graphOf(), g0, '(3) the hand-over and the relaunch wrote no graph state (D-1037)');
    // FR-STO-07 AC-21 (1), (2)
    const g = uiStateOf(c.sup)?.vaults?.[realpathSync(c.vault).normalize('NFC')]?.graph ?? {};
    assert.deepEqual(Object.keys(g).sort(), ['full', 'panel'], 'FR-STO-07 AC-21 (1): exactly full and panel');
    for (const v of ['full', 'panel']) assert.deepEqual(Object.keys(g[v]).filter((k) => !['depth', 'hiddenTypes', 'sizeByLinks'].includes(k)), [], `${v}: only depth, hiddenTypes, sizeByLinks`);
    assert.equal(readFileSync(join(c.vault, '.tegg/vault.yml'), 'utf8'), vaultYml, 'FR-STO-07 AC-21 (2): .tegg/vault.yml unchanged');
    assert.equal(existsSync(join(c.vault, YML)), false, 'no .tegg/graph.yml');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-50 (the helper process)

test('fr_syn_03_ac50_graph_yml_changes_from_outside_do_nothing', { timeout: 600_000 }, async () => {
  await ready();
  for (const route of [graphRoute(PLAN), noteRoute(PLAN)]) {
    const c = fresh('ac50', null, { graph: { full: { depth: 2, hiddenTypes: ['tag'] }, panel: { depth: 2, hiddenTypes: ['tag'] } } });
    try {
      const d = await launchOn(c, route);
      assert.ok(await graphReady(c), `${route}: drawn`);
      const before = tree(c.vault);
      const ui0 = existsSync(join(c.sup, 'ui-state.json')) ? readFileSync(join(c.sup, 'ui-state.json'), 'utf8') : null;
      const n0 = graphReadies(c);
      const yml = join(c.vault, YML), two = join(c.vault, '.tegg/graph 2.yml');
      const steps: [string, () => void][] = [
        ['create valid', () => externalWrite(yml, fx('valid').toString('utf8'))], ['replace with unknown-keys', () => externalWrite(yml, fx('unknown-keys').toString('utf8'))],
        ['write invalid-yaml', () => externalWrite(yml, fx('invalid-yaml').toString('utf8'))], ['create graph 2.yml', () => externalWrite(two, fx('valid').toString('utf8'))],
        ['delete graph.yml', () => external('delete', yml)],
      ];
      const last: Record<string, string | null> = {};
      for (const [what, act] of steps) {
        act();
        last[YML] = stamp(yml); last['two'] = stamp(two);
        await sleep(3000);
        assert.equal(graphReadies(c), n0, `${route}, ${what}: no new graph (no graph_neighbourhood answer drawn)`);
        assert.ok(!(await shown(d, 'graph.yml', 300)), `${route}, ${what}: no alert or notice`);
      }
      assert.equal(stamp(yml), null, 'the deleted file stays deleted');
      assert.equal(stamp(two), last['two'], 'graph 2.yml holds the helper\'s last bytes, mtime and inode');
      const after = tree(c.vault);
      assert.deepEqual(changedPaths(before, after).filter((p) => !p.startsWith('.tegg/graph')), [], 'Tegg writes no file');
      if (ui0 !== null) assert.equal(readFileSync(join(c.sup, 'ui-state.json'), 'utf8'), ui0, 'ui-state.json not written');
    } finally { await cleanupGraph(c); }
  }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-66, FR-FMT-07 AC-45 (Mac)

async function macTour(c: GraphCtx) {
  let d = await launchOn(c, noteRoute(PLAN));
  assert.ok(await graphReady(c), 'the panel on Plán');
  await stepMore(d, 2); await stepLess(d, 2);
  await (await need(d, 'Filters', 3000)).click();
  for (const t of ['Tags 2', 'Pages 2', 'Projekty 1']) { await (await need(d, t, 3000)).click(); await sleep(150); await (await need(d, t, 3000)).click(); await sleep(150); }
  await (await need(d, 'None', 3000)).click(); await (await need(d, 'All', 3000)).click();
  await (await need(d, 'Size nodes by links', 3000)).click(); await (await need(d, 'Size nodes by links', 3000)).click();
  press('escape');
  press('g', ['command', 'shift']);
  await sleep(1200);
  for (const n of ['2', '3', '1']) { await (await need(d, n, 3000)).click(); await sleep(400); }
  await (await need(d, 'Zoom in', 3000)).click(); await (await need(d, 'Zoom out', 3000)).click();
  press('lbracket', ['command']); // D-2941: the helper's key name
  await sleep(600);
  await quit(c);
  d = await launchOn(c, graphRoute(PLAN));
  assert.ok(await graphReady(c), 'after a relaunch');
  return d;
}

test('fr_syn_06_ac66_gp_tour_writes_nothing', { timeout: 900_000 }, async () => {
  await ready();
  for (const file of [fx('unknown-keys'), null]) {
    const c = fresh(`ac66-${file ? 'uk' : 'none'}`, file, { hub: true, graph: { full: { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'] }, panel: { preset: 'Jen vztahy' } } });
    try {
      const before = tree(c.vault);
      const ino0 = statSync(join(c.sup, 'ui-state.json')).ino;
      await macTour(c);
      assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'every vault file byte-, mtime- and inode-identical, nothing created');
      assert.equal(existsSync(join(c.vault, 'Tags/nápad.md')), false, 'no Tags/nápad.md');
      assert.equal(existsSync(join(c.vault, YML)), file !== null, file ? 'graph.yml still there' : 'a run with no graph.yml ends with none');
      const g = uiStateOf(c.sup)?.vaults?.[realpathSync(c.vault).normalize('NFC')]?.graph ?? {};
      assert.ok(g.full && !('preset' in g.full), `the full view's first write dropped preset: ${JSON.stringify(g.full)}`);
      assert.ok(g.panel && !('preset' in g.panel), `the panel's first write dropped preset: ${JSON.stringify(g.panel)}`);
      assert.notEqual(statSync(join(c.sup, 'ui-state.json')).ino, ino0, 'ui-state.json written atomically (a new inode)');
    } finally { await cleanupGraph(c); }
  }
});

test('fr_fmt_07_ac45_graph_yml_survives_byte_for_byte', { timeout: 1_800_000 }, async () => {
  await ready();
  const valid = fx('valid');
  const variants: [string, Buffer][] = [
    ...(['valid', 'unknown-keys', 'entries', 'invalid-yaml', 'newer-version'] as const).map((n) => [n, fx(n)] as [string, Buffer]),
    ['crlf', Buffer.from(valid.toString('utf8').replace(/\r?\n/g, '\r\n'))], ['nfd', Buffer.from(valid.toString('utf8').normalize('NFD'))],
    ['no final newline', Buffer.from(valid.toString('utf8').replace(/\n+$/, ''))], ['invalid utf-8', Buffer.concat([valid, Buffer.from([0xff, 0xfe, 0x0a])])], ['empty', Buffer.alloc(0)],
  ];
  for (const [name, bytes] of variants) {
    const c = fresh(`ac45-${name.replace(/\W+/g, '-')}`, bytes);
    try {
      const s0 = stamp(join(c.vault, YML));
      await macTour(c);
      assert.equal(stamp(join(c.vault, YML)), s0, `${name}: SHA-256, size, mtime (ns) and inode unchanged`);
    } finally { await cleanupGraph(c); }
  }
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-21 (3)

test('fr_sto_07_ac21_latest_setup_is_machine_local', { timeout: 1_800_000 }, async () => {
  await ready();
  const c = fresh('ac21', null);
  try {
    const killAt = new Set<number>();
    while (killAt.size < 20) killAt.add(1 + Math.floor(Math.random() * 50));
    let d = await launchOn(c, noteRoute(PLAN));
    const problems: string[] = [];
    for (let i = 1; i <= 50; i++) {
      if (i % 2) await stepMore(d); else await stepLess(d);
      if (!killAt.has(i)) continue;
      const pid = Number(execFileSync('pgrep', ['-n', '-f', EXE], { encoding: 'utf8' }).trim());
      process.kill(pid, 'SIGKILL');
      await quit(c);
      const text = readFileSync(join(c.sup, 'ui-state.json'), 'utf8');
      let depth: unknown;
      try { depth = JSON.parse(text)?.vaults?.[realpathSync(c.vault).normalize('NFC')]?.graph?.panel?.depth ?? 1; } catch { problems.push(`press ${i}: ui-state.json is not valid JSON`); continue; }
      d = await launchOn(c, noteRoute(PLAN));
      if (!(await shown(d, `Depth ${depth}`, 3000))) problems.push(`press ${i}: the next launch doesn't show Depth ${depth}`);
      if (depth !== 1 && depth !== 2) problems.push(`press ${i}: depth ${depth}`);
      if (depth === 2) await stepLess(d);
    }
    assert.deepEqual(problems, [], 'every kill leaves valid JSON and the next launch shows the last completed write');
  } finally { await cleanupGraph(c); }
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-69 (1…3)

test('fr_ux_03_ac69_toolbar_and_popover_by_keyboard', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac69', null, { open: false });
  try {
    const d = await launchOn(c, noteRoute(PLAN));
    await sleep(800);
    palette('Show local graph');
    assert.ok(await graphReady(c), '(1) the panel opens on Graph');
    const focusedName = () => focusedLabel(d);
    assert.ok(await waitFor(async () => /More depth/.test(await focusedName()), 2000), `(1) the focus on More depth: ${await focusedName()}`);
    press('enter');
    assert.ok(await shown(d, 'Depth 2', 2000), '(3) ⏎ on More depth steps to 2');
    press('space');
    assert.ok(await shown(d, 'Depth 3', 2000), '(3) Space steps to 3');
    assert.ok(/More depth/.test(await focusedName()), '(3) the focus stays on More depth');
    press('tab');
    assert.ok(/Filters/.test(await focusedName()), '(2) Tab: Filters');
  } finally { await cleanupGraph(c); }
});
