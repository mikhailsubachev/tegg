// Grouping by a linked type, L1 (and the L2 property of AC-65): the pure models of docs/contracts/v1-views.md part seven
// §64 (`app/ui/src/views/display.ts`: `linkedTypeChoices`, D-3470's order), §68 (the TS twin `app/ui/src/views/linkedGroups.ts`
// `linkedLanes(rows, typeKey, objects, collator)` of §62.4) and §67 (catalog keys). docs/acceptance/views.md part eight:
// FR-QRY-05 AC-63 (the submenu's choices: every type with a definition except Image and PDF, Page, Task, Quick Note,
// Daily Note, Tag, then user types by name), AC-64 (the twin's lanes against the L3 corpus
// tests/fixtures/queries-files/expected-linked-groups.json, the same file the core's
// crates/tegg-core/tests/ac_views_linked_groups.rs reads; region `cs` and `en-US`), AC-65 (L2: for random vaults the lanes
// equal, per lane object, the items linking to it minus R277's exclusions), AC-84 (catalog strings, plural forms and the
// pseudo-locale). The twin's argument shapes are not in the contract beyond its signature; the tests pass rows as
// `{ path, title, type, links }` in the run's order and objects as `{ path, title, type, trashed?, template? }` (the
// corpus's `objects`), and read a lane's items from `paths`, or from `cards` (paths, row indices or `{ row }`). Written
// from the ACs and the contract only (D-61). Modules load inside the tests; a thrown error is an assertion failure (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-views part seven §64, §68)`);
  return m!;
}
function fn(m: Mod, name: string, what: string): (...a: any[]) => any {
  assert.equal(typeof m[name], 'function', `${what} exports ${name} (v1-views part seven)`);
  return m[name];
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String(e)}`); }
}
afterEach(async () => {
  const cat = await import('../ui/src/i18n/catalog.ts').catch(() => null) as Mod | null;
  cat?.setCatalog?.(cat.en, 'en');
});

const REPO = resolve(import.meta.dirname, '../..');
type Obj = { short: string; path: string; title: string; type: string; links: string[]; trashed?: boolean; template?: boolean };
type GLane = { id: string; kind: string; target: string | null; title?: string; paths: string[] };
type Case = { name: string; types: string[]; typeKey: string; typeName: string; locale: string; results: number; lanes: GLane[] };
const CORPUS = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-linked-groups.json'), 'utf8')) as { objects: Obj[]; cases: Case[] };
const caseOf = (name: string) => {
  const c = CORPUS.cases.find((x) => x.name === name);
  assert.ok(c, `setup: corpus case ${name}`);
  return c!;
};

// ------------------------------------------------------------------------------------------------ data

const V = { mtimeNs: '1', size: 1, hash: 'h' };
const type = (key: string, name: string, plural: string, system: boolean) => ({
  key, name, plural, folder: plural, icon: 'file', color: 'gray', system, invalid: false, exists: true, version: V, state: 'ok', error: null, declaredVersion: 1n,
  description: null, review: 'off', preview: [], previewIgnored: [], hidden: [], columns: null, columnsIgnored: [], columnsUnreadable: false, embed: 'full',
  embedRaw: null, template: null, views: null, viewsUnreadable: false, removed: [], attributes: [],
});
/** The linked-grouping vault's types, deliberately not in sidebar order. */
const TYPES = [
  type('zpráva', 'Zpráva', 'Zprávy', false), type('pdf', 'PDF', 'PDFs', true), type('tag', 'Tag', 'Tags', true), type('schůzka', 'Schůzka', 'Schůzky', false),
  type('daily-note', 'Daily Note', 'Daily Notes', true), type('image', 'Image', 'Images', true), type('task', 'Task', 'Tasks', true), type('projekt', 'Projekt', 'Projekty', false),
  type('quick-note', 'Quick Note', 'Quick Notes', true), type('page', 'Page', 'Pages', true),
];

/** The run's rows of a case: its types' objects outside the trash and templates, Title ↑ in its locale, then path. */
function rowsOf(c: Case): { path: string; title: string; type: string; links: string[] }[] {
  const coll = new Intl.Collator(c.locale);
  return CORPUS.objects
    .filter((o) => !o.trashed && !o.template && (!c.types.length || c.types.includes(o.type)))
    .sort((a, b) => coll.compare(a.title, b.title) || (a.path < b.path ? -1 : 1))
    .map((o) => ({ path: o.path, title: o.title, type: o.type, links: o.links }));
}
/** A returned lane's item paths. */
function itemsOf(l: any, rows: { path: string }[]): string[] {
  const src = Array.isArray(l?.paths) ? l.paths : Array.isArray(l?.cards) ? l.cards : Array.isArray(l?.rows) ? l.rows : [];
  return src.map((x: any) => (typeof x === 'string' ? x : typeof x === 'number' ? rows[x]?.path : typeof x?.row === 'number' ? rows[x.row]?.path : x?.path ?? '?')).map((p: string) => p.normalize('NFC'));
}
async function twin(): Promise<(rows: unknown[], typeKey: string, objects: unknown[], collator: Intl.Collator) => any[]> {
  const m = await load('../ui/src/views/linkedGroups.ts', 'ui/src/views/linkedGroups.ts');
  return fn(m, 'linkedLanes', 'views/linkedGroups.ts') as any;
}

// ------------------------------------------------------------------------------------------------ AC-63

test('fr_qry_05_ac63_group_menu_linked_object', async () => {
  const m = await load('../ui/src/views/display.ts', 'ui/src/views/display.ts');
  const choices = fn(m, 'linkedTypeChoices', 'views/display.ts');
  const got = call('linkedTypeChoices', () => choices(TYPES) as { key: string }[]).map((t) => t.key.normalize('NFC'));
  assert.deepEqual(got, ['page', 'task', 'quick-note', 'daily-note', 'tag', 'projekt', 'schůzka', 'zpráva'],
    'every type with a definition except Image and PDF, in the sidebar order: Page, Task, Quick Note, Daily Note, Tag, then user types by D-122 collation (D-3470)');
  // NFD type names sort as NFC.
  const nfd = TYPES.map((t) => ({ ...t, name: t.name.normalize('NFD') }));
  assert.deepEqual(call('linkedTypeChoices (NFD names)', () => choices(nfd) as { key: string }[]).map((t) => t.key.normalize('NFC')), got, 'the same order with NFD names');
});

// ------------------------------------------------------------------------------------------------ AC-64

test('fr_qry_05_ac64_linked_lanes_and_order', async () => {
  const lanesOf = await twin();
  for (const name of ['podle-projektu', 'podle-projektu-en-us', 'zpravy-a-ukoly', 'zprava-tab', 'linked-zprava', 'linked-daily-note']) {
    const c = caseOf(name);
    const rows = rowsOf(c);
    assert.equal(rows.length, c.results, `setup: ${name} has ${c.results} rows`);
    const objects = CORPUS.objects.map((o) => ({ path: o.path, title: o.title, type: o.type, trashed: !!o.trashed, template: !!o.template }));
    const got = call(`linkedLanes(${name})`, () => lanesOf(rows, c.typeKey, objects, new Intl.Collator(c.locale)));
    assert.ok(Array.isArray(got), `${name}: linkedLanes returns the lanes`);
    assert.deepEqual(got.map((l: any) => ({ id: String(l.id).normalize('NFC'), paths: itemsOf(l, rows) })), c.lanes.map((l) => ({ id: l.id, paths: l.paths })), `${name}: R277's golden lanes, items and order`);
    for (const l of got) {
      const w = c.lanes.find((x) => x.id === String(l.id).normalize('NFC'));
      if (!w || w.id === 'none') continue;
      assert.equal(l.kind, 'linked', `${name} ${w.id}: kind linked`);
      assert.equal((l.target ?? '').normalize('NFC'), w.target, `${name} ${w.id}: target`);
      assert.equal((l.label ?? '').normalize('NFC'), w.title, `${name} ${w.id}: label = the object's title`);
      assert.equal(l.dropTarget ?? l.drop_target ?? false, false, `${name} ${w.id}: no drop target (D-3455)`);
    }
  }
});

