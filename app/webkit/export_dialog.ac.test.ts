// Slice EX-1, L5 (WebKit + fake core): the command `Export…` and the dialog `Export note`, docs/acceptance/export.md
// FR-EXP-01 AC-1 (where it is), AC-2 (the dialog), AC-3 (the newest text), AC-4 (saving), AC-7 (strings, themes),
// FR-EXP-02 AC-8 (nothing is made before queries are there; the failure message), AC-10 (not into the vault), AC-11
// (missing files), FR-EXP-04 AC-3 (the box follows the format). What the exports hold is export_content.ac.test.ts, the
// print page export_print.ac.test.ts, the phone phone_export.ac.test.ts. Interface docs/contracts/v1-export.md §5…§7.
// FR-EXP-02 AC-7 is tested here too (editing during `Exporting…`), its
// own layer is L6. A tag's page has `Export…` in its menu `Tag actions` (it has no `More`). FR-EXP-02 AC-13: the name
// of an Image or PDF object's export. Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  EX, MEDIA, alertIn, body, callsOf, cancelBtn, choose, click, dialog, done, eventually, exportBtn, exportCalls, exportVault, failure, flat, format, main, must,
  mustBeChecked, needCall, nfc, openExport, openNoteAt, properties, runCommand, running, savesAsIs, setProperties, size, startAt, swap, vaultState,
} from './export-helpers';
import { isDisabled } from './capture-helpers';
import { absent, paletteDialog, paletteOptions, pseudoLocale } from './helpers';
import { caretIn, mergeDialog } from './editor-helpers';
import { axeContrast } from './read-helpers';
import { tagActionsBtn, tagActionsMenu } from './tags-helpers';
import { unwrappedTexts } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const MORE = (page: Page) => main(page).getByRole('button', { name: 'More', exact: true });
const MENU = (page: Page) => page.getByRole('menu', { name: 'More', exact: true });

