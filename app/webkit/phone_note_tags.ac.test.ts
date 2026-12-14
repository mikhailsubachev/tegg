// Slice NH, part two (NH-2), L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/note-header.md RA37 on the phone
// - FR-TYP-08 AC-16 (the tags row under the title, on the Note tab), AC-17 (editing tags there), AC-18 (the Properties tab
//   has no Tags, Created, Modified rows), AC-19 (the dates at the end of `More actions`);
// - FR-UX-04 AC-26 (the tags row under a finger).
// Contract docs/contracts/note-header.md §2. The Mac is app/webkit/note_header.ac.test.ts. 412 × 915 and 360 × 800.
// Red-test readings (reported):
// - "Read-only with tags" is a note in `.trash/`, a note whose file name is NFD (Tegg can't write it), and one whose merge
//   waits for an answer; Neplatná hlavička's header can't be read, so it has no tags and no row.
// - AC-17 "Back closes the field" is the system's Back with the keyboard hidden (Android's own Back hides a shown keyboard
//   first, android-note-tabs.md FR-EDT-07 AC-28).
// - AC-26's hit area is the stretch around a control's centre, up, down, left and right, where `elementFromPoint` answers
//   with that control. The 40-character tag is wide enough to be cut off at both sizes.
// - Times are compared with every white space as a plain space (Intl writes U+202F before AM and PM).
// Written from the ACs and the contract only (D-61). Synthetic fixtures only (D-50, D-62).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  assertZeroWrites, eventually, fileStateOf, flat as flatText, FRAME, h1Is, KEYBOARD, keyboard, main, mergeBanner, moreButton, moreMenu, must, needBody, nfc, noteBody, phonePage,
  rect, runById, rx, seen, setCaret, sidewaysOverflow, sleep, SMALL, systemBack, tap, titleField, type PhoneHandle, type Size,
} from './phone-helpers';
import { needTabs, panelH1, panelOf, propsList, routeIs, selectedIs, startTabs, T, TAB_KEYS, tabsUi, tapTab, type TabsOptions } from './phone-tabs-helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

/** AC-19's clock: 2026-10-20 09:30 in Prague. */
const NOW = '2026-10-20T09:30:00+02:00';
const OBYCEJNA = 'Pages/Obyčejná stránka.md';
const NEPLATNA = 'Pages/Neplatná hlavička.md';
const KOS = '.trash/Pages/Stará cesta.md';
const KOS_BEZ = '.trash/Pages/Starý lístek.md';
const NFD_NOTE = 'Pages/Výlet na Říp.md';
const object = (title: string, n: string, tags: string, body: string) =>
  `---\nid: 01JB0T0000000000000000N${n}\ntype: page\ntitle: ${title}\n${tags}created: 2026-09-10T08:00:00+02:00\nmodified: 2026-09-11T18:05:00+02:00\n---\n${body}\n`;
const TAGS = 'tags: [finance, q4]\n';
function swap(text: string | undefined, from: string, to: string): string {
  assert.ok(text !== undefined && text.includes(from), `setup: ${JSON.stringify(from)} is in the text`);
  return text!.replace(from, to);
}
/** The text on one line; WebKit's Intl writes `2026, at 8:00 AM`, Chromium's `2026, 8:00 AM` (RA37). */
const flat = (s: string) => flatText(s).replace(/,? at (?=\d{1,2}:\d\d)/g, ', ');
const stamped = (text: string, at = NOW) => swap(text, /^modified: .*$/m.exec(text)![0], `modified: ${at}`);

// ------------------------------------------------------------------------------------------------ helpers (contract §2.1, §2.3)

const tagsRow = (page: Page) => page.locator('[role="group"][aria-label="Tags"][data-note-tags]');
/** The shown `group`s `Tags` (a hidden tab page isn't in the accessibility tree). */
const anyTagsGroup = (page: Page) => page.getByRole('group', { name: rx('Tags') });
const chips = (page: Page) => tagsRow(page).locator('[data-tag-chip]');
const chipLink = (page: Page, name: string) => tagsRow(page).getByRole('link', { name: `#${nfc(name)}`, exact: true });
const removeBtn = (page: Page, name: string) => tagsRow(page).getByRole('button', { name: `Remove tag ${nfc(name)}`, exact: true });
const addBtn = (page: Page) => tagsRow(page).getByRole('button', { name: 'Add tag', exact: true });
const tagField = (page: Page) => page.getByRole('combobox', { name: 'Tag', exact: true });
const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Tag suggestions', exact: true });
type Ctl = { name: string; command: string | null };
const controlsOf = (page: Page): Promise<Ctl[]> => tagsRow(page).first().evaluate((g) =>
  ([...g.querySelectorAll('a, button, [role="link"], [role="button"]')] as HTMLElement[]).map((e) => ({ name: (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), command: e.getAttribute('data-command') })));
