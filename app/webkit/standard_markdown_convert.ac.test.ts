// Slice SM-3, L5 (WebKit, fake core): converting a vault to standard Markdown: FR-FMT-14 AC-28 (the question), AC-29 (no
// question), AC-30 (palette and Settings), AC-34 (open and changed notes), AC-35 (status and Cancel) and the windows' part
// of AC-31 and AC-33 (`Not converted`, Settings › Backups); docs/acceptance/standard-markdown-writing.md; contract
// docs/contracts/standard-markdown-writing.md §5, §6. The converted bytes are the core's matter (L4). The fake answers from
// `window.__teggFake.convert` (FakeConvert). Playwright's clock runs, so "nobody has typed for 3 seconds" is real time.
// Written from the ACs and the contract only (D-61).
//
// Readings (reported): the not-updated list is the existing `Notes not updated`; `Not converted` is a list, region or
// dialog of that name that shows after the run, by itself or with `Show notes not updated`.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import type { FakeConvert } from '../ui/test/fake-core';
import { absent, callsOf, click, editorBody, eventually, fileText, fileWhen, main, must, mustCaret, openMm, runCommand, seen, sleep, type FakeCoreHandle, type FakeVault } from './mindmap-helpers';
import { jobStatus, notUpdatedEntry, notUpdatedList } from './rename-helpers';
import { backupRows } from './tags-helpers';
import { paletteDialog, paletteOptions } from './helpers';
import { COMMAND, CONVERTED, NOTHING, NOW, W, askState, body, changed, convertDialog, needConvertDialog, needsConvert, oldVault, setConvert } from './standard-writing-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const open = (page: Page, convert: Partial<FakeConvert>, path: string = W.psani, o: { vault?: FakeVault; route?: string } = {}) =>
  openMm(page, path, { now: NOW, install: true, vault: oldVault(), vaultConvert: convert, ...o } as Parameters<typeof openMm>[2]);
const btn = (page: Page, name: string) => convertDialog(page).getByRole('button', { name, exact: true });
/** Opens the dialog through the command palette, with the vault's old notes counted. */
async function openDialog(page: Page) {
  await runCommand(page, 'Convert notes to standard Markdown');
  await needConvertDialog(page, 'the command');
  await must(btn(page, 'Convert'), 'button "Convert"', 5000);
}
const noJob = async (core: FakeCoreHandle, what: string) => assert.deepEqual(await callsOf(core, 'vault_convert'), [], `${what}: no conversion starts`);

// ------------------------------------------------------------------------------------------------ AC-28

test('fr_fmt_14_ac28_conversion_is_offered_once', async ({ page }) => {
  const core = await open(page, needsConvert());
  const before = await core.files();
  const d = await needConvertDialog(page, 'opening a vault with old notes');
  const text = (await d.innerText()).replace(/\s+/g, ' ');
  for (const line of [
    '3 notes would change. Google Docs and other Markdown apps can then show and edit them. Tegg makes a backup first.',
    'Before you convert, update Tegg on your phone and let sync finish. In Obsidian, callouts and mindmaps will show as plain quotes and lists.',
  ]) assert.ok(text.includes(line), `the dialog says: ${line}\ngot: ${text}`);
  assert.deepEqual((await d.getByRole('button').allInnerTexts()).map((s) => s.trim()).sort(), ['Convert', 'Not now'], 'its two buttons');
  assert.ok(await btn(page, 'Not now').evaluate((e) => e === document.activeElement), 'Not now is the default');
  await page.keyboard.press('Enter');
  assert.ok(await absent(convertDialog(page), 2000), 'Not now closes it');
  await sleep(1000);
  assert.equal(await askState(page), false, 'the answer is kept (convert_dismiss)');
  await noJob(core, 'Not now');
  assert.deepEqual(await changed(core, before), [], 'no vault file changes before Convert');
});