/** The palette's options for `query`, once they are no longer those shown before typing. The palette stays open. */
async function paletteFor(page: Page, query: string): Promise<string[]> {
  await page.keyboard.press('Meta+k');
  await must(paletteDialog(page), 'the command palette');
  const all = JSON.stringify(await eventually(() => paletteOptions(page), (o) => o.length > 0));
  await page.getByRole('combobox', { name: 'Command query' }).fill(query);
  return (await eventually(() => paletteOptions(page), (o) => JSON.stringify(o) !== all)).map(flat);
}
async function closePalette(page: Page) {
  await page.keyboard.press('Escape');
  assert.ok(await absent(paletteDialog(page)), 'the palette is closed');
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-1

test('fr_exp_01_ac1_more_menu_and_palette_open_the_dialog', async ({ page }) => {
  await openNoteAt(page, EX.plan);
  await click(MORE(page), 'button "More"');
  await must(MENU(page), 'menu "More"');
  const items = (await MENU(page).getByRole('menuitem').allInnerTexts()).map(flat);
  const at = items.indexOf('Change type…');
  assert.ok(at >= 0, `setup: More has "Change type…": ${items.join(' | ')}`);
  assert.equal(items[at + 1], 'Export…', 'More: Export… follows Change type…');
  await click(MENU(page).getByRole('menuitem', { name: 'Export…', exact: true }), 'menuitem "Export…"');
  await must(dialog(page), 'More: the dialog "Export note"');
  await page.keyboard.press('Escape');
  assert.ok(await absent(dialog(page)), 'Esc closes it');
  assert.ok((await paletteFor(page, 'Export…')).includes('Export…'), 'the palette lists Export…, without a shortcut');
  await closePalette(page);
  await openExport(page);
});

const NOTES: [string, string, string?][] = [
  ['page', 'note/Pages/Jen text.md'],
  ['task', 'note/Tasks/Zalít skleník.md', '---\nid: 01JBEX10000000000000000091\ntype: task\ntitle: Zalít skleník\nstatus: To do\n---\nVečer.\n'],
  ['quick_note', 'note/Quick Notes/Nápad na plot.md', '---\nid: 01JBEX10000000000000000092\ntype: quick-note\ntitle: Nápad na plot\n---\nNižší.\n'],
  ['daily_note', 'daily/2026-12-21', '---\nid: 01JBEX10000000000000000093\ntype: daily-note\ntitle: 2026-12-21\ndate: 2026-12-21\n---\nMrzlo.\n'],
  ['image', 'note/Images/Záhon.md'],
  ['pdf', 'note/PDFs/Rozpočet.md'],
  ['own_type', 'note/Záhony/Jižní záhon.md'],
];
for (const [what, route, text] of NOTES) {
  test(`fr_exp_01_ac1_offered_for_every_type (${what})`, async ({ page }) => {
    const path = route.startsWith('daily/') ? `Daily/${route.slice(6)}.md` : route.slice(5);
    await startAt(page, route, { vault: exportVault((f) => { if (text) f[nfc(path)] = text; }) });
    await click(MORE(page), 'button "More"', 8000);
    await must(MENU(page).getByRole('menuitem', { name: 'Export…', exact: true }), `${what}: More has "Export…"`);
    await page.keyboard.press('Escape');
    assert.ok(await absent(MENU(page)), 'the menu is closed');
    assert.ok((await paletteFor(page, 'Export…')).includes('Export…'), `${what}: the palette lists "Export…"`);
  });
}

test('fr_exp_01_ac1_offered_on_a_tags_page', async ({ page }) => {
  const text = '---\nid: 01JBEX10000000000000000094\ntype: tag\ntitle: zahrada\n---\nVšechno kolem zahrady.\n';
  const core = await startAt(page, 'tag/zahrada', { vault: exportVault((f) => { f['Tags/zahrada.md'] = text; }) });
  await must(main(page).getByRole('heading', { level: 1 }).filter({ hasText: 'zahrada' }), 'setup: the page of #zahrada', 8000);
  // In `Tag actions`, right before its last separator (v1-export §6.1).
  await click(tagActionsBtn(page), 'button "Tag actions"');
  await must(tagActionsMenu(page), 'menu "Tag actions"');
  const items = await tagActionsMenu(page).evaluate((m) => ([...m.querySelectorAll('[role="menuitem"], [role="separator"]')] as HTMLElement[])
    .map((e) => (e.getAttribute('role') === 'separator' ? '---' : (e.textContent ?? '').replace(/\s+/g, ' ').trim())));
  assert.ok(items.includes('---'), `setup: the menu has a separator: ${items.join(' | ')}`);
  assert.equal(items[items.lastIndexOf('---') - 1], 'Export…', `Export… comes before the last separator: ${items.join(' | ')}`);
  await click(tagActionsMenu(page).getByRole('menuitem', { name: 'Export…', exact: true }), 'menuitem "Export…"');
  await must(dialog(page), 'Tag actions: the dialog "Export note"');
  await page.keyboard.press('Escape');
  assert.ok(await absent(dialog(page)), 'Esc closes it');
  await openExport(page);
  await savesAsIs(page, 'Saves as zahrada.md');
  await click(exportBtn(page), 'button "Export…"');
  assert.equal((await needCall(core, 'export_write')).args.text, text, 'the tag\'s note is exported');
});

test('fr_exp_01_ac1_not_on_other_pages_nor_for_a_note_in_the_trash', async ({ page }) => {
  await openNoteAt(page, EX.plan);
  assert.ok((await paletteFor(page, 'Export…')).includes('Export…'), 'on a note the palette lists it');
  await closePalette(page);
  for (const [command, name] of [['Go to Inbox', 'Inbox'], ['Go to Tags', 'Tags'], ['Go to Trash', 'Trash'], ['Go to Queries', 'Queries']]) {
    await runCommand(page, command);
    await must(main(page).getByRole('heading', { level: 1, name, exact: true }), `setup: the page ${name}`, 5000);
    const got = await paletteFor(page, 'Export…');
    assert.ok(!got.includes('Export…'), `${name}: the palette doesn't list it: ${got.join(' | ')}`);
    await closePalette(page);
  }
  const other = await page.context().newPage();
  await startAt(other, `note/${EX.kos}`);
  await must(other.getByText('This object is in the trash. Restore it to edit it.'), 'setup: the note in the trash', 8000);
  assert.ok(!(await paletteFor(other, 'Export…')).includes('Export…'), 'a note in the trash: the palette doesn\'t list it');
  await closePalette(other);
  if (await MORE(other).count()) {
    await click(MORE(other), 'button "More"');
    await must(MENU(other), 'menu "More"');
    assert.equal(await MENU(other).getByRole('menuitem', { name: 'Export…', exact: true }).count(), 0, 'a note in the trash: not in More');
  }
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-2

test('fr_exp_01_ac2_what_the_dialog_shows', async ({ page }) => {
  await openNoteAt(page, EX.plan);
  await openExport(page);
  await mustBeChecked(format(page, 'Markdown'), true, 'it opens with Markdown');
  assert.equal(await dialog(page).getByRole('radiogroup').count(), 1, 'Markdown: only the group Format, no Page size');
  assert.equal(await dialog(page).getByRole('radio').count(), 3, 'three formats');
  await must(properties(page), 'checkbox "Include properties"');
  await must(cancelBtn(page), 'button "Cancel"');
  await must(exportBtn(page), 'button "Export…"');
  await savesAsIs(page, 'Saves as Plán zahrady.zip, with 2 images and 1 PDF');
  await choose(page, 'Plain text');
  await savesAsIs(page, 'Saves as Plán zahrady.txt');
  assert.equal(await dialog(page).getByRole('radiogroup').count(), 1, 'Plain text: no Page size');
  await choose(page, 'PDF');
  await savesAsIs(page, 'Saves as Plán zahrady.pdf');
  await mustBeChecked(size(page, 'A4'), true, 'PDF: A4 is chosen');
  await mustBeChecked(size(page, 'Letter'), false, 'PDF: Letter is not');
  await choose(page, 'Markdown');
  await savesAsIs(page, 'Saves as Plán zahrady.zip, with 2 images and 1 PDF');
  assert.ok(await absent(dialog(page).getByRole('radiogroup', { name: 'Page size', exact: true })), 'Page size goes with PDF');
});

test('fr_exp_01_ac2_the_name_of_a_note_without_files', async ({ page }) => {
  await openNoteAt(page, EX.jen);
  await openExport(page);
  await savesAsIs(page, 'Saves as Jen text.md');
});

for (const { path, title, saves } of MEDIA) {
  test(`fr_exp_02_ac13_an_object_is_saved_with_its_file (${title})`, async ({ page }) => {
    const core = await startAt(page, `note/${path}`);
    await must(MORE(page), 'setup: the note', 8000);
    await openExport(page);
    await savesAsIs(page, `Saves as ${title}.zip, with ${saves}`);
    await choose(page, 'Plain text');
    await savesAsIs(page, `Saves as ${title}.txt`);
    await choose(page, 'PDF');
    await savesAsIs(page, `Saves as ${title}.pdf`);
    await choose(page, 'Markdown');
    await click(exportBtn(page), 'button "Export…"');
    assert.deepEqual((await needCall(core, 'export_pick')).args, { name: `${title}.zip`, format: 'zip' }, 'the save dialog asks for a zip');
  });
}

/** The focused element of the dialog by its role and name, `outside` when the focus left it. */
const focusIn = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a?.closest('[role="dialog"]')) return 'outside';
  const input = a as HTMLInputElement;
  const by = a.getAttribute('aria-labelledby');
  const name = a.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : input.labels?.length ? input.labels[0].textContent : a.textContent);
  return (name ?? '').replace(/\s+/g, ' ').trim();
});
async function tabTo(page: Page, name: string) {
  const met: string[] = [];
  for (let i = 0; i < 10; i++) {
    const f = await focusIn(page);
    assert.notEqual(f, 'outside', `Tab stays in the dialog (met ${met.join(' | ')})`);
    if (f.startsWith(name)) return;
    met.push(f);
    await page.keyboard.press('Tab');
  }
  assert.fail(`Tab reaches "${name}"; it met ${met.join(' | ')}`);
}

