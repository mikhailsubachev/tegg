// Slice AND-3, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-edit.md, creating on the phone:
// - FR-VLT-05 AC-16 (`New` opens the default type), AC-17 (an unsaved draft), AC-19 (the type button; D-3605);
// - FR-NAV-01 AC-25 (D-1343's create buttons on Search), FR-LNK-04 AC-14 (the Create offer as a sheet), FR-DLY-02
//   AC-11 (Today is virtual until a keystroke).
// Contract docs/contracts/android-edit.md §7.2, §7.5 (focus and `android_ime`), §10.3 (the type sheet), §10.4 (the offer),
// §10.7 (Search, Today), §2.4 rows 6, 7, 9, 10, §11.1 (the `hidden` flush). Fixtures: inbox/, search/ + search-page/,
// backlinks/, daily/ (each with new-empty/.tegg/), at 2026-10-14 12:00 Prague.
// Red-test readings (reported):
// the Create offer's rewrite case is one `link_create` that also rewrites the source (contract §2.4 row 9; the AC's "one
// more note_write" is that rewrite of the source file); a draft's "drops its history entry" is that a second Back
// doesn't return to it.
// Written from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  EDIT_NOW, assertWritesExactly, assertZeroWrites, barButton, bodyFocused, eventually, fileStateOf, flat, h1Is, h1Text, keyboard, loadVault, main, mainName,
  must, needBody, nfc, noteBody, notice, panel, phonePage, runById, saveState, searchField, hitArea, rect, draftTypeButton, openTypeSheet, seen, settledWriteCalls, sleep, startPhone, systemBack, tap, titleField, typeSheet,
  visibility, writeCalls, writesSeen, type FileState, type PhoneHandle,
} from './phone-helpers';
import { inboxVault } from './capture-helpers';
import { ime } from './phone-ime';
import { typeChipOf } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOT_SAVED = 'Not saved yet. Start typing to create this note.';
const withDefault = (value: string) => inboxVault((f) => { f['.tegg/vault.yml'] = f['.tegg/vault.yml']!.replace(/^default-type: .*$/m, `default-type: ${value}`); });
const gone = (loc: Locator, ms = 2000) => eventually(() => loc.count(), (n) => n === 0, ms).then((n) => n === 0);
// Slice AND-6 (RA31, AP-2440): on a note with tabs the h1 is the tab page's title (AC-Test-Change, D-3063).
const activeIsH1 = (page: Page) => page.evaluate(() => { const a = document.activeElement; return !!a && a.tagName === 'H1' && (!!a.closest('header, [role="banner"]') || (a.classList.contains('note-title') && !!a.closest('section[role="tabpanel"][data-note-panel]'))); });
const optionNames = (page: Page) => typeSheet(page).getByRole('listbox', { name: 'Types' }).getByRole('option').evaluateAll((os) => os.map((o) => ((o as HTMLElement).innerText ?? '').split('\n')[0].trim().normalize('NFC')));

// ------------------------------------------------------------------------------------------------ FR-VLT-05 AC-16

const isActive = (loc: Locator) => loc.evaluate((e) => e === document.activeElement || e.contains(document.activeElement));
const titleText = async (page: Page) => nfc(await titleField(page).evaluate((e) => ('value' in e ? String((e as HTMLInputElement).value) : (e as HTMLElement).innerText)));
const option = (page: Page, name: RegExp) => typeSheet(page).getByRole('option', { name });
/** An unsaved draft is shown: its h1, `Title` in edit mode, `Not saved yet…`, and no type sheet. */
async function draftIs(page: Page, h1: string, what: string) {
  const title = await must(titleField(page), `${what}: Title`);
  assert.ok(await h1Is(page, h1), `${what}: the h1 ${h1} (shown: ${await h1Text(page)})`);
  assert.ok(await eventually(() => isActive(title), (v) => v, 1500), `${what}: the caret is in Title`);
  assert.equal(await typeSheet(page).count(), 0, `${what}: no New object sheet`);
  await must(main(page).getByText(NOT_SAVED, { exact: true }), `${what}: Not saved yet…`);
}
/** `android_ime` was last asked to show the keyboard, by a call after the first `from` ones. */
async function keyboardAskedFor(core: PhoneHandle, from: number, what: string) {
  const calls = await eventually(() => core.imeCalls(), (c) => c.length > from && c.at(-1) === true, 1500);
  assert.ok(calls.length > from && calls.at(-1) === true, `${what}: android_ime(true) (${JSON.stringify(calls.slice(from))})`);
}