test('fr_fmt_14_ac28_the_question_waits_for_a_pause_in_typing', async ({ page }) => {
  const core = await open(page, needsConvert({ delayMs: 2500 })); // the count arrives while the user types
  await mustCaret(editorBody(page), 'Poslední věta.', 'in the last paragraph');
  const end = Date.now() + 4500;
  while (Date.now() < end) {
    await page.keyboard.type('a');
    assert.equal(await convertDialog(page).count(), 0, 'no dialog while the user types');
    await sleep(250);
  }
  const text = await fileWhen(core, W.psani, (t) => /věta\.a{10,}/.test(t ?? ''), 3000);
  assert.match(text ?? '', /Poslední věta\.a{10,}\n/, 'every letter went into the note');
  await needConvertDialog(page, 'three seconds after the last key', 6000);
  await noJob(core, 'asking');
});

test('fr_fmt_14_ac28_the_question_waits_for_another_dialog', async ({ page }) => {
  await open(page, needsConvert({ delayMs: 1500 }));
  await page.keyboard.press('Meta+k');
  await must(paletteDialog(page), 'the command palette');
  await sleep(4000);
  assert.equal(await convertDialog(page).count(), 0, 'not above another dialog');
  await page.keyboard.press('Escape');
  await needConvertDialog(page, 'after the other dialog closed', 6000);
});

// ------------------------------------------------------------------------------------------------ AC-29

test('fr_fmt_14_ac29_no_question_when_not_needed', async ({ page }) => {
  // Nothing to convert (a new or converted vault), then a vault whose question was answered on this Mac.
  for (const [what, convert] of [['nothing to convert', { notes: 0, ask: false }], ['answered before', needsConvert({ ask: false })]] as const) {
    const core = await open(page, convert);
    const asked = await eventually(() => callsOf(core, 'convert_check'), (c) => c.length > 0, 5000);
    assert.ok(asked.length > 0, `${what}: the app asks the core (convert_check)`);
    await sleep(4000);
    assert.equal(await convertDialog(page).count(), 0, `${what}: no question`);
    await noJob(core, what);
  }
});

// ------------------------------------------------------------------------------------------------ AC-30

test('fr_fmt_14_ac30_conversion_from_palette_and_settings', async ({ page }) => {
  const core = await open(page, needsConvert({ ask: false }));
  await page.keyboard.press('Meta+k');
  await must(paletteDialog(page), 'the command palette');
  await page.getByRole('combobox', { name: 'Command query' }).fill('standard Markdown');
  const rows = await eventually(() => paletteOptions(page), (o) => o.some((x) => x.includes(COMMAND)), 3000);
  assert.ok(rows.some((x) => x.trim().startsWith(COMMAND)), `the palette lists "${COMMAND}": ${rows.join(' | ')}`);
  await core.delayCommand('convert_check', 1500);
  await page.keyboard.press('Enter');
  await must(page.getByText('Checking notes…', { exact: true }), '"Checking notes…" until the count is known', 1400);
  let d = await needConvertDialog(page, 'the palette');
  await must(d.getByText(/^3 notes would change\./), 'the count', 5000);
  await click(btn(page, 'Not now'), 'Not now');
  await core.delayCommand('convert_check', 0);
  // Settings › Vault, with a new count.
  await setConvert(page, { notes: 2 });
  await runCommand(page, 'Go to Settings: Vault');
  await must(main(page).getByText(/^Convert notes to standard Markdown…?$/), 'the row in Settings › Vault', 5000);
  await click(main(page).getByRole('button', { name: /^Convert…$|^Convert notes to standard Markdown…?$/ }), 'its button "Convert…"');
  d = await needConvertDialog(page, 'Settings › Vault');
  await must(d.getByText(/^2 notes would change\./), 'counted again', 5000);
  await click(btn(page, 'Not now'), 'Not now');
  await setConvert(page, { notes: 1 });
  await openDialog(page);
  await must(convertDialog(page).getByText(/^1 note would change\./), 'one note', 2000);
  await noJob(core, 'opening and closing the dialog');
});

test('fr_fmt_14_ac30_nothing_to_convert', async ({ page }) => {
  const core = await open(page, { notes: 0, ask: false });
  await runCommand(page, 'Convert notes to standard Markdown');
  const d = page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: NOTHING });
  await must(d, `a dialog with "${NOTHING}"`, 5000);
  assert.equal(await d.getByRole('button', { name: 'Convert', exact: true }).count(), 0, 'nothing to start');
  await click(d.getByRole('button', { name: 'OK', exact: true }), 'button "OK"');
  assert.ok(await absent(d, 2000), 'OK closes it');
  await noJob(core, 'OK');
});