test('fr_exp_01_ac2_everything_by_keyboard', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  await openExport(page);
  assert.ok((await eventually(() => focusIn(page), (f) => f.startsWith('Markdown'))).startsWith('Markdown'), 'the focus starts on the chosen format');
  await page.keyboard.press('ArrowDown');
  await mustBeChecked(format(page, 'Plain text'), true, '↓ chooses Plain text');
  await page.keyboard.press('ArrowDown');
  await mustBeChecked(format(page, 'PDF'), true, '↓ chooses PDF');
  await tabTo(page, 'Include properties');
  await page.keyboard.press('Space');
  await mustBeChecked(properties(page), true, 'Space turns Include properties on');
  await tabTo(page, 'A4');
  await page.keyboard.press('ArrowRight');
  await mustBeChecked(size(page, 'Letter'), true, '→ chooses Letter');
  await tabTo(page, 'Cancel');
  await tabTo(page, 'Export…');
  await page.keyboard.press('Enter');
  const { args } = await needCall(core, 'export_pdf');
  assert.deepEqual([args.page, args.properties], ['letter', true], 'what was chosen by keyboard is exported');
});

test('fr_exp_01_ac2_esc_and_cancel_return_the_focus', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  const before = await vaultState(core);
  await caretIn(page, 1);
  await openExport(page);
  await page.keyboard.press('Escape');
  assert.ok(await absent(dialog(page)), 'Esc closes the dialog');
  const inBody = () => body(page).evaluate((b) => b.contains(document.activeElement));
  assert.ok(await eventually(inBody, (v) => v), 'Esc: the focus is back in the note');
  await openExport(page);
  await click(cancelBtn(page), 'button "Cancel"');
  assert.ok(await absent(dialog(page)), 'Cancel closes the dialog');
  assert.ok(await eventually(inBody, (v) => v), 'Cancel: the focus is back in the note');
  assert.deepEqual(await exportCalls(core), [], 'nothing was asked of the shell');
  assert.deepEqual(await vaultState(core), before, 'the vault is as before');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-3

test('fr_exp_01_ac3_typed_text_is_saved_first_and_exported', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  await core.writeControl({ hold: true });
  await caretIn(page, 1);
  await page.keyboard.type(' Žluťoučký dodatek.');
  await openExport(page);
  await click(exportBtn(page), 'button "Export…"');
  await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0);
  assert.equal((await callsOf(core, 'note_write')).length, 1, 'the text is being saved');
  assert.equal((await callsOf(core, 'export_pick')).length, 0, 'no save dialog before the note is saved');
  await core.release();
  const write = await needCall(core, 'export_write');
  const saved = (await core.files())[nfc(EX.jen)];
  assert.ok(saved.includes('Žluťoučký dodatek.'), 'the note is saved');
  assert.equal(write.args.text, saved, 'the export is the saved text');
  const [save] = (await core.calls()).filter((c) => c.cmd === 'note_write');
  const [pick] = (await core.calls()).filter((c) => c.cmd === 'export_pick');
  assert.ok(save.endSeq! < pick.seq!, 'saved before the save dialog opened');
});

