// Grouping by a date per day, week, month or year, L5 (WebKit + fake core): the Group menu's `Dates` and its period part,
// the toolbar's `Group` button, period groups in a Table, a List and on a Wall (R240's headers, the current period always
// shown and highlighted, `No <Name>` last, no drops, no grips), folds by period id after a relaunch, a block's period in
// its fence, `All <plural>` keeping the period on this Mac, one write per change, both themes and the accessibility of the
// current period. docs/acceptance/views.md part six: FR-QRY-05 AC-52…AC-55, AC-57, FR-TYP-09 AC-39, FR-SYN-06 AC-60,
// FR-UX-05 AC-32, FR-UX-08 AC-32. Interface docs/contracts/v1-views.md part five §50, §51 (DOM: `.menu-heading`,
// `[data-group-key]`, `role="group"` `<Name> by` with `[data-per]` radios, `.group-text`, `data-lane-kind="date"`,
// `.group-current`, `aria-current="date"`, `span.group-badge`, `.group-value`, Wall lanes `[data-current]`), part four
// §42.1 (headers, chevrons, lanes) and §43.1 (`__TEGG_TEST__.groups()`). Golden groups: the L3 corpus
// tests/fixtures/queries-files/expected-date-groups.json (R241); expected bytes
// tests/fixtures/queries-files/expected/views-date-groups/. Fixtures: the base tests/fixtures/vaults/views/, the overlay
// views-display/ (Zobrazení) or views-date-groups/ (AC-54 step 4). Clock 2026-11-19T10:00:00+01:00, Europe/Prague, region
// `cs`. Written from the ACs and the contract only (D-61). Lookups go through `must` and `eventually` (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BOOK_YML, Q, REPO, ZOB, allTab, block, board, card, click, displayButton, displayVault, drag, eventually, fileText, fileWhen, groupButton, groupChevron, groupMenu, groupsHook,
  groupsIn, lane, laneGrip, lanes, liveRegion, must, noteRoute, openGroup, original, panelOf, runCommand, rx, seen, selectTab, sleep, startViews, swap, tab, typeRoute, uiState,
  viewsVault, writes, writtenPaths, type FakeCoreHandle,
} from './views-display-helpers';
import { axeContrast } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague' });
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
const tabRoot = (page: Page) => panelOf(page);
const EXP = (rel: string) => readFileSync(join(REPO, 'tests/fixtures/queries-files/expected/views-date-groups', rel), 'utf8');
const MIDNIGHT = readFileSync(join(REPO, 'tests/fixtures/vaults/views-date-groups/Books/Půlnoční vlak.md'), 'utf8');
const minusModified = (t: string | undefined) => (t ?? '').replace(/^modified: .*$/m, '');
type GoldenLane = { id: string; value: string | null; current: boolean; header: { badge: string | null; text: string } | null; paths: string[] };
const CORPUS = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-date-groups.json'), 'utf8')) as { cases: { name: string; lanes: GoldenLane[] }[] };
function golden(name: string): GoldenLane[] {
  const c = CORPUS.cases.find((x) => x.name === name);
  assert.ok(c, `setup: corpus case ${name}`);
  return c!.lanes;
}
const idsOf = (ls: { id: string }[]) => ls.map((l) => l.id);
const countsOf = (ls: GoldenLane[]) => ls.map((l) => [l.id, l.paths.length]);

// ------------------------------------------------------------------------------------------------ probes