test('fr_vlt_05_ac16_new_opens_the_default_type', async ({ page }) => {
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  const nw = await must(barButton(page, 'New'), 'the bottom bar\'s New');
  assert.equal(await nw.getAttribute('aria-disabled'), null, 'New is enabled (no aria-disabled)');
  assert.equal(await nw.getAttribute('aria-description'), null, 'no phone.newLater');
  for (const how of ['tap', 'command'] as const) {
    const n = (await core.imeCalls()).length;
    if (how === 'command') assert.equal(await runById(page, 'object.new'), 'ok', 'object.new'); else await tap(page, nw, 'New');
    await draftIs(page, 'New Quick Note', how);
    await keyboardAskedFor(core, n, how);
    assert.deepEqual((await core.imeCalls()).slice(n), [true], `${how}: with the keyboard (android_ime(true) once)`);
    assert.equal(await systemBack(page), 'handled', `${how}: Back`);
    assert.ok(await h1Is(page, 'Inbox'), `${how}: Back returns to the route New was tapped on`);
  }
  await assertZeroWrites(core, before, 'New and Back');
});

test('fr_vlt_05_ac16_new_follows_the_vault_default', async ({ browser }) => {
  for (const [value, h1] of [['nápad', 'New Nápad'], ['Daily Note', 'New Quick Note'], ['Neexistuje', 'New Quick Note']] as const) {
    const p = await phonePage(browser);
    const core = await startPhone(p, { vault: withDefault(value), route: 'inbox', now: EDIT_NOW });
    const before = await fileStateOf(core);
    await tap(p, barButton(p, 'New'), 'New');
    await draftIs(p, h1, `default-type: ${value}`);
    await assertZeroWrites(core, before, `default-type: ${value}`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-VLT-05 AC-17

test('fr_vlt_05_ac17_choice_opens_an_unsaved_draft', async ({ page, browser }) => {
  // the draft left untouched (Back) writes nothing and drops its history entry
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  await tap(page, barButton(page, 'New'), 'New');
  await draftIs(page, 'New Quick Note', 'New');
  await systemBack(page);
  assert.ok(await h1Is(page, 'Inbox'), 'Back leaves the draft');
  assert.equal(await systemBack(page), 'handled', 'Back from the Inbox');
  assert.ok(await eventually(() => mainName(page), (n) => n === 'Menu', 3000) === 'Menu', 'the draft\'s history entry is dropped (Back from the Inbox shows the Menu page, D-3122)');
  assert.equal(await systemBack(page), 'handled', 'and Back on the Menu page stays in the app (D-3154)');
  assert.equal(await mainName(page), 'Menu', 'still the Menu page');
  await assertZeroWrites(core, before, 'an untouched draft');
  // the first write creates Nápady/<title>.md with the template's values: Nápad as the default, and chosen
  for (const how of ['default', 'chosen'] as const) {
    const p = await phonePage(browser);
    const c = await startPhone(p, { vault: how === 'default' ? withDefault('nápad') : inboxVault(), route: 'inbox', now: EDIT_NOW });
    const b = await fileStateOf(c);
    if (how === 'default') await tap(p, barButton(p, 'New'), 'New');
    else { await openTypeSheet(p, 'tap'); await tap(p, option(p, /^Nápad\b/), 'Nápad'); }
    await draftIs(p, 'New Nápad', how);
    await ime(p, [{ text: 'Čajovna' }, { enter: true }]);
    await settledWriteCalls(c, 1, 3000);
    await assertWritesExactly(c, b, [{ cmd: 'note_create', path: 'Nápady/Čajovna.md' }], `${how}: D-522's first write`);
    const t = (await c.files())['Nápady/Čajovna.md'] ?? '';
    for (const re of [/^type: nápad {2}$/m, /^hodnocení: 3 {2}$/m, /^oblast: osobní {2}$/m, /^review: unreviewed {2}$/m]) assert.match(t, re, `${how}: the first write holds ${re.source}`);
    await p.close();
  }
  // Task: new/task; its first write holds status: To do
  const p2 = await phonePage(browser);
  const c2 = await startPhone(p2, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  await openTypeSheet(p2, 'tap');
  await tap(p2, option(p2, /^Task\b/), 'Task');
  await draftIs(p2, 'New Task', 'new/task');
  await ime(p2, [{ text: 'Zalít kytky' }, { enter: true }]);
  await settledWriteCalls(c2, 1, 3000);
  assert.match((await c2.files())['Tasks/Zalít kytky.md'] ?? '', /^status: To do {2}$/m, 'status: To do (D-470)');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-VLT-05 AC-19

const TITLE = 'Plán výletu';
/** `New` on the Inbox, with `Plán výletu` typed into `Title` and not committed. */
async function typedDraft(page: Page): Promise<{ core: PhoneHandle; before: FileState }> {
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  await tap(page, barButton(page, 'New'), 'New');
  await draftIs(page, 'New Quick Note', 'New');
  await ime(page, [{ text: TITLE }]);
  assert.equal(await titleText(page), TITLE, 'Title holds the typed text');
  return { core, before };
}
async function openFromButton(page: Page) {
  await tap(page, draftTypeButton(page), 'the type button');
  return must(typeSheet(page), 'the sheet "New object"');
}

test('fr_vlt_05_ac19_type_button_opens_the_sheet', async ({ page }) => {
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  await tap(page, barButton(page, 'New'), 'New');
  await draftIs(page, 'New Quick Note', 'New');
  const b = await must(main(page).getByRole('button', { name: 'Type: Quick Note', exact: true }), 'the button Type: Quick Note');
  assert.equal(await b.getAttribute('aria-haspopup'), 'dialog', 'aria-haspopup="dialog"');
  assert.equal(await b.getAttribute('data-command'), 'phone.draft.type', 'its command');
  assert.match(flat(await b.innerText()), /Quick Note$/, 'it shows the type\'s name');
  assert.equal(await b.locator('svg').count() >= 1, true, 'and the type\'s icon');
  const hit = await hitArea(b);
  assert.ok(hit.width >= 48 && hit.height >= 48, `its hit area is at least 48 × 48 px: ${JSON.stringify(hit)}`);
  const [rb, rt] = [await rect(b), await rect(titleField(page))];
  assert.ok(rb!.bottom <= rt!.top + 0.5, `it stands above Title (${rb!.bottom}, ${rt!.top})`);
  // a tap and the command open the same sheet
  for (const how of ['tap', 'command'] as const) {
    if (how === 'command') assert.equal(await runById(page, 'phone.draft.type'), 'ok', 'phone.draft.type'); else await tap(page, b, 'the type button');
    const s = await must(typeSheet(page), `${how}: the sheet "New object"`);
    assert.equal(await s.getAttribute('aria-modal'), 'true', `${how}: a modal bottom sheet`);
    const field = await must(s.getByRole('combobox', { name: 'Choose a type' }), 'the combobox Choose a type');
    await sleep(400); // fixed-wait: a late focus must not come
    assert.equal(await isActive(field), false, `${how}: Choose a type isn't focused at opening`);
    assert.deepEqual(await optionNames(page), ['Page', 'Task', 'Quick Note', 'Nápad', 'Schůzka'], `${how}: Types in FR-VLT-05 AC-8's order`);
    const sel = s.getByRole('option', { selected: true });
    assert.equal(await sel.count(), 1, `${how}: one type is selected`);
    assert.match(flat(await sel.innerText()), /^Quick Note\b.*Default/, `${how}: the draft's type is selected, and the default is marked`);
    if (how === 'tap') { await systemBack(page); assert.ok(await gone(typeSheet(page)), 'Back closes it'); }
  }
  // after a tap on the field, typing filters (AC-11)
  const field = typeSheet(page).getByRole('combobox', { name: 'Choose a type' });
  await field.tap();
  await field.pressSequentially('sch');
  assert.deepEqual(await eventually(() => optionNames(page), (n) => n.length === 1, 1500), ['Schůzka'], 'typing filters');
  await assertZeroWrites(core, before, 'the type sheet');
});

test('fr_vlt_05_ac19_type_button_changes_the_draft', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  await openFromButton(page);
  await sleep(1200); // fixed-wait: the sheet taking the focus must not commit the title
  await assertZeroWrites(core, before, 'opening the sheet with a typed title');
  const n = (await core.imeCalls()).length;
  await tap(page, option(page, /^Nápad\b/), 'Nápad');
  await draftIs(page, 'New Nápad', 'Nápad chosen');
  assert.equal(await titleText(page), TITLE, 'Title still holds the typed text');
  await keyboardAskedFor(core, n, 'Nápad chosen');
  await must(main(page).getByRole('button', { name: 'Type: Nápad', exact: true }), 'the button Type: Nápad');
  // the draft's type is selected now; Default stays with the vault's default
  await openFromButton(page);
  const sel = typeSheet(page).getByRole('option', { selected: true });
  assert.deepEqual((await sel.allInnerTexts()).map((t) => flat(t).split(' ')[0]), ['Nápad'], 'Nápad is selected');
  assert.doesNotMatch(flat(await sel.innerText()), /Default/, 'Nápad isn\'t marked Default');
  assert.match(flat(await option(page, /^Quick Note\b/).innerText()), /Default/, 'Quick Note still is');
  await systemBack(page);
  await draftIs(page, 'New Nápad', 'the sheet closed');
  await sleep(1200); // fixed-wait: the change of type must not write later
  await assertZeroWrites(core, before, 'choosing a type');
  // Enter creates the one file
  await ime(page, [{ enter: true }]);
  await settledWriteCalls(core, 1, 3000);
  await sleep(1200); // fixed-wait: no second write may follow
  await assertWritesExactly(core, before, [{ cmd: 'note_create', path: 'Nápady/Plán výletu.md' }], 'Enter');
  assert.match((await core.files())['Nápady/Plán výletu.md'] ?? '', /^type: nápad {2}$/m, 'it is a Nápad');
  // after the first write: no type button; the type chip opens the type's page
  assert.ok(await h1Is(page, TITLE), 'the saved note');
  assert.ok(await gone(draftTypeButton(page)), 'no type button after the first write');
  await tap(page, typeChipOf(page), 'the type chip');
  assert.ok(await h1Is(page, 'Nápady'), 'the chip opens the type\'s page');
});

test('fr_vlt_05_ac19_closing_the_sheet_keeps_the_draft', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  for (const how of ['scrim', 'Close', 'Back', 'its own type'] as const) {
    const s = await openFromButton(page);
    const n = (await core.imeCalls()).length;
    if (how === 'scrim') await page.touchscreen.tap(206, 60);
    else if (how === 'Close') await tap(page, s.getByRole('button', { name: 'Close' }), 'Close');
    else if (how === 'Back') assert.equal(await systemBack(page), 'handled', 'Back with the sheet open');
    else await tap(page, option(page, /^Quick Note\b/), 'Quick Note');
    assert.ok(await gone(typeSheet(page)), `${how} closes the sheet`);
    await draftIs(page, 'New Quick Note', how);
    assert.equal(await titleText(page), TITLE, `${how}: the typed title is kept`);
    await must(main(page).getByRole('button', { name: 'Type: Quick Note', exact: true }), `${how}: the type is kept`);
    await keyboardAskedFor(core, n, how);
  }
  await sleep(1200); // fixed-wait: closing the sheet must not write later
  await assertZeroWrites(core, before, 'closing the sheet');
});

test('fr_vlt_05_ac19_one_back_after_a_change_of_type', async ({ page }) => {
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  await openTypeSheet(page, 'tap');
  await tap(page, option(page, /^Nápad\b/), 'Nápad');
  await draftIs(page, 'New Nápad', 'Nápad chosen');
  assert.equal(await systemBack(page), 'handled', 'one Back');
  assert.ok(await h1Is(page, 'Inbox'), 'one Back leaves the draft for the Inbox');
  await systemBack(page);
  assert.equal(await eventually(() => mainName(page), (n) => n === 'Menu', 3000), 'Menu', 'neither draft is left in the history');
  await assertZeroWrites(core, before, 'a changed, untitled draft');
});

test('fr_vlt_05_ac19_background_with_the_sheet_open', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  await openFromButton(page);
  const row = await (await must(option(page, /^Nápad\b/), 'Nápad')).elementHandle();
  assert.ok(row, 'the row Nápad');
  // the background, then a choice in the same task: the row may still be drawn, but it can't choose any more
  await row!.evaluate((e) => {
    const t = (window as unknown as { __TEGG_TEST__: { visibility(s: string): void } }).__TEGG_TEST__;
    t.visibility('hidden');
    (e as HTMLElement).click();
  });
  await settledWriteCalls(core, 1, 3000);
  assert.ok(await gone(typeSheet(page)), 'the sheet is closed');
  await visibility(page, 'visible');
  await sleep(1200); // fixed-wait: no second write may follow
  await assertWritesExactly(core, before, [{ cmd: 'note_create', path: 'Quick Notes/Plán výletu.md' }], 'the background');
  assert.match((await core.files())['Quick Notes/Plán výletu.md'] ?? '', /^type: quick-note {2}$/m, 'with the type the draft had');
  assert.equal(await typeSheet(page).count(), 0, 'the sheet stays closed');
  assert.equal(await draftTypeButton(page).count(), 0, 'the note is saved: no type button');
});

// QA review of D-3605: leaving, a sync run and a slow or retried first write.

test('fr_vlt_05_ac19_leaving_after_a_change_of_type_saves_the_title', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  await openFromButton(page);
  await tap(page, option(page, /^Nápad\b/), 'Nápad');
  await draftIs(page, 'New Nápad', 'Nápad chosen');
  assert.equal(await systemBack(page), 'handled', 'Back');
  assert.ok(await h1Is(page, 'Inbox'), 'Back leaves the draft');
  await settledWriteCalls(core, 1, 3000);
  await assertWritesExactly(core, before, [{ cmd: 'note_create', path: 'Nápady/Plán výletu.md' }], 'leaving the draft');
});

test('fr_vlt_05_ac19_a_sync_run_leaves_a_typed_title_alone', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  const syncFlush = () => page.evaluate(() => (window as unknown as { __teggFake: { emit(e: string, p: unknown): void } }).__teggFake.emit('sync:flush', { runId: 1 }));
  await syncFlush();
  await sleep(800); // fixed-wait: the sync run must not write the draft
  await assertZeroWrites(core, before, 'a sync run while the title is typed');
  await openFromButton(page);
  await syncFlush();
  await sleep(800); // fixed-wait: the sync run must not write the draft
  assert.equal(await typeSheet(page).count(), 1, 'the sheet stays open');
  await tap(page, option(page, /^Nápad\b/), 'Nápad');
  await draftIs(page, 'New Nápad', 'Nápad chosen');
  await assertZeroWrites(core, before, 'and nothing is written');
});

test('fr_vlt_05_ac19_no_choice_while_the_first_write_is_on_its_way', async ({ page }) => {
  const { core, before } = await typedDraft(page);
  await core.delayCommand('note_create', 1500);
  await ime(page, [{ enter: true }]);
  await eventually(() => writeCalls(core), (w) => w.length === 1, 1000);
  const b = draftTypeButton(page);
  if (await b.count()) await b.evaluate((e) => (e as HTMLElement).click());
  await sleep(300); // fixed-wait: the sheet must not open
  assert.equal(await typeSheet(page).count(), 0, 'the sheet doesn\'t open during the first write');
  assert.ok(await h1Is(page, TITLE), 'the saved note');
  await sleep(1200); // fixed-wait: no second write may follow
  await assertWritesExactly(core, before, [{ cmd: 'note_create', path: 'Quick Notes/Plán výletu.md' }], 'one file');
});

// ------------------------------------------------------------------------------------------------ FR-NAV-01 AC-25

const searchVault = () => loadVault('Hledání', ['search', 'search-page', 'new-empty/.tegg']);

test('fr_nav_01_ac25_create_from_search_on_the_phone', async ({ page, browser }) => {
  const core = await startPhone(page, { vault: searchVault(), route: 'search', now: EDIT_NOW });
  const before = await fileStateOf(core);
  const q = await must(searchField(page), 'Search query');
  assert.equal(await page.getByRole('button', { name: /^Create “/ }).count(), 0, 'no text: no create buttons');
  await q.fill('cteni');
  const count = await must(main(page).getByRole('status').filter({ hasText: /results?/ }).first(), 'the count line', 3000);
  const line = count.locator('xpath=..');
  await must(line.getByRole('button', { name: 'Create “cteni”' }), 'the count line ends with Create “cteni”');
  await must(line.getByRole('button', { name: 'as…' }), 'and as…');
  // the search key opens the first result and never creates
  await q.press('Enter');
  await sleep(600);
  assert.notEqual(await h1Text(page), 'Search', 'the search key opens the first result');
  assert.deepEqual(await writesSeen(core), [], 'and never creates');
  await systemBack(page);
  // as… opens the type sheet
  await (await must(searchField(page), 'Search query')).fill('cteni');
  await (await must(main(page).getByRole('button', { name: 'as…' }), 'as…')).click();
  await must(typeSheet(page), 'as… opens the type sheet');
  await systemBack(page);
  await assertZeroWrites(core, before, 'search, the search key, as…');
  // Create “cteni” writes exactly Quick Notes/cteni.md and opens it, title fixed, no keyboard
  await (await must(main(page).getByRole('button', { name: 'Create “cteni”' }), 'Create “cteni”')).click();
  await settledWriteCalls(core, 1, 3000);
  await assertWritesExactly(core, before, [{ cmd: 'note_create', path: 'Quick Notes/cteni.md' }], 'Create “cteni”');
  assert.ok(await h1Is(page, 'cteni'), 'it opens the new note');
  assert.equal(await titleField(page).count(), 0, 'its title is fixed (FR-EDT-01 AC-18)');
  assert.ok(await eventually(() => activeIsH1(page), (v) => v, 1500), 'no caret: the focus on the h1 (FR-EDT-01 AC-16)');
  assert.deepEqual(await core.imeCalls(), [], 'no keyboard');
  // the empty state with both buttons
  const p2 = await phonePage(browser);
  await startPhone(p2, { vault: searchVault(), route: 'search', now: EDIT_NOW });
  await (await must(searchField(p2), 'Search query')).fill('borůvkový koláč');
  await must(main(p2).getByText('No matches. Create “borůvkový koláč”?', { exact: true }), 'No matches. Create “borůvkový koláč”?', 3000);
  await must(main(p2).getByRole('button', { name: 'Create “borůvkový koláč”' }), 'Create “borůvkový koláč”');
  await must(main(p2).getByRole('button', { name: 'as…' }), 'as…');
  assert.equal(await main(p2).getByText(/^Nothing matches/).count(), 0, 'AND-2\'s Nothing matches … is gone');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-LNK-04 AC-14

const backlinksVault = () => loadVault('Odkazy', ['backlinks', 'new-empty/.tegg']);
const ROZBITE = 'Pages/Rozbité odkazy.md';
const offer = (page: Page) => page.getByRole('dialog', { name: 'Create note' });
async function tapLink(page: Page, text: string) {
  const chip = noteBody(page).locator('[data-wikilink], .chip, a').filter({ hasText: text }).first();
  await tap(page, chip, `[[${text}]]`);
}

test('fr_lnk_04_ac14_create_offer_on_the_phone', async ({ browser }) => {
  let page = await phonePage(browser);
  let core = await startPhone(page, { vault: backlinksVault(), route: `note/${ROZBITE}`, now: EDIT_NOW });
  let before = await fileStateOf(core);
  await needBody(page, 'Rozbité odkazy');
  await tapLink(page, 'Neexistuje');
  const o = await must(offer(page), 'the sheet "Create note"');
  await must(o.getByText('No note named "Neexistuje"', { exact: true }), 'No note named "Neexistuje"');
  await must(o.getByText('Type: Quick Note', { exact: false }), 'Type: Quick Note');
  assert.equal(await notice(page).filter({ hasText: /No note named/ }).count(), 0, 'AND-2\'s notice is no longer shown');
  await (await must(o.getByRole('button', { name: 'Create "Neexistuje"' }), 'Create "Neexistuje"')).click();
  await settledWriteCalls(core, 1, 3000);
  await assertWritesExactly(core, before, [{ cmd: 'link_create', path: 'Quick Notes/Neexistuje.md' }], 'Create "Neexistuje"');
  assert.ok(await h1Is(page, 'Neexistuje'), 'it opens the new note');
  assert.equal(await titleField(page).count(), 0, 'with its title fixed');
  assert.deepEqual(await core.imeCalls(), [], 'no keyboard');
  await page.close();
  // [[Q3: plán?]]: created as AC-7 says, the clicked link rewritten in the source
  page = await phonePage(browser);
  core = await startPhone(page, { vault: backlinksVault(), route: `note/${ROZBITE}`, now: EDIT_NOW });
  before = await fileStateOf(core);
  await needBody(page, 'Rozbité odkazy');
  await tapLink(page, 'Q3: plán?');
  await (await must(offer(page).getByRole('button', { name: /^Create "/ }), 'Create')).click();
  const w = await eventually(() => writeCalls(core), (x) => x.length >= 1, 3000);
  assert.equal(w[0].cmd, 'link_create', 'link_create first');
  assert.deepEqual(w.slice(1).map((x) => [x.cmd, x.path]).filter(([c, p]) => !(c === 'note_write' && p === nfc(ROZBITE))), [], 'one link_create, then only the rewrite of the clicked link');
  const files = await core.files();
  const made = Object.keys(files).filter((p) => !(p in before.files));
  assert.equal(made.length, 1, `one new file: ${made}`);
  assert.ok(!files[nfc(ROZBITE)].includes('[[Q3: plán?]]') && files[nfc(ROZBITE)] !== before.files[nfc(ROZBITE)], 'the clicked link is rewritten in the source (the one more write)');
  await page.close();
  // AC-11's re-check: a file that appears meanwhile isn't overwritten
  page = await phonePage(browser);
  core = await startPhone(page, { vault: backlinksVault(), route: `note/${ROZBITE}`, now: EDIT_NOW });
  await needBody(page, 'Rozbité odkazy');
  await tapLink(page, 'Neexistuje');
  await must(offer(page), 'the offer');
  const appeared = '---\nid: 01JBAN3000000000000000N001\ntype: page\ntitle: Neexistuje\n---\nUž existuje.\n';
  await core.setFile('Pages/Neexistuje.md', appeared, { silent: true });
  await offer(page).getByRole('button', { name: /^Create "/ }).click();
  await sleep(1200);
  assert.equal((await core.files())['Pages/Neexistuje.md'], appeared, 'the appeared file keeps its bytes');
  assert.ok(!Object.keys(await core.files()).includes('Quick Notes/Neexistuje.md'), 'no second file (the re-check)');
  await page.close();
  // in a read view, Create is aria-disabled for the rewrite case only
  page = await phonePage(browser);
  core = await startPhone(page, { vault: backlinksVault(), route: `note/${ROZBITE}`, now: EDIT_NOW, nfdNames: [ROZBITE] });
  await must(saveState(page).filter({ hasText: 'Read-only' }), 'the read view');
  await tap(page, main(page).locator('[data-wikilink], .chip, a').filter({ hasText: 'Q3: plán?' }).first(), '[[Q3: plán?]]');
  assert.equal(await (await must(offer(page).getByRole('button', { name: /^Create "/ }), 'Create')).getAttribute('aria-disabled'), 'true', 'the rewrite case: Create aria-disabled');
  await systemBack(page);
  await tap(page, main(page).locator('[data-wikilink], .chip, a').filter({ hasText: /^Neexistuje$/ }).first(), '[[Neexistuje]]');
  assert.notEqual(await (await must(offer(page).getByRole('button', { name: /^Create "/ }), 'Create')).getAttribute('aria-disabled'), 'true', 'no rewrite: Create enabled');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-DLY-02 AC-11

const dailyVault = () => loadVault('Deník', ['daily', 'new-empty/.tegg']);

test('fr_dly_02_ac11_today_virtual_until_a_keystroke_on_the_phone', async ({ page, browser }) => {
  const core = await startPhone(page, { vault: dailyVault(), route: 'inbox', now: EDIT_NOW });
  const before = await fileStateOf(core);
  await (await must(barButton(page, 'Today'), 'Today')).click();
  const body = await needBody(page, 'virtual daily/2026-10-14');
  await must(main(page).getByText(NOT_SAVED, { exact: true }), 'Not saved yet…');
  assert.deepEqual(await core.imeCalls(), [], 'no keyboard on opening');
  assert.equal(await bodyFocused(page), false, 'no caret on opening');
  await body.tap();
  await keyboard(page, true);
  await ime(page, [{ text: '[[' }]);
  await must(panel(page, 'Link suggestions'), 'a panel');
  await page.keyboard.press('Escape');
  await ime(page, [{ backspace: true }, { backspace: true }]);
  await keyboard(page, false);
  await systemBack(page);
  await sleep(1500);
  await assertZeroWrites(core, before, 'opening, tapping, panels without a choice and leaving');
  // typing Dnes: exactly Daily/2026-10-14.md once, through daily_create
  await (await must(barButton(page, 'Today'), 'Today')).click();
  await (await needBody(page, 'Today')).tap();
  await keyboard(page, true);
  await ime(page, [{ text: 'Dnes' }]);
  await sleep(1500);
  await assertWritesExactly(core, before, [{ cmd: 'daily_create', path: 'Daily/2026-10-14.md' }], 'Dnes');
  const t = (await core.files())['Daily/2026-10-14.md'] ?? '';
  const keys = t.split('\n').slice(1, t.indexOf('\n---') > 0 ? undefined : 0).map((l) => l.split(':')[0]).filter((k) => /^[a-z]+$/.test(k));
  assert.deepEqual(keys.filter((k) => ['id', 'type', 'title', 'date', 'review', 'created', 'modified'].includes(k)), ['id', 'type', 'title', 'date', 'review', 'created', 'modified'], 'AC-2\'s frontmatter order');
  assert.match(t, /^date: 2026-10-14 {2}$/m, 'date: 2026-10-14');
  assert.ok(!(await seen(main(page).getByText(NOT_SAVED, { exact: true }), 300)), 'the marker goes');
  // HOME within 50 ms of the keystroke flushes it (AC-4)
  const p2 = await phonePage(browser);
  const c2 = await startPhone(p2, { vault: dailyVault(), route: 'daily/2026-10-14', now: EDIT_NOW });
  await (await needBody(p2, 'Today')).tap();
  await keyboard(p2, true);
  await ime(p2, [{ text: 'D' }]);
  await visibility(p2, 'hidden');
  const w = await settledWriteCalls(c2, 1, 1000);
  assert.deepEqual(w, [{ cmd: 'daily_create', path: 'Daily/2026-10-14.md' }], 'the hidden flush writes the day');
  await p2.close();

});
