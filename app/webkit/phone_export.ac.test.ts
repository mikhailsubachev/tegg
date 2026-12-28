// Slice EX-P, L5p (projects `phone-webkit`, `phone-chromium`): export of one note on the phone, docs/acceptance/export.md
// part two: FR-EXP-01 AC-8 (where it is), AC-9 (the sheet), AC-10 (the newest text), AC-11 (Share…), AC-12 (Save…), AC-13
// (the vault doesn't change), AC-14 (strings, themes); FR-EXP-02 AC-14 (the same content as the Mac's), AC-15 (not into the
// vault), AC-16 (files only on Google Drive), AC-17 (a failed export). Interface docs/contracts/android-export.md §1, §4, §5.
// It replaces FR-EXP-01 AC-6 (no `Export…` on the phone; D-3602). What Android itself does (the share sheet, the file window,
// the copy, the PDF) is app/e2e-android/android_export.ac.test.ts, the decision about a place app/src-tauri/tests/
// ac_phone_export.rs, `withoutRemote` app/test/export_remote.ac.test.ts.
// Red-test readings (reported): the files of AC-16 stay in the fake vault, so that only the sync state's `remoteOnly` can
// make them missing; the place of `No app on this phone opens this file.` isn't in the contract, so it is looked up by text.
// Written from the ACs and the contracts only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { callsOf, isDisabled } from './capture-helpers';
import { EX, EXPORT_CALLS, MEDIA, NOW, exportAs, exportVault, expectedFile, mustBeChecked, startAt, type Format } from './export-helpers';
import { absent, pseudoLocale } from './helpers';
import {
  LANDSCAPE, SMALL, assertZeroWrites, bottomBar, desktopPage, eventually, fileStateOf, flat, hitArea, main, mergeBanner, moreButton, moreMenu, must, needBody, nfc,
  notice, phonePage, rect, rx, saveState, setCaret, sheet, sleep, startPhone, systemBack, tap, ui, unwrappedTexts, type PhoneHandle, type PhoneOptions,
} from './phone-helpers';
import { ime } from './phone-ime';
import { startSyncPhone, syncFake } from './phone-sync';
import { axeContrast } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague' });

type Theme = 'light' | 'dark';
type Way = 'Share…' | 'Save…';
type Choices = { properties?: boolean; letter?: boolean };
const FORMATS: Format[] = ['Markdown', 'Plain text', 'PDF'];
const WAYS: Way[] = ['Share…', 'Save…'];
const PHONE_CALLS = ['phone_export_make', 'phone_export_pdf', 'phone_export_share', 'phone_export_save', 'phone_export_open'];
const ONE_MISSING = '1 file wasn\'t found and is missing from the export.';
const maker = (f: Format) => (f === 'PDF' ? 'phone_export_pdf' : 'phone_export_make');

const options = (route: string, o: PhoneOptions & { theme?: Theme } = {}): PhoneOptions => {
  const { theme, ...rest } = o;
  // The date and time formats of the Mac's tests (export-helpers `ui`), since both sides are compared.
  return { vault: exportVault(), route, now: NOW, uiState: ui({ theme, extra: { dateTime: { date: 'iso', time: '24', week: 'monday' } } }), ...rest };
};
async function openPhone(page: Page, path: string, o: PhoneOptions & { theme?: Theme } = {}): Promise<PhoneHandle> {
  const core = await startPhone(page, options(`note/${path}`, o));
  await must(moreButton(page), `setup: More actions of ${path}`, 8000);
  return core;
}

// ------------------------------------------------------------------------------------------------ the menu, the sheet, the messages (contract §4)

const exportItem = (page: Page) => moreMenu(page).getByRole('menuitem', { name: rx('Export…') });
async function openMore(page: Page): Promise<string[]> {
  await tap(page, moreButton(page), 'More actions');
  await must(moreMenu(page), 'menu "More actions"');
  return (await moreMenu(page).getByRole('menuitem').allInnerTexts()).map(flat);
}
const exportSheet = (page: Page) => sheet(page, 'Export note');
async function openExport(page: Page): Promise<Locator> {
  await openMore(page);
  await tap(page, exportItem(page), 'menuitem "Export…"');
  return must(exportSheet(page), 'the sheet "Export note"');
}
const formats = (page: Page) => exportSheet(page).getByRole('radiogroup', { name: rx('Format') });
const format = (page: Page, name: Format) => formats(page).getByRole('radio', { name: rx(name) });
const sizes = (page: Page) => exportSheet(page).getByRole('radiogroup', { name: rx('Page size') });
const size = (page: Page, name: 'A4' | 'Letter') => sizes(page).getByRole('radio', { name: rx(name) });
const properties = (page: Page) => exportSheet(page).getByRole('switch', { name: rx('Include properties') });
const button = (page: Page, name: Way | 'Close' | 'Choose again…') => exportSheet(page).getByRole('button', { name: rx(name) });
const inVault = (page: Page) => exportSheet(page).getByRole('alert').filter({ hasText: 'Choose a folder outside the vault.' });
const running = (page: Page) => page.getByRole('status').filter({ hasText: 'Exporting…' });
const done = (page: Page) => notice(page).filter({ hasText: 'Exported to' });
const failure = (page: Page) => page.getByRole('alert').filter({ hasText: 'The note couldn\'t be exported.' });

