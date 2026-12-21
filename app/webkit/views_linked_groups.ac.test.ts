// Grouping by a linked type, L5 (WebKit + fake core): the Group menu's `Linked object` and its submenu, the toolbar's
// `Group` button, linked lanes on a Wall, a Table and a List (R277's golden lanes), no drops, the bytes of every choice
// (query file, a type file's `views:` entry, `All <plural>` in ui-state only, a query fence), the broken-forms notice,
// live changes and a type rename. docs/acceptance/views.md part eight: FR-QRY-05 AC-63, AC-64, AC-65 (steps 1–4), AC-66,
// AC-67, AC-68, AC-69, AC-70, AC-71, AC-72 (the notice), AC-74, AC-85. Interface docs/contracts/v1-views.md part seven
// §63 (DTO fields), §64 (DOM: `div[role="menuitem"][data-group-linked][aria-haspopup="menu"]` with `.menu-title` and
// `.menu-detail`, the submenu `div[role="menu"][data-popup="group-linked"][aria-label="Linked object"]` with
// `input[type="search"].menu-filter[placeholder="Filter types"]` and `div[role="menuitemradio"][data-group-linked-type]`;
// names `Linked: <Type>` / `Group by Linked: <Type>`; Type settings `<Display> · by Linked: <Type>`), §65 (lane ids
// `linked:<NFC path>`, `none`; no grip, `+` tile or `New <Type> in <lane>`). Golden lanes: the L3 corpus
// tests/fixtures/queries-files/expected-linked-groups.json; expected bytes tests/fixtures/queries-files/expected/linked-grouping/.
// Fixture tests/fixtures/vaults/linked-grouping/ with new-empty/.tegg. Clock 2026-12-21T10:00:00+01:00, Europe/Prague,
// region `cs`. Written from the ACs and the contract only (D-61). Lookups go through `must` and `eventually` (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFixtureVault, type FakeVault } from '../ui/test/fake-core';
import {
  REPO, block, board, card, click, displayButton, drag, eventually, fileText, fileWhen, groupButton, groupMenu, groupsIn, lane, lanes, lanesChoice, main, must,
  noteRoute, openGroup, panelOf, queryRoute, seen, selectTab, sleep, typeRoute, uiState, writtenPaths, allTab, type FakeCoreHandle,
} from './views-display-helpers';
import { startQueries } from './queries-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOW = '2026-12-21T10:00:00+01:00';
const nfc = (s: string) => s.normalize('NFC');
const flat = (s: string | null | undefined) => nfc((s ?? '').replace(/\s+/g, ' ').trim());
const Q = (name: string) => `.tegg/queries/${nfc(name)}.yml`;
const PODLE = 'Podle projektu';
const ZPP = 'Zprávy podle projektu'; // the saved query behind the type/zpráva tab
const ZAU = 'Zprávy a úkoly';
const ZPRAVA_YML = '.tegg/types/zpráva.yml';
const PROJEKT_YML = '.tegg/types/projekt.yml';
const P = {
  P1: 'Projekty/Čajovna.md', P2: 'Projekty/Apartmán.md', P3: 'Projekty/Cesta.md', Z1: 'Zprávy/Nabídka.md', Z2: 'Zprávy/Faktura.md', Z3: 'Zprávy/Bez projektu.md',
  S1: 'Schůzky/Porada.md', S2: 'Schůzky/Do koše.md', T1: 'Tasks/Objednat čaj.md', T2: 'Tasks/Zaplatit zálohu.md', Q2: 'Quick Notes/Jen štítek.md', PG: 'Pages/Přehled.md',
} as const;
const lid = (path: string) => `linked:${nfc(path)}`;
const EXP = (rel: string) => readFileSync(join(REPO, 'tests/fixtures/queries-files/expected/linked-grouping', rel), 'utf8');
const FX = (rel: string) => readFileSync(join(REPO, 'tests/fixtures/vaults/linked-grouping', rel), 'utf8');
const stamped = (t: string) => t.replace(/^modified: .*$/m, `modified: ${NOW}`);
type GLane = { id: string; paths: string[] };
const CORPUS = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/queries-files/expected-linked-groups.json'), 'utf8')) as { cases: { name: string; lanes: GLane[] }[] };
function golden(name: string): GLane[] {
  const c = CORPUS.cases.find((x) => x.name === name);
  assert.ok(c, `setup: corpus case ${name}`);
  return c!.lanes.map((l) => ({ id: l.id, paths: l.paths }));
}

