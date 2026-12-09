// Slice GR-2, L1: docs/acceptance/views.md part seven, FR-UX-03 AC-66 (R251's `display.graph` `Display as graph`: title,
// no shortcut, `needsVault: true`, section `view`, listed on a view tab and `All <plural>` of a type page on the desktop
// when the shown display isn't Graph, never on a block or `query/<name>`; while Graph shows, the grouping, lane, sort and
// column commands aren't listed) and NFR-OTH-02 AC-32 (R251's new catalog keys and texts). Interface
// docs/contracts/v1-views.md §58.2, §58.4 (`ViewsStatus.display` gains `offered`; `value` is the shown display). Written
// from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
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

const VAULT = { name: 'Knihovna', path: '/tmp/Knihovna', placeholders: 0 };
type D = 'list' | 'table' | 'wall' | 'graph';
type Display = { value: D; offered: D[]; grouped: boolean; wall: boolean; writable: boolean; ownView: boolean; ownGroup: boolean; laneOrder: boolean; groupFocused: boolean; all: boolean };
type Status = { typeKey: string | null; tab: string | null; writable: boolean; board: unknown; sortable: boolean; usage: unknown; display: Display | null } | null;
function ctxOf(route: Record<string, unknown> | null, status: Status, calls: string[] = []) {
  return {
    vault: VAULT, types: [], counts: {}, route,
    actions: { go: (r: any) => calls.push(`go ${r.id}`), views: { status: () => status, run: (id: string) => calls.push(id) }, queryStatus: () => null, pinStatus: () => null },
  };
}
const BOOK = { id: 'type/<type>', param: 'book' };
const QUERY = { id: 'query/<name>', param: 'Propojené knihy' };
const NOTE = { id: 'note/<path>', param: 'Pages/Graf v poznámce.md', path: 'Pages/Graf v poznámce.md', type: 'page' };
const FOUR: D[] = ['list', 'table', 'wall', 'graph'];
const THREE: D[] = ['list', 'table', 'wall'];
const disp = (o: Partial<Display> = {}): Display => ({ value: 'table', offered: FOUR, grouped: false, wall: false, writable: true, ownView: false, ownGroup: false, laneOrder: false, groupFocused: false, all: false, ...o });
const st = (o: Partial<NonNullable<Status>> = {}): Status => ({ typeKey: 'book', tab: 'Přečtené 2026', writable: true, board: null, sortable: true, usage: { kind: 'tab', ownSort: false, ownColumns: false }, display: disp(), ...o });
const HIDDEN = ['group.open', 'group.remove', 'board.switchLanes', 'board.resetLaneOrder', 'board.laneUp', 'board.laneDown', 'sort.addLevel', 'sort.open', 'view.columns'];
const WATCH = ['display.list', 'display.table', 'display.wall', 'display.graph', 'display.useQuery', ...HIDDEN];
const sorted = (xs: string[]) => [...xs].sort();

