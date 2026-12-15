// Slice NH, part three (NH-3), `@tegg/schema` (L1): Aliases and Source are properties a type can be without.
// docs/acceptance/note-header.md RA38: AR-07 AC-14 (reading `removed`), FR-TYP-04 AC-13 (the key check), FR-TYP-08 AC-22 (the
// card's keys on a type without them). Interface: docs/contracts/note-header.md §3.1, §3.2: `OPTIONAL_KEYS`, `optionalState`,
// `effectiveAttributes` and `checkAttrKey`. The Rust twin is crates/tegg-schema/tests/ac_optional_props.rs.
// Written from the criteria and the contract only (D-61). The module loads inside the tests (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { attributeDto, read, ruleMatches, schema, typeDto } from './helpers';

const ITEMS = [{ key: 'stav', name: 'Stav', type: 'select' }, { key: 'místo', name: 'Místo', type: 'text' }];
const ALIASES = { key: 'aliases', name: 'Aliases', type: 'text', multiple: true };
const SOURCE = { key: 'source', name: 'Source', type: 'text', multiple: false };
/** Projekt as its file says it: the items and the `removed` list. */
const projekt = (removed: string[], items: unknown[] = ITEMS) => ({ ...typeDto({ key: 'projekt', attributes: items }), removed });
const brief = (a: any) => ({ key: a.key, name: a.name, type: a.type, multiple: !!a.multiple });

async function api() {
  const s = await schema();
  assert.deepEqual(s.OPTIONAL_KEYS, ['aliases', 'source'], '@tegg/schema exports OPTIONAL_KEYS (§3.2)');
  for (const n of ['optionalState', 'effectiveAttributes']) assert.equal(typeof s[n], 'function', `@tegg/schema exports ${n} (§3.2)`);
  return s;
}

test('ar_07_ac14_removed_in_the_type_file', async () => {
  const s = await api();
  const state = (t: unknown) => ['aliases', 'source'].map((k) => s.optionalState(t, k));
  const keys = (t: unknown) => s.effectiveAttributes(t).map((a: any) => a.key);
  assert.deepEqual([state(projekt([])), keys(projekt([]))], [['implicit', 'implicit'], ['stav', 'místo', 'aliases', 'source']], 'both, after the items, Aliases first');
  assert.deepEqual([state(projekt(['source'])), keys(projekt(['source']))], [['implicit', 'absent'], ['stav', 'místo', 'aliases']], 'removed: [source]');
  assert.deepEqual([state(projekt(['aliases', 'source'])), keys(projekt(['aliases', 'source']))], [['absent', 'absent'], ['stav', 'místo']], 'removed: [aliases, source]');
  assert.deepEqual([state(projekt(['místo', 'aliases'])), keys(projekt(['místo', 'aliases']))], [['absent', 'implicit'], ['stav', 'místo', 'source']], 'another entry is ignored: Místo stays');
  assert.deepEqual(s.effectiveAttributes(projekt([])).slice(2).map(brief), [ALIASES, SOURCE], 'the implicit definitions (§3.1)');
  // An item is the property, also when `removed` names it.
  const item = projekt(['source'], [{ key: 'source', name: 'Zdroj', type: 'url' }, ...ITEMS]);
  assert.deepEqual(state(item), ['implicit', 'item']);
  assert.deepEqual(s.effectiveAttributes(item).map(brief)[0], { key: 'source', name: 'Zdroj', type: 'url', multiple: false }, 'its name, kind and place');
  assert.deepEqual(keys(item), ['source', 'stav', 'místo', 'aliases'], 'once');
});

test('fr_typ_04_ac13_adding_aliases_or_source_again', async () => {
  const s = await api();
  const gone = projekt(['aliases', 'source']);
  for (const k of ['aliases', 'source']) {
    assert.equal(s.checkAttrKey(k, gone, 'text'), null, `${k} is free on a type without it`);
    for (const [what, t] of [
      ['implicit', projekt([])],
      ['an item', projekt(['aliases', 'source'], [...ITEMS, { key: k, name: k, type: 'text' }])],
      // As a TypeDto: `attributes` is already the effective list (§3.3).
      ['a TypeDto', { ...projekt([]), attributes: [...ITEMS, ALIASES, SOURCE].map(attributeDto) }],
    ] as const) {
      assert.equal(s.checkAttrKey(k, t, 'text')?.reason, 'attrKeyTaken', `${k}, ${what}: a key in use`);
    }
  }
  for (const k of ['id', 'type', 'title', 'description', 'tags', 'created', 'modified', 'review', 'icon', 'cover', 'previous', 'file', 'import-id', 'captured']) {
    assert.ok(ruleMatches(s.checkAttrKey(k, gone, 'text'), { reason: 'reservedKey', key: k }), `${k} stays reserved: ${JSON.stringify(s.checkAttrKey(k, gone, 'text'))}`);
  }
});

test('fr_typ_08_ac22_a_type_without_aliases_and_source', async () => {
  const s = await api();
  const card = ['body', 'source', 'stav', 'aliases'];
  const input = (removed: string[]) => ({ ...projekt(removed), attributes: s.effectiveAttributes(projekt(removed)), card, cardUnreadable: false });
  assert.deepEqual(s.cardList(input(['aliases', 'source'])), { list: card, default: false, keys: ['body', 'stav'] }, 'the card ignores both and keeps them in its list');
  assert.deepEqual(s.cardList(input([])).keys, card, 'control: a type with both');
  assert.deepEqual(s.defaultCard({ ...input(['source']), card: null, preview: ['stav', 'source'] }), ['tags', 'body', 'stav', 'modified'], 'the default card leaves Source out');
});

test('fr_typ_08_ac23_new_types_start_without_them', () => {
  // The files a new vault gets (the app writes these bytes).
  const line = (rel: string) => read(`tests/fixtures/vaults/${rel}`).split('\n').filter((l) => l.startsWith('removed:'));
  const both = ['removed: [aliases, source]'];
  for (const k of ['page', 'quick-note', 'daily-note', 'tag', 'image', 'pdf']) assert.deepEqual(line(`new-vault/.tegg/types/${k}.yml`), both, `new-vault: ${k}.yml`);
  assert.deepEqual(line('new-vault/.tegg/types/task.yml'), ['removed: [aliases]'], 'new-vault: task.yml');
  for (const k of ['book', 'idea', 'meeting', 'person', 'project', 'reading-note', 'trip']) assert.deepEqual(line(`new-starter/.tegg/types/${k}.yml`), both, `new-starter: ${k}.yml`);
  for (const k of ['page', 'task', 'quick-note', 'daily-note', 'tag', 'image', 'pdf']) {
    const rel = `.tegg/types/${k}.yml`;
    assert.equal(read(`tests/fixtures/vaults/new-vault/${rel}`).replace(/^removed: .*\n/m, ''), read(`tests/fixtures/vaults/new-empty/${rel}`), `${k}.yml: that line is the one difference from the built-in`);
  }
  assert.ok(read('tests/fixtures/vaults/new-starter/.tegg/types/idea.yml').includes('\npreview: [status, tags]\nremoved: [aliases, source]\n'), 'Idea: its preview without Source');
});