const namesOf = async (page: Page) => (await controlsOf(page)).map((c) => c.name);
const tagsShown = async (page: Page) => (await namesOf(page)).filter((n) => n.startsWith('#')).map((n) => n.slice(1));
async function needRow(page: Page, what: string): Promise<Locator> {
  const row = await must(tagsRow(page), `${what}: the group "Tags" under the title ([data-note-tags], RA37)`, 5000);
  assert.equal(await anyTagsGroup(page).count(), 1, `${what}: at most one group "Tags" on the page`);
  return row;
}
async function noRow(page: Page, what: string) {
  await sleep(300);
  assert.equal(await anyTagsGroup(page).count(), 0, `${what}: no group "Tags" is shown`);
}
/** Starts on `route` in the types fixture at AC-19's clock. */
const open = (page: Page, route: string, o: Partial<TabsOptions> = {}) => startTabs(page, { fixture: 'types', route, now: NOW, previewMode: 'off', ...o });
async function openPorada(page: Page, o: Partial<TabsOptions> = {}) {
  const core = await open(page, `note/${T.porada}`, o);
  await needTabs(page, 'Porada');
  return core;
}
const writesOf = async (core: PhoneHandle) => (await core.calls()).filter((c) => c.cmd === 'note_write');

/** Runs `act` and asserts it is exactly one `note_write` of `path`, with the note's version as base and these bytes. */
async function oneWrite(core: PhoneHandle, path: string, want: string, what: string, act: () => Promise<void>) {
  const n = (await writesOf(core)).length;
  const base = await core.version(nfc(path));
  await act();
  await eventually(() => writesOf(core), (c) => c.length > n, 2500);
  await sleep(1200);
  const got = (await writesOf(core)).slice(n);
  assert.equal(got.length, 1, `${what}: exactly one note_write`);
  assert.deepEqual((got[0].args as any).base, base, `${what}: with the note's version as base`);
  assert.equal((await core.files())[nfc(path)], want, `${what}: only the tags entry and modified change`);
}
async function openField(page: Page): Promise<Locator> {
  if (!(await seen(tagField(page), 200))) {
    await tap(page, addBtn(page), 'the button Add tag');
    await must(suggestions(page), 'the listbox "Tag suggestions"');
  }
  return must(tagField(page), 'the combobox "Tag"');
}
async function addTyped(page: Page, text: string) {
  const f = await openField(page);
  await f.fill(text);
  await f.press('Enter');
}
async function closeField(page: Page) {
  if (await seen(tagField(page), 200)) await systemBack(page);
}
const focusAt = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body) return 'body';
  const c = a.closest('[data-tag-chip]');
  return (c ? `chip ${c.querySelector('a, [role="link"]')?.textContent ?? ''}` : (a.getAttribute('aria-label') ?? a.textContent ?? '')).replace(/\s+/g, ' ').trim().normalize('NFC');
});
const focusIs = (page: Page, want: string) => eventually(() => focusAt(page), (f) => f === want, 1500);
const box = async (loc: Locator, what: string) => {
  const r = await rect(await must(loc, what));
  assert.ok(r, `${what} has a box`);
  return r!;
};

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-16

