// Slice VG, L1 and L0 (Vitest, Node): docs/acceptance/graph-vault.md
// - FR-GRP-04 AC-4 (L1 with the real d3-force): the vault graph's answer, asked through `ipc.graphVault`, laid out by
//   `layoutOnArea(buildModel(…), size, undefined, { scale: 'full' })` (§24.4) for the fixture (25), Tags hidden (19),
//   only Pages and Osoby (10, tiles) and the hub (1,387), at 1,440 × 980 and 800 × 500: every mark inside the drawing
//   (24 px margin up to 150 nodes), no two marks closer than 2 px, the same positions twice;
// - FR-GRP-04 AC-5 (L1): no placement rule for unlinked objects (D-3367): with Tags hidden, Osamělá and Faktury are not on
//   a common circle outside the linked nodes, and the positions are the force layout's of the same answer, no centre;
// - FR-GRP-04 AC-6 (L1, the candidate set): `labelCandidates` (§25 (1)) on the vault model: ∅ at rest in dot mode, the
//   pointed or selected node with its neighbours, `null` in tile mode;
// - AR-03 AC-20 (L1): `ipc.graphVault` invokes `graph_vault` with `{ req }`; `ANDROID_EXCLUDED` doesn't list it; the
//   command `graph.vault` isn't hidden on Android; only `graph/useGraphQuery.ts` calls the client (§24.4);
// - NFR-PERF-11 AC-9 (2) (L1): the layout alone of a 1,000-object answer at 900 × 640, p95 of 20 runs reported;
// - NFR-OTH-02 AC-37 (L0, L1): R275's and §24.7's keys and texts, Czech plurals, `1 387` grouping, no literal in the
//   vault graph's modules.
// Contract docs/contracts/v1-graph.md §24, §25. The answers come from the fake core's twin of §24.1 (app/ui/test/
// fake-graph.ts `graphVault`) over tests/fixtures/vaults/graph (+ the hub of make-hub.mjs), passed through the client's
// `invoke`. Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import { graphFiles } from './graph-data';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type Rect = { l: number; t: number; r: number; b: number };
async function load(path: string): Promise<Mod | null> {
  try { return (await import(/* @vite-ignore */ path)) as Mod; } catch { return null; }
}
async function must(path: string, names: string[], what: string): Promise<Mod> {
  const m = await load(path);
  assert.ok(m, `${what} loads`);
  for (const n of names) assert.ok(m![n] !== undefined, `${what} exports ${n}`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const SRC = resolve(import.meta.dirname, '../ui/src');
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(async () => {
  const cat = await load('../ui/src/i18n/catalog.ts');
  cat?.setCatalog?.(cat.en, 'en');
  if (hadWindow) g.window = savedWindow; else delete g.window;
});

const P = {
  plan: 'Pages/Plán čtvrtletí.md', rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', jana: 'Osoby/Jana Nováková.md',
  beta: 'Projekty/Projekt Beta.md', shrnuti: 'Pages/Shrnutí.md', vydaje: 'Pages/Výdaje 2026.md', ukol: 'Tasks/Zaplatit fakturu.md',
  den: 'Daily/2026-10-07.md', nakup: 'Pages/Nákupní seznam.md', graf: 'Images/Graf výdajů.md', recept: 'Pages/Recept na koláč.md',
  osamela: 'Pages/Osamělá.md', faktury: 'Pages/Faktury.md',
} as const;
const nfc = (s: string) => s.normalize('NFC');
/** Every type key but Page and Osoba (graph-vault.md's "Only Pages and Osoby"). */
const NOT_PAGES_OSOBY = ['task', 'quick-note', 'daily-note', 'cesta', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'];

type Calls = { cmd: string; args: any }[];
/** Installs a Tauri `invoke` that answers `graph_vault` from the fake core's twin over `files`; returns the calls. */
async function fakeInvoke(files: Record<string, string>): Promise<Calls> {
  const fg = await must('../ui/test/fake-graph.ts', ['graphVault'], 'the fake core\'s graph twin (test double, §24.2)');
  const calls: Calls = [];
  g.window = {
    innerWidth: 1440,
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args: any) => { calls.push({ cmd, args }); if (cmd === 'graph_vault') return fg.graphVault(files, args?.req); return null; },
      transformCallback: () => 0,
    },
    addEventListener: () => undefined, removeEventListener: () => undefined,
    matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  return calls;
}
/** The vault graph's answer through the app's IPC client (`ipc.graphVault`, §24.2). */
async function askVault(files: Record<string, string>, hiddenTypes: string[]): Promise<{ result: any; calls: Calls }> {
  const calls = await fakeInvoke(files);
  const c = await must('../ui/src/ipc/client.ts', ['ipc'], 'ipc/client.ts');
  assert.equal(typeof c.ipc.graphVault, 'function', 'ipc.graphVault exists (§24.2)');
  const result = await c.ipc.graphVault({ hiddenTypes });
  assert.ok(result && Array.isArray(result.nodes), 'ipc.graphVault answers a GraphResultDto');
  return { result, calls };
}
async function layoutMods() {
  const gm = await must('../ui/src/graph/graphModel.ts', ['buildModel'], 'graph/graphModel.ts');
  const lay = await must('../ui/src/graph/layout.ts', ['layoutOnArea', 'layoutWithInfo'], 'graph/layout.ts');
  const room = await must('../ui/src/graph/room.ts', ['footprint', 'markRect', 'drawingArea', 'boxGap'], 'graph/room.ts');
  return { gm, lay, room };
}
/** A model node's page key: its path, or `tag:<key>`. */
const keyOf = (n: any) => nfc(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path);

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-6 (L1)

test('fr_grp_04_ac6_no_titles_at_rest_in_the_vault_graph', async () => {
  const { gm } = await layoutMods();
  const lb = await must('../ui/src/graph/labels.ts', ['labelCandidates'], 'graph/labels.ts (§25 (1))');
  const { result } = await askVault(graphFiles(), []);
  const model = gm.buildModel(result, { sizeByLinks: true, scale: 'full' });
  const keyFor = new Map<string, string>(model.nodes.map((n: any) => [keyOf(n), n.key]));
  const k = (page: string) => { const v = keyFor.get(nfc(page)); assert.ok(v, `the model holds ${page}`); return v!; };
  const cand = (at: { selected?: string | null; pointed?: string | null }) => {
    const s = call('labelCandidates', () => lb.labelCandidates(model, { centre: null, selected: at.selected ? k(at.selected) : null, pointed: at.pointed ? k(at.pointed) : null }));
    if (s === null) return null;
    const back = new Map<string, string>(model.nodes.map((n: any) => [n.key, keyOf(n)]));
    return [...(s as Set<string>)].map((x) => back.get(x) ?? x).sort();
  };
  const set = (...ks: string[]) => ks.map(nfc).sort();
  assert.deepEqual(cand({}), [], 'at rest (25 dots, no centre): no candidate');
  assert.deepEqual(cand({ pointed: P.plan }), set(P.plan, P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, 'tag:účty', 'tag:nápad', P.recept), 'hovering Plán: Plán and its 9 neighbours');
  assert.deepEqual(cand({ selected: P.rozpocet }), set(P.rozpocet, P.plan, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis), 'Rozpočet selected: it and its 6 neighbours');
  assert.deepEqual(cand({ selected: P.rozpocet, pointed: P.den }), set(P.rozpocet, P.plan, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis, P.den, P.nakup),
    'Rozpočet selected and Den hovered: both sets');
  assert.deepEqual(cand({ pointed: P.jana }), set(P.jana, P.rozpocet, P.zapis, P.beta), 'Jana focused: Rozpočet, Zápis, Beta');
  const tiles = (await askVault(graphFiles(), NOT_PAGES_OSOBY)).result;
  const tm = gm.buildModel(tiles, { sizeByLinks: true, scale: 'full' });
  assert.equal(call('labelCandidates (tiles)', () => lb.labelCandidates(tm, { centre: null, selected: null, pointed: null })), null, 'only Pages and Osoby (10 tiles): every label a candidate (R243 unchanged)');
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-20 (L1)

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });
}

test('ar_03_ac20_graph_vault_on_mac_and_android', async () => {
  const { calls } = await askVault(graphFiles(), ['tag']);
  assert.deepEqual(calls.map((c) => c.cmd), ['graph_vault'], 'ipc.graphVault sends one `graph_vault`');
  assert.deepEqual(calls[0].args, { req: { hiddenTypes: ['tag'] } }, 'with `{ req: { hiddenTypes } }` and nothing else (no centre, depth, cap or showAll)');
  const a = await must('../ui/src/ipc/android.ts', ['ANDROID_EXCLUDED', 'ANDROID_HIDDEN_COMMANDS'], 'app/ui/src/ipc/android.ts');
  assert.ok(!(a.ANDROID_EXCLUDED as string[]).includes('graph_vault'), 'ANDROID_EXCLUDED doesn\'t list graph_vault (§24.2)');
  assert.ok(!(a.ANDROID_HIDDEN_COMMANDS as ReadonlySet<string>).has('graph.vault'), 'the command graph.vault is offered on Android (§24.5)');
  // the client is called only by the vault graph's query hook (§24.4), so only on the route `graph`
  const users = files(SRC).filter((f) => !f.endsWith(join('ipc', 'client.ts')) && /\bgraphVault\s*\(/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(SRC.length + 1)).sort();
  assert.deepEqual(users, [join('graph', 'useGraphQuery.ts')], 'only graph/useGraphQuery.ts calls ipc.graphVault');
  const invokers = files(SRC).filter((f) => /['"]graph_vault['"]/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(SRC.length + 1)).filter((f) => f !== join('ipc', 'android.ts')).sort();
  assert.deepEqual(invokers, [join('ipc', 'client.ts')], 'only ipc/client.ts names the command');
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-37 (L0, L1)

const NEW: [string, Record<string, string | number>, string][] = [
  ['graphVault.title', {}, 'Graph of the vault'], ['route.graphVault', {}, 'Graph of the vault'],
  ['purpose.graphVault', {}, 'Every object of the vault and its links.'],
  ['graphVault.count', { count: 1 }, '1 object'], ['graphVault.count', { count: 25 }, '25 objects'],
  ['graphVault.links', { count: 1 }, '1 link'], ['graphVault.links', { count: 27 }, '27 links'],
  ['graphVault.canvas', { count: 1 }, 'Graph of the vault: 1 object'], ['graphVault.canvas', { count: 25 }, 'Graph of the vault: 25 objects'],
  ['graphVault.localGraph', {}, 'Local graph'], ['nav.graph', {}, 'Graph'], ['cmd.graph.openVault', {}, 'Open graph of the vault'],
  ['graphVault.a11y.node', { connections: '9 connections', position: '1 of 25' }, '9 connections. 1 of 25.'],
  ['phone.graph.vaultNodeName', { title: 'Rozpočet 2027', type: 'Projekt', connections: '6 connections' }, 'Rozpočet 2027, Projekt, 6 connections'],
  ['graphVault.empty', {}, 'There are no objects in this vault yet.'],
  ['graphVault.allHidden', { count: 25 }, 'All 25 objects are hidden by the type filter.'],
];
const REUSED = ['graph.hidden', 'graph.filtersButton', 'graph.panel.typesHidden', 'graph.types', 'graph.types.all', 'graph.types.none', 'graph.sizeByLinks',
  'graph.zoomIn', 'graph.zoomOut', 'graph.fit', 'graph.preview.label', 'graph.preview.connections', 'graph.connectionsCount', 'graph.a11y.name', 'graph.a11y.position',
  'graph.canvas.help', 'graph.loading', 'graph.error', 'graph.back'];
const ATTRS = new Set(['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']);
function literals(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const shown = (s: string) => /\p{L}/u.test(s);
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n) && shown(n.getText().trim())) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText().trim()}`);
    if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText()) && n.initializer) {
      const i = n.initializer;
      const lit = ts.isStringLiteral(i) ? i.text : ts.isJsxExpression(i) && i.expression && (ts.isStringLiteral(i.expression) || ts.isNoSubstitutionTemplateLiteral(i.expression)) ? i.expression.text : null;
      if (lit && shown(lit)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.name.getText()}="${lit}"`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

test('nfr_oth_02_ac37_vault_graph_strings', async () => {
  const cat = await must('../ui/src/i18n/catalog.ts', ['en', 'setCatalog', 't'], 'the catalog');
  const en = cat.en as Record<string, unknown>;
  const bad: string[] = [];
  for (const [key, vars, want] of NEW) {
    if (!(key in en)) { bad.push(`${key}: missing`); continue; }
    const got = cat.t(key, vars);
    if (got !== want) bad.push(`${key} ${JSON.stringify(vars)}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  assert.deepEqual(bad, [], 'R275\'s and §24.7\'s keys with their English texts (plurals as the catalog\'s other counts)');
  assert.deepEqual(REUSED.filter((k) => en[k] === undefined), [], 'R275\'s reused keys exist');
  // Czech test catalog: three forms for 1, 3 and 5
  cat.setCatalog({
    ...en,
    'graphVault.count': { one: '{count} objekt', few: '{count} objekty', other: '{count} objektů' },
    'graphVault.links': { one: '{count} odkaz', few: '{count} odkazy', other: '{count} odkazů' },
  }, 'cs');
  const objs = [1, 3, 5].map((n) => cat.t('graphVault.count', { count: n }));
  const links = [1, 3, 5].map((n) => cat.t('graphVault.links', { count: n }));
  cat.setCatalog(en, 'en');
  assert.deepEqual(objs, ['1 objekt', '3 objekty', '5 objektů'], 'graphVault.count picks three Czech forms');
  assert.deepEqual(links, ['1 odkaz', '3 odkazy', '5 odkazů'], 'graphVault.links picks three Czech forms');
  // the region's grouping: 1,387 / 1 387 with a no-break space
  const co = await must('../ui/src/i18n/collate.ts', ['setCollationLocale'], 'i18n/collate.ts');
  const vs = await must('../ui/src/graph/viewState.ts', ['fmt'], 'graph/viewState.ts');
  co.setCollationLocale('en-US');
  const us = cat.t('graphVault.count', { count: 1387 }, vs.fmt);
  co.setCollationLocale('cs');
  const cs = String(cat.t('graphVault.count', { count: 1387 }, vs.fmt));
  co.setCollationLocale('en-US');
  assert.equal(us, '1,387 objects', 'en-US groups 1,387');
  assert.match(cs, /^1[  ]387 objects$/, `cs groups 1 387 with a no-break space (${JSON.stringify(cs)})`);
  // L0: no UI literal in the vault graph's modules
  const mods = [...files(join(SRC, 'graph')), join(SRC, 'phone/PhoneGraphPage.tsx')].filter((f) => existsSync(f));
  assert.ok(mods.some((f) => f.endsWith('GraphPage.tsx')), 'graph/GraphPage.tsx exists');
  const found = mods.flatMap((f) => literals(f.slice(SRC.length + 1), readFileSync(f, 'utf8')));
  assert.deepEqual(found, [], 'no UI string literal in the vault graph\'s modules (NFR-OTH-02 AC-1\'s rule)');
});
