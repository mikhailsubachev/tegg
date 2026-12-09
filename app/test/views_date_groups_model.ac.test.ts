// Grouping by a date per day, week, month or year, L1: the pure models of docs/contracts/v1-views.md part five §50, §51
// (`app/ui/src/views/display.ts`: `groupChoices` with `date` and `per`, `groupName`, `effectiveGrouping`, `groupModel`,
// `allViewOf`, `allDef`; `app/ui/src/views/dateGroups.ts`: `groupHeader`, `rowDateText`, the TS twin `dateLanes`; the
// catalog keys of §50). docs/acceptance/views.md part six: FR-QRY-05 AC-52 (the choices and names, R239), AC-53 (month and
// year headers, the twin's month and year groups), AC-54 (day and week headers, the Sunday week, the time in Day rows,
// a date-time after midnight in Prague), FR-TYP-09 AC-39 (`allView` keeps `groupPer`), NFR-OTH-02 AC-30 (catalog words,
// `en-GB` month and weekday names). The twin is checked against the L3 corpus
// tests/fixtures/queries-files/expected-date-groups.json (R241's golden groups), the same file the core's
// crates/tegg-core/tests/ac_views_date_groups.rs reads. Data: tests/fixtures/vaults/views/Books (17 books) and the overlay
// views-date-groups/. Clock 2026-11-19, Europe/Prague. Written from the ACs and the contract only (D-61). Modules load inside
// the tests, and a thrown error is turned into an assertion failure (TS-I1).
import { afterEach, test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AUTOR, BOOK } from './views-data';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-views part five §50)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.equal(typeof m[n], 'function', `${what} exports ${n} (v1-views part five §50)`);
  return m;
}
const display = async (names: string[]) => has(await load('../ui/src/views/display.ts', 'ui/src/views/display.ts'), names, 'views/display.ts');
const dates = async (names: string[]) => has(await load('../ui/src/views/dateGroups.ts', 'ui/src/views/dateGroups.ts'), names, 'views/dateGroups.ts');
/** Runs `f`; a thrown error is an assertion failure naming the call (TS-I1). */
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String(e)}`); }
}
afterEach(async () => {
  const cat = await import('../ui/src/i18n/catalog.ts').catch(() => null) as Mod | null;
  cat?.setCatalog?.(cat.en, 'en');
});

const REPO = resolve(import.meta.dirname, '../..');
const TODAY = '2026-11-19';
const ZONE = 'Europe/Prague';
type Per = 'day' | 'week' | 'month' | 'year';
type Header = { badge: string | null; text: string };
type GoldenLane = { id: string; value: string | null; current: boolean; header: Header | null; paths: string[] };
type Case = { name: string; key: 'finished' | 'modified'; dateTime: boolean; per: Per; sort: { by: string; order: 'asc' | 'desc' }; weekStart: number; extra: string[]; lanes: GoldenLane[] };
const CORPUS = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-date-groups.json'), 'utf8')) as { cases: Case[] };
const caseOf = (name: string) => {
  const c = CORPUS.cases.find((x) => x.name === name);
  assert.ok(c, `setup: corpus case ${name}`);
  return c!;
};

/** The books of a fixture folder: path, title and the two date values. */
type Book = { path: string; title: string; finished: string | null; modified: string | null };
function books(rel: string): Book[] {
  const dir = join(REPO, rel);
  return readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
    const fm = readFileSync(join(dir, f), 'utf8').split('---\n')[1] ?? '';
    const g = (k: string) => new RegExp(`^${k}: (.*)$`, 'm').exec(fm)?.[1] ?? null;
    return { path: `Books/${f}`.normalize('NFC'), title: (g('title') ?? '').normalize('NFC'), finished: g('finished'), modified: g('modified') };
  });
}
const BASE = books('tests/fixtures/vaults/views/Books');
const MIDNIGHT = books('tests/fixtures/vaults/views-date-groups/Books');
const coll = new Intl.Collator('cs');
const instant = (v: string) => Date.parse(v);
/** The rows of a case in its sort order (missing values last, ties by title), as the run would give them. */
function rowsOf(c: Case): Book[] {
  const all = [...BASE, ...(c.extra.length ? MIDNIGHT : [])];
  const val = (b: Book) => (c.key === 'finished' ? b.finished : b.modified);
  const num = (b: Book) => { const v = val(b); return v === null ? null : c.dateTime ? instant(v) : Date.parse(`${v}T00:00:00Z`); };
  return all.sort((a, b) => {
    const x = num(a), y = num(b);
    if (x === null || y === null) return x === y ? coll.compare(a.title, b.title) : x === null ? 1 : -1;
    return (c.sort.order === 'asc' ? x - y : y - x) || coll.compare(a.title, b.title);
  });
}

/** Runs the twin on a case and compares it to the corpus (lane order, ids, values, current, cards as sets, card order kept). */
function twinProblems(m: Mod, c: Case): string[] {
  const rows = rowsOf(c);
  const input = rows.map((b, row) => ({ row, value: c.key === 'finished' ? b.finished : b.modified }));
  const lanes = call(`dateLanes(${c.name})`, () => m.dateLanes(input, c.per, c.dateTime, { today: TODAY, zone: ZONE, weekStart: c.weekStart }, c.sort.order === 'asc')) as any[];
  const out: string[] = [];
  const got = (lanes ?? []).map((l) => ({ id: String(l.id).normalize('NFC'), value: l.value ?? null, current: l.current === true, paths: (l.cards ?? []).map((k: any) => rows[k.row]?.path ?? `row ${k.row}`) }));
  const want = c.lanes.map((l) => ({ id: l.id, value: l.value, current: l.current, paths: l.paths }));
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id).join(', ');
  if (ids(got) !== ids(want)) out.push(`${c.name}: lanes [${ids(got)}] ≠ [${ids(want)}]`);
  for (const w of want) {
    const g = got.find((x) => x.id === w.id);
    if (!g) continue;
    if (g.value !== w.value || g.current !== w.current) out.push(`${c.name} ${w.id}: value ${g.value} current ${g.current} ≠ ${w.value} ${w.current}`);
    if ([...g.paths].sort().join('|') !== [...w.paths].sort().join('|')) out.push(`${c.name} ${w.id}: rows ${g.paths.join(', ')} ≠ ${w.paths.join(', ')}`);
    const rs = (lanes.find((l) => String(l.id).normalize('NFC') === w.id)?.cards ?? []).map((k: any) => k.row as number);
    if (rs.some((r: number, i: number) => i > 0 && r < rs[i - 1])) out.push(`${c.name} ${w.id}: the rows keep the sort order inside the group`);
  }
  for (const l of lanes ?? []) {
    if (l.id !== 'none' && (l.kind !== 'date' || l.dropTarget !== false)) out.push(`${c.name} ${l.id}: kind date, no drop target (D-2681)`);
  }
  return out;
}
/** Compares `groupHeader` with the corpus headers of a case (every lane but `none`). */
function headerProblems(m: Mod, c: Case): string[] {
  const out: string[] = [];
  for (const l of c.lanes) {
    if (l.id === 'none') continue;
    const h = call(`groupHeader(${l.id})`, () => m.groupHeader({ id: l.id, value: l.value, current: l.current }, c.per, { today: TODAY, weekStart: c.weekStart })) as Header;
    const got = { badge: h?.badge ?? null, text: h?.text };
    if (JSON.stringify(got) !== JSON.stringify(l.header)) out.push(`${c.name} ${l.id}: ${JSON.stringify(got)} ≠ ${JSON.stringify(l.header)}`);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ DTO builders

const lane = (id: string, cards: number[], current = false) => ({
  id, kind: id === 'none' ? 'none' : 'date', value: id === 'none' ? null : `${id.split(':')[1]}${id.startsWith('month:') ? '-01' : id.startsWith('year:') ? '-01-01' : ''}`, label: '',
  color: null, target: null, excluded: false, dropTarget: false, cards: cards.map((row) => ({ row, raw: [] })), days: [], doneWithin: null, current,
});
const row = (title: string) => ({ path: `Books/${title}.md`, id: null, title, type: 'book', values: {}, links: [] });
const qdef = (o: Record<string, unknown> = {}) => ({
  title: 'Výborné knihy', types: ['book'], match: 'all', filters: [], sort: [{ by: 'title', order: 'asc' }], limit: 50, view: 'table', groupBy: null, groupPeriod: false,
  groupNone: false, groupPer: null, lanes: 'columns', laneOrder: null, columns: ['author', 'status', 'finished'], doneLane: null, ...o,
});
const usage = (own: Record<string, unknown>, eff: Record<string, unknown>) => ({
  kind: 'tab', own: { sort: null, columns: null, view: null, group: null, lanes: null, laneOrder: null, widths: null, ...own }, broken: [],
  sort: [{ by: 'title', order: 'asc' }], columns: ['author', 'status', 'finished'], view: 'table', groupBy: null, groupPeriod: false, groupPer: null, lanes: 'columns', laneOrder: null, widths: [], ...eff,
});
const result = (u: unknown, group: unknown, rows: unknown[]) => ({
  form: 'reference', name: 'Výborné knihy', lookup: 'ok', line: null, def: qdef(), state: 'ok', broken: [], targets: [], usesRelative: false, rows, indexReady: true, group, usage: u,
});
const ROWS3 = [row('Cizí přístavy'), row('Čarovná mapa'), row('Mapa bez severu')];
/** The base `Výborné knihy` tab after `Group` › `Finished` › `Week` (AC-52 step 3). */
const WEEK = result(
  usage({ group: { none: false, key: 'finished', period: false, per: 'week' } }, { groupBy: 'finished', groupPer: 'week' }),
  { key: 'finished', kind: 'date', per: 'week', multiple: false, name: 'Finished', dateTime: false, lanes: [lane('week:2026-11-16', [], true), lane('week:2026-10-12', [2]), lane('week:2026-08-03', [0, 1])] },
  ROWS3,
);
/** Zobrazení block 5's plain `group_by: finished` (D-2679: per month, no `per` written). */
const PLAIN = result(
  usage({ group: { none: false, key: 'finished', period: false } }, { groupBy: 'finished', groupPer: null }),
  { key: 'finished', kind: 'date', per: 'month', multiple: false, name: 'Finished', dateTime: false, lanes: [lane('month:2026-11', [], true), lane('month:2026-10', [2]), lane('month:2026-08', [0, 1])] },
  ROWS3,
);
const proj = (g: any) => (g === null || g === undefined ? g ?? null : { key: g.key, period: g.period, per: g.per ?? null });

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-52

test('fr_qry_05_ac52_group_menu_dates_and_periods', async () => {
  const m = await display(['groupChoices', 'groupName', 'effectiveGrouping']);
  const shape = (cs: any[]) => cs.map((c) => [c.key, c.date === true, c.date === true ? c.per ?? null : undefined]);
  // R239: None; Select, multi-select and relation; Tags; then the dates (Date and Date-time in schema order, Created, Modified).
  assert.deepEqual(shape(m.groupChoices(BOOK, ['book'])), [
    [null, false, undefined], ['author', false, undefined], ['status', false, undefined], ['rating', false, undefined], ['genres', false, undefined], ['tags', false, undefined],
    ['finished', true, null], ['created', true, null], ['modified', true, null],
  ], '(1) Book: None, Author, Status, Rating, Genres, Tags, then Dates: Finished, Created, Modified, each a date choice with no period of its own');
  assert.equal(m.groupChoices(BOOK, ['book']).filter((c: any) => c.date === true).every((c: any) => c.period === false), true, '(1) a date choice isn\'t Schedule by itself');
  assert.deepEqual(shape(m.groupChoices(BOOK, ['book', 'autor'])), [[null, false, undefined], ['tags', false, undefined], ['created', true, null], ['modified', true, null]],
    '(7) a view over [book, autor]: None, Tags, Dates: Created, Modified');
  assert.deepEqual(shape(m.groupChoices(AUTOR, ['autor'])), [[null, false, undefined], ['tags', false, undefined], ['created', true, null], ['modified', true, null]], 'Autor: Created, Modified');
  // Names (R239): `<Name> · Schedule`, `<Name> · Day` … `<Name> · Year`; other groupings keep their name.
  assert.equal(m.groupName({ id: 'x', key: 'finished', period: true, per: null, date: true }, BOOK), 'Finished · Schedule', 'Schedule');
  for (const [per, word] of [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']] as const) {
    assert.equal(m.groupName({ id: 'x', key: 'finished', period: false, per, date: true }, BOOK), `Finished · ${word}`, `per ${per}`);
  }
  assert.equal(m.groupName({ id: 'x', key: 'modified', period: false, per: 'week', date: true }, BOOK), 'Modified · Week', 'Modified per week');
  assert.equal(m.groupName({ id: 'status', key: 'status', period: false }, BOOK), 'Status', 'an attribute keeps its name');
  // The effective grouping carries the period; a plain date key reads as per month (D-2679).
  assert.deepEqual(proj(m.effectiveGrouping(WEEK)), { key: 'finished', period: false, per: 'week' }, '(3) per week');
  assert.deepEqual(proj(m.effectiveGrouping(PLAIN)), { key: 'finished', period: false, per: 'month' }, 'a plain `group_by: finished` is per month');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-53

test('fr_qry_05_ac53_month_and_year_groups_in_a_table', async () => {
  const h = await dates(['groupHeader', 'dateLanes']);
  const bad: string[] = [];
  for (const n of ['finished-month-desc', 'finished-year-desc', 'finished-month-asc']) bad.push(...headerProblems(h, caseOf(n)), ...twinProblems(h, caseOf(n)));
  assert.deepEqual(bad, [], 'R241\'s month and year groups and R240\'s headers (`This month` · `November 2026`, `October 2026`, `This year` · `2026`, `2025`)');
  // R240: an invalid date goes to `No <Name>`; the current month is there with no rows.
  const odd = call('dateLanes(invalid)', () => h.dateLanes([{ row: 0, value: '2026-02-30' }, { row: 1, value: 'brzy' }, { row: 2, value: '2026-10-12' }], 'month', false, { today: TODAY, zone: ZONE, weekStart: 1 }, false)) as any[];
  assert.deepEqual((odd ?? []).map((l) => [l.id, (l.cards ?? []).map((k: any) => k.row), l.current === true]), [['month:2026-11', [], true], ['month:2026-10', [2], false], ['none', [0, 1], false]],
    'invalid dates in No Finished; the current month shown empty');
  // The group model of a grouped Table keeps the current period with 0 rows (D-2682) and gives date groups no grip (D-2681).
  const m = await display(['groupModel']);
  const g = m.groupModel(PLAIN, 'table').map((x: any) => [x.id, x.count, x.rows, x.grip]);
  assert.deepEqual(g, [['month:2026-11', 0, [], false], ['month:2026-10', 1, [2], false], ['month:2026-08', 2, [0, 1], false]], 'block 5 per month: the current month with 0, no grips');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-54

test('fr_qry_05_ac54_day_and_week_groups_on_a_date_time', async () => {
  const h = await dates(['groupHeader', 'rowDateText', 'dateLanes']);
  const bad: string[] = [];
  for (const n of ['modified-day-desc', 'modified-week-desc', 'modified-week-desc-sunday', 'modified-month-desc', 'modified-year-desc', 'modified-day-desc-midnight']) {
    bad.push(...headerProblems(h, caseOf(n)), ...twinProblems(h, caseOf(n)));
  }
  assert.deepEqual(bad, [], 'R241\'s day, week (Monday and Sunday starts), month and year groups by Modified, and R240\'s headers');
  // (1) Day groups on a date-time show the time in the grouping column; other periods and plain dates keep the cell's text.
  const rt = (v: string, per: Per, dt: boolean) => call(`rowDateText(${v}, ${per})`, () => h.rowDateText(v, per, dt, ZONE));
  assert.equal(rt('2026-11-18T22:00:00+01:00', 'day', true), '22:00', '(1) Noční vlak in Wed 18 Nov: 22:00');
  assert.equal(rt('2026-11-16T08:00:00+01:00', 'day', true), '08:00', '(1) Dům u řeky: 08:00');
  assert.equal(rt('2026-11-18T23:30:00Z', 'day', true), '00:30', '(4) 23:30 UTC is 00:30 in Prague');
  assert.equal(rt('2026-11-18T22:00:00+01:00', 'week', true), null, 'per week: the cell\'s own text (AP-2138)');
  assert.equal(rt('2026-10-12', 'day', false), null, 'a Date per day: the cell\'s own text');
  // (2) The current week drops its number; (3) a Sunday start numbers the week by its Monday (AP-2134).
  const hd = (id: string, value: string, current: boolean, per: Per, weekStart: number) => call(`groupHeader(${id})`, () => h.groupHeader({ id, value, current }, per, { today: TODAY, weekStart }));
  assert.deepEqual(hd('week:2026-11-16', '2026-11-16', true, 'week', 1), { badge: 'This week', text: '16 – 22 Nov' }, '(2) This week · 16 – 22 Nov, no number');
  assert.deepEqual(hd('week:2026-11-15', '2026-11-15', true, 'week', 0), { badge: 'This week', text: '15 – 21 Nov' }, '(3) Sunday start: This week · 15 – 21 Nov');
  assert.deepEqual(hd('week:2026-11-08', '2026-11-08', false, 'week', 0), { badge: null, text: '8 – 14 Nov · week 46' }, '(3) 8 – 14 Nov, numbered by its Monday 9 Nov (week 46)');
  assert.deepEqual(hd('day:2026-11-19', '2026-11-19', true, 'day', 1), { badge: 'Today', text: 'Thu 19 Nov' }, '(1) Today · Thu 19 Nov');
  assert.deepEqual(hd('day:2025-12-02', '2025-12-02', false, 'day', 1), { badge: null, text: 'Tue 2 Dec 2025' }, 'another year adds it');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-39

test('fr_typ_09_ac39_all_plural_keeps_the_period', async () => {
  const m = await display(['allViewOf', 'allDef', 'writeRoute']);
  const old = { view: 'table', groupBy: 'finished', groupPeriod: false, lanes: 'columns' };
  const st = { view: 'table', groupBy: 'finished', groupPeriod: false, groupPer: 'year', lanes: 'columns' };
  assert.deepEqual(m.allViewOf({ version: 1, allView: { book: st } }, 'book'), st, 'allView.book keeps groupPer');
  const o = m.allViewOf({ version: 1, allView: { book: old } }, 'book');
  assert.deepEqual({ ...o, groupPer: o?.groupPer ?? null }, { ...old, groupPer: null }, 'an older ui-state.json without groupPer reads as no period (§49.2)');
  const d0 = m.allDef(BOOK, old, [{ by: 'modified', order: 'desc' }]);
  assert.equal(d0.groupPer ?? null, null, 'so its def has no groupPer and groups per month (D-2679)');
  const d = m.allDef(BOOK, st, [{ by: 'modified', order: 'desc' }]);
  assert.deepEqual({ groupBy: d.groupBy, groupPeriod: d.groupPeriod, groupPer: d.groupPer ?? null }, { groupBy: 'finished', groupPeriod: false, groupPer: 'year' }, 'allDef runs Finished per year');
  assert.equal(m.writeRoute('all'), 'thisMac', 'All Books writes ui-state.json, never the vault');
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-30

const KEYS: [string, Record<string, string | number>, string][] = [
  ['group.dates', {}, 'Dates'], ['group.perHeading', { attribute: 'Finished' }, 'Finished by'], ['group.per.period', {}, 'Schedule'], ['group.per.day', {}, 'Day'],
  ['group.per.week', {}, 'Week'], ['group.per.month', {}, 'Month'], ['group.per.year', {}, 'Year'],
  ['group.perTitle', { attribute: 'Finished', period: 'month' }, 'Group by Finished, per month'], ['group.scheduleTitle', { attribute: 'Finished' }, 'Group by Finished, Schedule'],
  ['group.nameSchedule', { attribute: 'Due date' }, 'Due date · Schedule'], ['group.namePer', { attribute: 'Finished', period: 'Month' }, 'Finished · Month'],
  ['group.badge.day', {}, 'Today'], ['group.badge.week', {}, 'This week'], ['group.badge.month', {}, 'This month'], ['group.badge.year', {}, 'This year'],
  ['group.weekNumber', { n: 46 }, 'week 46'],
];

test('nfr_oth_02_ac33_date_group_strings', async () => {
  const cat = await load('../ui/src/i18n/catalog.ts', 'ui/src/i18n/catalog.ts');
  const en = cat.en as Record<string, unknown>;
  const bad: string[] = [];
  for (const [key, vars, want] of KEYS) {
    const got = key in en ? cat.t(key, vars) : 'missing';
    if (got !== want) bad.push(`${key} ${JSON.stringify(vars)}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  if ('group.byPeriod' in en) bad.push('group.byPeriod: removed by §50, still in the catalog');
  assert.deepEqual(bad, [], '§50\'s keys with their texts; group.byPeriod gone');
  // Month and weekday names come from the UI language (en-GB), not the region: `cs` still reads `Thu 19 Nov`, `October 2026`.
  const h = await dates(['groupHeader']);
  const hd = (id: string, value: string, current: boolean, per: Per) => call(`groupHeader(${id})`, () => h.groupHeader({ id, value, current }, per, { today: TODAY, weekStart: 1 })) as Header;
  assert.equal(hd('day:2026-11-18', '2026-11-18', false, 'day').text, 'Wed 18 Nov', 'en-GB weekday and month, never `st 18. 11.`');
  assert.equal(hd('month:2026-10', '2026-10-01', false, 'month').text, 'October 2026', 'never `říjen 2026`');
  // The badge words and `week {n}` come from the catalog: the pseudo-locale wraps them, the Intl names stay as they are.
  cat.setCatalog(cat.pseudo(cat.en), 'en-XA');
  assert.equal(hd('month:2026-11', '2026-11-01', true, 'month').badge, '⟦This month⟧', 'the badge from the catalog');
  assert.equal(hd('month:2026-11', '2026-11-01', true, 'month').text, 'November 2026', 'the month name from Intl (en-GB)');
  const w = hd('week:2026-11-09', '2026-11-09', false, 'week').text;
  assert.ok(w.startsWith('9 – 15 Nov') && w.includes('⟦week 46⟧'), `\`week {n}\` from the catalog (${w})`);
  assert.equal(cat.t('group.per.month'), '⟦Month⟧', 'the period words from the catalog');
});