test('fr_ux_03_ac66_display_as_graph_command', async () => {
  const { reg, cat, cmd } = await mods();
  const list = (route: Record<string, unknown> | null, s: Status) => (cmd.commands(ctxOf(route, s)) as any[]);
  const ids = (route: Record<string, unknown> | null, s: Status) => sorted(list(route, s).map((c) => c.id).filter((id: string) => WATCH.includes(id)));
  const c = list(BOOK, st()).find((x) => x.id === 'display.graph');
  assert.ok(c, 'display.graph listed on a Table tab of a type page');
  assert.deepEqual([c.title, cat.t(c.title), c.section, c.needsVault, c.shortcut ?? null], ['cmd.displayGraph', 'Display as graph', 'view', true, null], 'Display as graph');
  // D-2898 (BP-14): `sort.addLevel` is listed on an ungrouped sortable Table tab; it is hidden only while Graph shows.
  assert.deepEqual(ids(BOOK, st()), sorted(['display.list', 'display.wall', 'display.graph', 'group.open', 'sort.addLevel']), 'an ungrouped Table tab: the three other displays, Group by… and Add sort level');
  assert.ok(ids(BOOK, st({ tab: null, usage: null, display: disp({ all: true }) })).includes('display.graph'), 'All Books lists it');
  // While Graph shows: no display.graph, none of the hidden commands.
  const g = ids(BOOK, st({ display: disp({ value: 'graph', ownView: true, grouped: true, ownGroup: true, laneOrder: true }) }));
  assert.deepEqual(g, sorted(['display.list', 'display.table', 'display.wall', 'display.useQuery']), 'a tab shown as Graph: the other displays and Use the query\'s display only');
  assert.deepEqual(ids(BOOK, st({ tab: null, usage: null, display: disp({ value: 'graph', all: true }) })), sorted(['display.list', 'display.table', 'display.wall']), 'All Books as Graph');
  // Never on a block or the query page; a block showing view: graph as a Table doesn't list display.table.
  const block = st({ typeKey: null, tab: null, usage: { kind: 'block', ownSort: false, ownColumns: false }, display: disp({ value: 'table', offered: THREE }) });
  assert.deepEqual(ids(NOTE, block).filter((x) => x.startsWith('display.')), sorted(['display.list', 'display.wall']), 'a block: no display.graph, no display.table');
  const page = st({ typeKey: null, tab: null, usage: null, display: disp({ value: 'table', offered: THREE }) });
  assert.deepEqual(ids(QUERY, page).filter((x) => x.startsWith('display.')), sorted(['display.list', 'display.wall']), 'query/<name>: no display.graph');
  assert.deepEqual(ids(BOOK, st({ display: disp({ offered: THREE }) })).includes('display.graph'), false, 'the phone (Graph not offered): not listed');
  assert.deepEqual(ids(BOOK, st({ writable: false, display: disp({ writable: false }) })).includes('display.graph'), false, 'a tab that can\'t be written: not listed');
  // It runs as the button.
  const calls: string[] = [];
  const ctx = ctxOf(BOOK, st(), calls);
  await (cmd.commands(ctx) as any[]).find((x) => x.id === 'display.graph').run(ctx);
  assert.deepEqual(calls, ['display.graph'], 'runs views.run(display.graph)');
  assert.deepEqual((reg.SHORTCUTS as { command: string }[]).filter((x) => x.command === 'display.graph'), [], 'no shortcut');
});

const NEW: [string, Record<string, string | number>, string][] = [
  ['views.kind.graph', {}, 'Graph'], ['cmd.displayGraph', {}, 'Display as graph'],
  ['viewGraph.footer', { count: 19, noun: 'Books' }, '19 Books'], ['viewGraph.unlinked', { count: 12 }, '12 not linked to another'],
  ['viewGraph.hint.click', {}, 'click to preview, double-click to open'], ['viewGraph.hint.hover', {}, 'hover to preview, click to open'], ['viewGraph.hint.off', {}, 'click to open'],
  ['viewGraph.tooMany', { count: 160, noun: 'Books' }, '160 Books in this view.'], ['viewGraph.showing', { shown: 150 }, 'Showing the 150 most connected.'],
  ['viewGraph.tooManyOver', {}, 'Too many to show at once: filter the view.'], ['viewGraph.shownAll', { count: 160, noun: 'Books' }, 'Showing all 160 Books.'],
  ['viewGraph.canvas', { view: 'All Books', count: 19, noun: 'Books' }, 'Graph of All Books: 19 Books'], ['viewGraph.canvas.help', {}, 'Use the arrow keys to move between results.'],
  ['viewGraph.a11y.node', { connections: '6 connections', position: '1 of 19' }, '6 connections. 1 of 19.'], ['typeSettings.viewKindGraph', {}, 'Graph'],
];
const REUSED = ['graph.showAll', 'graph.a11y.name', 'graph.a11y.position', 'graph.connectionsCount', 'graph.zoomIn', 'graph.zoomOut', 'graph.fit', 'graph.preview.connections'];

test('nfr_oth_02_ac32_graph_display_strings', async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  assert.ok(cat, 'ui/src/i18n/catalog.ts loads');
  const en = cat!.en as Record<string, string>;
  const bad: string[] = [];
  for (const [key, vars, want] of NEW) {
    const got = key in en ? cat!.t(key, vars) : 'missing';
    if (got !== want) bad.push(`${key} ${JSON.stringify(vars)}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  for (const key of REUSED) if (!(key in en)) bad.push(`${key}: reused by R251, missing`);
  assert.deepEqual(bad, [], 'R251\'s new keys with their texts, the reused keys there');
  const vg = Object.keys(en).filter((k) => k.startsWith('viewGraph.')).sort();
  assert.deepEqual(vg, NEW.map(([k]) => k).filter((k) => k.startsWith('viewGraph.')).sort(), 'exactly R251\'s viewGraph.* keys');
  assert.equal(cat!.t('graph.connectionsCount', { count: 1 }), '1 connection', 'plural one (Intl.PluralRules)');
  assert.equal(cat!.t('graph.connectionsCount', { count: 6 }), '6 connections', 'plural other');
});
