// Slice AND-7, L1 and L0 (Vitest, Node): docs/acceptance/android-views.md RA39, RA40, through
// docs/contracts/android-views.md:
// - FR-TYP-09 AC-43 (L1): `phoneTypeSortLine` (§3) for the base's four tabs, a phone sort and the default; the query
//   pages' `phoneSortLine` keeps ` · View only on the phone` (D-3389);
// - FR-UX-03 AC-74 (L1): the phone's command list (`commands(ctx)`, android-phone §10): `phone.sortView`, titled
//   `Sort this view…`, no shortcut, on `type/<key>` on Android only;
// - NFR-OTH-02 AC-40 (L0, L1): RA40's new and changed catalog keys with their English texts, no string literal in the
//   phone's view and sort components (§4: PhoneSortSheet.tsx, phoneSort.ts, sortLine.ts, queries/SortLevels.tsx), and
//   `+1` / `+3` in English;
// - FR-UX-05 AC-43 (L0): the phone's List rules in `phone/phone.css` (§6) draw colours from tokens only and make List rows
//   at least 48 px high;
// - supporting L1 cases of the contract's accessors under the criteria they serve: FR-QRY-07 AC-56 (`phoneSortKey`,
//   `phoneSortOf`, `setPhoneSort`, §1.2: NFC keys, one write per change, null removes), FR-QRY-07 AC-55
//   (`samePhoneSort`, §2), FR-QRY-09 AC-12 (`effectiveSort` drops levels whose property is gone, AP-2728, §2).
// Red-test readings (reported): `setPhoneSort` writes through `registerViewsUiState`'s `update` (one call per write, as
// the existing accessors); `commands(ctx)` decides `phone.sortView` from the route (the tab's state is the UI's, checked
// at L5p).
// Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1); a stub that throws is an
// assertion failure here.
import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { AUTOR, BOOK, TYPES } from './views-data';

type Mod = Record<string, any>;
async function must(path: string, names: string[], what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch (e) { assert.fail(`${what} loads: ${String((e as Error)?.message ?? e)}`); }
  for (const n of names) assert.equal(typeof m![n], 'function', `${what} exports ${n} (android-views contract)`);
  return m!;
}
/** Calls a function under test; a throw (a stub's "not implemented") is an assertion failure. */
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { return assert.fail(`${what} throws: ${String((e as Error)?.message ?? e)}`); }
}
const SRC = resolve(import.meta.dirname, '../ui/src');
const g = globalThis as any;
const hadWindow = 'window' in g;
const savedWindow = g.window;
afterEach(() => { if (hadWindow) g.window = savedWindow; else delete g.window; });
const L = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [by, order] = x.split(/\s+/); return { by, order: order === 'desc' ? 'desc' : 'asc' }; });
const nfd = (s: string) => s.normalize('NFD');

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-43 (L1)

