// Slice GR-2 real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/views.md part seven "Real-app
// tests": FR-QRY-07 AC-38 (1) (a real `Graph` click: book.yml bytes, mtime, inode), FR-QRY-09 AC-11 once (a helper's
// external edit redraws within 2 s), FR-TYP-09 AC-40 (`All Books` as Graph after a relaunch), FR-FMT-06 AC-9 (2) (`Table`
// in a block writes nothing), FR-SYN-06 AC-63 (the tour with the 160 Svazky) and FR-STO-07 AC-19 (ui-state.json after
// it). Always TEGG_TEST=1 with the test clock (TEGG_NOW), a temporary Application Support and a temporary copy of the base
// or the overlay views-graph/ (README and generator excluded; the Svazky generator writes its books into the copy; D-62).
// Keys go only to Tegg (D-799). Interface docs/contracts/v1-views.md §58, §59.1. Expected bytes
// tests/fixtures/queries-files/expected/views-graph/. Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
  FX, REPO, appiumDown, changedPaths, end, marks, need, needInGroup, press, ready, session, shown, sleep, support, testEnv, tmp, tree, waitFor, type Driver, type Env,
} from './helpers/capture.ts';
import { makeSvazky } from '../../tests/fixtures/vaults/views-graph/make-svazky.mjs';

after(appiumDown);
process.on('exit', appiumDown);

const NOW_V = '2026-11-19T10:00:00+01:00';
const EXPECTED = join(REPO, 'tests/fixtures/queries-files/expected/views-graph');
const EXTERNAL = resolve(import.meta.dirname, 'helpers/external.ts');
const expected = (name: string) => readFileSync(join(EXPECTED, name), 'utf8');
const BOOK = '.tegg/types/book.yml';
const GRAF = 'Pages/Graf v poznámce.md';
const SKIP = new Set(['README.md', 'make-svazky.mjs', 'make-svazky.d.mts']);
const CLICK_HINT = 'click to preview, double-click to open';

function vaultCopy(base: string, overlay: boolean, svazky = 0): string {
  const v = join(base, 'Knihovna');
  const src = join(FX, 'views');
  cpSync(src, v, { recursive: true, filter: (s) => relative(src, s) !== 'README.md' });
  cpSync(join(FX, 'new-empty/.tegg'), join(v, '.tegg'), { recursive: true });
  if (overlay) {
    const o = join(FX, 'views-graph');
    cpSync(o, v, { recursive: true, filter: (s) => !SKIP.has(relative(o, s)) });
  }
  if (svazky) makeSvazky(v, svazky);
  return v;
}
type Ctx = { base: string; vault: string; sup: string; log: string; d?: Driver; n: number };
function fresh(name: string, o: { overlay?: boolean; svazky?: number; ui?: Record<string, unknown> } = {}): Ctx {
  const base = tmp(`vg-${name}`);
  return { base, vault: vaultCopy(base, o.overlay ?? true, o.svazky), sup: support(base, { ui: { preview: { mode: 'click', hoverDelay: 1000 }, ...(o.ui ?? {}) } }), log: join(base, 'perf.jsonl'), n: 0 };
}
async function launch(c: Ctx, route: string, extra: Env = {}): Promise<Driver> {
  c.n += 1;
  c.log = join(c.base, `perf-${c.n}.jsonl`);
  c.d = await session(testEnv(c.sup, c.log, { TEGG_VAULT: c.vault, TEGG_ROUTE: route, TEGG_NOW: NOW_V, ...extra }));
  const want = `route-ready:${route.normalize('NFC')}`;
  assert.ok(await waitFor(() => marks(c.log).map((m) => m.normalize('NFC')).includes(want), 20_000), `${route} shown (route-ready)`);
  return c.d;
}
async function relaunch(c: Ctx, route: string): Promise<Driver> {
  await end(c.d);
  c.d = undefined;
  return launch(c, route);
}
async function cleanup(c: Ctx) {
  await end(c.d);
  rmSync(c.base, { recursive: true, force: true });
}
function externalWrite(c: Ctx, rel: string, text: string) {
  const f = join(c.base, `ext-${Date.now()}.txt`);
  writeFileSync(f, text);
  execFileSync(process.execPath, [EXTERNAL, 'write', join(c.vault, rel), f], { encoding: 'utf8' });
  rmSync(f, { force: true });
}
const read = (c: Ctx, rel: string) => (existsSync(join(c.vault, rel)) ? readFileSync(join(c.vault, rel), 'utf8') : null);
const uiState = (c: Ctx) => (existsSync(join(c.sup, 'ui-state.json')) ? JSON.parse(readFileSync(join(c.sup, 'ui-state.json'), 'utf8')) : null);
async function waitText(c: Ctx, rel: string, ok: (t: string | null) => boolean, ms: number): Promise<string | null> {
  await waitFor(() => ok(read(c, rel)), ms);
  return read(c, rel);
}
async function selectTab(d: Driver, name: string) {
  await (await need(d, name, 5000)).click();
  await sleep(500);
}
const graphReady = (c: Ctx, ms = 5000) => waitFor(() => marks(c.log).includes('graph-ready'), ms);
const ALL_GRAPH = { allView: { book: { view: 'graph', groupBy: null, groupPeriod: false, lanes: 'columns' } } };

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-38 (1)

