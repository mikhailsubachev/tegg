// Slice NH, part two (NH-2), L1: docs/acceptance/note-header.md RA37
// - FR-TYP-08 AC-17 (the bytes of a tag edit, `@tegg/doc` `setValue`), AC-18 (the row model `panelRows` has no `tags`,
//   `created`, `modified`), AC-19 (the value text `types/noteDates.ts` `noteDateText`);
// - FR-TYP-17 AC-5 (`hidden: [created, tags, místo]` in the row model, `UNIVERSAL_KEYS`).
// Contract docs/contracts/note-header.md §2.2…§2.4; `setValue` is docs/contracts/ms3-shell.md §14.5. Rendering is L5
// (app/webkit/note_header.ac.test.ts) and L5p (app/webkit/phone_note_tags.ac.test.ts).
// Red-test readings (reported): "the bytes" at L1 are `setValue`'s, the function the tags row commits with today, so that
// test guards bytes that must stay and is green before the build; the L5 test is the red one. Times are compared with
// every white space as a plain space (Intl writes U+202F before AM and PM).
// Written from the ACs and the contract only (D-61). Modules load inside the tests (TS-I1).
import { afterEach, beforeEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { parse, setValue } from '@tegg/doc';
import { catalog, need } from './read-helpers';
import { typeDto, typesNote } from './types-helpers';

const PANEL = '../ui/src/types/panel.ts';
const DATES = '../ui/src/types/noteDates.ts';
const MOVED = ['tags', 'created', 'modified'];
const PORADA = 'Schůzky/2026-10-07 Porada.md';
const OBYCEJNA = 'Pages/Obyčejná stránka.md';

type Rows = { rows: { key: string; label: string }[]; other: { key: string }[]; hidden?: { key: string }[] };
/** Every key `panelRows` returns, in any of its lists (rows, hidden rows, other entries). */
const keysOf = (r: Rows) => Object.values(r).filter(Array.isArray).flat().map((x: any) => x?.key).filter((k) => typeof k === 'string') as string[];
async function panel(text: string, type: any): Promise<Rows> {
  return (await need(PANEL, 'panelRows')).panelRows(parse(text), type) as Rows;
}
const tz = process.env.TZ;
beforeEach(async () => { await catalog().catch(() => {}); });
afterEach(async () => {
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  (await need('../ui/src/i18n/collate.ts', 'setCollationLocale')).setCollationLocale('cs');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-17

test('fr_typ_08_ac17_editing_tags_under_the_title_changes_only_the_tags_entry', () => {
  const porada = typesNote(PORADA);
  const set = (text: string, tags: string[]) => setValue(parse(text), 'tags', tags as never);
  assert.equal(set(porada, ['finance', 'q4', 'rozpočet']), porada.replace('tags: [finance, q4]\n', 'tags: [finance, q4, rozpočet]\n'), 'a flow list stays a flow list');
  assert.equal(set(porada, ['q4']), porada.replace('tags: [finance, q4]\n', 'tags: [q4]\n'), 'removing one tag');
  assert.equal(set(porada, []), porada.replace('tags: [finance, q4]\n', ''), 'removing the last tag removes the key');
  const plain = typesNote(OBYCEJNA);
  const at = plain.indexOf('\n---\n', 4) + 1;
  assert.equal(set(plain, ['rozpočet']), `${plain.slice(0, at)}tags:\n  - rozpočet\n${plain.slice(at)}`, 'a block list on a note without tags');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-18

test('fr_typ_08_ac18_no_rows_for_tags_and_dates_in_the_row_model', async () => {
  for (const [note, type, rows, other] of [
    [PORADA, 'schůzka', ['datum', 'začátek', 'účastníci', 'projekt', 'místo', 'aliases', 'source'], ['nálada']],
    [OBYCEJNA, 'page', ['aliases', 'source'], ['místo', 'nálada']],
    ['Nápady/Nápad k ověření.md', 'nápad', ['hodnocení', 'aliases', 'source', 'review'], null],
    ['Daily/2026-10-07.md', 'daily-note', null, null],
    ['Pages/Bez hlavičky.md', 'page', ['aliases', 'source'], []],
  ] as [string, string, string[] | null, string[] | null][]) {
    const r = await panel(typesNote(note), typeDto(type));
    assert.deepEqual(keysOf(r).filter((k) => MOVED.includes(k)), [], `${note}: no entry with the key tags, created or modified`);
    if (rows) assert.deepEqual(r.rows.map((x) => x.key), rows, `${note}: the other rows in their order`);
    if (other) assert.deepEqual(r.other.map((x) => x.key), other, `${note}: Other properties`);
  }
  const bad = await panel('---\nid: 01JB0T0000000000000000N018\ntype: page\ntitle: Špatné\ntags: 12\ncreated: včera\nmodified: [a]\n---\n', typeDto('page'));
  assert.deepEqual(keysOf(bad).filter((k) => MOVED.includes(k)), [], 'values that are no tag list or date don\'t fall into Other properties');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-17 AC-5

test('fr_typ_17_ac5_hiding_skips_tags_and_dates_in_the_row_model', async () => {
  const m = await need(PANEL, 'panelRows', 'UNIVERSAL_KEYS');
  assert.deepEqual([...m.UNIVERSAL_KEYS], ['aliases', 'source', 'review'], 'UNIVERSAL_KEYS');
  const type = { ...typeDto('page'), hidden: ['created', 'tags', 'místo'] };
  const text = typesNote(OBYCEJNA).replace('nálada: klidná\n', 'nálada: klidná\ntags: [cesty]\n');
  const r = await panel(text, type);
  assert.deepEqual(keysOf(r).filter((k) => MOVED.includes(k)), [], 'hidden: adds no hidden row for tags or created');
  assert.deepEqual(r.rows.map((x) => x.key), ['aliases', 'source'], 'the shown rows');
  assert.deepEqual(r.other.map((x) => x.key), ['místo', 'nálada'], 'Other properties');
  const src = await panel(text, { ...type, hidden: ['created', 'tags', 'místo', 'source'] });
  assert.deepEqual(src.rows.map((x) => x.key), ['aliases'], 'a hidden source leaves the rows');
  assert.equal(keysOf(src).filter((k) => k === 'source').length, 1, 'and stays listed once, as a hidden row');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-19

const flat = (s: string | null) => (s === null ? null : s.replace(/\s+/g, ' '));
async function dateText(zone: string, region: string) {
  process.env.TZ = zone;
  const m = await need(DATES, 'noteDateText');
  (await need('../ui/src/i18n/collate.ts', 'setCollationLocale')).setCollationLocale(region);
  return (raw: unknown, now: string) => flat(m.noteDateText(raw, Date.parse(now)) as string | null);
}

test('fr_typ_08_ac19_dates_in_the_more_menu_value_text', async () => {
  const text = await dateText('Europe/Prague', 'en-US');
  const now = '2026-10-20T09:30:00+02:00';
  assert.equal(text('2026-09-10T08:00:00+02:00', now), 'Sep 10, 2026, 8:00 AM', 'another day: date and time');
  assert.equal(text('2026-10-20T09:30:00+02:00', now), 'Today, 9:30 AM', 'the current day');
  assert.equal(text('2026-10-20T06:15:00Z', now), 'Today, 8:15 AM', 'another offset, in the app\'s zone');
  assert.equal(text('2026-10-19T23:59:00+02:00', now), 'Oct 19, 2026, 11:59 PM', 'yesterday is a date');
  assert.equal(text('2026-10-21T00:00:00+02:00', now), 'Oct 21, 2026, 12:00 AM', 'tomorrow is a date');
  assert.equal(text('2025-10-20T09:30:00+02:00', now), 'Oct 20, 2025, 9:30 AM', 'the same day a year ago is a date');
  assert.equal(text('včera', now), 'včera', 'no date-time: as written');
  for (const raw of [undefined, null, '']) assert.equal(text(raw, now), null, `${JSON.stringify(raw) ?? 'undefined'}: no line`);
});

test('fr_typ_08_ac19_dates_in_the_more_menu_today_follows_the_zone', async () => {
  // 00:30 in Prague is 22:30 UTC of the day before and 15:30 in Los Angeles.
  const now = '2026-10-20T00:30:00+02:00';
  const prague = await dateText('Europe/Prague', 'en-US');
  assert.equal(prague('2026-10-19T23:45:00+02:00', now), 'Oct 19, 2026, 11:45 PM', 'Prague: the same UTC day, but yesterday');
  assert.equal(prague('2026-10-20T00:10:00+02:00', now), 'Today, 12:10 AM', 'Prague: today');
  const la = await dateText('America/Los_Angeles', 'en-US');
  assert.equal(la('2026-10-19T23:45:00+02:00', now), 'Today, 2:45 PM', 'Los Angeles: today');
  assert.equal(la('2026-10-19T08:00:00+02:00', now), 'Oct 18, 2026, 11:00 PM', 'Los Angeles: the day before');
});

test('fr_typ_08_ac19_dates_in_the_more_menu_follow_the_region', async () => {
  const cs = await dateText('Europe/Prague', 'cs-CZ');
  const now = '2026-10-20T09:30:00+02:00';
  assert.equal(cs('2026-09-10T08:00:00+02:00', now), '10. 9. 2026 8:00', 'cs-CZ: date and time');
  assert.equal(cs('2026-10-20T09:30:00+02:00', now), 'Today, 9:30', 'cs-CZ: Today with the region\'s time');
  const { en } = await catalog();
  assert.equal(en['date.todayAt'], 'Today, {time}', 'catalog text date.todayAt');
});