test('fr_exp_01_ac3_a_failed_save_exports_nothing', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  await core.writeControl({ hold: true, fail: 'Io' });
  await caretIn(page, 1);
  await page.keyboard.type(' Ztracený dodatek.');
  await openExport(page);
  await click(exportBtn(page), 'button "Export…"');
  await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0);
  await core.release();
  await must(page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Try again' }) }), 'the note\'s own message (Try again)', 5000);
  assert.ok(await absent(dialog(page)), 'the dialog closes');
  assert.deepEqual(await exportCalls(core), [], 'nothing is exported');
});

test('fr_exp_01_ac3_an_external_change_exports_nothing', async ({ page }) => {
  const vault = exportVault();
  const core = await openNoteAt(page, EX.jen, { vault });
  await core.writeControl({ hold: true });
  await caretIn(page, 1);
  await page.keyboard.type(' Můj dodatek.');
  assert.ok((await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0)).length > 0, 'setup: the save is on its way');
  await openExport(page);
  await core.setFile(EX.jen, `${vault.files[nfc(EX.jen)]}\nOdjinud.\n`, { silent: true });
  await click(exportBtn(page), 'button "Export…"');
  await core.release();
  await must(mergeDialog(page), 'the note\'s own dialog (Note changed outside Tegg)', 5000);
  assert.ok(await absent(dialog(page)), 'the export dialog closes');
  assert.deepEqual(await exportCalls(core), [], 'nothing is exported');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-4

const SAVES: [string, string, 'Markdown' | 'Plain text' | 'PDF', string, string][] = [
  ['zip', EX.plan, 'Markdown', 'Plán zahrady.zip', 'zip'], ['md', EX.jen, 'Markdown', 'Jen text.md', 'md'],
  ['txt', EX.plan, 'Plain text', 'Plán zahrady.txt', 'txt'], ['pdf', EX.plan, 'PDF', 'Plán zahrady.pdf', 'pdf'],
];
for (const [what, path, name, file, ext] of SAVES) {
  test(`fr_exp_01_ac4_suggested_name_message_and_show_in_finder (${what})`, async ({ page }) => {
    const core = await openNoteAt(page, path);
    const before = await vaultState(core);
    await openExport(page);
    await choose(page, name);
    await click(exportBtn(page), 'button "Export…"');
    assert.deepEqual((await needCall(core, 'export_pick')).args, { name: file, format: ext }, 'the save dialog suggests the note\'s name');
    const { args } = await needCall(core, name === 'PDF' ? 'export_pdf' : 'export_write');
    await must(done(page), 'the message');
    assert.ok(flat(await done(page).innerText()).startsWith(`Exported to ${file}`), 'Exported to <name>');
    assert.ok(await absent(dialog(page)), 'the dialog is closed');
    await click(done(page).getByRole('button', { name: 'Show in Finder', exact: true }), 'button "Show in Finder"');
    assert.deepEqual((await needCall(core, 'export_reveal')).args, { id: args.id }, 'Show in Finder names the exported file\'s place');
    assert.deepEqual((await exportCalls(core)).map((c) => c.cmd), ['export_pick', name === 'PDF' ? 'export_pdf' : 'export_write', 'export_reveal']);
    assert.deepEqual(await vaultState(core), before, 'the vault is as before');
  });
}

test('fr_exp_01_ac4_cancelling_the_save_dialog_keeps_the_choices', async ({ page }) => {
  const core = await openNoteAt(page, EX.plan, { export: { pick: [null, 'Moje zahrada.pdf'] } });
  await openExport(page);
  await choose(page, 'PDF');
  await setProperties(page, true);
  await click(size(page, 'Letter'), 'radio "Letter"');
  await click(exportBtn(page), 'button "Export…"');
  await needCall(core, 'export_pick');
  assert.equal(await eventually(() => exportBtn(page).isEnabled({ timeout: 500 }).catch(() => false), (v) => v), true, 'the dialog can be used again');
  await mustBeChecked(format(page, 'PDF'), true, 'still PDF');
  await mustBeChecked(size(page, 'Letter'), true, 'still Letter');
  await mustBeChecked(properties(page), true, 'still with properties');
  assert.deepEqual((await exportCalls(core)).map((c) => c.cmd), ['export_pick'], 'cancelled: nothing is written');
  assert.equal(await dialog(page).getByRole('alert').count(), 0, 'cancelling is no error');
  await click(exportBtn(page), 'button "Export…" again');
  const { args } = await needCall(core, 'export_pdf');
  assert.deepEqual([args.page, args.properties], ['letter', true]);
  await must(done(page), 'the message');
  assert.ok(flat(await done(page).innerText()).startsWith('Exported to Moje zahrada.pdf'), 'the message has the name chosen in the save dialog');
});

test('fr_exp_01_ac4_the_dialog_waits_for_a_place', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen);
  await openExport(page);
  await core.delayCommand('export_pick', 1500);
  await click(exportBtn(page), 'button "Export…"');
  await needCall(core, 'export_pick');
  assert.deepEqual([await exportBtn(page).isDisabled(), await cancelBtn(page).isDisabled()], [true, true], 'until a place is chosen the dialog is open, its buttons disabled');
  await needCall(core, 'export_write');
  assert.ok(await absent(dialog(page)), 'then it closes');
  await must(done(page), 'the message');
});