/** The linked-grouping fixture plus new-empty/.tegg (README excluded), then `edit`. */
function linkedVault(edit?: (f: Record<string, string>) => void): FakeVault {
  const v = { ...loadFixtureVault('tests/fixtures/vaults/linked-grouping', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Propojení' };
  delete v.files['README.md'];
  edit?.(v.files);
  return v;
}
const ui = (extra: Record<string, unknown> = {}) =>
  ({ version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 }, ...extra }) as any;
async function startLinked(page: Page, o: { route?: string; vault?: FakeVault; region?: string; ui?: Record<string, unknown> } = {}): Promise<FakeCoreHandle> {
  await page.setViewportSize({ width: 1440, height: 900 });
  return startQueries(page, { now: NOW, route: o.route, region: o.region, vault: o.vault ?? linkedVault(), vaultPath: '/fake/Propojení', uiState: ui(o.ui ?? {}) });
}

// ------------------------------------------------------------------------------------------------ probes

const linkedItem = (page: Page) => groupMenu(page).locator('div[role="menuitem"][data-group-linked]');
const submenu = (page: Page) => page.locator('div[role="menu"][data-popup="group-linked"]');
const subFilter = (page: Page) => submenu(page).locator('input[type="search"].menu-filter');
const typeRadio = (page: Page, key: string) => submenu(page).locator(`div[role="menuitemradio"][data-group-linked-type="${nfc(key)}"]`);
async function radios(page: Page): Promise<{ key: string; text: string; checked: boolean }[]> {
  return submenu(page).first().evaluate((m) => ([...m.querySelectorAll('div[role="menuitemradio"][data-group-linked-type]')] as HTMLElement[])
    .filter((x) => x.offsetParent !== null)
    .map((x) => ({ key: (x.getAttribute('data-group-linked-type') ?? '').normalize('NFC'), text: (x.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), checked: x.getAttribute('aria-checked') === 'true' }))).catch(() => []);
}
/** The Group menu's top-level entries in DOM order (headings as `# <text>`), the Lanes part left out. */
async function menuEntries(page: Page): Promise<string[]> {
  return groupMenu(page).first().evaluate((m) => ([...m.querySelectorAll('.menu-heading, [role="menuitemradio"], [role="menuitem"][data-group-linked]')] as HTMLElement[])
    .filter((x) => !x.closest('[data-popup="group-linked"]') && !x.hasAttribute('data-lanes-choice') && !x.hasAttribute('data-per') && !x.closest('[role="group"]'))
    .map((x) => {
      const text = ((x.querySelector('.menu-title') as HTMLElement | null)?.innerText ?? x.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
      return x.classList.contains('menu-heading') ? `# ${text}` : text;
    })).catch(() => []);
}
async function openLinked(page: Page, scope: Locator) {
  await openGroup(page, scope);
  const item = await must(linkedItem(page), 'menu item `Linked object` (§64)');
  await item.focus();
  await page.keyboard.press('ArrowRight');
  await must(submenu(page), 'submenu `Linked object`');
}
async function chooseLinked(page: Page, scope: Locator, key: string) {
  await openLinked(page, scope);
  await click(typeRadio(page, key), `Linked object › ${key}`);
}
async function boardLanes(page: Page, name?: string): Promise<GLane[]> {
  return (await lanes(board(page, name))).map((l) => ({ id: l.id, paths: l.cards }));
}
const lanesAre = (page: Page, want: GLane[], ms = 3000) => eventually(() => boardLanes(page), (l) => JSON.stringify(l) === JSON.stringify(want), ms);
const groupsAre = (scope: Locator, want: GLane[], ms = 3000) =>
  eventually(async () => (await groupsIn(scope)).map((g) => ({ id: g.id, paths: g.rows })), (g) => JSON.stringify(g) === JSON.stringify(want), ms);
async function buttonState(scope: Locator): Promise<[string, string | null, string | null]> {
  const b = groupButton(scope).first();
  return [flat(await b.locator('.group-text').innerText({ timeout: 2000 }).catch(() => '')), await b.getAttribute('title', { timeout: 2000 }).catch(() => null), await b.getAttribute('aria-label', { timeout: 2000 }).catch(() => null)];
}
const focusedIs = (loc: Locator) => loc.first().evaluate((e) => e === document.activeElement || e.contains(document.activeElement)).catch(() => false);

/** Query writes (`query_apply:<name>`, one per call) and other vault writes outside `.tegg/queries/`. */
async function queryWrites(core: FakeCoreHandle): Promise<string[]> {
  const applies = (await core.calls()).filter((c) => c.cmd === 'query_apply' && c.ok !== false).map((c) => `query_apply:${nfc(String((c.args as any)?.name ?? ''))}`);
  return [...applies, ...(await core.writesTo()).filter((w) => !nfc(w).startsWith('.tegg/queries/'))];
}

// ------------------------------------------------------------------------------------------------ AC-63

test('fr_qry_05_ac63_group_menu_linked_object', async ({ page }) => {
  const core = await startLinked(page, { route: queryRoute('Vše'), vault: linkedVault((f) => { f[Q('Vše')] = EXP('queries/vse.yml'); }) });
  const m = main(page);
  // 1. The menu.
  await openGroup(page, m);
  assert.deepEqual(await eventually(() => menuEntries(page), (e) => e.length >= 6), ['None', 'Linked object', 'Tags', '# Dates', 'Created', 'Modified'],
    'None, Linked object (multi-type: right after None, D-3469), Tags, Dates, Created, Modified');
  assert.equal(await groupMenu(page).locator('[role="menuitemradio"][data-group-choice="none"]').first().getAttribute('aria-checked'), 'true', 'None is checked');
  const item = await must(linkedItem(page), '`Linked object`');
  assert.equal(await item.getAttribute('aria-haspopup'), 'menu', 'aria-haspopup="menu"');
  // 2. → opens the submenu with the focus in its filter field.
  await item.focus();
  await page.keyboard.press('ArrowRight');
  const filter = await must(subFilter(page), 'the submenu\'s filter field');
  assert.equal(await filter.getAttribute('placeholder'), 'Filter types', 'placeholder `Filter types`');
  assert.ok(await focusedIs(filter), 'the focus is in the filter field');
  assert.equal(await submenu(page).first().getAttribute('aria-label'), 'Linked object', 'the submenu is named `Linked object`');
  assert.deepEqual((await radios(page)).map((r) => r.text), ['Page', 'Task', 'Quick Note', 'Daily Note', 'Tag', 'Projekt', 'Schůzka', 'Zpráva'], 'one radio per type but Image and PDF, D-3470\'s order');
  // 3. Filtering.
  for (const typed of ['zpr', 'ZPR', 'zprá'.normalize('NFD')]) {
    await filter.fill(typed);
    assert.deepEqual((await eventually(() => radios(page), (r) => r.length === 1)).map((r) => r.text), ['Zpráva'], `typing ${JSON.stringify(typed)} leaves only Zpráva`);
  }
  await filter.fill('');
  assert.equal((await eventually(() => radios(page), (r) => r.length === 8)).length, 8, 'clearing lists them all again');
  // 4. Choosing Projekt writes once.
  await click(typeRadio(page, 'projekt'), 'Projekt');
  assert.equal(await fileWhen(core, Q('Vše'), (t) => !!t?.includes('linked')), EXP('queries/vse-linked-projekt.yml'), 'only `group_by: { linked: projekt }` (and modified:) is added');
  assert.deepEqual(await queryWrites(core), ['query_apply:Vše'], 'one write');
  assert.equal(await seen(groupMenu(page), 300), false, 'the menu closes');
  assert.deepEqual(await eventually(() => buttonState(m), (s) => s[0] === 'Linked: Projekt'), ['Linked: Projekt', 'Group by Linked: Projekt', 'Group by Linked: Projekt'], 'the button reads `Linked: Projekt` (D-3471)');
  await openGroup(page, m);
  assert.equal(flat(await linkedItem(page).locator('.menu-detail').first().innerText().catch(() => '')), 'Projekt', '`Linked object` shows Projekt');
  await linkedItem(page).first().focus();
  await page.keyboard.press('ArrowRight');
  assert.deepEqual((await eventually(() => radios(page), (r) => r.length === 8)).filter((r) => r.checked).map((r) => r.key), ['projekt'], 'Projekt\'s radio is checked');
  // 5. The checked choice writes nothing; Esc, Esc.
  await click(typeRadio(page, 'projekt'), 'Projekt again');
  await sleep(300);
  assert.deepEqual(await queryWrites(core), ['query_apply:Vše'], 'choosing Projekt again writes nothing');
  await openLinked(page, m);
  await page.keyboard.press('Escape');
  assert.ok(await eventually(() => focusedIs(linkedItem(page)), (v) => v), 'Esc in the submenu returns the focus to `Linked object`');
  await page.keyboard.press('Escape');
  assert.equal(await seen(groupMenu(page), 300), false, 'a second Esc closes the menu');
  assert.ok(await eventually(() => focusedIs(groupButton(m)), (v) => v), 'with the focus on `Group`');
  assert.deepEqual(await queryWrites(core), ['query_apply:Vše'], 'neither Esc writes');
  // 6. On the type tab: the single type's properties, then Linked object (D-3469, D-3491).
  const p2 = await page.context().newPage();
  const core2 = await startLinked(p2, { route: typeRoute('zpráva') });
  await selectTab(p2, ZPP);
  await openGroup(p2, panelOf(p2));
  assert.deepEqual(await eventually(() => menuEntries(p2), (e) => e.length >= 7), ['None', 'K projektu', 'Linked object', 'Tags', '# Dates', 'Created', 'Modified'], 'None, K projektu, Linked object, Tags, Dates, Created, Modified');
  assert.deepEqual(await writtenPaths(core2), [], 'nothing written');
});

// ------------------------------------------------------------------------------------------------ AC-64, AC-65

test('fr_qry_05_ac64_linked_lanes_and_order', async ({ page }) => {
  await startLinked(page, { route: queryRoute(PODLE) });
  await must(board(page), 'the Wall of Podle projektu', 8000);
  assert.deepEqual(await lanesAre(page, golden('podle-projektu')), golden('podle-projektu'), 'Apartmán 4, Cesta 3, Čajovna 5, No Projekt 6 in `cs`');
  const labels = (await lanes(board(page))).map((l) => l.label);
  assert.equal(labels.length, 4, 'four lanes');
  assert.ok(!(await lanes(board(page))).some((l) => l.id === lid('Projekty/Zahrada.md')), 'no lane Zahrada');
  const p2 = await page.context().newPage();
  await startLinked(p2, { route: queryRoute(PODLE), region: 'en-US' });
  assert.deepEqual(await lanesAre(p2, golden('podle-projektu-en-us'), 8000), golden('podle-projektu-en-us'), '(C) en-US: Apartmán, Čajovna, Cesta, No Projekt');
});

test('fr_qry_05_ac65_which_links_make_a_lane', async ({ page }) => {
  await startLinked(page, { route: queryRoute(PODLE) });
  const ls = await lanesAre(page, golden('podle-projektu'), 8000);
  const has = (id: string, p: string) => !!ls.find((l) => l.id === id)?.paths.includes(nfc(p));
  assert.ok(!has(lid(P.P1), P.P1) && has(lid(P.P2), P.P1), '1. Čajovna is in Apartmán, not in its own lane');
  assert.ok(has('none', P.S2) && has('none', P.Z3), '2. trash, template and unresolved links make no lane');
  assert.ok(has(lid(P.P2), P.S1) && has(lid(P.P3), P.S1) && has(lid(P.P2), P.T2) && has(lid(P.P1), P.Z2) && has(lid(P.P3), P.Z2), '3. relation, property text, embed and multi-value relation');
  assert.ok(has('none', P.Q2), '4. a tag is not a link');
});

// ------------------------------------------------------------------------------------------------ AC-66, AC-67

test('fr_qry_05_ac66_linked_grouping_over_several_types', async ({ page }) => {
  await startLinked(page, { route: queryRoute(ZAU) });
  const m = main(page);
  assert.deepEqual(await groupsAre(m, golden('zpravy-a-ukoly'), 8000), golden('zpravy-a-ukoly'), 'Apartmán, Cesta, Čajovna, No Projekt group rows');
  assert.equal(await m.locator('p.query-notice').count(), 0, 'no `group_by` notice (no D-1807 check)');
});

test('fr_qry_05_ac67_linked_grouping_in_every_display', async ({ page }) => {
  await startLinked(page, { route: queryRoute(PODLE) });
  const m = main(page);
  const want = golden('podle-projektu');
  await must(board(page), 'the Wall', 8000);
  for (const d of ['list', 'table'] as const) {
    await click(displayButton(m, d), `display ${d}`);
    assert.deepEqual(await groupsAre(m, want), want, `${d}: AC-64's groups, order and counts`);
  }
  await click(displayButton(m, 'wall'), 'display wall');
  for (const which of ['rows', 'columns'] as const) {
    await openGroup(page, m);
    await click(lanesChoice(page, which), `Lanes: ${which}`);
    assert.deepEqual(await lanesAre(page, want), want, `Wall with Lanes: ${which}`);
  }
  // Only Zprávy without Bez projektu: no `No Projekt` group anywhere.
  const runtime = EXP('queries/vse.yml').replace(/Vše/g, 'Jen zprávy').replace('types: []', 'types: [zpráva]').replace('filters: []\n', 'filters:\n  - title: { is_not: Bez projektu }\n').replace('view: wall\n', 'view: wall\ngroup_by: { linked: projekt }\n');
  const p2 = await page.context().newPage();
  await startLinked(p2, { route: queryRoute('Jen zprávy'), vault: linkedVault((f) => { f[Q('Jen zprávy')] = runtime; }) });
  const z = [{ id: lid(P.P3), paths: [nfc(P.Z2)] }, { id: lid(P.P1), paths: [nfc(P.Z2), nfc(P.Z1)] }];
  assert.deepEqual(await lanesAre(p2, z, 8000), z, 'Wall: no No Projekt lane');
  for (const d of ['list', 'table'] as const) {
    await click(displayButton(main(p2), d), `display ${d}`);
    assert.deepEqual(await groupsAre(main(p2), z), z, `${d}: no No Projekt group`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-68

test('fr_qry_05_ac68_linked_lanes_take_no_drops', async ({ page }) => {
  const core = await startLinked(page, { route: queryRoute(PODLE) });
  const b = board(page);
  await lanesAre(page, golden('podle-projektu'), 8000);
  await drag(page, card(b, nfc(P.Z1), lid(P.P1)), lane(b, lid(P.P3)));
  await sleep(500);
  assert.deepEqual(await writtenPaths(core), [], 'dragging Nabídka from Čajovna to Cesta writes nothing');
  assert.deepEqual(await boardLanes(page), golden('podle-projektu'), 'and the card goes back');
  assert.equal(await b.locator('button[data-command="board.newIn"]').count(), 0, 'no `+` tile');
  assert.equal(await b.locator('[role="button"][data-command="board.laneDrag"]').count(), 0, 'no header grip');
  assert.equal(await b.getByText(/^New .* in /).count(), 0, 'no `New <Type> in <lane>`'); // on the board (the page's text starts with the sidebar's `New object`)
  const head = await must(lane(b, lid(P.P3)).locator('header.board-lane-head'), 'Cesta\'s header');
  await head.focus();
  await page.keyboard.press('Alt+ArrowLeft');
  await page.keyboard.press('Alt+ArrowRight');
  await sleep(300);
  assert.deepEqual(await writtenPaths(core), [], '⌥← / ⌥→ on a lane header write nothing');
  for (const d of ['list', 'table'] as const) {
    await click(displayButton(main(page), d), `display ${d}`);
    await groupsAre(main(page), golden('podle-projektu'));
    assert.equal(await main(page).locator('.group-header [data-command="group.drag"]').count(), 0, `${d}: no group header has a grip`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-69

test('fr_qry_05_ac69_query_page_writes_linked_group_by', async ({ page }) => {
  const core = await startLinked(page, { route: queryRoute(PODLE) });
  const m = main(page);
  await lanesAre(page, golden('podle-projektu'), 8000);
  await openGroup(page, m);
  await click(groupMenu(page).locator('[role="menuitemradio"][data-group-choice="tags"]'), 'Group › Tags');
  assert.equal(await fileWhen(core, Q(PODLE), (t) => !!t?.includes('group_by: tags')), EXP('queries/podle-projektu-tags.yml'), 'Tags replaces only the group_by line, sets modified:');
  await chooseLinked(page, m, 'zpráva');
  assert.equal(await fileWhen(core, Q(PODLE), (t) => !!t?.includes('zpráva')), EXP('queries/podle-projektu-zprava.yml'), '`Linked object` › `Zpráva` writes `{ linked: zpráva }` (NFC)');
  assert.deepEqual(await lanesAre(page, golden('linked-zprava')), golden('linked-zprava'), 'Nabídka (Přehled) and No Zpráva with the 14 others');
  await openGroup(page, m);
  await click(groupMenu(page).locator('[role="menuitemradio"][data-group-choice="none"]'), 'Group › None');
  assert.equal(await fileWhen(core, Q(PODLE), (t) => !t?.includes('group_by')), EXP('queries/podle-projektu-none.yml'), 'None removes the line');
  assert.deepEqual(await queryWrites(core), ['query_apply:Podle projektu', 'query_apply:Podle projektu', 'query_apply:Podle projektu'], 'one write each');
  // An external change refuses the write (part five's rule).
  const theirs = EXP('queries/podle-projektu-zprava.yml').replace('limit: 50\n', 'limit: 40\n');
  await core.setFile(Q(PODLE), theirs, { silent: true });
  await chooseLinked(page, m, 'projekt');
  await sleep(500);
  assert.equal(await fileText(core, Q(PODLE)), theirs, 'the external bytes stay');
});

// ------------------------------------------------------------------------------------------------ AC-70

test('fr_qry_05_ac70_linked_grouping_on_the_type_page', async ({ page }) => {
  const core = await startLinked(page, { route: typeRoute('zpráva') });
  await selectTab(page, ZPP);
  const panel = panelOf(page);
  assert.deepEqual(await groupsAre(panel, golden('zprava-tab'), 8000), golden('zprava-tab'), '1. Cesta (Faktura), Čajovna (Faktura, Nabídka), No Projekt (Bez projektu)');
  await chooseLinked(page, panel, 'daily-note');
  assert.equal(await fileWhen(core, ZPRAVA_YML, (t) => !!t?.includes('daily-note')), EXP('types/zprava-podle-projektu-daily-note.yml'), '2. only the entry\'s group_by line');
  const none = [{ id: 'none', paths: [nfc(P.Z3), nfc(P.Z2), nfc(P.Z1)] }];
  assert.deepEqual(await groupsAre(panel, none), none, 'all three Zprávy in No Daily Note');
  // 3. All Zprávy: ui-state only.
  const before = (await writtenPaths(core)).length;
  await click(allTab(page), 'All Zprávy');
  await chooseLinked(page, panelOf(page), 'projekt');
  await sleep(500);
  assert.equal((await writtenPaths(core)).length, before, 'All Zprávy writes no vault file');
  const st = await eventually(() => uiState(core), (s) => s?.allView?.[nfc('zpráva')]?.groupLinked === true);
  assert.equal(st?.allView?.[nfc('zpráva')]?.groupLinked, true, 'ui-state.json `allView.zpráva.groupLinked`');
  assert.equal(st?.allView?.[nfc('zpráva')]?.groupBy, 'projekt', 'and `groupBy: projekt`');
  // 4. Type settings › Views (the tab is grouped by Linked: Daily Note now; a fresh start for Projekt's name).
  const p2 = await page.context().newPage();
  await startLinked(p2, { route: typeRoute('zpráva') });
  await click(main(p2).getByRole('button', { name: 'Type settings', exact: true }), 'Type settings');
  assert.ok(await seen(main(p2).getByText('List · by Linked: Projekt', { exact: true }), 5000), 'Type settings › Views names the tab `List · by Linked: Projekt`');
});

// ------------------------------------------------------------------------------------------------ AC-71

test('fr_qry_05_ac71_linked_grouping_in_a_block', async ({ page }) => {
  const NOTE = 'Pages/Blok projektů.md';
  const bare = EXP('notes/blok-projektu.md').replace('group_by: tags\n', '');
  const core = await startLinked(page, { route: noteRoute(NOTE), vault: linkedVault((f) => { f[nfc(NOTE)] = bare; }) });
  const b = await must(block(page, PODLE), 'the block Podle projektu', 8000);
  await chooseLinked(page, b, 'daily-note');
  const t = await fileWhen(core, NOTE, (x) => !!x?.includes('linked: daily-note'), 4000);
  const lines = (t ?? '').split('\n');
  const at = lines.indexOf('group_by: { linked: daily-note }');
  assert.ok(at > 0, 'the fence gets `group_by: { linked: daily-note }`');
  assert.equal(stamped([...lines.slice(0, at), ...lines.slice(at + 1)].join('\n')), stamped(bare), 'one autosave: the line and modified: only');
  assert.equal(await fileText(core, Q(PODLE)), FX('.tegg/queries/Podle projektu.yml'), 'Podle projektu.yml is not written');
  const want = [{ id: lid('Daily/2026-12-21.md'), paths: [nfc(P.PG)] }];
  const got = await eventually(async () => (await groupsIn(b)).map((g) => ({ id: g.id, paths: g.rows })), (g) => g[0]?.id === want[0].id);
  assert.deepEqual(got.slice(0, 1), want, 'the block draws 2026-12-21 (Přehled)');
  assert.equal(got[got.length - 1]?.id, 'none', 'and No Daily Note last');
  await page.keyboard.press('Meta+z');
  assert.equal(stamped(await fileWhen(core, NOTE, (x) => !x?.includes('linked: daily-note'), 4000) ?? ''), stamped(bare), '⌘Z restores the fence\'s bytes');
});

// ------------------------------------------------------------------------------------------------ AC-72 (the notice)

test('fr_qry_05_ac72_broken_linked_group_by', async ({ page }) => {
  const broken = FX('.tegg/queries/Podle projektu.yml').replace('group_by: { linked: projekt }', 'group_by: { linked: neexistuje }');
  const core = await startLinked(page, { route: queryRoute(PODLE), vault: linkedVault((f) => { f[Q(PODLE)] = broken; }) });
  assert.ok(await seen(main(page).getByText('The setting group_by can\'t be read, so its default is used.', { exact: true }), 8000), 'part five\'s notice');
  assert.equal(await seen(main(page).locator('section[role="region"][data-lane]'), 300), false, 'the ungrouped display');
  assert.deepEqual(await writtenPaths(core), [], 'no write');
  // The control: the valid form shows no notice.
  const p2 = await page.context().newPage();
  await startLinked(p2, { route: queryRoute(PODLE) });
  await lanesAre(p2, golden('podle-projektu'), 8000);
  assert.equal(await main(p2).getByText('The setting group_by can\'t be read, so its default is used.', { exact: true }).count(), 0, '`{ linked: projekt }` has no notice');
});

// ------------------------------------------------------------------------------------------------ AC-74

test('fr_qry_05_ac74_linked_lanes_live_and_rebuilt', async ({ page }) => {
  const core = await startLinked(page, { route: queryRoute(PODLE) });
  await lanesAre(page, golden('podle-projektu'), 8000);
  const laneHas = (id: string, p: string) => eventually(() => boardLanes(page), (l) => !!l.find((x) => x.id === id)?.paths.includes(nfc(p)), 2000);
  await core.setFile(P.T1, FX(P.T1).replace('Pro [[Čajovna]].', 'Pro [[Čajovna]] a [[Cesta]].'));
  assert.ok((await laneHas(lid(P.P3), P.T1)).find((x) => x.id === lid(P.P3))?.paths.includes(nfc(P.T1)), 'within 2 s Objednat čaj is in Cesta');
  await core.setFile(P.Z1, FX(P.Z1).replace('k-projektu: ["[[Čajovna]]"]\n', ''));
  assert.ok((await laneHas('none', P.Z1)).find((x) => x.id === 'none')?.paths.includes(nfc(P.Z1)), 'within 2 s Nabídka moves to No Projekt');
  await core.renameFile(P.P3, '.trash/Projekty/Cesta.md');
  const gone = await eventually(() => boardLanes(page), (l) => !l.some((x) => x.id === lid(P.P3)), 2000);
  assert.ok(!gone.some((x) => x.id === lid(P.P3)), 'moving Cesta to .trash/ removes its lane');
  for (const p of [P.Z2, 'Quick Notes/Nápad na menu.md', P.S1]) assert.ok(!gone.find((x) => x.id === 'none')?.paths.includes(nfc(p)), `${p} doesn't move to No Projekt`);
  await core.renameFile('.trash/Projekty/Cesta.md', P.P3);
  const back = await eventually(() => boardLanes(page), (l) => l.some((x) => x.id === lid(P.P3)), 2000);
  assert.ok(back.some((x) => x.id === lid(P.P3)), 'restoring it brings the lane back');
  assert.deepEqual(await writtenPaths(core), [], 'no write by Tegg');
});

// ------------------------------------------------------------------------------------------------ AC-85

test('fr_qry_05_ac85_type_rename_keeps_linked_group_by', async ({ page }) => {
  const core = await startLinked(page, { route: queryRoute(PODLE) });
  await lanesAre(page, golden('podle-projektu'), 8000);
  await core.setFile(PROJEKT_YML, EXP('types/projekt-zakazka.yml'));
  assert.deepEqual(await eventually(() => buttonState(main(page)), (s) => s[0] === 'Linked: Zakázka'), ['Linked: Zakázka', 'Group by Linked: Zakázka', 'Group by Linked: Zakázka'], 'the button reads `Linked: Zakázka`');
  const last = await must(lane(board(page), 'none'), 'the none lane');
  assert.equal(flat(await last.locator('h2').first().innerText().catch(() => '')), 'No Zakázka', 'the last lane is `No Zakázka`');
  assert.equal(await fileText(core, Q(PODLE)), FX('.tegg/queries/Podle projektu.yml'), 'Podle projektu.yml keeps its bytes');
  assert.equal(await fileText(core, Q(ZAU)), FX('.tegg/queries/Zprávy a úkoly.yml'), 'Zprávy a úkoly.yml too');
  assert.equal(await fileText(core, ZPRAVA_YML), FX('.tegg/types/zpráva.yml'), 'and zpráva.yml');
});