test('fr_qry_07_ac38_graph_on_a_tab_writes_its_item', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('ac38', { overlay: false });
  try {
    const before = tree(c.vault);
    const d = await launch(c, 'type/book');
    await selectTab(d, 'Přečtené 2026');
    await (await needInGroup(d, 'Display', 'Graph', 5000)).click(); // D-3446: the page's button, not the sidebar's Graph
    const want = expected('types/book-prectene-view-graph.yml');
    assert.equal(await waitText(c, BOOK, (t) => t === want, 5000), want, 'book.yml: the item with `    view: graph`');
    const after = tree(c.vault);
    assert.deepEqual(changedPaths(before, after), [BOOK], 'only book.yml; Přečtené 2026.yml and Čtení byte-, mtime- and inode-identical');
    const b0 = before[BOOK], b1 = after[BOOK];
    assert.ok(b0 !== 'dir' && b1 !== 'dir' && b0.ino !== b1.ino, 'book.yml written atomically (a new inode)');
    assert.ok(await shown(d, `8 Books · 8 not linked to another · ${CLICK_HINT}`, 3000), 'the tab draws 8 tiles (footer)');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-09 AC-11 (once)

test('fr_qry_09_ac11_graph_display_is_live', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('q09ac11', { ui: ALL_GRAPH });
  try {
    const d = await launch(c, 'type/book');
    await selectTab(d, 'All Books');
    assert.ok(await shown(d, 'Graph of All Books: 19 Books', 5000), 'All Books as Graph');
    assert.ok(await shown(d, `19 Books · 12 not linked to another · ${CLICK_HINT}`, 3000), 'the footer');
    const rel = 'Books/Kniha o horách.md';
    externalWrite(c, rel, `${read(c, rel)}\nViz [[Mapa bez severu]].\n`);
    assert.ok(await shown(d, `19 Books · 11 not linked to another · ${CLICK_HINT}`, 2000), 'the new edge within 2 s: 11 not linked');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-40 (relaunch)

test('fr_typ_09_ac40_all_plural_graph_on_this_mac', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('t09ac40');
  try {
    const before = tree(c.vault);
    const d = await launch(c, 'type/book');
    await selectTab(d, 'All Books');
    await (await needInGroup(d, 'Display', 'Graph', 5000)).click(); // D-3446: the page's button, not the sidebar's Graph
    assert.ok(await graphReady(c), 'All Books draws a graph');
    assert.ok(await waitFor(() => uiState(c)?.allView?.book?.view === 'graph', 3000), 'ui-state.json allView.book.view: graph');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'no vault file written');
    const d2 = await relaunch(c, 'type/book');
    await selectTab(d2, 'All Books');
    assert.ok(await shown(d2, 'Graph of All Books: 19 Books', 5000), 'after a relaunch All Books draws R250\'s graph');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-FMT-06 AC-9 (2)

test('fr_fmt_06_ac9_blocks_draw_graph_as_a_table', { timeout: 300_000 }, async () => {
  await ready();
  const c = fresh('f06ac9');
  try {
    const before = tree(c.vault);
    const d = await launch(c, `note/${GRAF}`);
    assert.ok(await shown(d, 'Atlas mlhy', 5000), 'block 1 draws its Table');
    const tables = await d.$$(`//*[@label="Table" or @title="Table"]`);
    assert.ok(tables.length >= 2, `two Table buttons (got ${tables.length})`);
    for (const t of tables.slice(0, 2)) { await t.click(); await sleep(400); }
    await sleep(1500);
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'Table in either block writes nothing');
    assert.equal(read(c, GRAF), readFileSync(join(FX, 'views-graph', GRAF), 'utf8'), 'the note byte-identical');
  } finally { await cleanup(c); }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-63, FR-STO-07 AC-19

async function tour(c: Ctx, d: Driver) {
  await selectTab(d, 'All Books');
  await (await needInGroup(d, 'Display', 'Graph', 5000)).click(); // D-3446: the page's button, not the sidebar's Graph
  assert.ok(await graphReady(c), 'All Books as Graph');
  await (await need(d, 'Atlas mlhy, Book', 5000)).click();
  await sleep(400);
  press('escape');
  await (await need(d, 'Zoom in', 3000)).click();
  await (await need(d, 'Zoom out', 3000)).click();
  await (await need(d, 'Fit to screen', 3000)).click();
  for (const name of ['Rozečtené', 'Výborné knihy', 'Propojené knihy', 'Svazky']) await selectTab(d, name);
  await (await need(d, 'Show all', 5000)).click();
  await sleep(600);
}

test('fr_syn_06_ac63_graph_display_writes_only_display_choices', { timeout: 400_000 }, async () => {
  await ready();
  const c = fresh('s06ac63', { svazky: 160 });
  try {
    const before = tree(c.vault);
    const d = await launch(c, 'type/book');
    await tour(c, d);
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'the tour writes no vault file (All Books goes to ui-state.json)');
    await selectTab(d, 'Přečtené 2026');
    await (await needInGroup(d, 'Display', 'Graph', 5000)).click(); // D-3446: the page's button, not the sidebar's Graph
    assert.ok(await waitFor(() => read(c, BOOK) !== readFileSync(join(FX, 'views-graph', BOOK), 'utf8'), 3000), 'a tab display change writes book.yml');
    assert.deepEqual(changedPaths(before, tree(c.vault)), [BOOK], 'only book.yml');
    const d2 = await relaunch(c, 'type/book');
    void d2;
    await sleep(1500);
    assert.deepEqual(changedPaths(before, tree(c.vault)), [BOOK], 'a relaunch writes nothing');
  } finally { await cleanup(c); }
});

test('fr_sto_07_ac19_graph_display_stores_only_the_display', { timeout: 400_000 }, async () => {
  await ready();
  const c = fresh('s07ac19', { svazky: 160 });
  try {
    const before = tree(c.vault);
    const u0 = uiState(c);
    const d = await launch(c, 'type/book');
    await tour(c, d);
    await end(c.d);
    c.d = undefined;
    const u1 = uiState(c);
    assert.equal(u1?.allView?.book?.view, 'graph', 'allView.book.view: graph');
    const strip = (u: any) => { const x = structuredClone(u ?? {}); if (x.allView?.book) delete x.allView.book.view; return x; };
    const keys = (u: any) => Object.keys(u ?? {}).sort();
    // D-2904 (BP-26), as D-2898 BP-16 for L5: the App's default keys written when a type page first opens are allowed;
    // nothing graph-specific is (the next assertion).
    const DEFAULTS = ['otherPropertiesOpen', 'propertiesOpen', 'typeSort', 'typeViews'];
    assert.deepEqual(keys(u1).filter((k) => !keys(u0).includes(k)).filter((k) => !['allView', 'window', 'windows', 'version', 'lastVault', 'recentVaults', 'vaults', ...DEFAULTS].includes(k)), [], 'no new top-level key');
    assert.ok(!/zoom|showAll|selected|position|pan\b/i.test(JSON.stringify(strip(u1))), `no zoom, pan, selection, show-all or position key: ${JSON.stringify(strip(u1)).slice(0, 400)}`);
    assert.deepEqual(changedPaths(before, tree(c.vault)), [], 'the vault holds no new file');
  } finally { await cleanup(c); }
});