/** The Group menu's main entries in DOM order: headings as `# <text>`, radios as [text, checked]; the period part left out. */
async function menuEntries(page: Page): Promise<(string | [string, boolean])[]> {
  return groupMenu(page).first().evaluate((m) => ([...m.querySelectorAll('.menu-heading, [role="menuitemradio"]')] as HTMLElement[])
    .filter((x) => !x.hasAttribute('data-per') && !x.hasAttribute('data-lanes-choice') && !x.closest('[role="group"]'))
    .map((x) => {
      const text = (x.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
      return x.classList.contains('menu-heading') ? `# ${text}` : [text, x.getAttribute('aria-checked') === 'true'] as [string, boolean];
    })).catch(() => []);
}
/** The period part `<Name> by`: its radios as [data-per, text, checked]. */
const perPart = (page: Page, name: string) => groupMenu(page).getByRole('group', { name: rx(`${name} by`) });
async function perRadios(page: Page, name: string): Promise<[string, string, boolean][]> {
  return perPart(page, name).first().evaluate((g) => ([...g.querySelectorAll('[role="menuitemradio"][data-per]')] as HTMLElement[]).map((x) => [
    x.getAttribute('data-per') ?? '', (x.innerText ?? '').replace(/\s+/g, ' ').trim(), x.getAttribute('aria-checked') === 'true',
  ] as [string, string, boolean])).catch(() => []);
}
const dateChoice = (page: Page, key: string) => groupMenu(page).locator(`[role="menuitemradio"][data-group-key="${key}"]:not([data-per])`);
const perChoice = (page: Page, name: string, per: string) => perPart(page, name).locator(`[role="menuitemradio"][data-per="${per}"]`);
/** Opens the Group menu and chooses a date entry, or a period of `<Name> by`. */
async function chooseDate(page: Page, scope: Locator, key: string) {
  await openGroup(page, scope);
  await click(dateChoice(page, key), `Group › ${key}`);
}
async function choosePer(page: Page, scope: Locator, name: string, per: string) {
  await openGroup(page, scope);
  await click(perChoice(page, name, per), `Group › ${name} by › ${per}`);
}
/** The toolbar's Group button: its visible period word, title and accessible name. */
async function groupButtonState(scope: Locator): Promise<[string, string | null, string | null]> {
  const b = groupButton(scope).first();
  return [flat(await b.locator('.group-text').innerText({ timeout: 2000 }).catch(() => '')), await b.getAttribute('title', { timeout: 2000 }).catch(() => null), await b.getAttribute('aria-label', { timeout: 2000 }).catch(() => null)];
}
type Head = { id: string; kind: string | null; current: string | null; cls: boolean; badge: string | null; value: string; folded: boolean; grip: number; chevron: string | null };
/** The group headers of a grouped Table or List in DOM order. */
async function headers(scope: Locator): Promise<Head[]> {
  return scope.first().evaluate((el) => ([...el.querySelectorAll('.group-header[data-group-id]')] as HTMLElement[]).map((h) => ({
    id: (h.getAttribute('data-group-id') ?? '').normalize('NFC'), kind: h.getAttribute('data-lane-kind'), current: h.getAttribute('aria-current'), cls: h.classList.contains('group-current'),
    badge: (h.querySelector('.group-badge') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? null,
    value: ((h.querySelector('.group-value') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'),
    folded: h.hasAttribute('data-folded'), grip: h.querySelectorAll('[data-command="group.drag"]').length,
    chevron: h.querySelector('button.group-chevron')?.getAttribute('aria-label') ?? null,
  }))).catch(() => []);
}
const headersAre = (scope: Locator, ok: (h: Head[]) => boolean, ms = 3000) => eventually(() => headers(scope), ok, ms);
/** `__TEGG_TEST__.groups()` of the first grouped Table or List: [id, count]. */
async function hookCounts(page: Page): Promise<[string, number][]> {
  const g = await eventually(() => groupsHook(page), (h) => !!h?.length, 3000);
  return (g?.[0]?.groups ?? []).map((x) => [x.id.normalize('NFC'), x.count] as [string, number]);
}
/** Compares the headers with the golden lanes: ids in order, the current lane's state, the header words. */
function headerProblems(h: Head[], want: GoldenLane[]): string[] {
  const out: string[] = [];
  if (idsOf(h).join(', ') !== idsOf(want).join(', ')) out.push(`groups [${idsOf(h).join(', ')}] ≠ [${idsOf(want).join(', ')}]`);
  for (const w of want) {
    const x = h.find((y) => y.id === w.id);
    if (!x) continue;
    if (w.id !== 'none' && x.kind !== 'date') out.push(`${w.id}: data-lane-kind ${x.kind}`);
    if (x.grip !== 0) out.push(`${w.id}: a grip (D-2681: none)`);
    if (w.current !== (x.current === 'date') || w.current !== x.cls) out.push(`${w.id}: aria-current ${x.current}, group-current ${x.cls}`);
    if (w.header && (x.badge !== w.header.badge || x.value !== w.header.text)) out.push(`${w.id}: [${x.badge}] ${x.value} ≠ [${w.header.badge}] ${w.header.text}`);
  }
  return out;
}
/** All Books's machine-local state (FR-TYP-09): a Table grouped by `key` per `per`, sorted by `key` ↓ (or ↑). */
const allUi = (key: string, per: string, o: { view?: string; order?: 'asc' | 'desc'; extra?: Record<string, unknown> } = {}) => ({
  typeSort: { book: [{ by: key, order: o.order ?? 'desc' }] },
  allView: { book: { view: o.view ?? 'table', groupBy: key, groupPeriod: false, groupPer: per, lanes: 'columns' } },
  ...(o.extra ?? {}),
});
async function openAll(page: Page, o: { ui?: Record<string, unknown>; uiState?: unknown; vault?: ReturnType<typeof viewsVault> } = {}): Promise<FakeCoreHandle> {
  const core = await startViews(page, { route: typeRoute('book'), ...(o.uiState ? { uiState: o.uiState as any } : { ui: o.ui ?? {} }), ...(o.vault ? { vault: o.vault } : {}) });
  await must(allTab(page), 'All Books', 8000);
  await click(allTab(page), 'All Books');
  return core;
}
/** The text of a Table row (all its cells). */
const rowText = (scope: Locator, path: string) => scope.locator(`tr[data-query-result="${path.normalize('NFC')}"]`).first().innerText({ timeout: 2000 }).then(flat).catch(() => '');

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-52

/** AC-52 steps 2…6 on the base `Výborné knihy` tab; `each` runs after every write with the expected file. */
async function tour(page: Page, core: FakeCoreHandle, each: (file: string) => Promise<void>) {
  const steps: [() => Promise<void>, string][] = [
    [() => chooseDate(page, tabRoot(page), 'finished'), 'types/book-vyborne-group-finished-month.yml'],
    [() => choosePer(page, tabRoot(page), 'Finished', 'week'), 'types/book-vyborne-group-finished-week.yml'],
    [() => chooseDate(page, tabRoot(page), 'modified'), 'types/book-vyborne-group-modified-week.yml'],
    [() => choosePer(page, tabRoot(page), 'Modified', 'period'), 'types/book-vyborne-group-modified-period.yml'],
    [() => choosePer(page, tabRoot(page), 'Modified', 'day'), 'types/book-vyborne-group-modified-day.yml'],
  ];
  for (const [act, file] of steps) {
    await act();
    const want = EXP(file);
    assert.equal(await fileWhen(core, BOOK_YML, (t) => t === want), want, `${file}: only the item's group_by line`);
    await each(file);
  }
}

test('fr_qry_05_ac52_group_menu_dates_and_periods', async ({ page }) => {
  const core = await startViews(page, { route: typeRoute('book') });
  await must(tab(page, Q.vyb), 'tab Výborné knihy', 8000);
  await selectTab(page, Q.vyb);
  // (1) The menu: None (checked), the attributes, Tags, then `Dates`; no period part.
  await openGroup(page, tabRoot(page));
  assert.deepEqual(await menuEntries(page), [['None', true], ['Author', false], ['Status', false], ['Rating', false], ['Genres', false], ['Tags', false], '# Dates', ['Finished', false], ['Created', false], ['Modified', false]],
    '(1) None, Author, Status, Rating, Genres, Tags, heading Dates, Finished, Created, Modified');
  assert.equal(await groupMenu(page).locator('[role="menuitemradio"][data-per]').count(), 0, '(1) no `Finished by` part');
  await page.keyboard.press('Escape');
  // (2) Finished: per month; the button reads Month.
  await chooseDate(page, tabRoot(page), 'finished');
  const m = EXP('types/book-vyborne-group-finished-month.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === m), m, '(2) line 13 → the block list with `    group_by: { finished: month }`');
  assert.deepEqual(await eventually(() => groupButtonState(tabRoot(page)), (s) => s[0] === 'Month'), ['Month', 'Group by Finished, per month', 'Group by Finished, per month'], '(2) the button reads Month; title and name per R239');
  // (3) `Finished by` with Month checked; Week replaces only that line.
  await openGroup(page, tabRoot(page));
  assert.deepEqual(await perRadios(page, 'Finished'), [['period', 'Schedule', false], ['day', 'Day', false], ['week', 'Week', false], ['month', 'Month', true], ['year', 'Year', false]], '(3) Finished by: Schedule · Day · Week · Month · Year, Month checked');
  assert.equal(((await menuEntries(page)).find((e) => Array.isArray(e) && e[0] === 'Finished') as [string, boolean] | undefined)?.[1], true, '(3) Finished checked under Dates');
  await click(perChoice(page, 'Finished', 'week'), 'Week');
  const w = EXP('types/book-vyborne-group-finished-week.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === w), w, '(3) `    group_by: { finished: week }`');
  // (4) Modified keeps the period.
  await chooseDate(page, tabRoot(page), 'modified');
  const mw = EXP('types/book-vyborne-group-modified-week.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === mw), mw, '(4) `    group_by: { modified: week }`');
  assert.deepEqual(await eventually(() => groupButtonState(tabRoot(page)), (s) => s[0] === 'Week'), ['Week', 'Group by Modified, per week', 'Group by Modified, per week'], '(4) Week');
  // (5) Schedule draws part three's Schedule lanes; then Day.
  await choosePer(page, tabRoot(page), 'Modified', 'period');
  const mp = EXP('types/book-vyborne-group-modified-period.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === mp), mp, '(5) `    group_by: { modified: period }`');
  const sched = await eventually(() => groupsIn(tabRoot(page)), (g) => g.length > 0 && g.every((x) => x.id.startsWith('period:') || x.id === 'none' || x.id === 'done'));
  assert.deepEqual(sched.map((x) => [x.id, x.rows.length]), [['period:today', 3]], '(5) Schedule: Today & earlier 3 (part three\'s lanes)');
  assert.deepEqual(await groupButtonState(tabRoot(page)), ['Schedule', 'Group by Modified, Schedule', 'Group by Modified, Schedule'], '(5) Schedule');
  await choosePer(page, tabRoot(page), 'Modified', 'day');
  const md = EXP('types/book-vyborne-group-modified-day.yml');
  assert.equal(await fileWhen(core, BOOK_YML, (t) => t === md), md, '(5) `    group_by: { modified: day }`');
  // (6) The checked period again writes nothing.
  const n = (await writtenPaths(core)).length;
  await choosePer(page, tabRoot(page), 'Modified', 'day');
  await sleep(300);
  assert.equal((await writtenPaths(core)).length, n, '(6) the checked period writes nothing');
});

test('fr_qry_05_ac52_group_menu_dates_and_periods_several_types', async ({ page }) => {
  const vault = viewsVault((f) => { f[BOOK_YML] = swap(f[BOOK_YML], 'views: [Rozečtené, Přečtené 2026, Výborné knihy]\n', 'views: [Rozečtené, Přečtené 2026, Výborné knihy, Knihy a autoři]\n'); });
  await startViews(page, { route: typeRoute('book'), vault });
  await must(tab(page, 'Knihy a autoři'), 'tab Knihy a autoři', 8000);
  await selectTab(page, 'Knihy a autoři');
  await openGroup(page, tabRoot(page));
  assert.deepEqual(await menuEntries(page), [['None', true], ['Tags', false], '# Dates', ['Created', false], ['Modified', false]], '(7) a view over [book, autor]: None, Tags, Dates: Created, Modified');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-53

test('fr_qry_05_ac53_month_and_year_groups_in_a_table', async ({ page }) => {
  await openAll(page, { ui: allUi('finished', 'month') });
  const want = golden('finished-month-desc');
  const h = await headersAre(tabRoot(page), (x) => x.length === want.length);
  assert.deepEqual(headerProblems(h, want), [], 'R241: All Books per month, Finished ↓ (This month · November 2026 first, No Finished last)');
  assert.deepEqual(await hookCounts(page), countsOf(want), 'the counts: This month 0, October 1, September 1, August 2, June 2, March 1, January 1, December 2025 1, No Finished 8');
  const g = await groupsIn(tabRoot(page));
  for (const w of want) assert.deepEqual([...(g.find((x) => x.id === w.id)?.rows ?? [])].sort(), [...w.paths].sort(), `${w.id}: its rows`);
  assert.deepEqual(g.find((x) => x.id === 'month:2026-08')?.rows, ['Books/Cizí přístavy.md', 'Books/Čarovná mapa.md'], 'August: sorted inside the group');
  // Per year through `Finished by` › `Year`.
  await choosePer(page, tabRoot(page), 'Finished', 'year');
  const y = golden('finished-year-desc');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === y.length), y), [], 'R241: This year · 2026, 2025, No Finished');
  assert.deepEqual(await hookCounts(page), countsOf(y), 'This year 8, 2025 1, No Finished 8');
  // Finished ↑: oldest first, the current month after October, No Finished last.
  await page.goto('about:blank');
  await openAll(page, { ui: allUi('finished', 'month', { order: 'asc' }) });
  const a = golden('finished-month-asc');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === a.length), a), [], 'R241: December 2025 … October 2026, then This month · November 2026, then No Finished');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-54

test('fr_qry_05_ac54_day_and_week_groups_on_a_date_time', async ({ page }) => {
  await openAll(page, { ui: allUi('modified', 'day') });
  // (1) Per day: Today shown with 0; Wed 18 Nov's row shows 22:00 in the Modified column.
  const d = golden('modified-day-desc');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === d.length), d), [], '(1) R241: Today · Thu 19 Nov … Tue 2 Dec 2025, no No Modified');
  assert.deepEqual(await hookCounts(page), countsOf(d), '(1) the counts');
  assert.match(await rowText(tabRoot(page), 'Books/Noční vlak.md'), /\b22:00\b/, '(1) Noční vlak: 22:00 in the Modified column');
  assert.match(await rowText(tabRoot(page), 'Books/Účetní ze Žižkova.md'), /\b19:00\b/, '(1) Účetní ze Žižkova: 19:00');
  // (2) Per week: the current header without its number.
  await choosePer(page, tabRoot(page), 'Modified', 'week');
  const w = golden('modified-week-desc');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === w.length), w), [], '(2) R241: This week · 16 – 22 Nov, 9 – 15 Nov · week 46 …');
  assert.deepEqual(await hookCounts(page), countsOf(w), '(2) the counts');
  // D-2686: a Week, Month or Year group keeps the cell's own date-time text (the time too); only Day shows the time alone.
  assert.match(await rowText(tabRoot(page), 'Books/Noční vlak.md'), /18\. 11\. 2026/, '(2) per week the row keeps its own date-time text');
  // (3) First day of week: Sunday.
  await page.goto('about:blank');
  await openAll(page, { ui: allUi('modified', 'week', { extra: { dateTime: { date: 'region', time: 'region', week: 'sunday' } } }) });
  const s = await headersAre(tabRoot(page), (x) => x.length >= 2 && x[0].id === 'week:2026-11-15');
  assert.deepEqual(s.slice(0, 2).map((x) => [x.id, x.badge, x.value.startsWith('8 – 14 Nov') ? '8 – 14 Nov…' : x.value]), [['week:2026-11-15', 'This week', '15 – 21 Nov'], ['week:2026-11-08', null, '8 – 14 Nov…']], '(3) This week · 15 – 21 Nov, then 8 – 14 Nov');
  assert.deepEqual((await hookCounts(page)).slice(0, 2), [['week:2026-11-15', 3], ['week:2026-11-08', 2]], '(3) 3, then 2 (Světla přístavu, Zápisník z Tater)');
  // (4) A date-time after midnight in Prague, before it in UTC.
  await page.goto('about:blank');
  await openAll(page, { ui: allUi('modified', 'day'), vault: viewsVault((f) => { f['Books/Půlnoční vlak.md'] = MIDNIGHT; }) });
  const m = await eventually(() => groupsIn(tabRoot(page)), (g) => g.length > 0);
  assert.deepEqual(m.slice(0, 2).map((x) => [x.id, x.rows]), [['day:2026-11-19', ['Books/Půlnoční vlak.md']], ['day:2026-11-18', ['Books/Noční vlak.md']]], '(4) Půlnoční vlak in Today, not in Wed 18 Nov');
  assert.match(await rowText(tabRoot(page), 'Books/Půlnoční vlak.md'), /\b00:30\b/, '(4) its row shows 00:30');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-55

test('fr_qry_05_ac55_period_groups_in_a_list_and_on_a_wall', async ({ page }) => {
  const want = golden('finished-month-desc');
  const core = await openAll(page, { ui: allUi('finished', 'month', { view: 'wall' }) });
  // (2) Wall: one lane per group in the same order; the current lane highlighted and empty; No Finished last.
  const b = board(page);
  await must(b, 'the grouped wall', 8000);
  const ls = await eventually(() => lanes(b), (x) => x.length === want.length);
  assert.deepEqual(idsOf(ls), idsOf(want), '(2) the lanes in R241\'s order, No Finished last');
  for (const w of want) assert.deepEqual([...(ls.find((x) => x.id === w.id)?.cards ?? [])].sort(), [...w.paths].sort(), `(2) ${w.id}: its cards`);
  const cur = lane(b, 'month:2026-11');
  assert.equal(await cur.getAttribute('data-current', { timeout: 2000 }).catch(() => null) !== null, true, '(2) the current lane has data-current');
  assert.equal(flat(await cur.locator('.group-badge').first().innerText({ timeout: 2000 }).catch(() => '')), 'This month', '(2) the badge This month');
  assert.equal(await cur.evaluate((e) => e.classList.contains('group-current') || !!e.querySelector('.group-current')).catch(() => false), true, '(2) highlighted');
  assert.equal(await cur.locator('article[data-board-card]').count(), 0, '(2) the hatched empty lane');
  // (3) No drops, no grips, no keyboard moves.
  for (const w of want) assert.equal(await laneGrip(b, w.id).count(), 0, `(3) ${w.id}: no grip`);
  const n = (await writtenPaths(core)).length;
  await drag(page, card(b, 'Books/Mapa bez severu.md'), lane(b, 'month:2026-09'));
  await sleep(300);
  assert.equal((await writtenPaths(core)).length, n, '(3) a drop on another period writes nothing');
  assert.equal(await card(b, 'Books/Mapa bez severu.md', 'month:2026-10').count(), 1, '(3) the card goes back to October 2026');
  const focus = lane(b, 'month:2026-10').locator('button, [tabindex="0"]').first();
  await (await must(focus, 'October 2026\'s header')).focus();
  await page.keyboard.press('Alt+ArrowLeft');
  await page.keyboard.press('Alt+ArrowRight');
  await sleep(300);
  assert.deepEqual(idsOf(await lanes(b)), idsOf(want), '(3) ⌥← / ⌥→ move no lane');
  assert.equal((await writtenPaths(core)).length, n, '(3) and write nothing');
  // (1) List: the same groups and headers as the Table.
  await click(displayButton(tabRoot(page), 'list'), 'List');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === want.length), want), [], '(1) the List: R241\'s groups and R240\'s headers');
  // (4) Folding October 2026 and the current group keeps the highlight; both stay folded after a relaunch.
  await click(groupChevron(tabRoot(page), 'month:2026-10'), 'October 2026\'s chevron');
  await click(groupChevron(tabRoot(page), 'month:2026-11'), 'This month\'s chevron');
  const f = await headersAre(tabRoot(page), (x) => x.filter((y) => y.folded).length === 2);
  assert.deepEqual(f.filter((y) => y.folded).map((y) => y.id), ['month:2026-11', 'month:2026-10'], '(4) both folded');
  const c = f.find((y) => y.id === 'month:2026-11');
  assert.deepEqual([c?.current, c?.cls, c?.badge], ['date', true, 'This month'], '(4) the folded current group stays highlighted');
  const st = await eventually(() => uiState(core), (u) => (u?.usageFolded?.['all:book'] ?? []).length === 2);
  assert.deepEqual([...(st?.usageFolded?.['all:book'] ?? [])].sort(), ['month:2026-10', 'month:2026-11'], '(4) usageFolded["all:book"] by period id');
  assert.deepEqual(await writes(core), [], 'no vault file written');
  await page.goto('about:blank');
  await openAll(page, { uiState: st });
  const again = await headersAre(tabRoot(page), (x) => x.filter((y) => y.folded).length === 2);
  assert.deepEqual(again.filter((y) => y.folded).map((y) => y.id), ['month:2026-11', 'month:2026-10'], '(4) after a relaunch both stay folded');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-57

test('fr_qry_05_ac57_a_blocks_period_and_the_fence', async ({ page }) => {
  const core = await startViews(page, { route: noteRoute(ZOB), vault: displayVault() });
  const b3 = block(page, Q.datum);
  await must(b3, 'Zobrazení block 3', 8000);
  await openGroup(page, b3);
  assert.deepEqual((await perRadios(page, 'Finished')).find((x) => x[2])?.[0], 'period', 'Finished by: Schedule checked');
  await click(perChoice(page, 'Finished', 'year'), 'Finished by › Year');
  const want = EXP('notes/zobrazeni-b3-group-finished-year.md');
  assert.equal(await fileWhen(core, ZOB, (t) => t === want), want, 'one autosave: line 30 → `group_by: { finished: year }`, and modified:');
  assert.deepEqual(await writtenPaths(core), [ZOB], 'only Zobrazení, once');
  const g = await eventually(() => groupsIn(b3), (x) => x.length === 3);
  assert.deepEqual(g.map((x) => [x.id, x.rows.length]), [['year:2026', 8], ['year:2025', 1], ['none', 8]], 'This year · 2026 8, 2025 1, No Finished 8');
  const h = await headers(b3);
  assert.deepEqual([h[0]?.badge, h[0]?.value, h[0]?.current], ['This year', '2026', 'date'], 'the current year highlighted');
  await page.keyboard.press('Meta+z');
  const orig = original(ZOB) ?? displayVault().files[ZOB];
  assert.equal(minusModified(await fileWhen(core, ZOB, (t) => minusModified(t) === minusModified(orig))), minusModified(orig), '⌘Z restores the line');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-39

test('fr_typ_09_ac39_all_plural_keeps_the_period', async ({ page }) => {
  const core = await openAll(page);
  await chooseDate(page, tabRoot(page), 'finished');
  await choosePer(page, tabRoot(page), 'Finished', 'year');
  const want = { view: 'table', groupBy: 'finished', groupPeriod: false, groupPer: 'year', lanes: 'columns' };
  const st = await eventually(() => uiState(core), (u) => u?.allView?.book?.groupPer === 'year');
  assert.deepEqual(st?.allView?.book, want, 'ui-state.json allView.book');
  assert.deepEqual(await writes(core), [], 'no vault file');
  assert.equal(await fileText(core, BOOK_YML), original(BOOK_YML), 'book.yml byte-identical');
  await page.goto('about:blank');
  await openAll(page, { uiState: st });
  const y = golden('finished-year-desc');
  assert.deepEqual(headerProblems(await headersAre(tabRoot(page), (x) => x.length === y.length), y), [], 'after a relaunch: R241\'s year groups');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-60

test('fr_syn_06_ac64_date_group_writes_are_minimal', async ({ page }) => {
  const core = await startViews(page, { route: typeRoute('book') });
  await must(tab(page, Q.vyb), 'tab Výborné knihy', 8000);
  await selectTab(page, Q.vyb);
  let n = (await writtenPaths(core)).length;
  assert.equal(n, 0, 'opening writes nothing');
  await tour(page, core, async (file) => {
    const w = await eventually(() => writtenPaths(core), (x) => x.length === n + 1);
    assert.deepEqual(w.slice(n), [BOOK_YML], `${file}: book.yml once`);
    n = w.length;
  });
  // A choice of the checked date or period writes nothing.
  await chooseDate(page, tabRoot(page), 'modified');
  await choosePer(page, tabRoot(page), 'Modified', 'day');
  await sleep(300);
  assert.equal((await writtenPaths(core)).length, n, 'the checked date and period write nothing');
  assert.deepEqual([...new Set(await writtenPaths(core))], [BOOK_YML], 'no other file');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-32

for (const theme of ['light', 'dark'] as const) {
  test(`fr_ux_05_ac35_current_period_in_both_themes_${theme}`, async ({ page }) => {
    await openAll(page, { ui: { ...allUi('finished', 'month'), theme } });
    const h = await headersAre(tabRoot(page), (x) => x.some((y) => y.cls));
    assert.equal(h.find((y) => y.cls)?.id, 'month:2026-11', `${theme}: the current header`);
    // D-3461 (part seven R279): the current period is its title in the link colour; the tint and the 3 px bar are gone.
    const style = await tabRoot(page).locator('.group-current').first().evaluate((e) => {
      const title = e.querySelector('.group-title') as HTMLElement | null;
      const probe = document.createElement('span');
      probe.style.color = 'var(--link)';
      document.body.appendChild(probe);
      const link = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(e);
      return { title: title ? getComputedStyle(title).color : null, link, shadow: s.boxShadow, border: s.borderLeftWidth };
    }).catch(() => null);
    assert.ok(style && style.title === style.link, `${theme}: the current title in the link colour (${JSON.stringify(style)})`);
    assert.ok(style && !style.shadow.includes('3px') && style.border !== '3px', `${theme}: no 3 px bar (${JSON.stringify(style)})`);
    assert.deepEqual(await axeContrast(page), [], `${theme}: the Table header's tint and badge meet color-contrast`);
    await click(displayButton(tabRoot(page), 'wall'), 'Wall');
    await must(lane(board(page), 'month:2026-11'), 'the current lane', 5000);
    await sleep(300);
    assert.deepEqual(await axeContrast(page), [], `${theme}: the Wall lane's tint and badge meet color-contrast`);
  });
}

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-32

test('fr_ux_08_ac38_current_period_is_announced', async ({ page }) => {
  await openAll(page, { ui: allUi('finished', 'month') });
  const h = await headersAre(tabRoot(page), (x) => x.some((y) => y.id === 'month:2026-11'));
  const c = h.find((y) => y.id === 'month:2026-11');
  assert.equal(c?.current, 'date', 'the current header has aria-current="date"');
  // AC text: `This month, November 2026, 0 books` (the count words as part five's `<count> <plural>`; RT point on the case).
  assert.match(c?.chevron ?? '', /^This month, November 2026, 0 [Bb]ooks$/, `the chevron's name starts with the badge (${c?.chevron})`);
  assert.equal(h.filter((y) => y.current !== null).length, 1, 'only the current header is aria-current');
  // The period radio group `Finished by`, reached with the keyboard from `Group by…`.
  await runCommand(page, 'Group by…');
  assert.ok(await seen(groupMenu(page)), 'Group by… opens the menu');
  assert.equal(await perPart(page, 'Finished').count(), 1, 'a group named `Finished by`');
  let reached = false;
  for (let i = 0; i < 16 && !reached; i++) {
    await page.keyboard.press('ArrowDown');
    reached = await page.evaluate(() => document.activeElement?.hasAttribute('data-per') === true && !!document.activeElement?.closest('[role="group"]'));
  }
  assert.ok(reached, 'the period radios are reached with ↓');
  void liveRegion;
});
