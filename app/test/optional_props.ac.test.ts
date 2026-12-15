// Slice NH, part three (NH-3), L1: the app's pure models with Aliases and Source as properties a type can be without.
// docs/acceptance/note-header.md RA38: FR-TYP-08 AC-22 (the panel's rows and Other properties, columns, the card's `Add
// property`, the query lists and a query's filter on a type without them; AP-2629), FR-TYP-04 AC-13 (a value moves from Other
// properties to its row), AC-14 (name and place follow the type). Interface: docs/contracts/note-header.md §3.3 (a
// `TypeDto`'s `attributes` is the effective list, `removed` the file's), §3.4. Written from the criteria and the contract
// only (D-61). Modules load inside the tests (TS-I1).
// Where the two are offered they stand among the type's properties, in the effective list's order (§3.4). "Not over several
// types" (D-3313) holds also when every chosen type has them, and for a query over all types.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { listTypes } from '../ui/test/fake-schema';
import type { QueryDefDto } from '../ui/test/fake-queries';
import { queriesVault } from './queries-data';
import { typeDto } from './types-helpers';

type Mod = Record<string, any>;
async function need(path: string, ...names: string[]): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${path} loads`);
  for (const n of names) assert.ok(m![n] !== undefined, `${path} exports ${n}`);
  return m!;
}
const PAIR = ['aliases', 'source'];
const item = (key: string, name: string, o: Record<string, unknown> = {}) =>
  ({ key, name, type: 'text', supported: true, readOnlyReason: null, default: null, required: false, options: [], to: null, multiple: key === 'aliases', description: null, builtIn: false, icon: null, resolvedIcon: null, ...o });
/** Projekt's `TypeDto` as §3.3 gives it for a file with this `removed` list. */
function projekt(removed: string[], o: Record<string, unknown> = {}): any {
  const t = typeDto('projekt');
  const own = t.attributes.filter((a: any) => !PAIR.includes(a.key));
  const implicit = [item('aliases', 'Aliases'), item('source', 'Source')].filter((a) => !removed.includes(a.key));
  return { ...t, removed, attributes: [...own, ...implicit], ...o };
}
const CESTA = '---\nid: 01JB0T0000000000000000N301\ntype: projekt\ntitle: Cesta na Šumavu\naliases: [Alfa]\nstav: Běží\nsource: kniha\nnálada: dobrá\ncreated: 2026-10-01T08:00:00+02:00\n---\nTrasa.\n';
const OWN = ['stav', 'období', 'rozpočet', 'aktivní', 'oblasti', 'web', 'poznámka'];
async function panel(text: string, type: unknown): Promise<{ rows: any[]; other: any[]; hidden?: any[] }> {
  const { parse } = await need('@tegg/doc', 'parse');
  return (await need('../ui/src/types/panel.ts', 'panelRows')).panelRows(parse(text), type);
}
const keys = (l: any[] | undefined) => (l ?? []).map((x) => String(x?.key ?? x));
const pairIn = (l: string[]) => l.filter((k) => PAIR.includes(k)).sort();

// ------------------------------------------------------------------------------------------------ the panel

test('fr_typ_08_ac22_absent_ones_are_other_properties_in_the_row_model', async () => {
  const { UNIVERSAL_KEYS } = await need('../ui/src/types/panel.ts', 'UNIVERSAL_KEYS');
  assert.deepEqual([...UNIVERSAL_KEYS], ['review'], 'UNIVERSAL_KEYS (§3.4)');
  const both = await panel(CESTA, projekt([]));
  assert.deepEqual([keys(both.rows), keys(both.other)], [[...OWN, 'aliases', 'source'], ['nálada']], 'a type with both: the last two rows');
  const none = await panel(CESTA, projekt(PAIR));
  assert.deepEqual([keys(none.rows), keys(none.other)], [OWN, ['aliases', 'source', 'nálada']], 'without them: no rows, both under Other properties, in file order');
  const one = await panel(CESTA, projekt(['source']));
  assert.deepEqual([keys(one.rows), keys(one.other)], [[...OWN, 'aliases'], ['source', 'nálada']], 'without Source');
  const empty = await panel('---\nid: 01JB0T0000000000000000N302\ntype: projekt\ntitle: Prázdný\n---\n', projekt(PAIR));
  assert.deepEqual([keys(empty.rows), keys(empty.other)], [OWN, []], 'a new note has neither, and nothing to list');
  // A `hidden:` entry naming an absent one is ignored: it is an ordinary other property, not a hidden row.
  const hid = await panel(CESTA, projekt(['source'], { hidden: ['source', 'web'] }));
  assert.equal([...keys(hid.rows), ...keys(hid.other), ...keys(hid.hidden)].filter((k) => k === 'source').length, 1, 'listed once');
  assert.ok(keys(hid.other).includes('source') && !keys(hid.rows).includes('source'), 'under Other properties');
});

test('fr_typ_04_ac14_aliases_and_source_are_regular_properties_in_the_row_model', async () => {
  const t = projekt([]);
  const zdroj = item('source', 'Zdroj', { description: 'Odkud to je' });
  const r = await panel(CESTA, { ...t, attributes: [zdroj, ...t.attributes.filter((a: any) => a.key !== 'source')] });
  assert.deepEqual(keys(r.rows), ['source', ...OWN, 'aliases'], 'the row moves with the property');
  assert.equal(r.rows[0].attr?.name, 'Zdroj', 'its attribute has the new name');
  const { t: text } = await need('../ui/src/i18n/catalog.ts', 't');
  const label = String(r.rows[0].label);
  let shown = label;
  try { shown = text(label); } catch { /* a plain name */ }
  assert.ok(label === 'Zdroj' || shown === 'Zdroj', `the row's label is Zdroj: ${label}`);
});