// ------------------------------------------------------------------------------------------------ AC-31, AC-33, AC-35: the run

test('fr_fmt_14_ac35_status_of_the_conversion', async ({ page }) => {
  const core = await open(page, needsConvert({ ask: false }));
  const before = await core.files();
  await openDialog(page);
  const release = await core.holdJob('writing');
  await click(btn(page, 'Convert'), 'button "Convert"');
  const running = await must(jobStatus(page, 'Converting 0 of 3 notes'), 'status "Converting 0 of 3 notes"', 5000);
  await must(running.getByRole('button', { name: 'Cancel', exact: true }).or(page.getByRole('button', { name: 'Cancel', exact: true })), 'Cancel beside it');
  assert.equal(await convertDialog(page).count(), 0, 'the dialog is closed');
  await release();
  const done = await must(jobStatus(page, /^Converted 3 notes/), 'status "Converted 3 notes"', 5000);
  assert.equal(await done.getByRole('button', { name: 'Undo', exact: true }).count(), 0, 'no Undo (D-3199)');
  assert.equal((await callsOf(core, 'vault_convert')).length, 1, 'one job');
  assert.deepEqual(await changed(core, before), Object.keys(CONVERTED).sort(), 'the three notes');
});

test('fr_fmt_14_ac35_cancel_leaves_the_rest', async ({ page }) => {
  const core = await open(page, needsConvert({ ask: true }));
  const before = await core.files();
  await needConvertDialog(page, 'opening the vault');
  const release = await core.holdJob('writing');
  await click(btn(page, 'Convert'), 'button "Convert"');
  await must(jobStatus(page, 'Converting 0 of 3 notes'), 'the running status', 5000);
  await click(page.getByRole('button', { name: 'Cancel', exact: true }), 'button "Cancel"');
  assert.equal((await eventually(() => callsOf(core, 'job_cancel'), (c) => c.length > 0, 2000)).length, 1, 'job_cancel');
  await release();
  const jobs = await eventually(() => core.jobs(), (j) => j.length > 0, 3000);
  assert.deepEqual(jobs.map((j) => [j.kind, j.phase]), [['vault-convert', 'cancelled']], 'the job is cancelled');
  assert.ok(await absent(jobStatus(page, /^Converting/), 3000), 'the status goes away');
  assert.deepEqual(await changed(core, before), [], 'nothing was written yet');
  await sleep(3500);
  assert.equal(await convertDialog(page).count(), 0, 'it doesn\'t ask again after Cancel');
});

test('fr_fmt_14_ac31_notes_left_out_are_listed', async ({ page }) => {
  const bad = 'Pages/Rozbitá.md';
  const joined = 'Pages/Spojená.md';
  const vault = oldVault((f) => { f[bad] = '---\ntitle: [nezavřená\n---\nText.\n'; f[joined] = '---\n\ntype: page title: Spojená\n\nText.\n'; });
  const core = await open(page, needsConvert({ ask: false, notConverted: [{ path: bad, reason: 'invalidHeader' }, { path: joined, reason: 'damagedHeader' }] }), W.psani, { vault });
  await openDialog(page);
  await click(btn(page, 'Convert'), 'button "Convert"');
  await must(jobStatus(page, /^Converted 3 notes/), 'status "Converted 3 notes"', 5000);
  const list = page.getByRole('list', { name: 'Not converted', exact: true }).or(page.getByRole('region', { name: 'Not converted', exact: true })).or(page.getByRole('dialog', { name: 'Not converted', exact: true }));
  if (!(await seen(list, 1500))) await runCommand(page, 'Show notes not updated');
  await must(list, 'the list "Not converted"', 3000);
  for (const [title, reason] of [['Rozbitá', 'its properties can\'t be read'], ['Spojená', 'damaged by Google Docs']]) {
    const row = list.getByRole('listitem').filter({ hasText: title }).first();
    await must(row, `row ${title}`);
    assert.ok((await row.innerText()).includes(reason), `${title}: ${reason}; got ${await row.innerText()}`);
    await must(row.getByRole('button', { name: /^Open\b/ }).or(row.getByRole('link', { name: /^Open\b/ })), `${title}: Open`);
    assert.equal(await row.getByRole('button', { name: /^Retry/ }).count(), 0, `${title}: no Retry`);
  }
  await click(list.getByRole('listitem').filter({ hasText: 'Spojená' }).getByRole('button', { name: /^Open\b/ }).first(), 'Open Spojená');
  const opened = await eventually(async () => (await callsOf(core, 'nav_opened')).map((c) => String((c.args as any)?.path).normalize('NFC')), (p) => p.includes(joined), 3000);
  assert.ok(opened.includes(joined), 'Open opens the note');
});

