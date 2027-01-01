// QA review of the table editing slice (D-3607), L5p: the note changes on disk while the sheet `Table` is open
// (FR-EDT-02 AC-40).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, PE, editVault, eventually, formatButton, keyboard, must, needBody, nfc, noteBody, seen, setCaret, sheet, startPhone, tap, tapToEdit } from './phone-helpers';
import { absent } from './helpers';

const note = (rows: string[]) => `---\nid: 01JBAN3000000000000000E003\ntype: page\ntitle: Tabulka\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nÚvod.\n\n| Místo | Počet |\n| --- | --- |\n${rows.join('\n')}\n\nKonec.\n`;
const ROWS = ['| Casa | 40 |', '| Žižkov | 120 |'];

async function openSheet(page: Page, typed = '') {
  const path = nfc(PE.tabulka);
  const core = await startPhone(page, { vault: editVault((files) => { files[path] = note(ROWS); }), route: `note/${PE.tabulka}`, now: EDIT_NOW });
  await needBody(page, PE.tabulka);
  await tapToEdit(page, 'Úvod');
  await keyboard(page, true);
  await setCaret(page, 'Žižkov');
  if (typed) await page.keyboard.type(typed);
  await tap(page, await must(formatButton(page, 'Table'), 'the bar\'s Table'), 'the bar\'s Table');
  await must(sheet(page, 'Table'), 'the sheet Table');
  return { core, path };
}
const selected = (page: Page) => noteBody(page).locator('.selectedCell');

test('bug_d3607qa_fr_edt_02_ac40_a_reload_closes_the_sheet', async ({ page }) => {
  const { core, path } = await openSheet(page);
  const theirs = note(['| Nová | 7 |', ...ROWS]);
  await core.setFile(path, theirs);
  const shown = await eventually(() => noteBody(page).innerText(), (t) => t.normalize('NFC').includes('Nová'), 4000);
  assert.ok(shown.normalize('NFC').includes('Nová'), 'the note is reloaded');
  assert.ok(await absent(sheet(page, 'Table'), 2000), 'the sheet closes');
  assert.equal(await selected(page).count(), 0, 'no row or column stays selected: ⌫ would empty it');
  assert.equal((await core.files())[path], theirs, 'nothing was written');
});

test('bug_d3607qa_fr_edt_02_ac40_an_own_save_and_a_header_change_keep_the_sheet', async ({ page }) => {
  const { core, path } = await openSheet(page, 'X');
  const saved = await eventually(async () => (await core.files())[path], (t) => t.includes('ŽižkovX'), 4000);
  assert.ok(saved.includes('ŽižkovX'), 'the save lands');
  await new Promise((r) => setTimeout(r, 300)); // fixed-wait: a wrong close comes with the save's answer
  assert.ok(await seen(sheet(page, 'Table'), 500), 'the sheet is still open after our own save');
  await core.setFile(path, saved.replace('title: Tabulka\n', 'title: Tabulka\nzdroj: jinde\n'));
  await new Promise((r) => setTimeout(r, 1500)); // fixed-wait: the change is taken in within 1 s
  assert.ok(await seen(sheet(page, 'Table'), 500), 'and after a change of the header only');
  await page.keyboard.press('Escape');
  assert.ok(await absent(sheet(page, 'Table'), 2000), 'the sheet closes');
  assert.equal(await selected(page).count(), 0, 'the caret is back');
  await page.keyboard.press('Backspace');
  const t = await eventually(async () => (await core.files())[path], (x) => x.includes('| Žižkov | 120 |'), 4000);
  assert.ok(t.includes('| Žižkov | 120 |') && t.includes('| Casa | 40 |') && t.includes('zdroj: jinde'), `⌫ deletes one letter only:\n${t}`);
});