test('fr_exp_01_ac4_a_failure_shows_in_the_window', async ({ page }) => {
  const core = await openNoteAt(page, EX.jen, { export: { fail: 'Io' } });
  await openExport(page);
  await click(exportBtn(page), 'button "Export…"');
  await must(failure(page), 'the alert "The note couldn\'t be exported."', 5000);
  assert.ok(await absent(dialog(page)), 'the dialog is closed');
  assert.ok(await absent(running(page)), 'nothing runs any more');
  assert.equal(await done(page).count(), 0, 'no message of success');
  assert.equal((await callsOf(core, 'export_write')).length, 1);
  await openExport(page);
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-7

const EX2 = [
  'Export…', 'Export note', 'Format', 'Markdown', 'Plain text', 'PDF', 'Include properties', 'Page size', 'A4', 'Letter', 'Saves as {name}', 'Exporting…',
  'Exported to {name}', 'Show in Finder', 'Choose a folder outside the vault.', 'Choose again…', 'The note couldn\'t be exported.',
  '{count} files weren\'t found and are missing from the export.', '{count} more not shown',
];
test('fr_exp_01_ac7_strings_come_from_the_catalog', async ({ page }) => {
  await openNoteAt(page, EX.chybi, { prelude: pseudoLocale, export: { pick: ['InVault'], holdMs: 1500 } });
  const values = await page.evaluate(async () => {
    const { en } = await import('/src/i18n/catalog.ts' as string);
    const flatten = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flatten) : []);
    return flatten(en);
  });
  assert.deepEqual(EX2.filter((s) => !values.includes(s)), [], 'every text of EX2 is in the catalog');
  const d = await openExport(page);
  assert.equal(await d.getAttribute('aria-label'), '⟦Export note⟧');
  assert.deepEqual(await unwrappedTexts(d), [], 'Markdown: every text is from the catalog');
  await choose(page, 'PDF');
  await must(page.getByRole('radiogroup', { name: '⟦Page size⟧', exact: true }), 'radiogroup ⟦Page size⟧');
  await must(page.getByRole('radiogroup', { name: '⟦Format⟧', exact: true }), 'radiogroup ⟦Format⟧');
  await click(exportBtn(page), 'button "Export…"');
  await must(alertIn(page, 'Choose a folder outside the vault.'), 'the alert');
  assert.deepEqual(await unwrappedTexts(d), [], 'PDF with the alert: every text is from the catalog');
  await click(alertIn(page, 'Choose a folder outside the vault.').getByRole('button'), 'Choose again…');
  await must(running(page), 'the status "Exporting…"');
  assert.deepEqual(await unwrappedTexts(running(page)), [], 'Exporting…: from the catalog');
  await must(done(page), 'the message');
  assert.deepEqual(await unwrappedTexts(done(page)), [], 'the message: every text is from the catalog');
  const other = await page.context().newPage();
  await openNoteAt(other, EX.jen, { prelude: pseudoLocale, export: { fail: 'Io' } });
  await openExport(other);
  await click(exportBtn(other), 'button "Export…"');
  await must(failure(other), 'the failure');
  assert.deepEqual(await unwrappedTexts(failure(other)), [], 'the failure: every text is from the catalog');
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_exp_01_ac7_legible (${theme})`, async ({ page }) => {
    await openNoteAt(page, EX.plan, { theme, export: { pick: ['InVault'] } });
    await openExport(page);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, 'setup: the theme');
    assert.deepEqual(await axeContrast(page), [], 'Markdown: enough contrast');
    await choose(page, 'PDF');
    await click(exportBtn(page), 'button "Export…"');
    await must(alertIn(page, 'Choose a folder outside the vault.'), 'the alert');
    assert.deepEqual(await axeContrast(page), [], 'PDF with the alert: enough contrast');
    await click(alertIn(page, 'Choose a folder outside the vault.').getByRole('button'), 'Choose again…');
    await must(done(page), 'the message');
    assert.deepEqual(await axeContrast(page), [], 'the message: enough contrast');
    const other = await page.context().newPage();
    await openNoteAt(other, EX.jen, { theme, export: { fail: 'Io' } });
    await openExport(other);
    await click(exportBtn(other), 'button "Export…"');
    await must(failure(other), 'the failure');
    assert.deepEqual(await axeContrast(other), [], 'the failure: enough contrast');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-7 (extra: its layer is L6)

const TYPED = ' Žlutá růže navíc.';
for (const [name, cmd] of [['PDF', 'export_pdf'], ['Markdown', 'export_write']] as const) {
  test(`fr_exp_02_ac7_the_note_is_edited_while_it_is_exported (${name})`, async ({ page }) => {
    const vault = exportVault();
    const original = vault.files[nfc(EX.jen)];
    const core = await openNoteAt(page, EX.jen, { vault, export: { holdMs: 12_000 } });
    await caretIn(page, 1);
    await openExport(page);
    await choose(page, name);
    await click(exportBtn(page), 'button "Export…"');
    await must(running(page), 'the status "Exporting…"');
    assert.ok(await absent(dialog(page)), 'the dialog is closed');
    assert.ok(await eventually(() => body(page).evaluate((b) => b.contains(document.activeElement)), (v) => v), 'the focus is back in the note');
    await page.keyboard.type(TYPED);
    const text = await eventually(() => body(page).innerText(), (t) => nfc(t).includes(TYPED.trim()));
    assert.ok(nfc(text).includes(TYPED.trim()), 'what is typed is in the note');
    // One at a time: `Export…` is disabled in More, and greyed out in the palette.
    await click(MORE(page), 'button "More"');
    const item = await must(MENU(page).getByRole('menuitem', { name: 'Export…', exact: true }), 'More: "Export…"');
    assert.equal(await isDisabled(item), true, 'More: Export… is disabled while one runs');
    await page.keyboard.press('Escape');
    assert.ok(await absent(MENU(page)), 'the menu is closed');
    await paletteFor(page, 'Export…');
    const offered = await must(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').filter({ hasText: /^\s*Export…/ }), 'the palette still lists Export…');
    assert.equal(await isDisabled(offered), true, 'the palette: Export… is disabled while one runs');
    await closePalette(page);
    assert.equal((await callsOf(core, cmd))[0]?.ok, undefined, 'setup: the export was still running all this time');
    await must(done(page), 'the export finishes', 20_000);
    assert.ok(await absent(running(page)), '"Exporting…" is gone');
    const calls = await callsOf(core, cmd);
    const args = calls[0].args as any;
    assert.equal(calls.length, 1, 'one export');
    assert.equal(name === 'PDF' ? args.doc.text : args.text, original, 'the export has the text of the moment Export… was pressed');
    const saved = await eventually(async () => (await core.files())[nfc(EX.jen)], (t) => t.includes(TYPED.trim()));
    assert.ok(saved.includes(TYPED.trim()), 'the note is saved with what was typed');
    await click(MORE(page), 'button "More"');
    assert.equal(await isDisabled(await must(MENU(page).getByRole('menuitem', { name: 'Export…', exact: true }), 'More: "Export…"')), false, 'then Export… can be used again');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-8, AC-10, AC-11

test('fr_exp_02_ac8_no_pdf_before_queries_and_embeds_are_there', async ({ page }) => {
  const vault = exportVault((f) => swap(f, EX.dotazy, 'Seznam:', '![[Postup zalévání]]\n\nSeznam:'));
  const core = await openNoteAt(page, EX.dotazy, { vault });
  await openExport(page);
  await choose(page, 'PDF');
  const from = (await core.calls()).length;
  await core.delayCommand('query_run', 700);
  await core.delayCommand('embed_load', 700);
  await click(exportBtn(page), 'button "Export…"');
  const { args, seq } = await needCall(core, 'export_pdf', 1, 15_000);
  const runs = (await core.calls()).slice(from).filter((c) => c.cmd === 'query_run' && c.seq! < seq);
  assert.ok(runs.length >= 9, `the nine blocks run for the export: ${runs.length}`);
  assert.deepEqual(runs.filter((c) => c.endSeq === undefined || c.endSeq > seq), [], 'every run has answered before');
  assert.deepEqual(args.doc.queries.map((q: any) => q.title), ['Záhony podle názvu', 'Všechny rostliny', 'Záhony podle světla', 'Tabulka podle světla', 'Zeď záhonů', 'Zeď podle světla', 'Graf záhonů', 'Obří záhony', 'Neexistující dotaz']);
  assert.deepEqual(args.doc.embeds.map((e: any) => [e.title, e.show]), [['Postup zalévání', 'full']]);
});

test('fr_exp_02_ac8_not_ready_in_time', async ({ page }) => {
  const core = await openNoteAt(page, EX.plan, { export: { fail: 'Timeout' } });
  await openExport(page);
  await choose(page, 'PDF');
  await click(exportBtn(page), 'button "Export…"');
  await must(failure(page), 'the alert "The note couldn\'t be exported."', 5000);
  assert.ok(await absent(dialog(page)), 'the dialog is closed');
  assert.equal(await done(page).count(), 0, 'no message of success');
  assert.equal((await callsOf(core, 'export_pdf')).length, 1);
});

for (const [name, cmd, ext] of [['Markdown', 'export_write', 'zip'], ['PDF', 'export_pdf', 'pdf']] as const) {
  test(`fr_exp_02_ac10_not_into_the_vault (${ext})`, async ({ page }) => {
    const core = await openNoteAt(page, EX.plan, { export: { pick: ['InVault', 'InVault'] } });
    const before = await vaultState(core);
    await openExport(page);
    await choose(page, name);
    await click(exportBtn(page), 'button "Export…"');
    for (const n of [1, 2]) {
      await needCall(core, 'export_pick', n);
      const alert = await must(alertIn(page, 'Choose a folder outside the vault.'), `the message, time ${n}`);
      assert.deepEqual((await exportCalls(core)).map((c) => c.cmd), Array(n).fill('export_pick'), 'nothing is written');
      // The dialog's buttons are disabled while the save dialog is open.
      const again = alert.getByRole('button', { name: 'Choose again…', exact: true });
      assert.equal(await eventually(() => isDisabled(again), (off) => !off), false, `Choose again… can be used, time ${n}`);
      await click(again, 'button "Choose again…"');
    }
    await needCall(core, cmd);
    await must(done(page), 'the message');
    const calls = await exportCalls(core);
    assert.deepEqual(calls.map((c) => c.cmd), ['export_pick', 'export_pick', 'export_pick', cmd]);
    assert.deepEqual(calls.slice(0, 3).map((c) => c.args), Array(3).fill({ name: `Plán zahrady.${ext}`, format: ext }), 'the same save dialog each time');
    assert.deepEqual(await vaultState(core), before, 'the vault is as before');
  });
}

for (const [name, ext] of [['Markdown', 'md'], ['Plain text', 'txt'], ['PDF', 'pdf']] as const) {
  test(`fr_exp_02_ac11_missing_files_are_reported (${ext})`, async ({ page }) => {
    const vault = exportVault((f) => { f['Pages/Dva chybí.md'] = '---\ntitle: Dva chybí\n---\n![[Neexistuje.png]]\n\n![[Neexistuje.pdf]]\n\n![[Neexistuje.png]]\n'; });
    for (const [path, title, sentence] of [
      [EX.chybi, 'Chybí obrázek', '1 file wasn\'t found and is missing from the export.'],
      ['Pages/Dva chybí.md', 'Dva chybí', '2 files weren\'t found and are missing from the export.'],
    ]) {
      const p = await page.context().newPage();
      const core = await openNoteAt(p, path, { vault });
      await openExport(p);
      await choose(p, name);
      await savesAsIs(p, `Saves as ${title}.${ext}`);
      await click(exportBtn(p), 'button "Export…"');
      const { args } = await needCall(core, name === 'PDF' ? 'export_pdf' : 'export_write');
      const text = flat(await (await must(done(p), 'the message')).innerText());
      assert.ok(text.startsWith(`Exported to ${title}.${ext}`) && text.includes(sentence), `the message adds the sentence: ${text}`);
      if (name !== 'PDF') assert.ok(args.text.includes(path === EX.chybi ? '\nZtracený obrázek.png\n' : 'Neexistuje.png\n\nNeexistuje.pdf\n\nNeexistuje.png'), `the names are in the files' places: ${args.text}`);
      await p.close();
    }
  });
}