test('fr_typ_09_ac43_sort_line_shows_the_sort_and_opens_the_sheet', async () => {
  const m = await must('../ui/src/phone/sortLine.ts', ['phoneTypeSortLine', 'phoneSortLine'], 'phone/sortLine.ts');
  const cases: [string, string][] = [
    ['modified desc', 'Modified: Newest first'],
    ['status asc, modified desc', 'Status: To read first +1'],
    ['finished desc, rating asc, title asc', 'Finished: Newest first +2'],
    ['title asc', 'Title: A → Z'],
    ['title desc', 'Title: Z → A'],
    ['author asc, title desc', 'Author: A → Z +1'],
    ['title asc, finished desc, rating asc, created asc', 'Title: A → Z +3'],
    ['created asc', 'Created: Oldest first'],
    ['rating desc', 'Rating: Bad first'],
  ];
  for (const [sort, want] of cases) {
    const got = call(`phoneTypeSortLine(${sort})`, () => m.phoneTypeSortLine(L(sort), BOOK));
    assert.equal(got, want, `${sort} → ${want}`);
    assert.doesNotMatch(got, /View only on the phone/, `${sort}: no "View only on the phone" on a type page (D-3384)`);
  }
  assert.equal(call('phoneTypeSortLine([])', () => m.phoneTypeSortLine([], BOOK)), 'Modified: Newest first', 'no levels: the default Modified: Newest first');
  // the query page's line is unchanged (D-3389)
  assert.equal(m.phoneSortLine(L('finished desc, rating asc, title asc'), BOOK), 'Finished: Newest first +2 · View only on the phone', 'phoneSortLine keeps the view-only suffix on query pages');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-74 (L1)

const VAULT = { name: 'Knihovna', path: '/storage/emulated/0/Documents/Knihovna', placeholders: 0 };
function win(platform: 'android' | 'macos') {
  g.window = {
    __TEGG_PLATFORM__: platform, innerWidth: platform === 'android' ? 412 : 1440,
    __TAURI_INTERNALS__: { invoke: async () => null, transformCallback: () => 0 },
    addEventListener: () => undefined, removeEventListener: () => undefined, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
}
async function listOn(platform: 'android' | 'macos', route: Record<string, unknown>) {
  win(platform);
  vi.resetModules();
  const cmd = await must('../ui/src/shell/commands.ts', ['commands'], 'shell/commands.ts');
  const actions = new Proxy({}, { get: () => () => undefined });
  return cmd.commands({ vault: VAULT, types: TYPES, counts: { book: 17, autor: 5 }, actions, route }) as { id: string; title: string; shortcut?: string }[];
}

test('fr_ux_03_ac74_sort_sheet_commands', async () => {
  const onBook = await listOn('android', { id: 'type/<type>', param: 'book' });
  const sv = onBook.find((c) => c.id === 'phone.sortView');
  assert.ok(sv, 'phone.sortView is listed on type/book on Android (RA40)');
  // Command titles are catalog keys (the registry's convention); the key's English text is checked below.
  assert.equal(sv!.title, 'cmd.phoneSortView', 'titled cmd.phoneSortView ("Sort this view…")');
  assert.ok(!sv!.shortcut, 'no shortcut');
  const onTask = await listOn('android', { id: 'type/<type>', param: 'task' });
  assert.ok(onTask.some((c) => c.id === 'phone.sortView'), 'phone.sortView is listed on type/task');
  for (const route of [{ id: 'query/<name>', param: 'Přečtené 2026' }, { id: 'note/<path>', param: 'Pages/Čtení 2026.md', path: 'Pages/Čtení 2026.md', type: 'page' }, { id: 'queries' }, { id: 'tag/<key>', param: 'čtení', key: 'čtení' }]) {
    const l = await listOn('android', route);
    assert.equal(l.some((c) => c.id === 'phone.sortView'), false, `${route.id}: phone.sortView isn't listed`);
  }
  const desk = await listOn('macos', { id: 'type/<type>', param: 'book' });
  assert.equal(desk.some((c) => c.id === 'phone.sortView' || c.id.startsWith('phone.sort.')), false, 'the desktop lists none of the phone\'s sort commands');
  // the sheet's commands are not listed without the sheet, and no desktop sort write command is listed on the phone
  assert.equal(onBook.some((c) => c.id.startsWith('phone.sort.')), false, 'the sheet\'s commands only while the sheet is open');
  assert.equal(onBook.some((c) => c.id === 'sort.addLevel'), false, 'sort.addLevel stays unlisted on the phone');
  const cat = await must('../ui/src/i18n/catalog.ts', [], 'i18n/catalog.ts');
  assert.equal((cat.en as Record<string, string>)['cmd.phoneSortView'], 'Sort this view…', 'cmd.phoneSortView');
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-40 (L0, L1)

const RA40: Record<string, string> = {
  'phone.sortScope': 'Sort of this page on this phone', 'phone.sortRemove': 'Remove sort level {n}', 'phone.sortMoveUp': 'Move sort level up',
  'phone.sortMoveDown': 'Move sort level down', 'phone.sortProperty': '{level}: {property}', 'phone.sortOrder': 'Order: {order}', 'cmd.phoneSortView': 'Sort this view…',
  'phone.sortLine': '{column}: {order}', 'phone.sortLineJoin': '{sort} · {viewOnly}', 'sort.dialog': 'Sort', 'sort.by': 'Sort by', 'sort.then': 'then by', 'sort.add': '+ Add sort',
  'sort.clear': 'Clear', 'sort.drag': 'Drag to change the order', 'sort.more': '+{count}', 'phone.close': 'Close', 'phone.viewOnly': 'View only on the phone',
};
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

test('nfr_oth_02_ac40_phone_views_strings', async () => {
  const cat = await must('../ui/src/i18n/catalog.ts', [], 'i18n/catalog.ts');
  const en = cat.en as Record<string, unknown>;
  const wrong = Object.entries(RA40).filter(([k, v]) => en[k] !== v).map(([k, v]) => `${k}: ${JSON.stringify(en[k])} ≠ ${JSON.stringify(v)}`);
  assert.deepEqual(wrong, [], 'every new, changed and reused key of RA40 is in the catalog with its English text');
  // L0: the phone's view and sort components hold no string literal
  const files = ['phone/PhoneSortSheet.tsx', 'phone/phoneSort.ts', 'phone/sortLine.ts', 'queries/SortLevels.tsx'];
  assert.deepEqual(files.filter((f) => !existsSync(join(SRC, f))), [], 'the components of contract §2…§4 exist');
  const found = files.flatMap((f) => literals(f, readFileSync(join(SRC, f), 'utf8')));
  assert.deepEqual(found, [], 'no UI string literal in the phone\'s view and sort components');
  // L1: +1 and +3 in English
  const m = await must('../ui/src/phone/sortLine.ts', ['phoneTypeSortLine'], 'phone/sortLine.ts');
  assert.match(call('two levels', () => m.phoneTypeSortLine(L('title asc, finished desc'), BOOK)), / \+1$/, 'two levels end in " +1"');
  assert.match(call('four levels', () => m.phoneTypeSortLine(L('title asc, finished desc, rating asc, created asc'), BOOK)), / \+3$/, 'four levels end in " +3"');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-43 (L0)

const COLOUR_PROPS = /^(color|background|background-color|border|border-(top|right|bottom|left)(-color)?|border-color|outline|outline-color|fill|stroke|box-shadow|caret-color|text-decoration-color)$/;

test('fr_ux_05_ac43_sort_sheet_and_chips_in_both_themes', () => {
  const css = existsSync(join(SRC, 'phone/phone.css')) ? readFileSync(join(SRC, 'phone/phone.css'), 'utf8') : '';
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const lists = rules.filter((r) => /\.query-list/.test(r.sel));
  assert.ok(lists.some((r) => /\.query-list\s+li\b/.test(r.sel) && /min-height\s*:\s*48px/.test(r.body)), 'phone.css: `.query-list li` rows are at least 48 px high (contract §6)');
  assert.ok(!lists.some((r) => /\.query-list\s+li\b/.test(r.sel) && /min-height\s*:\s*56px/.test(r.body)), 'phone.css: no 56 px rule for List rows drawn as chips (AP-2720)');
  const mine = rules.filter((r) => /\.query-list|phone-sort|sort-sheet|data-sort-level|sort-level/.test(r.sel));
  const raw: string[] = [];
  for (const r of mine) for (const d of r.body.split(';')) {
    const [p, ...vs] = d.split(':');
    const prop = (p ?? '').trim(), val = vs.join(':').trim();
    if (!COLOUR_PROPS.test(prop) || !val) continue;
    if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(white|black|red|green|blue|gray|grey)\b/i.test(val.replace(/var\([^)]*\)/g, ''))) raw.push(`${r.sel} { ${prop}: ${val} }`);
  }
  assert.deepEqual(raw, [], 'the List and sort rules draw colours from tokens only (FR-UX-05 AC-5)');
});

// ------------------------------------------------------------------------------------------------ supporting L1: §1.2, §2

test('fr_qry_07_ac56_sort_kept_per_view_tab', async () => {
  const u = await must('../ui/src/views/uiState.ts', ['phoneSortKey', 'phoneSortOf', 'setPhoneSort', 'registerViewsUiState'], 'views/uiState.ts');
  assert.equal(call('phoneSortKey', () => u.phoneSortKey('book', 'Přečtené 2026')), 'tab:book/přečtené 2026', 'tab:<type key>/<name key>, lower case');
  assert.equal(call('phoneSortKey NFD', () => u.phoneSortKey('book', nfd('Přečtené 2026'))), 'tab:book/přečtené 2026'.normalize('NFC'), 'an NFD name gives the NFC key');
  let state: Record<string, any> = { typeViews: { lastTab: { book: 'Přečtené 2026' } } };
  let updates = 0;
  u.registerViewsUiState({ get: () => state, update: (f: (x: any) => any) => { updates++; state = f(state); } });
  const k = 'tab:book/přečtené 2026';
  assert.equal(call('phoneSortOf (none)', () => u.phoneSortOf(k)), null, 'no phone sort: null');
  call('setPhoneSort', () => u.setPhoneSort(k, L('title desc')));
  assert.equal(updates, 1, 'one write');
  assert.deepEqual(state.phoneViewSort?.[k], L('title desc'), 'stored under phoneViewSort[key]');
  assert.deepEqual(state.typeViews, { lastTab: { book: 'Přečtené 2026' } }, 'nothing else changes');
  assert.deepEqual(call('phoneSortOf', () => u.phoneSortOf(k)), L('title desc'), 'read back');
  call('setPhoneSort same', () => u.setPhoneSort(k, L('title desc')));
  assert.equal(updates, 1, 'the same value writes nothing');
  call('setPhoneSort other', () => u.setPhoneSort('tab:book/rozečtené', L('title asc')));
  assert.deepEqual(Object.keys(state.phoneViewSort ?? {}).sort(), ['tab:book/rozečtené', k].sort(), 'one key per tab');
  call('setPhoneSort null', () => u.setPhoneSort(k, null));
  assert.equal(state.phoneViewSort?.[k], undefined, 'null removes the entry');
  call('setPhoneSort []', () => u.setPhoneSort('tab:book/rozečtené', []));
  assert.equal(state.phoneViewSort?.['tab:book/rozečtené'], undefined, '[] removes the entry');
  const n = updates;
  call('setPhoneSort null again', () => u.setPhoneSort(k, null));
  assert.equal(updates, n, 'removing an absent entry writes nothing');
});

test('fr_qry_07_ac55_clear_brings_back_the_saved_sort', async () => {
  const s = await must('../ui/src/phone/phoneSort.ts', ['samePhoneSort', 'effectiveSort'], 'phone/phoneSort.ts');
  const saved = L('finished desc, rating asc, title asc');
  assert.equal(call('samePhoneSort', () => s.samePhoneSort(saved, L('finished desc, rating asc, title asc'))), true, 'equal levels');
  assert.equal(call('samePhoneSort order', () => s.samePhoneSort(saved, L('finished asc, rating asc, title asc'))), false, 'another order');
  assert.equal(call('samePhoneSort length', () => s.samePhoneSort(saved, L('finished desc, rating asc'))), false, 'another length');
  assert.equal(call('samePhoneSort place', () => s.samePhoneSort(L('title asc, finished desc'), L('finished desc, title asc'))), false, 'another place');
  assert.equal(call('samePhoneSort NFC', () => s.samePhoneSort([{ by: 'poznámka', order: 'asc' }], [{ by: nfd('poznámka'), order: 'asc' }])), true, 'keys compared NFC');
  assert.deepEqual(call('effectiveSort null', () => s.effectiveSort(saved, null, BOOK)), saved, 'no phone sort (Clear): the saved sort');
});

test('fr_qry_09_ac12_live_views_under_the_phone_sort', async () => {
  const s = await must('../ui/src/phone/phoneSort.ts', ['effectiveSort'], 'phone/phoneSort.ts');
  const saved = L('finished desc, rating asc, title asc');
  assert.deepEqual(call('effectiveSort', () => s.effectiveSort(saved, L('author asc, title desc'), BOOK)), L('author asc, title desc'), 'the phone sort is in force');
  assert.deepEqual(call('effectiveSort gone', () => s.effectiveSort(saved, L('pages asc, title desc'), BOOK)), L('title desc'), 'a level whose property no longer exists is skipped (AP-2728)');
  assert.deepEqual(call('effectiveSort none left', () => s.effectiveSort(saved, L('pages asc'), BOOK)), saved, 'with no level left, the saved sort applies');
  assert.deepEqual(call('effectiveSort built-ins', () => s.effectiveSort(saved, L('created asc, modified desc'), AUTOR)), L('created asc, modified desc'), 'Title, Created and Modified are always properties');
  assert.deepEqual(call('effectiveSort empty', () => s.effectiveSort(saved, [], BOOK)), saved, 'an empty phone sort: the saved sort');
});