async function choose(page: Page, name: Format, o: Choices = {}) {
  await tap(page, format(page, name), `radio "${name}"`);
  await mustBeChecked(format(page, name), true, `"${name}" is chosen`);
  if (o.letter) {
    await tap(page, size(page, 'Letter'), 'radio "Letter"');
    await mustBeChecked(size(page, 'Letter'), true, '"Letter" is chosen');
  }
  if (o.properties !== undefined) {
    await must(properties(page), 'switch "Include properties"');
    if ((await properties(page).isChecked()) !== o.properties) await tap(page, properties(page), 'switch "Include properties"');
    await mustBeChecked(properties(page), o.properties, `"Include properties" is ${o.properties ? 'on' : 'off'}`);
  }
}
async function phoneCalls(core: PhoneHandle): Promise<{ cmd: string; args: any }[]> {
  return (await core.calls()).filter((c) => [...PHONE_CALLS, ...EXPORT_CALLS].includes(c.cmd)).map((c) => ({ cmd: c.cmd, args: c.args as any }));
}
/** The arguments of the `n`th call of `cmd` (from 1), once it has answered. */
async function answered(core: PhoneHandle, cmd: string, n = 1): Promise<any> {
  const calls = await eventually(() => callsOf(core, cmd), (c) => c.length >= n && c[n - 1].ok !== undefined, 8000);
  assert.equal(calls.length, n, `${cmd} is called ${n === 1 ? 'once' : `${n} times`}`);
  assert.notEqual(calls[n - 1].ok, undefined, `${cmd} has answered`);
  return calls[n - 1].args;
}
/** The sheet from `More actions`, the choices, the button; answers what the file is made of. */
async function exportBy(page: Page, core: PhoneHandle, way: Way, name: Format, o: Choices = {}): Promise<any> {
  const count = async (cmd: string) => (await callsOf(core, cmd)).length;
  const then = way === 'Share…' ? 'phone_export_share' : 'phone_export_save';
  const [made, sent] = [await count(maker(name)), await count(then)];
  await openExport(page);
  await choose(page, name, o);
  await tap(page, button(page, way), `button "${way}"`);
  const args = await answered(core, maker(name), made + 1);
  await answered(core, then, sent + 1);
  assert.ok(await absent(exportSheet(page)), `${way}: the sheet closes`);
  return args;
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-8

const DAY_FILE = '---\nid: 01JBEX10000000000000000093\ntype: daily-note\ntitle: 2026-12-21\ndate: 2026-12-21\n---\nMrzlo.\n';
for (const [what, route] of [['page', `note/${EX.plan}`], ['image', 'note/Images/Záhon.md'], ['pdf', 'note/PDFs/Rozpočet.md'], ['day_with_a_file', 'daily/2026-12-21']]) {
  test(`fr_exp_01_ac8_export_is_before_move_to_trash (${what})`, async ({ page }) => {
    await startPhone(page, options(route, { vault: exportVault((f) => { f['Daily/2026-12-21.md'] = DAY_FILE; }) }));
    const items = await openMore(page);
    const at = items.indexOf('Move to trash');
    assert.ok(at > 0, `setup: More actions has "Move to trash": ${items.join(' | ')}`);
    assert.equal(items[at - 1], 'Export…', `Export… is directly before Move to trash: ${items.join(' | ')}`);
    assert.equal(items.filter((t) => t === 'Export…').length, 1, 'once');
    assert.equal(await exportItem(page).getAttribute('data-command'), 'note.export');
    assert.equal(await isDisabled(exportItem(page)), false, 'it is enabled');
    await tap(page, exportItem(page), 'menuitem "Export…"');
    await must(exportSheet(page), 'the sheet "Export note"');
  });
}

for (const [what, path, o] of [['broken_header', EX.rozbita, {}], ['name_not_nfc', EX.jen, { nfdNames: [EX.jen] }]] as const) {
  test(`fr_exp_01_ac8_a_read_only_note_has_it (${what})`, async ({ page }) => {
    const core = await openPhone(page, path, { ...o, nfdNames: [...('nfdNames' in o ? o.nfdNames : [])] });
    await must(saveState(page).filter({ hasText: 'Read-only' }), 'setup: the note is read-only', 5000);
    const items = await openMore(page);
    assert.equal(items.at(-1), 'Export…', `Export… is the last one: ${items.join(' | ')}`);
    assert.equal(await isDisabled(exportItem(page)), false, 'it is enabled');
    await page.keyboard.press('Escape');
    assert.ok(await absent(moreMenu(page)), 'the menu is closed');
    const args = await exportBy(page, core, 'Share…', 'Markdown');
    assert.equal(args.text, (await core.files())[nfc(path)], 'and it exports the note');
  });
}

for (const [what, route] of [['draft', 'new/page'], ['day_without_a_file', 'daily/2026-12-20']]) {
  test(`fr_exp_01_ac8_nothing_to_export_yet (${what})`, async ({ page }) => {
    const core = await startPhone(page, options(route));
    await openMore(page);
    const item = await must(exportItem(page), 'menuitem "Export…"');
    assert.equal(await isDisabled(item), true, 'it is disabled');
    const why = await item.first().evaluate((e) => e.getAttribute('aria-description')
      ?? (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    assert.equal(flat(why), 'Nothing to export yet.', 'with the reason');
    await tap(page, item, 'menuitem "Export…"');
    assert.equal(await eventually(() => exportSheet(page).count(), (n) => n > 0, 700), 0, 'a tap opens nothing');
    assert.deepEqual(await phoneCalls(core), [], 'and asks nothing of the shell');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-9

test('fr_exp_01_ac9_what_the_sheet_shows', async ({ page }) => {
  await openPhone(page, EX.plan);
  const s = await openExport(page);
  const radios = await must(formats(page), 'radiogroup "Format"').then((g) => g.getByRole('radio').evaluateAll((rs) => rs.map((r) => [
    (r.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim(), r.getAttribute('aria-checked'), r.getAttribute('data-command'),
  ])));
  assert.deepEqual(radios, [
    ['Opens in Obsidian and other editors', 'true', 'phone.export.format:md'], ['Text only, without formatting', 'false', 'phone.export.format:txt'],
    ['For reading, sending and printing', 'false', 'phone.export.format:pdf'],
  ], 'three formats with their descriptions, Markdown chosen');
  for (const [i, name] of FORMATS.entries()) assert.equal(await format(page, name).getAttribute('data-command'), radios[i][2], `format ${i + 1} is ${name}`);
  await mustBeChecked(properties(page), true, 'Include properties is on');
  for (const [loc, id] of [[properties(page), 'phone.export.properties'], [button(page, 'Share…'), 'phone.export.share'], [button(page, 'Save…'), 'phone.export.save']] as const) {
    assert.equal(await (await must(loc, id)).getAttribute('data-command'), id);
  }
  await must(button(page, 'Close'), 'button "Close"');
  assert.equal(await s.getByRole('radiogroup').count(), 1, 'Markdown: no Page size');
  await choose(page, 'PDF');
  await mustBeChecked(size(page, 'A4'), true, 'PDF: A4 is chosen');
  await mustBeChecked(size(page, 'Letter'), false, 'PDF: Letter is not');
  assert.deepEqual([await size(page, 'A4').getAttribute('data-command'), await size(page, 'Letter').getAttribute('data-command')], ['phone.export.page:a4', 'phone.export.page:letter']);
  await choose(page, 'Plain text');
  assert.ok(await absent(sizes(page)), 'plain text: no Page size');
});

test('fr_exp_01_ac9_include_properties_follows_the_format_until_it_is_changed', async ({ page }) => {
  await openPhone(page, EX.plan);
  await openExport(page);
  await choose(page, 'Plain text');
  await mustBeChecked(properties(page), false, 'plain text turns it off');
  await choose(page, 'PDF');
  await mustBeChecked(properties(page), false, 'PDF: off');
  await choose(page, 'PDF', { properties: true });
  await choose(page, 'Plain text');
  await mustBeChecked(properties(page), true, 'turned on by the user: it stays on');
  await tap(page, button(page, 'Close'), 'Close');
  assert.ok(await absent(exportSheet(page)), 'the sheet is closed');
  await openExport(page);
  await mustBeChecked(format(page, 'Markdown'), true, 'a new sheet starts with Markdown');
  await mustBeChecked(properties(page), true, 'and with properties');
  await choose(page, 'PDF');
  await mustBeChecked(properties(page), false, 'what was changed in the last sheet doesn\'t count');
});

test('fr_exp_01_ac9_close_outside_and_back_export_nothing', async ({ page }) => {
  const core = await openPhone(page, EX.plan);
  const before = await fileStateOf(core);
  for (const how of ['Close', 'a tap outside', 'Back'] as const) {
    const s = await openExport(page);
    await choose(page, 'PDF');
    if (how === 'Close') await tap(page, button(page, 'Close'), 'Close');
    else if (how === 'Back') assert.equal(await systemBack(page), 'handled', 'Back is handled');
    else {
      const r = await rect(s);
      assert.ok(r && r.top > 60, 'setup: there is room above the sheet');
      await page.touchscreen.tap(page.viewportSize()!.width / 2, (36 + r!.top) / 2);
    }
    assert.ok(await absent(exportSheet(page)), `${how} closes the sheet`);
    assert.equal(await eventually(() => moreButton(page).evaluate((e) => e === document.activeElement), (v) => v, 1500), true, `${how}: the focus is back on More actions`);
    await must(main(page).getByRole('heading', { level: 1 }).filter({ hasText: 'Plán zahrady' }), `${how}: the note is still open`);
  }
  assert.deepEqual(await phoneCalls(core), [], 'nothing is exported');
  await assertZeroWrites(core, before, 'closing the sheet');
});

for (const [what, viewport] of [['360_800', SMALL], ['915_412', LANDSCAPE]] as const) {
  test(`fr_exp_01_ac9_the_sheet_fits_and_its_controls_are_48_px_high (${what})`, async ({ page }) => {
    await openPhone(page, EX.plan, { viewport });
    const s = await openExport(page);
    // The tallest one: PDF has Page size too.
    await choose(page, 'PDF');
    const r = await rect(s);
    assert.ok(r && r.left >= -0.5 && r.top >= -0.5 && r.right <= viewport.width + 0.5 && r.bottom <= viewport.height + 0.5, `the sheet is inside ${what}: ${JSON.stringify(r)}`);
    assert.ok(await s.evaluate((e) => [e, ...e.querySelectorAll('*')].every((x) => x.scrollWidth <= x.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(x).overflowX))), 'nothing scrolls sideways');
    const all: [string, Locator][] = [
      ['Close', button(page, 'Close')], ...FORMATS.map((f): [string, Locator] => [f, format(page, f)]), ['Include properties', properties(page)],
      ['A4', size(page, 'A4')], ['Letter', size(page, 'Letter')], ['Share…', button(page, 'Share…')], ['Save…', button(page, 'Save…')],
    ];
    for (const [name, loc] of all) {
      await must(loc, name);
      await loc.scrollIntoViewIfNeeded();
      const h = await hitArea(loc);
      assert.ok(h.height >= 48, `${name} is at least 48 px high: ${h.height}`);
      const c = await rect(loc);
      assert.ok(c && c.left >= -0.5 && c.top >= -0.5 && c.right <= viewport.width + 0.5 && c.bottom <= viewport.height + 0.5, `${name} can be reached: ${JSON.stringify(c)}`);
    }
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-10

const TYPED = ' Žluťoučký dodatek.';
async function typeInto(page: Page, text: string) {
  await needBody(page, 'Jen text', 8000);
  const last = flat(await page.getByRole('textbox', { name: rx('Note body') }).locator('p').last().innerText());
  await setCaret(page, last, 'end');
  await ime(page, [{ text }]);
}

for (const way of WAYS) {
  test(`fr_exp_01_ac10_typed_text_is_saved_first_and_exported (${way})`, async ({ page }) => {
    const core = await openPhone(page, EX.jen);
    // The save is held, so what was typed is still unsaved when the button is tapped, however slow the test is.
    await core.writeControl({ hold: true });
    await typeInto(page, TYPED);
    await openExport(page);
    await tap(page, button(page, way), `button "${way}"`);
    assert.equal((await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0)).length, 1, 'the text is being saved');
    assert.deepEqual(await phoneCalls(core), [], 'nothing is made before the note is saved');
    await core.release();
    const args = await answered(core, 'phone_export_make');
    const saved = (await core.files())[nfc(EX.jen)];
    assert.ok(saved.includes(TYPED.trim()), 'the note is saved');
    assert.equal(args.text, saved, 'the export is the saved text');
    const calls = await core.calls();
    assert.ok(calls.find((c) => c.cmd === 'note_write')!.endSeq! < calls.find((c) => c.cmd === 'phone_export_make')!.seq!, 'saved before the file is made');
  });
}

test('fr_exp_01_ac10_a_failed_save_exports_nothing', async ({ page }) => {
  const core = await openPhone(page, EX.jen);
  await core.writeControl({ hold: true, fail: 'Io' });
  await typeInto(page, ' Ztracený dodatek.');
  await openExport(page);
  await tap(page, button(page, 'Save…'), 'button "Save…"');
  await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0);
  await core.release();
  await must(saveState(page).filter({ hasText: 'Not saved' }), 'the note\'s own message (Not saved)', 5000);
  assert.ok(await absent(exportSheet(page)), 'the sheet closes');
  assert.deepEqual(await phoneCalls(core), [], 'nothing is exported');
  assert.equal(await failure(page).count(), 0, 'and no message of the export shows');
});

test('fr_exp_01_ac10_an_external_change_exports_nothing', async ({ page }) => {
  const vault = exportVault();
  const core = await openPhone(page, EX.jen, { vault });
  await core.writeControl({ hold: true });
  await typeInto(page, ' Můj dodatek.');
  await openExport(page);
  await core.setFile(EX.jen, `${vault.files[nfc(EX.jen)]}\nOdjinud.\n`, { silent: true });
  await tap(page, button(page, 'Share…'), 'button "Share…"');
  await eventually(() => callsOf(core, 'note_write'), (c) => c.length > 0);
  await core.release();
  await must(mergeBanner(page), 'the note\'s own message (Changed outside Tegg)', 5000);
  assert.ok(await absent(exportSheet(page)), 'the sheet closes');
  assert.deepEqual(await phoneCalls(core), [], 'nothing is exported');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-11, AC-12

const FILES: [string, string, Format, string][] = [
  ['zip', EX.plan, 'Markdown', 'Plán zahrady.zip'], ['txt', EX.plan, 'Plain text', 'Plán zahrady.txt'], ['pdf', EX.plan, 'PDF', 'Plán zahrady.pdf'], ['md', EX.jen, 'Markdown', 'Jen text.md'],
];
for (const [ext, path, name, file] of FILES) {
  test(`fr_exp_01_ac11_share_makes_the_file_and_opens_the_share_sheet (${ext})`, async ({ page }) => {
    const core = await openPhone(page, path);
    const args = await exportBy(page, core, 'Share…', name);
    assert.equal(args.name, file, 'the file\'s name');
    if (name === 'PDF') assert.deepEqual(Object.keys(args).sort(), ['doc', 'name', 'page', 'properties']);
    else assert.deepEqual([Object.keys(args).sort(), args.format, args.note], [['files', 'format', 'name', 'note', 'text'], ext, `${path.split('/').pop()}`]);
    assert.deepEqual((await phoneCalls(core)).map((c) => (c.cmd === maker(name) ? c.cmd : c)), [maker(name), { cmd: 'phone_export_share', args: { id: 1 } }], 'made once, then shared');
    assert.ok(await absent(running(page)), 'nothing runs any more');
    assert.equal(await eventually(() => done(page).count(), (n) => n > 0, 1000), 0, 'no "Exported to…"');
    assert.equal(await notice(page).count(), 0, 'nor any other message');
  });

  test(`fr_exp_01_ac12_save_says_where_and_opens (${ext})`, async ({ page }) => {
    const got = file.replace(/(\.\w+)$/, ' (1)$1');
    const core = await openPhone(page, path, { export: { pick: [got] } });
    const args = await exportBy(page, core, 'Save…', name);
    assert.equal(args.name, file, 'the file window gets the name of the note\'s file');
    const n = await must(done(page), 'the message');
    assert.ok(flat(await n.innerText()).startsWith(`Exported to ${got}`), 'Exported to <the name the file got>');
    const [box, bar] = [await rect(n), await rect(bottomBar(page))];
    assert.ok(box && bar && box.bottom <= bar.top + 0.5, `above the bottom bar: ${box?.bottom} <= ${bar?.top}`);
    const open = await must(n.getByRole('button', { name: rx('Open') }), 'button "Open"');
    assert.equal(await open.getAttribute('data-command'), 'phone.export.open');
    await tap(page, open, 'Open');
    assert.deepEqual(await answered(core, 'phone_export_open'), { id: 1 }, 'Open shows that file');
    assert.deepEqual((await phoneCalls(core)).map((c) => c.cmd), [maker(name), 'phone_export_save', 'phone_export_open']);
  });
}

test('fr_exp_01_ac11_the_controls_wait_while_the_file_is_made', async ({ page }) => {
  const core = await openPhone(page, EX.plan, { export: { holdMs: 4000 } });
  await openExport(page);
  await tap(page, button(page, 'Share…'), 'button "Share…"');
  await must(running(page), 'the status "Exporting…"');
  for (const [name, loc] of [...FORMATS.map((f) => [f, format(page, f)] as const), ['Include properties', properties(page)], ['Share…', button(page, 'Share…')], ['Save…', button(page, 'Save…')]] as const) {
    assert.equal(await isDisabled(loc), true, `${name} is disabled`);
  }
  assert.equal((await callsOf(core, 'phone_export_make'))[0]?.ok, undefined, 'setup: the file was still being made');
  await answered(core, 'phone_export_share');
  assert.ok(await absent(running(page)), '"Exporting…" is gone');
  assert.equal((await callsOf(core, 'phone_export_make')).length, 1, 'one file');
});

test('fr_exp_01_ac11_closing_meanwhile_stops_it', async ({ page }) => {
  const core = await openPhone(page, EX.plan, { export: { holdMs: 4000 } });
  await openExport(page);
  await tap(page, button(page, 'Share…'), 'button "Share…"');
  await must(running(page), 'the status "Exporting…"');
  assert.equal(await systemBack(page), 'handled', 'Back is handled');
  assert.ok(await absent(exportSheet(page)), 'the sheet closes');
  assert.equal((await callsOf(core, 'phone_export_make'))[0]?.ok, undefined, 'setup: the file was still being made');
  await answered(core, 'phone_export_make');
  await sleep(500); // fixed-wait: the share sheet must not open once the file is made
  assert.deepEqual((await phoneCalls(core)).map((c) => c.cmd), ['phone_export_make'], 'the share sheet isn\'t opened');
  assert.ok(await absent(running(page)), '"Exporting…" is gone');
  assert.deepEqual([await notice(page).count(), await failure(page).count()], [0, 0], 'without a message');
});

test('fr_exp_01_ac12_cancelling_returns_to_the_sheet_with_its_choices', async ({ page }) => {
  const core = await openPhone(page, EX.plan, { export: { pick: [null, 'Moje zahrada.pdf'] } });
  const before = await fileStateOf(core);
  await openExport(page);
  await choose(page, 'PDF', { letter: true, properties: true });
  await tap(page, button(page, 'Save…'), 'button "Save…"');
  await answered(core, 'phone_export_save');
  assert.equal(await eventually(async () => (await exportSheet(page).count()) > 0 && !(await isDisabled(button(page, 'Save…'))), (v) => v, 3000), true, 'the sheet can be used again');
  await mustBeChecked(format(page, 'PDF'), true, 'still PDF');
  await mustBeChecked(size(page, 'Letter'), true, 'still Letter');
  await mustBeChecked(properties(page), true, 'still with properties');
  assert.ok(await absent(running(page)), 'nothing runs any more');
  assert.deepEqual([await exportSheet(page).getByRole('alert').count(), await failure(page).count(), await notice(page).count()], [0, 0, 0], 'cancelling is no error, and nothing was exported');
  await tap(page, button(page, 'Save…'), 'button "Save…" again');
  await answered(core, 'phone_export_save', 2);
  const args = (await phoneCalls(core)).filter((c) => c.cmd === 'phone_export_pdf').at(-1)!.args;
  assert.deepEqual([args.page, args.properties], ['letter', true]);
  assert.ok(flat(await (await must(done(page), 'the message')).innerText()).startsWith('Exported to Moje zahrada.pdf'));
  await assertZeroWrites(core, before, 'a cancelled save, then a save');
});

test('fr_exp_01_ac12_no_app_opens_the_file', async ({ page }) => {
  const core = await openPhone(page, EX.jen, { export: { noViewer: true } });
  const text = page.getByText('No app on this phone opens this file.');
  await exportBy(page, core, 'Save…', 'Markdown');
  await must(done(page), 'the message');
  assert.equal(await text.count(), 0, 'not before Open');
  await tap(page, done(page).getByRole('button', { name: rx('Open') }), 'Open');
  await must(text, '"No app on this phone opens this file."');
  assert.equal(await failure(page).count(), 0, 'the export didn\'t fail');
});

test('fr_exp_01_ac12_the_message_goes_after_20_s_or_when_dismissed', async ({ page }) => {
  const core = await openPhone(page, EX.jen, { install: true });
  await exportBy(page, core, 'Save…', 'Markdown');
  await must(done(page), 'the message');
  await page.clock.fastForward(12_000);
  assert.equal(await done(page).count(), 1, 'it still shows after 12 s');
  await page.clock.fastForward(9_000);
  assert.ok(await absent(done(page)), 'it is gone after 20 s');
  await exportBy(page, core, 'Save…', 'Markdown');
  await tap(page, (await must(done(page), 'the message again')).getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
  assert.ok(await absent(done(page)), 'Dismiss closes it');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-13

for (const name of FORMATS) {
  test(`fr_exp_01_ac13_the_vault_doesnt_change (${name})`, async ({ page, browser }) => {
    const core = await openPhone(page, EX.plan, { export: { pick: [null, 'InVault', 'Zahrada venku'] } });
    const before = await fileStateOf(core);
    await openExport(page);
    await choose(page, name);
    await tap(page, button(page, 'Save…'), 'Save… (cancelled)');
    await answered(core, 'phone_export_save', 1);
    await eventually(() => isDisabled(button(page, 'Save…')), (d) => !d);
    await tap(page, button(page, 'Save…'), 'Save… (in the vault)');
    await must(inVault(page), 'the message about the vault', 8000);
    await tap(page, button(page, 'Choose again…'), 'Choose again… (outside)');
    await answered(core, 'phone_export_save', 3);
    await must(done(page), 'the export is saved');
    await assertZeroWrites(core, before, 'cancelled, refused and saved');
    await exportBy(page, core, 'Share…', name);
    await assertZeroWrites(core, before, 'shared');
    const other = await phonePage(browser);
    const failing = await openPhone(other, EX.plan, { export: { fail: 'Io' } });
    for (const way of WAYS) {
      await openExport(other);
      await choose(other, name);
      await tap(other, button(other, way), way);
      await must(failure(other), `${way}: the failure`, 5000);
      await tap(other, failure(other).getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
      assert.ok(await absent(failure(other)), 'the message is dismissed');
    }
    await assertZeroWrites(failing, before, 'failed');
    await other.close();
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-14

const TEXTS = [
  'Export…', 'Export note', 'Format', 'Markdown', 'Plain text', 'PDF', 'Include properties', 'Page size', 'A4', 'Letter', 'Share…', 'Save…', 'Open', 'Exporting…', 'Exported to {name}',
  'Choose a folder outside the vault.', 'Choose again…', 'The note couldn\'t be exported.', 'No app on this phone opens this file.', 'Nothing to export yet.', 'Dismiss',
];
test('fr_exp_01_ac14_strings_come_from_the_catalog', async ({ page, browser }) => {
  await openPhone(page, EX.chybi, { prelude: pseudoLocale, export: { pick: ['InVault'], holdMs: 4000, noViewer: true } });
  const values = await page.evaluate(async () => {
    const { en } = await import('/src/i18n/catalog.ts' as string);
    const all = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(all) : []);
    return all(en);
  });
  assert.deepEqual(TEXTS.filter((t) => !values.includes(t)), [], 'every text is in the catalog');
  const s = await openExport(page);
  assert.deepEqual(await unwrappedTexts(s), [], 'Markdown');
  await choose(page, 'PDF');
  assert.deepEqual(await unwrappedTexts(s), [], 'PDF');
  await tap(page, button(page, 'Save…'), 'Save…');
  await must(running(page), 'Exporting…');
  assert.deepEqual(await unwrappedTexts(running(page)), [], 'Exporting…');
  await must(inVault(page), 'the message about the vault', 5000);
  assert.deepEqual(await unwrappedTexts(s), [], 'the message about the vault');
  await tap(page, button(page, 'Choose again…'), 'Choose again…');
  await must(done(page), 'the message', 5000);
  assert.ok(flat(await done(page).innerText()).includes(ONE_MISSING), 'setup: with the missing-files sentence');
  assert.deepEqual(await unwrappedTexts(done(page)), [], 'the message');
  await tap(page, done(page).getByRole('button', { name: rx('Open') }), 'Open');
  assert.match(flat(await (await must(page.getByText('No app on this phone opens this file.'), 'no app opens it')).first().innerText()), /⟦[^⟧]*No app on this phone opens this file\.[^⟧]*⟧/);
  const other = await phonePage(browser);
  await openPhone(other, EX.jen, { prelude: pseudoLocale, export: { fail: 'Io' } });
  await openExport(other);
  await tap(other, button(other, 'Share…'), 'Share…');
  await must(failure(other), 'the failure', 5000);
  assert.deepEqual(await unwrappedTexts(failure(other)), [], 'the failure');
  await other.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_exp_01_ac14_legible (${theme})`, async ({ page, browser }) => {
    await openPhone(page, EX.chybi, { theme, export: { pick: ['InVault'] } });
    await openExport(page);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, 'setup: the theme');
    assert.deepEqual(await axeContrast(page), [], 'Markdown: enough contrast');
    await choose(page, 'PDF');
    assert.deepEqual(await axeContrast(page), [], 'PDF: enough contrast');
    await tap(page, button(page, 'Save…'), 'Save…');
    await must(inVault(page), 'the message about the vault', 5000);
    assert.deepEqual(await axeContrast(page), [], 'the message about the vault: enough contrast');
    await tap(page, button(page, 'Choose again…'), 'Choose again…');
    await must(done(page), 'the message', 5000);
    assert.deepEqual(await axeContrast(page), [], 'the message: enough contrast');
    const other = await phonePage(browser);
    await openPhone(other, EX.jen, { theme, export: { fail: 'Io' } });
    await openExport(other);
    await tap(other, button(other, 'Share…'), 'Share…');
    await must(failure(other), 'the failure', 5000);
    assert.deepEqual(await axeContrast(other), [], 'the failure: enough contrast');
    await other.close();
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-14

const CHOICES: [string, Format, Choices][] = [
  ['Markdown', 'Markdown', {}], ['Markdown without properties', 'Markdown', { properties: false }], ['plain text', 'Plain text', {}], ['plain text with properties', 'Plain text', { properties: true }],
  ['PDF', 'PDF', {}], ['PDF with properties', 'PDF', { properties: true }],
];
for (const path of [EX.plan, EX.jen, EX.vlozeni, EX.dotazy, 'Pages/Široká mapa.md', EX.dlouha, 'Pages/Dvě schémata.md', EX.chybi, EX.rozbita, EX.plot, ...MEDIA.map((m) => m.path)]) {
  test(`fr_exp_02_ac14_the_same_content_as_on_the_mac (${path.split('/').pop()!.slice(0, -3)})`, async ({ page, browser }) => {
    const mac = await desktopPage(browser);
    const want: { args: any; name: string; format: string }[] = [];
    try {
      const core = await startAt(mac.page, `note/${path}`);
      await must(main(mac.page).getByRole('button', { name: 'More', exact: true }), 'setup: the note on the Mac', 8000);
      for (const [, name, o] of CHOICES) {
        const { id: _, ...args } = await exportAs(mac.page, core, name, o);
        const pick = (await callsOf(core, 'export_pick')).at(-1)!.args as { name: string; format: string };
        want.push({ args, ...pick });
      }
    } finally {
      await mac.context.close();
    }
    const core = await openPhone(page, path);
    for (const [i, [what, name, o]] of CHOICES.entries()) {
      const got = await exportBy(page, core, 'Share…', name, o);
      const { args, name: file, format: ext } = want[i];
      assert.deepEqual(got, name === 'PDF' ? { ...args, name: file } : { ...args, name: file, format: ext }, `${what}: the phone makes ${file} of what the Mac does`);
    }
  });
}

test('fr_exp_02_ac14_letter_reaches_the_pdf', async ({ page }) => {
  const core = await openPhone(page, EX.plan);
  assert.equal((await exportBy(page, core, 'Share…', 'PDF', { letter: true })).page, 'letter');
  assert.equal((await exportBy(page, core, 'Share…', 'PDF')).page, 'a4', 'a new sheet starts with A4');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-15

for (const [name, file] of [['Markdown', 'Plán zahrady.zip'], ['PDF', 'Plán zahrady.pdf']] as const) {
  test(`fr_exp_02_ac15_not_into_the_vault (${name})`, async ({ page }) => {
    const core = await openPhone(page, EX.plan, { export: { pick: ['InVault', 'InVault'] } });
    const before = await fileStateOf(core);
    await openExport(page);
    await choose(page, name);
    await tap(page, button(page, 'Save…'), 'button "Save…"');
    for (const n of [1, 2]) {
      await answered(core, 'phone_export_save', n);
      await must(inVault(page), `"Choose a folder outside the vault." in the sheet, time ${n}`);
      assert.deepEqual([await done(page).count(), await failure(page).count()], [0, 0], 'nothing was exported, and it is not the message of a failure');
      const again = await must(button(page, 'Choose again…'), 'button "Choose again…"');
      assert.equal(await again.getAttribute('data-command'), 'phone.export.again');
      await tap(page, again, 'Choose again…');
    }
    assert.deepEqual(await answered(core, 'phone_export_save', 3), { id: 1 }, 'the file window opens for the same file');
    assert.equal((await callsOf(core, maker(name))).length, 1, 'which isn\'t made again');
    assert.ok(flat(await (await must(done(page), 'the message')).innerText()).startsWith(`Exported to ${file}`), 'then it is saved');
    assert.ok(await absent(exportSheet(page)), 'and the sheet closes');
    await assertZeroWrites(core, before, 'two refused places, then a good one');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-16

const ZAHON = '_attachments/Záhon.png';
const file = (name: string) => ({ path: `_attachments/${name}`, name });
/** A synced vault whose `paths` are only on Google Drive; their downloads never end, so they stay there. */
async function synced(page: Page, note: string, paths: string[]) {
  const core = await startSyncPhone(page, { ...options(`note/${note}`), sync: syncFake({ remoteOnly: paths.map((path) => ({ path, size: 41_000 })), holdFetch: paths }) });
  await must(moreButton(page), `setup: More actions of ${note}`, 8000);
  return core;
}
const fetches = async (core: PhoneHandle) => (await callsOf(core, 'sync_fetch')).length;

for (const way of WAYS) {
  test(`fr_exp_02_ac16_a_file_only_on_drive_is_missing (${way})`, async ({ page }) => {
    const core = await synced(page, EX.plan, [ZAHON]);
    const before = await fileStateOf(core);
    // Showing the note asks for its image once (android-sync §12.6), maybe after the page is there.
    const asked = await eventually(() => fetches(core), (n) => n >= 1, 8000);
    assert.equal(asked, 1, 'setup: the note asked for its image');
    const md = await exportBy(page, core, way, 'Markdown');
    assert.deepEqual([md.name, md.files], ['Plán zahrady.zip', [file('Řeka č. 2 (1)#.png'), file('Rozpočet.pdf')]], 'the zip gets the files that are on the phone');
    const image = '![Záhon.png|300](attachments/Záhon.png)';
    assert.ok(expectedFile('Plán zahrady.md').includes(`\n${image}\n`), 'setup: the image in the whole export');
    assert.equal(md.text, expectedFile('Plán zahrady.md').replace(image, 'Záhon.png'), 'the image is written by its name, the rest is as ever');
    const message = way === 'Save…' ? done(page) : notice(page);
    const n = await must(message.filter({ hasText: ONE_MISSING }), `${way}: the message counts it`);
    if (way === 'Share…') assert.equal(flat(await n.innerText()).replace(/\s*Dismiss$/, ''), ONE_MISSING, 'only that sentence');
    await tap(page, n.getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
    assert.ok(await absent(notice(page)), 'Dismiss closes it');
    const { doc } = await exportBy(page, core, way, 'PDF');
    assert.deepEqual([doc.links['Záhon.png'], doc.links['Rozpočet.pdf']], [{ kind: 'missing' }, { kind: 'file', path: '_attachments/Rozpočet.pdf' }], 'the PDF gets it as missing');
    await must(notice(page).filter({ hasText: ONE_MISSING }), 'PDF: the message counts it');
    assert.equal(await failure(page).count(), 0, 'the export doesn\'t fail');
    // Showing the note may ask for the image; the export asks for nothing.
    assert.equal(await fetches(core), asked, 'the export downloads nothing');
    assert.deepEqual(await fileStateOf(core), before, 'the vault is as before');
  });
}

test('fr_exp_02_ac16_the_message_stays_until_it_is_dismissed', async ({ page }) => {
  const core = await openPhone(page, EX.chybi, { install: true });
  for (const way of WAYS) {
    await exportBy(page, core, way, 'Markdown');
    const n = await must(notice(page).filter({ hasText: ONE_MISSING }), `${way}: the message`);
    await page.clock.fastForward(120_000);
    assert.equal(await n.count(), 1, `${way}: it still shows after two minutes`);
    await tap(page, n.getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
    assert.ok(await absent(notice(page)), 'Dismiss closes it');
  }
});

test('fr_exp_02_ac16_in_an_embedded_note_and_an_image_object', async ({ page, browser }) => {
  const core = await synced(page, EX.vlozeni, ['_attachments/Konev.png']);
  const md = await exportBy(page, core, 'Share…', 'Markdown');
  assert.deepEqual([md.name, md.format, md.files], ['Vložení.md', 'md', []], 'the embedded note\'s image is the only file: one .md is left');
  assert.ok(!md.text.includes('attachments/'), 'no link to it');
  await must(notice(page).filter({ hasText: ONE_MISSING }), 'the message counts it once');
  const other = await phonePage(browser);
  const c2 = await synced(other, 'Images/Záhon.md', [ZAHON]);
  const { doc } = await exportBy(other, c2, 'Share…', 'PDF');
  assert.deepEqual(doc.file, { name: 'Záhon.png', target: { kind: 'missing' } }, 'an Image object\'s own file');
  await must(notice(other).filter({ hasText: ONE_MISSING }), 'the message counts it');
  await other.close();
});

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-17

for (const [what, name, way, o, calls] of [
  ['the zip can\'t be made', 'Markdown', 'Share…', { fail: 'Io' }, ['phone_export_make']], ['the text can\'t be made', 'Plain text', 'Save…', { fail: 'Io' }, ['phone_export_make']],
  ['the PDF isn\'t ready in time', 'PDF', 'Save…', { fail: 'Timeout' }, ['phone_export_pdf']], ['the PDF can\'t be printed', 'PDF', 'Share…', { fail: 'Io' }, ['phone_export_pdf']],
  ['the copy fails', 'Markdown', 'Save…', { failCopy: true }, ['phone_export_make', 'phone_export_save']], ['the PDF\'s copy fails', 'PDF', 'Save…', { failCopy: true }, ['phone_export_pdf', 'phone_export_save']],
] as const) {
  test(`fr_exp_02_ac17_a_failed_export_says_so (${what})`, async ({ page }) => {
    const core = await openPhone(page, EX.plan, { install: true, export: o });
    await openExport(page);
    await choose(page, name);
    await tap(page, button(page, way), `button "${way}"`);
    const alert = await must(failure(page), 'the alert "The note couldn\'t be exported."', 5000);
    assert.ok(await absent(exportSheet(page)), 'the sheet closes');
    assert.ok(await absent(running(page)), 'nothing runs any more');
    assert.equal(await notice(page).count(), 0, 'no message of success');
    assert.deepEqual((await phoneCalls(core)).map((c) => c.cmd), calls, 'nothing is asked after the failure');
    await page.clock.fastForward(120_000);
    assert.equal(await alert.count(), 1, 'it stays');
    await tap(page, alert.getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
    assert.ok(await absent(failure(page)), 'until it is dismissed');
    await openExport(page);
  });
}