test('fr_exp_02_ac11_no_sentence_when_nothing_is_missing', async ({ page }) => {
  const core = await openNoteAt(page, EX.plan);
  await openExport(page);
  await click(exportBtn(page), 'button "Export…"');
  await needCall(core, 'export_write');
  await must(done(page), 'the message');
  assert.ok(!/found|missing/.test(await done(page).innerText()), 'nothing about missing files');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-04 AC-3

test('fr_exp_04_ac3_the_box_follows_the_format_until_it_is_changed', async ({ page }) => {
  await openNoteAt(page, EX.plot);
  const box = async (name: 'Markdown' | 'Plain text' | 'PDF', want: boolean, what: string) => { await choose(page, name); await mustBeChecked(properties(page), want, `${what}: ${name}`); };
  await openExport(page);
  await mustBeChecked(properties(page), true, 'Markdown: on at first');
  await box('Plain text', false, 'unchanged');
  await box('PDF', false, 'unchanged');
  await box('Markdown', true, 'unchanged');
  await setProperties(page, false);
  await box('Plain text', false, 'turned off');
  await box('Markdown', false, 'turned off by the user: it stays');
  await click(cancelBtn(page), 'button "Cancel"');
  assert.ok(await absent(dialog(page)), 'the dialog is closed');
  await openExport(page);
  await mustBeChecked(properties(page), true, 'a new dialog starts with the format\'s default');
  await choose(page, 'Plain text');
  await setProperties(page, true);
  await box('PDF', true, 'turned on by the user: it stays');
  await box('Markdown', true, 'turned on');
});