// ------------------------------------------------------------------------------------------------ AC-65 (L2)

/** A seeded PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
test('fr_qry_05_ac65_which_links_make_a_lane', async () => {
  const lanesOf = await twin();
  const words = ['Čajovna', 'Apartmán', 'Cesta', 'Zahrada', 'Řeka', 'Šumava', 'Údolí', 'Ostrov', 'Most', 'Žirafa'];
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed);
    const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    const types = ['projekt', 'zpráva', 'task'];
    const objects: { path: string; title: string; type: string; trashed: boolean; template: boolean; links: string[] }[] = [];
    const n = 4 + Math.floor(r() * 10);
    for (let i = 0; i < n; i++) {
      const t = pick(types);
      const title = `${pick(words)} ${i}`;
      const where = r() < 0.1 ? 'trash' : r() < 0.1 ? 'template' : 'vault';
      const path = `${where === 'trash' ? '.trash/' : where === 'template' ? '_templates/X/' : ''}${t}/${title}.md`;
      objects.push({ path, title, type: t, trashed: where === 'trash', template: where === 'template', links: [] });
    }
    for (const o of objects) {
      const k = Math.floor(r() * 4);
      for (let j = 0; j < k; j++) o.links.push(r() < 0.15 ? `nowhere/${j}.md` : pick(objects).path);
      o.links = [...new Set(o.links)];
    }
    const typeKey = 'projekt';
    const coll = new Intl.Collator('cs');
    const rows = objects.filter((o) => !o.trashed && !o.template).sort((a, b) => coll.compare(a.title, b.title) || (a.path < b.path ? -1 : 1))
      .map((o) => ({ path: o.path, title: o.title, type: o.type, links: o.links.filter((l) => objects.some((x) => x.path === l)) }));
    const byPath = new Map(objects.map((o) => [o.path, o]));
    // The oracle: per lane object, the rows linking to it, minus self links, trash, templates and other types.
    const kept = (row: { path: string; links: string[] }) => row.links.filter((l) => { const o = byPath.get(l); return !!o && !o.trashed && !o.template && l !== row.path && o.type === typeKey; });
    const want = new Map<string, string[]>();
    const none: string[] = [];
    for (const row of rows) {
      const k = kept(row);
      if (!k.length) none.push(row.path);
      for (const l of k) want.set(l, [...(want.get(l) ?? []), row.path]);
    }
    const ordered = [...want.entries()].sort((a, b) => coll.compare(byPath.get(a[0])!.title, byPath.get(b[0])!.title) || (a[0] < b[0] ? -1 : 1)).map(([t, ps]) => ({ id: `linked:${t}`, paths: ps }));
    if (none.length) ordered.push({ id: 'none', paths: none });
    const got = call(`linkedLanes (seed ${seed})`, () => lanesOf(rows, typeKey, objects.map(({ links: _l, ...o }) => o), coll));
    assert.ok(Array.isArray(got), `seed ${seed}: lanes`);
    assert.deepEqual(got.map((l: any) => ({ id: String(l.id).normalize('NFC'), paths: itemsOf(l, rows) })), ordered, `seed ${seed}: the lanes equal the links_to sets minus R277's exclusions`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-84

test('fr_qry_05_ac84_linked_grouping_strings', async () => {
  const cat = await load('../ui/src/i18n/catalog.ts', 'ui/src/i18n/catalog.ts');
  const t = fn(cat, 't', 'catalog');
  const want: [string, Record<string, string | number>, string][] = [
    ['group.linked', {}, 'Linked object'],
    ['group.linkedName', { type: 'Projekt' }, 'Linked: Projekt'],
    ['group.linkedTitle', { type: 'Projekt' }, 'Group by Linked: Projekt'],
    ['group.linkedNone', { type: 'Projekt' }, 'No Projekt'],
    ['group.linkedFilter', {}, 'Filter types'],
    ['group.items', { count: 1 }, '1 item'],
    ['group.items', { count: 3 }, '3 items'],
    ['card.markReviewed', { title: 'Koupit mléko' }, 'Mark "Koupit mléko" reviewed'],
    ['card.markUnreviewed', { title: 'Koupit mléko' }, 'Mark "Koupit mléko" unreviewed'],
    ['link.reviewed', {}, 'Reviewed'],
  ];
  const bad: string[] = [];
  for (const [k, vars, text] of want) {
    if (cat.rawMessage?.(k) === undefined) { bad.push(`${k}: not in the catalog`); continue; }
    const got = call(k, () => t(k, vars));
    if (got !== text) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(text)}`);
  }
  assert.deepEqual(bad, [], 'the catalog strings of §67 (NFR-OTH-02)');
  // Pseudo-locale: the words are wrapped, the type name (user content) is not translated.
  cat.setCatalog(cat.pseudo(cat.en), 'en-XA');
  assert.equal(t('group.linked'), '⟦Linked object⟧', 'Linked object from the catalog');
  assert.equal(t('group.linkedName', { type: 'Zpráva' }), '⟦Linked: Zpráva⟧', 'Linked: {type} from the catalog, the type name as given');
  assert.equal(t('group.linkedNone', { type: 'Zpráva' }), '⟦No Zpráva⟧', 'No {type} from the catalog');
  assert.equal(t('group.items', { count: 2 }), '⟦2 items⟧', '{count} items from the catalog');
});
