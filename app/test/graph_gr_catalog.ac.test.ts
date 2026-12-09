// Slice GR-1, L1: the catalog, the command registry and the theme tokens of the graph redesign
// (docs/acceptance/graph.md part four, R242…R246; docs/contracts/v1-graph.md §19.4.1, §19.8): NFR-OTH-02 AC-31 (R246's
// removed keys are gone, the three changed texts), FR-UX-03 AC-64 (no `graph.view.list` / `graph.view.graph` anywhere;
// R123's preset commands, `Graph: Depth 1…3` and `Graph: Recenter` as before). FR-UX-05 AC-33's token check (each dot's
// fill against `--canvas` ≥ 3:1) already holds before the build, so it runs inside the L5 test
// (app/webkit/graph_gr.ac.test.ts) instead of here (red-test point RT-2). Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function mods() {
  const reg = await load('../ui/src/shell/registry.ts');
  const cat = await load('../ui/src/i18n/catalog.ts');
  const cmd = await load('../ui/src/shell/commands.ts');
  assert.ok(reg && cat && cmd, 'registry, catalog and commands modules load');
  return { reg: reg!, cat: cat!, cmd: cmd! };
}
afterEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
});

const REMOVED = [
  'graph.connections', 'graph.kind.links', 'graph.kind.relations', 'graph.kind.embeds', 'graph.kind.tags', 'graph.allHidden.filters', 'graph.showEverything',
  'graph.view', 'graph.view.graph', 'graph.view.list', 'graph.list', 'cmd.graph.showList', 'cmd.graph.showGraph',
];
const CHANGED: [string, string][] = [
  ['graph.canvas.help', 'Use the arrow keys to move between nodes.'],
  ['graph.preset.saveNote', 'Saves the hidden types. Depth is not part of a preset.'],
  ['graph.tooMany.showing', 'Showing the {shown} most connected.'],
];

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-31

test('nfr_oth_02_ac31_gr1_strings', async () => {
  const { cat } = await mods();
  const en = cat.en as Record<string, unknown>;
  assert.deepEqual(REMOVED.filter((k) => k in en), [], 'none of R246\'s removed keys is in the catalog');
  const bad: string[] = [];
  for (const [key, text] of CHANGED) {
    if (!(key in en)) { bad.push(`${key}: missing`); continue; }
    const got = cat.t(key, { shown: '«shown»' });
    const want = text.replace('{shown}', '«shown»');
    if (got !== want) bad.push(`${key}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  assert.deepEqual(bad, [], 'R246\'s changed texts (AP-2269)');
  const mentions = Object.entries(en).filter(([k, v]) => k.startsWith('graph.') && JSON.stringify(v).match(/\b(List|labels hidden|connection kinds)\b/)).map(([k]) => k);
  assert.deepEqual(mentions, [], 'no graph text names the List, hidden labels or connection kinds');
  for (const [n, want] of [[1, '1 connection'], [3, '3 connections']] as const) assert.equal(cat.t('graph.connectionsCount', { count: n }), want, `plural forms still through Intl.PluralRules (${n})`);
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-64 (registry)

const VAULT = { name: 'Graf', path: '/tmp/Graf', placeholders: 0 };
const GRAPH = { id: 'graph/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md' };
const NOTE = { id: 'note/<path>', param: 'Pages/Plán čtvrtletí.md', path: 'Pages/Plán čtvrtletí.md', type: 'page' };
const ctx = (route: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ vault: VAULT, types: [], counts: { page: 10 }, route, ...extra });
const KEPT = ['graph.preset.apply', 'graph.preset.save', 'graph.preset.update', 'graph.preset.revert', 'graph.preset.rename', 'graph.preset.delete', 'graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter'];

test('fr_ux_03_ac64_no_list_commands', async () => {
  const { reg, cat, cmd } = await mods();
  const ids = (reg.COMMAND_IDS ?? reg.COMMANDS ?? null) as unknown;
  const all = JSON.stringify(ids ?? '') + JSON.stringify(reg.SHORTCUTS ?? []);
  assert.ok(!/graph\.view\.(list|graph)/.test(all), 'the registry has no graph.view.list or graph.view.graph');
  // The page's status as before GR (a `view` it may still report, AP-2268) and the panel's (`state`, D-1145).
  const actions = (view: 'graph' | 'list', state?: string) => ({ actions: { graphStatus: () => ({ view, stored: false, modified: false, file: 'missing', ...(state ? { state } : {}) }), graphCommand: () => {} } });
  const lists: [string, any[]][] = [
    ['graph/<path>', cmd.commands(ctx(GRAPH, actions('graph'))) as any[]],
    ['graph/<path> with a stored List view', cmd.commands(ctx(GRAPH, actions('list'))) as any[]],
    ['note with the panel on Graph', cmd.commands(ctx(NOTE, actions('graph', 'ready'))) as any[]],
    ['note with the panel on Graph and a stored List view', cmd.commands(ctx(NOTE, actions('list', 'ready'))) as any[]],
  ];
  for (const [where, list] of lists) {
    const showAs = list.filter((c) => /^Show as|Show as (list|graph)/.test(cat.t(c.title, c.vars ?? {})) || /^graph\.view\./.test(c.id));
    assert.deepEqual(showAs.map((c) => c.id), [], `${where}: no Show as list / Show as graph command`);
  }
  const onGraph = lists[0][1];
  assert.deepEqual(KEPT.filter((id) => !onGraph.some((c) => c.id === id)), [], 'R123\'s preset commands, Graph: Depth 1…3 and Graph: Recenter are listed on graph/<path>');
  assert.ok(!('cmd.graph.showList' in (cat.en as object)) && !('cmd.graph.showGraph' in (cat.en as object)), 'their titles are gone from the catalog');
});
