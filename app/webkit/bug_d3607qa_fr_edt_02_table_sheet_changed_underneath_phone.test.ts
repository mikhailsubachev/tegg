// QA review of the table editing slice (D-3607), L5p: the note changes on disk while the sheet `Table` is open
// (FR-EDT-02 AC-40).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, PE, editVault, eventually, formatButton, keyboard, must, needBody, nfc, noteBody, setCaret, sheet, startPhone, tap, tapToEdit } from './phone-helpers';
import { absent } from './helpers';

const note = (rows: string[]) => `---\nid: 01JBAN3000000000000000E003\ntype: page\ntitle: Tabulka\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nÚvod.\n\n| Místo | Počet |\n| --- | --- |\n${rows.join('\n')}\n\nKonec.\n`;
const ROWS = ['| Casa | 40 |', '| Žižkov | 120 |'];

test('bug_d3607qa_fr_edt_02_ac40_a_reload_closes_the_sheet', async ({ page }) => {
  const path = nfc(PE.tabulka);
  const core = await startPhone(page, { vault: editVault((files) => { files[path] = note(ROWS); }), route: `note/${PE.tabulka}`, now: EDIT_NOW });
  await needBody(page, PE.tabulka);
  await tapToEdit(page, 'Úvod');
  await keyboard(page, true);
  await setCaret(page, 'Žižkov');
  await tap(page, await must(formatButton(page, 'Table'), 'the bar\'s Table'), 'the bar\'s Table');
  await must(sheet(page, 'Table'), 'the sheet Table');
  const theirs = note(['| Nová | 7 |', ...ROWS]);
  await core.setFile(path, theirs);
  const shown = await eventually(() => noteBody(page).innerText(), (t) => t.normalize('NFC').includes('Nová'), 4000);
  assert.ok(shown.normalize('NFC').includes('Nová'), 'the note is reloaded');
  assert.ok(await absent(sheet(page, 'Table'), 2000), 'the sheet closes');
  assert.equal((await core.files())[path], theirs, 'nothing was written');
});