test('fr_typ_08_ac16_tags_row_under_the_title', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await openPorada(page, { edit: (f) => { f[nfc(T.porada)] = swap(f[nfc(T.porada)], 'Úkoly rozdělí Jana.\n', 'Úkoly rozdělí Jana, štítek #schůze je v textu.\n'); } });
  const before = await fileStateOf(core);
  const row = await needRow(page, 'Porada');
  assert.equal(await panelOf(page, 'note').locator('[data-note-tags]').count(), 1, 'the row is on the Note tab page');
  const ctls = await controlsOf(page);
  assert.deepEqual(ctls.map((c) => c.name), ['#finance', 'Remove tag finance', '#q4', 'Remove tag q4', 'Add tag'], 'chips with their ×, then +');
  assert.equal(ctls.at(-1)!.command, 'phone.prop:tags', '+ has the command phone.prop:tags (contract §2.1)');
  const nums = ctls.slice(0, -1).map((c) => Number(/^phone\.prop:tags:(\d+)$/.exec(c.command ?? '')?.[1] ?? NaN));
  assert.ok(nums.every((n, i) => Number.isInteger(n) && (i === 0 || n > nums[i - 1])), `the other controls have phone.prop:tags:<n> in document order (${ctls.map((c) => c.command).join(', ')})`);
  const h = await box(panelH1(page, 'note'), 'the title');
  const r = await box(row, 'the tags row');
  const b = await box(noteBody(page), 'the body');
  assert.ok(r.top >= h.bottom - 1 && r.bottom <= b.top + 1, `below the title and above the body (title to ${h.bottom}, row ${r.top}…${r.bottom}, body from ${b.top})`);
  const left = await panelH1(page, 'note').first().evaluate((e) => { const g = document.createRange(); g.selectNodeContents(e); const q = [...g.getClientRects()].find((x) => x.width > 0); return q ? q.left : e.getBoundingClientRect().left; });
  const first = await box(chips(page).first(), 'the first chip');
  assert.ok(Math.abs(first.left - left) <= 2, `left-aligned with the title (± 2 px): chip ${first.left}, title ${left}`);
  assert.ok((await noteBody(page).innerText()).includes('#schůze'), 'an inline #tag stays in the text, not in the row (D-229)');
  for (const k of TAB_KEYS.filter((x) => x !== 'note')) {
    await tapTab(page, k);
    assert.ok(await selectedIs(page, k), `the tab ${k}`);
    await noRow(page, `the tab ${k}`);
  }
  await tapTab(page, 'note');
  await tap(page, chipLink(page, 'finance'), '#finance');
  assert.ok(await routeIs(page, core, 'tag/finance'), 'the chip opens its tag\'s page');
  await systemBack(page);
  await needTabs(page, 'Porada after Back');
  await needRow(page, 'Porada after Back');
  await assertZeroWrites(core, before, 'opening the note, the chip\'s page and back');
  // the Markdown source hides the row
  assert.equal(await runById(page, 'note.toggleSource'), 'ok', 'Show Markdown source');
  await must(page.getByRole('region', { name: 'Markdown source' }), 'the source view');
  await noRow(page, 'with the Markdown source shown');
  await page.close();
});

test('fr_typ_08_ac16_tags_row_under_the_title_where_it_is_shown', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [fixture, route, want] of [
    ['types', `note/${OBYCEJNA}`, ['Add tag']], ['types', 'daily/2026-10-07', ['Add tag']],
    ['cards', 'note/Images/Vyhlídka na Pálavě.md', ['Add tag']], ['cards', 'note/PDFs/Pravidla tábora.md', ['#tábor', 'Remove tag tábor', 'Add tag']],
  ] as const) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture, route, now: fixture === 'cards' ? '2026-11-19T10:00:00+01:00' : NOW, previewMode: 'off' });
    const before = await fileStateOf(core);
    await needRow(page, route);
    assert.deepEqual(await namesOf(page), [...want], `${route}: the row's controls`);
    if (want.length === 1) assert.equal(flat(await addBtn(page).innerText()), 'Add tag', `${route}: one chip with the visible text Add tag`);
    await assertZeroWrites(core, before, `${route}: opening`);
    await page.close();
  }
  // a day without a file: none, until its first text is saved
  const day = await phonePage(browser);
  const dc = await open(day, 'daily/2026-10-15');
  await needBody(day, 'daily/2026-10-15');
  await noRow(day, 'a day without a file');
  await noteBody(day).tap();
  await ime(day, [{ text: 'Večer přijede Žofie.' }]);
  const t = await eventually(async () => (await dc.files())['Daily/2026-10-15.md'], (x) => !!x?.includes('Žofie'), 4000);
  assert.ok(t?.includes('Večer přijede Žofie.'), 'the first typed text is saved');
  await needRow(day, 'the day after its first save');
  await day.close();
});