test('fr_fmt_14_ac33_the_backup_is_listed_and_kept', async ({ page }) => {
  await open(page, needsConvert({ ask: false }));
  await openDialog(page);
  await click(btn(page, 'Convert'), 'button "Convert"');
  await must(jobStatus(page, /^Converted 3 notes/), 'status "Converted 3 notes"', 5000);
  await runCommand(page, 'Go to Settings: Backups');
  await must(main(page).getByText('Tegg makes a backup before every change to many notes. The newest 10 are kept, and the one made before converting the vault stays until you delete it in Finder.', { exact: true }), 'the line above the list (D-3199)', 5000);
  const rows = await eventually(() => backupRows(page), (r) => r.length === 1, 3000);
  assert.ok(rows.length === 1 && rows[0].includes('Convert notes to standard Markdown'), `the conversion's backup: ${rows.join(' | ')}`);
  await must(main(page).getByRole('button', { name: 'Restore "Convert notes to standard Markdown"…', exact: true }), 'its Restore button');
});

// ------------------------------------------------------------------------------------------------ AC-34

test('fr_fmt_14_ac34_conversion_never_overwrites_edits', async ({ page }) => {
  const core = await open(page, needsConvert({ ask: false }));
  await core.skipOnWrite(W.listky, 'changed');
  const before = await core.files();
  await openDialog(page);
  await click(btn(page, 'Convert'), 'button "Convert"');
  await must(jobStatus(page, /^Converted 2 notes/), 'status "Converted 2 notes"', 5000);
  assert.equal(await fileText(core, W.listky), before[W.listky], 'the note another app changed is left alone');
  await click(notUpdatedEntry(page), 'the entry "1 note not updated"', 5000);
  const row = (await must(notUpdatedList(page), 'the list "Notes not updated"')).getByRole('listitem').filter({ hasText: 'Koupit lístky' });
  assert.ok((await (await must(row, 'its row')).innerText()).includes('changed by another app'), 'the reason');
  await click(row.getByRole('button', { name: 'Retry Koupit lístky', exact: true }), 'Retry');
  assert.equal(await fileWhen(core, W.listky, (t) => t === CONVERTED[W.listky]), CONVERTED[W.listky], 'Retry converts it');
});

test('fr_fmt_14_ac34_an_open_note_keeps_its_unsaved_text', async ({ page }) => {
  const path = W.zalit;
  const note = '---\nid: 01JBSM6000000000000000Z001\ntype: task\ntitle: Zalít záhon\n---\nVoda u [[Čajovna]].\n\nDruhý řádek.\n';
  const vault = oldVault((f) => { f[path] = note; });
  const ops = [{ op: 'standardize', targets: { 'Čajovna': { path: W.cajovna, title: 'Čajovna', kind: 'note' } } }];
  const core = await open(page, { notes: 1, ask: false, files: { [path]: ops } }, path, { vault });
  await openDialog(page);
  const release = await core.holdJob('writing');
  await click(btn(page, 'Convert'), 'button "Convert"');
  await must(jobStatus(page, 'Converting 0 of 1 note'), 'the running status', 5000);
  await mustCaret(editorBody(page), 'Druhý řádek.', 'in the open note');
  await page.keyboard.type(' Psáno teď.');
  await release();
  const t = await fileWhen(core, path, (x) => !!x?.includes('](../Pages/Čajovna.md)') && x.includes('Psáno teď.'), 5000);
  assert.equal(body(t), 'Voda u [Čajovna](../Pages/Čajovna.md).\n\nDruhý řádek. Psáno teď.\n', 'converted, with the text typed meanwhile');
  await must(editorBody(page).getByText('Druhý řádek. Psáno teď.', { exact: true }), 'and still in the editor');
});