// ------------------------------------------------------------------------------------------------ lists

test('fr_typ_08_ac22_columns_dont_offer_absent_ones', async () => {
  const m = await need('../ui/src/types/columns.ts', 'columnChoices', 'effectiveColumns');
  assert.deepEqual(keys(m.columnChoices(projekt([]))), [...OWN, 'aliases', 'source', 'tags', 'created', 'modified'], 'a type with both: after its own, before the built-ins');
  assert.deepEqual(keys(m.columnChoices(projekt(['source']))), [...OWN, 'aliases', 'tags', 'created', 'modified'], 'without Source');
  assert.deepEqual(keys(m.columnChoices(projekt(PAIR))), [...OWN, 'tags', 'created', 'modified'], 'without both');
  const columns = ['source', 'stav', 'aliases', 'modified'];
  assert.deepEqual(m.effectiveColumns(projekt(PAIR, { columns })), ['stav', 'modified'], 'entries naming them are ignored');
  assert.deepEqual(m.effectiveColumns(projekt([], { columns })), columns, 'control: a type with both');
});

test('fr_typ_08_ac22_the_card_doesnt_offer_absent_ones', async () => {
  const w = await need('../ui/src/cards/write.ts', 'addChoices');
  const card = { card: ['tags', 'stav'], cardList: ['tags', 'stav'], cardKeys: ['tags', 'stav'], cardDefault: false, cardIgnored: [], cardUnreadable: false };
  const of = (removed: string[]) => { const c = w.addChoices(projekt(removed, card)); return [keys(c.attributes), pairIn(keys(c.builtIns))]; };
  const rest = OWN.filter((k) => k !== 'stav');
  assert.deepEqual(of([]), [[...rest, 'aliases', 'source'], []], 'a type with both: among its properties, not the built-ins');
  assert.deepEqual(of(['aliases']), [[...rest, 'source'], []], 'without Aliases');
  assert.deepEqual(of(PAIR), [rest, []], 'without both');
});

test('fr_typ_08_ac22_queries_offer_them_like_a_regular_property', async () => {
  const m = await need('../ui/src/queries/model.ts', 'attributeGroups', 'columnChoices', 'isValidRow');
  // The fixture's types have both; then Kniha without them.
  const files = queriesVault() as Record<string, string>;
  const kniha = '.tegg/types/kniha.yml';
  assert.ok(/^preview: .*\n/m.test(files[kniha] ?? ''), 'setup: kniha.yml has a preview line');
  files[kniha] = files[kniha].replace(/^(preview: .*\n)/m, '$1removed: [aliases, source]\n');
  const TYPES = listTypes(files, {});
  const offered = (chosen: string[]) => pairIn((m.attributeGroups(TYPES, chosen) as any[]).flatMap((g) => keys(g.items ?? g.attributes ?? g.options)));
  const def = (types: string[]): QueryDefDto => ({ title: 'Dotaz', types, match: 'all', filters: [], sort: [{ by: 'modified', order: 'desc' }], limit: 50, view: 'table', groupBy: null, lanes: 'vertical', laneOrder: null, columns: ['type', 'modified'] });
  const columns = (chosen: string[]) => pairIn(keys(m.columnChoices(def(chosen), TYPES)));
  for (const [what, list] of [['filters and sort', offered], ['columns', columns]] as const) {
    assert.deepEqual(list(['task']), PAIR, `${what}, Task (it has both): each once`);
    assert.deepEqual(list(['kniha']), [], `${what}, Kniha (without them)`);
    assert.deepEqual(list(['kniha', 'task']), [], `${what}, Kniha and Task`);
    assert.deepEqual(list(['projekt', 'task']), [], `${what}, Projekt and Task, which both have them (D-3313)`);
    assert.deepEqual(list([]), [], `${what}, every type (D-3313)`);
  }
  const groups = (m.attributeGroups(TYPES, ['task']) as any[]).map((g) => keys(g.items ?? g.attributes ?? g.options));
  assert.deepEqual(groups.filter((g) => g.includes('source')).map((g) => [g.slice(-2), g.includes('status'), g.includes('created')]), [[PAIR, true, false]], 'filters, Task: the last two of Task\'s group, not of Every object');
  assert.deepEqual(keys(m.columnChoices(def(['task']), TYPES)).filter((k) => k !== 'title'), ['status', 'priority', 'due', 'completed', 'recurrence', 'aliases', 'source', 'tags', 'created', 'modified'], 'columns, Task: after its own, before the built-ins');
  const row = { kind: 'filter', key: 'source', op: 'is_empty', value: true, src: null };
  const of = (k: string) => TYPES.find((t: any) => t.key === k);
  assert.equal(m.isValidRow(row, [of('task')]), null, 'a filter on Source of Task is valid');
  assert.equal(m.isValidRow(row, [of('projekt'), of('task')]), null, 'a saved filter over two types that have it stays valid (§3.4)');
  assert.equal(m.isValidRow(row, []), null, 'and one over every type');
  assert.equal(m.isValidRow(row, [of('kniha')]), 'notAttribute', 'on Kniha it isn\'t a property of the type (R139)');
});