test('fr_typ_08_ac16_tags_row_under_the_title_read_only', async ({ browser }) => {
  test.setTimeout(240_000);
  const edit = (f: Record<string, string>) => {
    f[nfc(KOS)] = object('Stará cesta', '101', 'tags: [cesty, léto]\n', 'Text v koši.');
    f[nfc(KOS_BEZ)] = object('Starý lístek', '102', '', 'Text v koši.');
    f[nfc(NFD_NOTE)] = object('Výlet na Říp', '103', 'tags: [cesty, výhled]\n', 'Text pro čtení.');
  };
  for (const [path, text, tags] of [
    [KOS, 'Text v koši.', ['#cesty', '#léto']], [NFD_NOTE, 'Text pro čtení.', ['#cesty', '#výhled']], [KOS_BEZ, 'Text v koši.', null], [NEPLATNA, 'Tělo s chybnou hlavičkou.', null],
  ] as const) {
    const page = await phonePage(browser);
    const core = await open(page, `note/${path}`, { edit, nfdNames: [NFD_NOTE] });
    await must(main(page).getByText(text).first(), path, 8000);
    const before = await fileStateOf(core);
    if (tags) {
      await needRow(page, path);
      assert.deepEqual(await namesOf(page), [...tags], `${path}: the chips without × and without +`);
    } else await noRow(page, `${path} (read-only, no tags)`);
    await assertZeroWrites(core, before, path);
    await page.close();
  }
  // a note whose merge waits for an answer
  const page = await phonePage(browser);
  const core = await openPorada(page);
  await needRow(page, 'Porada');
  await core.setFile(nfc(T.porada), swap((await core.files())[nfc(T.porada)], 'nálada: dobrá', 'nálada: skvělá'), { silent: true });
  await noteBody(page).tap();
  await setCaret(page, 'příští rok.', 'end');
  await ime(page, [{ text: 'x' }]);
  await must(mergeBanner(page), 'the merge banner', 4000);
  assert.deepEqual(await eventually(() => namesOf(page), (n) => n.length === 2, 1500), ['#finance', '#q4'], 'while the merge waits: the chips without × and without +');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-17

test('fr_typ_08_ac17_editing_tags_under_the_title', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await openPorada(page);
  const orig = (await core.files())[nfc(T.porada)];
  const withTags = (line: string) => stamped(swap(orig, TAGS, line));
  await needRow(page, 'Porada');
  await oneWrite(core, T.porada, withTags('tags: [finance, q4, rozpočet]\n'), 'adding rozpočet by typing', () => addTyped(page, 'rozpočet'));
  const n = (await writesOf(core)).length;
  for (const typed of ['FINANCE', 'rozpočet'.normalize('NFD'), '#q4']) {
    await addTyped(page, typed);
    await sleep(1300);
    assert.equal((await writesOf(core)).length, n, `${JSON.stringify(typed)} is already there: nothing written`);
    await closeField(page);
  }
  assert.deepEqual(await tagsShown(page), ['finance', 'q4', 'rozpočet'], 'no chip twice');
  await oneWrite(core, T.porada, withTags('tags: [finance, q4, rozpočet, dílna]\n'), 'Create tag "dílna", typed with #', async () => {
    const f = await openField(page);
    await f.fill('#dílna');
    await tap(page, suggestions(page).getByRole('option', { name: 'Create tag "dílna"' }), 'the option Create tag "dílna" (# dropped)');
  });
  await closeField(page);
  await oneWrite(core, T.porada, withTags('tags: [finance, rozpočet, dílna]\n'), 'a tap on q4\'s ×', () => tap(page, removeBtn(page, 'q4'), 'Remove tag q4'));
  assert.equal(await focusIs(page, 'chip #rozpočet'), 'chip #rozpočet', 'the focus goes to the next chip');
  await oneWrite(core, T.porada, withTags('tags: [finance, rozpočet]\n'), 'a tap on the last chip\'s ×', () => tap(page, removeBtn(page, 'dílna'), 'Remove tag dílna'));
  assert.equal(await focusIs(page, 'Add tag'), 'Add tag', 'without a next chip: Add tag');
  // Back closes the field and writes nothing
  const k = (await writesOf(core)).length;
  const f = await openField(page);
  await f.fill('nedokonč');
  assert.equal(await systemBack(page), 'handled', 'Back with the field open is handled');
  assert.equal(await eventually(() => tagField(page).count(), (c) => c === 0, 1500), 0, 'Back closes the field');
  assert.equal(await focusIs(page, 'Add tag'), 'Add tag', 'and gives the focus back to Add tag');
  assert.ok(await h1Is(page, '2026-10-07 Porada') && await selectedIs(page, 'note'), 'the note stays, on its Note tab');
  await sleep(1300);
  assert.equal((await writesOf(core)).length, k, 'nothing written');
  // removing the last tag removes the key
  await oneWrite(core, T.porada, withTags('tags: [rozpočet]\n'), '× of finance', () => tap(page, removeBtn(page, 'finance'), 'Remove tag finance'));
  await oneWrite(core, T.porada, withTags(''), '× of the last tag', () => tap(page, removeBtn(page, 'rozpočet'), 'Remove tag rozpočet'));
  assert.deepEqual(await namesOf(page), ['Add tag'], 'then the one chip Add tag');
  await page.close();
  // a note without tags: an existing tag by its suggestion, a block list
  const p2 = await phonePage(browser);
  const c2 = await open(p2, `note/${OBYCEJNA}`);
  await needTabs(p2, 'Obyčejná stránka');
  await needRow(p2, 'Obyčejná stránka');
  const plain = (await c2.files())[nfc(OBYCEJNA)];
  const end = plain.indexOf('\n---\n', 4) + 1;
  await oneWrite(c2, OBYCEJNA, stamped(`${plain.slice(0, end)}tags:\n  - finance\n${plain.slice(end)}`), 'choosing the suggestion finance', async () => {
    const g = await openField(p2);
    await g.fill('fin');
    await tap(p2, suggestions(p2).getByRole('option').filter({ hasText: /^#?finance/ }), 'the suggestion finance');
  });
  await p2.close();
});

test('fr_typ_08_ac17_editing_tags_under_the_title_draft_body_edit_and_conflict', async ({ browser }) => {
  test.setTimeout(180_000);
  // D-3311: a new object has no row until its first save; a tag added then is in its file
  const d = await phonePage(browser);
  const dc = await open(d, 'new/page');
  await (await must(titleField(d), 'the draft\'s Title')).tap();
  await noRow(d, 'new/page before its first save');
  await ime(d, [{ text: 'Nákup na chatu' }, { enter: true }]);
  const made = nfc('Pages/Nákup na chatu.md');
  assert.ok(await eventually(async () => (await dc.files())[made], (x) => x !== undefined, 4000), 'the title creates the file');
  await needRow(d, 'the new object after its first save');
  await addTyped(d, 'dílna');
  await must(chipLink(d, 'dílna'), 'the chip #dílna');
  const t = await eventually(async () => (await dc.files())[made], (x) => /dílna/.test(x ?? ''), 4000);
  assert.match(t ?? '(no file)', /^tags:(?: \[dílna\]|\n {2}- dílna)$/m, 'the tag is in its file');
  assert.deepEqual([...new Set(await dc.writesTo())], [made], 'no other file is written');
  await d.close();
  // a body edit and a tag edit within 1 s: one write; then a conflicting change on disk
  const page = await phonePage(browser);
  const core = await openPorada(page);
  await needRow(page, 'Porada');
  const orig = (await core.files())[nfc(T.porada)];
  const both = stamped(swap(swap(orig, TAGS, 'tags: [finance]\n'), 'příští rok.', 'příští rok. Ještě.'));
  await setCaret(page, 'příští rok.', 'end');
  await oneWrite(core, T.porada, both, 'a body edit and a tag edit within 1 s', async () => {
    await ime(page, [{ text: ' Ještě.' }]);
    await tap(page, removeBtn(page, 'q4'), 'Remove tag q4');
  });
  const theirs = swap(both, 'nálada: dobrá', 'nálada: skvělá');
  await core.setFile(nfc(T.porada), theirs, { silent: true });
  await tap(page, removeBtn(page, 'finance'), 'Remove tag finance');
  await must(mergeBanner(page), 'the merge banner', 4000);
  assert.equal((await core.files())[nfc(T.porada)], theirs, 'the change on disk is never overwritten (NFR-REL-02)');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-18

test('fr_typ_08_ac18_no_rows_for_tags_and_dates', async ({ browser }) => {
  for (const [path, want, other] of [
    [T.porada, ['type', 'datum', 'začátek', 'účastníci', 'projekt', 'místo', 'aliases', 'source'], 1],
    [OBYCEJNA, ['type', 'aliases', 'source'], 2],
  ] as const) {
    const page = await phonePage(browser);
    const core = await open(page, `note/${path}`);
    await needTabs(page, path);
    const before = await fileStateOf(core);
    await tapTab(page, 'properties');
    const keys = (await (await must(propsList(page), 'the list Properties')).locator(':scope > li[data-row]').evaluateAll((ls) => ls.map((l) => (l.getAttribute('data-row') ?? '').normalize('NFC')))).filter((k) => !k.startsWith('other'));
    assert.deepEqual(keys, [...want], `${path}: the rows, with no tags, created or modified`);
    const btn = await must(panelOf(page, 'properties').getByRole('button', { name: /Other properties \(\d+\)/ }), 'Other properties (n)');
    assert.match(flat(await btn.innerText()), new RegExp(`\\(${other}\\)`), `${path}: they aren't counted`);
    await btn.click();
    await must(panelOf(page, 'properties').getByText('nálada', { exact: true }), 'nálada is listed');
    for (const t of ['tags', 'created', 'modified', 'Tags', 'Created', 'Modified']) assert.equal(await panelOf(page, 'properties').getByText(t, { exact: true }).count(), 0, `${path}: ${t} isn't listed`);
    await assertZeroWrites(core, before, `${path}: the Properties tab`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-19

const dates = (page: Page) => moreMenu(page).locator('[data-note-dates]');
const dateLine = (page: Page, k: 'created' | 'modified') => dates(page).locator(`[data-note-date="${k}"]`);
const dateValue = async (page: Page, k: 'created' | 'modified') => flat(await (await must(dateLine(page, k).locator('[data-note-date-value]'), `the ${k} line's value`)).innerText());
const entriesOf = (page: Page): Promise<string[]> => moreMenu(page).first().evaluate((m) =>
  ([...m.querySelectorAll('[role^="menuitem"], [role="separator"], hr, [data-note-dates]')] as HTMLElement[])
    .map((e) => (e.hasAttribute('data-note-dates') ? 'dates' : /^menuitem/.test(e.getAttribute('role') ?? '') ? 'item' : 'separator')));
async function openMore(page: Page) {
  await tap(page, moreButton(page), 'More actions');
  await must(moreMenu(page), 'the menu More actions');
}

test('fr_typ_08_ac19_dates_in_the_more_menu', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await open(page, `note/${OBYCEJNA}`);
  await needTabs(page, 'Obyčejná stránka');
  const before = await fileStateOf(core);
  await openMore(page);
  await must(dates(page), 'the dates at the end of the menu ([data-note-dates])');
  assert.deepEqual((await entriesOf(page)).slice(-3), ['item', 'separator', 'dates'], 'the menu ends with a separator and the dates');
  assert.equal(flat(await dateLine(page, 'created').innerText()), 'Created Sep 10, 2026, 8:00 AM', 'the Created line');
  assert.equal(flat(await dateLine(page, 'modified').innerText()), 'Modified Sep 10, 2026, 8:00 AM', 'the Modified line');
  assert.equal(await dates(page).locator('[role^="menuitem"], a, button, [tabindex]').count(), 0, 'the dates hold no item and nothing focusable');
  const b = await box(dates(page), 'the dates');
  const f = FRAME;
  assert.ok(b.left >= 0 && b.right <= f.width && b.bottom <= f.height, 'they are inside the screen');
  for (const k of ['created', 'modified'] as const) {
    await tap(page, dateLine(page, k), `the ${k} line`);
    await sleep(250);
    assert.ok(await seen(moreMenu(page), 300), `a tap on ${k} does nothing and keeps the menu open`);
  }
  const described = flat(await moreMenu(page).first().evaluate((m) => (m.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')));
  for (const part of ['Created', 'Sep 10, 2026, 8:00 AM', 'Modified']) assert.ok(described.includes(part), `the menu's description (TalkBack) holds ${part}: ${JSON.stringify(described)}`);
  await assertZeroWrites(core, before, 'opening the menu');
  // after a saved edit, without reopening the note
  await systemBack(page);
  await setCaret(page, 'změní typ.', 'end');
  await ime(page, [{ text: ' Hotovo.' }]);
  await eventually(() => writesOf(core), (w) => w.length >= 1, 3000);
  await sleep(300);
  await openMore(page);
  assert.equal(await eventually(() => dateValue(page, 'modified'), (v) => v.startsWith('Today'), 1500), 'Today, 9:30 AM', 'Modified after the save');
  assert.equal(await dateValue(page, 'created'), 'Sep 10, 2026, 8:00 AM', 'Created is unchanged');
  await page.close();
  // no created; created: včera; a trashed note
  const note = (from: string, to: string) => (g: Record<string, string>) => { g[nfc(OBYCEJNA)] = swap(g[nfc(OBYCEJNA)], from, to); };
  const p1 = await phonePage(browser);
  await open(p1, `note/${OBYCEJNA}`, { edit: note('created: 2026-09-10T08:00:00+02:00\n', '') });
  await openMore(p1);
  assert.equal(await dateValue(p1, 'modified'), 'Sep 10, 2026, 8:00 AM', 'without created: Modified');
  assert.equal(await dateLine(p1, 'created').count(), 0, 'and no Created line');
  await p1.close();
  const p2 = await phonePage(browser);
  await open(p2, `note/${OBYCEJNA}`, { edit: note('created: 2026-09-10T08:00:00+02:00', 'created: včera') });
  await openMore(p2);
  assert.equal(await dateValue(p2, 'created'), 'včera', 'a value that is no date-time as written');
  await p2.close();
  const p3 = await phonePage(browser);
  const c3 = await open(p3, `note/${KOS}`, { edit: (g) => { g[nfc(KOS)] = object('Stará cesta', '101', '', 'Text v koši.'); } });
  await must(main(p3).getByText('Text v koši.').first(), 'the trashed note', 8000);
  const b3 = await fileStateOf(c3);
  await openMore(p3);
  assert.equal(await dateValue(p3, 'modified'), 'Sep 11, 2026, 6:05 PM', 'a read-only note shows them too');
  await assertZeroWrites(c3, b3, 'a read-only note\'s menu');
  await p3.close();
});

test('fr_typ_08_ac19_dates_in_the_more_menu_setting_zone_and_no_file', async ({ browser }) => {
  test.setTimeout(180_000);
  const late = (g: Record<string, string>) => { g[nfc(OBYCEJNA)] = stamped(g[nfc(OBYCEJNA)], '2026-10-19T23:45:00+02:00'); };
  for (const [zone, want] of [['Europe/Prague', 'Oct 19, 2026, 11:45 PM'], ['America/Los_Angeles', 'Today, 2:45 PM']] as const) {
    const ctx = await browser.newContext({ viewport: FRAME, hasTouch: true, isMobile: true, timezoneId: zone });
    const p = await ctx.newPage();
    await open(p, `note/${OBYCEJNA}`, { edit: late, now: '2026-10-20T00:30:00+02:00' });
    await openMore(p);
    assert.equal(await dateValue(p, 'modified'), want, `${zone}: Today follows the app's zone, not UTC`);
    await ctx.close();
  }
  const iso = await phonePage(browser);
  await open(iso, `note/${OBYCEJNA}`, { uiState: tabsUi({ previewMode: 'off', extra: { dateTime: { date: 'iso', time: '24', week: 'region' } } }) });
  await openMore(iso);
  const c = await dateValue(iso, 'created');
  assert.ok(c.includes('2026-09-10') && c.includes('08:00') && !/[AP]M/.test(c), `the Date & time setting: ISO, 24-hour: ${c}`);
  await iso.close();
  for (const route of ['new/page', 'daily/2026-10-15']) {
    const p = await phonePage(browser);
    await open(p, route);
    await needBody(p, route);
    if (await seen(moreButton(p), 500)) {
      await openMore(p);
      assert.equal((await entriesOf(p)).at(-1), 'item', `${route}: no separator at the end of the menu`);
    }
    assert.equal(await p.locator('[data-note-dates], [data-note-date]').count(), 0, `${route}: no dates`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-26

/** 40 characters, wide enough to be cut off at 412 px too. */
const LONG = nfc('HROMADNÁ-OBJEDNÁVKA-VÝMĚNNÝCH-DOMÁCÍCH-M');
const EIGHT = ['účty', LONG, 'rozpočet', 'čtení', 'jarní-úklid', 'škola', 'zahrada', 'žádosti'].map(nfc);
const OSM = 'Pages/Osm štítků.md';
const eightVault = (f: Record<string, string>) => { f[nfc(OSM)] = object('Osm štítků', '126', `tags: [${EIGHT.join(', ')}]\n`, 'Text pod štítky.'); };

type Hit = { width: number; height: number; left: number; right: number; top: number; bottom: number };
/** The stretch around the control's centre where a touch hits it (`elementFromPoint`), up, down, left and right. */
const hitOf = (loc: Locator): Promise<Hit> => loc.first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
  const run = (dx: number, dy: number) => { let n = 0; while (n < 400 && hit(cx + dx * n, cy + dy * n)) n += 0.5; return n; };
  const [l, rr, u, d] = [run(-1, 0), run(1, 0), run(0, -1), run(0, 1)];
  return { width: l + rr, height: u + d, left: cx - l, right: cx + rr, top: cy - u, bottom: cy + d };
});
const overlaps = (a: Hit, b: Hit) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

test('fr_ux_04_ac26_tags_row_on_the_phone', async ({ browser }) => {
  test.setTimeout(300_000);
  assert.equal([...LONG].length, 40, 'setup: one tag is 40 characters long');
  for (const size of [FRAME, SMALL] as Size[]) for (const theme of ['light', 'dark'] as const) {
    const how = `${size.width} × ${size.height}, ${theme}`;
    const page = await phonePage(browser);
    const core = await open(page, `note/${OSM}`, { edit: eightVault, viewport: size, theme });
    await needTabs(page, 'Osm štítků');
    const before = await fileStateOf(core);
    await needRow(page, how);
    assert.deepEqual(await tagsShown(page), EIGHT, `${how}: the eight tags in file order`);
    // the chips wrap inside the page
    const boxes = await chips(page).evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
    assert.equal(boxes.length, 8, `${how}: eight chips`);
    assert.deepEqual(boxes.filter((b) => b.left < -0.5 || b.right > size.width + 0.5), [], `${how}: every chip is inside the page`);
    assert.ok(new Set(boxes.map((b) => Math.round(b.top))).size >= 2, `${how}: the chips wrap onto further lines`);
    const side = await sidewaysOverflow(page);
    assert.ok(side.scrollWidth <= side.innerWidth && side.offenders.length === 0, `${how}: nothing scrolls sideways (${JSON.stringify(side)})`);
    // the long name ends with an ellipsis before its ×
    const cut = await chipLink(page, LONG).first().evaluate((a) => {
      const e = [a, ...a.querySelectorAll('*')].find((x) => getComputedStyle(x).textOverflow === 'ellipsis' && x.scrollWidth > x.clientWidth) as HTMLElement | undefined;
      return e ? { right: e.getBoundingClientRect().right, nowrap: getComputedStyle(e).whiteSpace } : null;
    });
    assert.ok(cut, `${how}: the 40-character name is cut off with an ellipsis`);
    const x = await box(removeBtn(page, LONG), `${how}: the long tag's ×`);
    assert.ok(cut!.right <= x.left + x.width / 2 && x.right <= size.width + 0.5, `${how}: the ellipsis is before the ×, which stays on the page`);
    // hit areas
    const hits: [string, Hit][] = [];
    for (const n of EIGHT) {
      hits.push([`#${n}`, await hitOf(await must(chipLink(page, n), `#${n}`))], [`× of ${n}`, await hitOf(await must(removeBtn(page, n), `Remove tag ${n}`))]);
    }
    const plus = await hitOf(await must(addBtn(page), 'Add tag'));
    assert.deepEqual(hits.filter(([, h]) => h.height < 39 || h.width < 31).map(([n, h]) => `${n}: ${h.width} × ${h.height}`), [], `${how}: each tag and each × is hit over at least 32 × 40 px`);
    assert.ok(plus.width >= 47 && plus.height >= 39, `${how}: + is hit over at least 48 × 40 px (${plus.width} × ${plus.height})`);
    const all: [string, Hit][] = [...hits, ['+', plus]];
    const over: string[] = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlaps(all[i][1], all[j][1])) over.push(`${all[i][0]} and ${all[j][0]}`);
    assert.deepEqual(over, [], `${how}: no two hit areas overlap`);
    // the field opened by +
    await tap(page, addBtn(page), '+');
    const field = await must(tagField(page), `${how}: the combobox Tag`);
    assert.ok(parseFloat(await field.evaluate((e) => getComputedStyle(e).fontSize)) >= 16, `${how}: the field's text is at least 16 px`);
    await keyboard(page, true);
    if (size === SMALL) await page.setViewportSize({ width: SMALL.width, height: KEYBOARD.height - (FRAME.height - SMALL.height) });
    const bottom = await page.evaluate(() => innerHeight);
    const list = await must(suggestions(page), `${how}: the listbox Tag suggestions with the keyboard shown`);
    const inView = (r: { top: number; bottom: number } | null) => !!r && r.top >= -0.5 && r.bottom <= bottom + 0.5;
    const [fr, lr] = await eventually(async () => [await rect(field), await rect(list)] as const, ([a, b]) => inView(a) && inView(b), 1500);
    assert.ok(inView(fr) && inView(lr), `${how}: the field and its suggestions stay above the keyboard (field ${fr?.top}…${fr?.bottom}, list ${lr?.top}…${lr?.bottom}, keyboard from ${bottom})`);
    const low = await list.getByRole('option').evaluateAll((os) => os.map((o) => o.getBoundingClientRect().height));
    assert.ok(low.length > 0, `${how}: suggestions are offered`);
    assert.deepEqual(low.filter((h) => h < 47.5), [], `${how}: each suggestion is at least 48 px high`);
    await keyboard(page, false, size);
    await systemBack(page);
    assert.equal(await eventually(() => tagField(page).count(), (c) => c === 0, 1500), 0, `${how}: Back closes the field first`);
    assert.ok(await h1Is(page, 'Osm štítků') && await selectedIs(page, 'note'), `${how}: and the note stays`);
    await assertZeroWrites(core, before, `${how}: looking at the row`);
    if (theme === 'light') {
      // a tap at the centre of each tag opens its page
      for (const n of EIGHT) {
        await tap(page, chipLink(page, n), `#${n}`);
        assert.ok(await routeIs(page, core, `tag/${n.toLowerCase()}`), `${how}: a tap at the centre of #${n} opens its page`);
        await systemBack(page);
        await needTabs(page, 'Osm štítků after Back');
        await needRow(page, 'after Back');
      }
      await assertZeroWrites(core, before, `${how}: opening the tags' pages`);
      // a tap at the centre of each × removes that tag and no other
      let left = [...EIGHT];
      for (const n of [EIGHT[3], EIGHT[1], EIGHT[0], EIGHT[7], EIGHT[4], EIGHT[2], EIGHT[6], EIGHT[5]]) {
        await tap(page, removeBtn(page, n), `Remove tag ${n}`);
        left = left.filter((t) => t !== n);
        assert.deepEqual(await eventually(() => tagsShown(page), (t) => t.length <= left.length, 1500), left, `${how}: the × of ${n} removes it and no other`);
      }
      const file = await eventually(async () => (await core.files())[nfc(OSM)], (t) => !/^tags:/m.test(t), 3000);
      assert.ok(!/^tags:/m.test(file), `${how}: without tags the key is gone`);
    }
    await page.close();
  }
});
