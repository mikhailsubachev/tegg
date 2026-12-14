// Issue 193 (D-2808): the LA test fr_edt_06_ac13 caught `note_create, note_write, note_write` for a Create from `[[`:
// while the link panel was open, the 300 ms autosave wrote the trigger text as escaped literal (`\[\[Nová stránka`),
// and choosing `Create "Nová stránka"` wrote the note again. The open `[[` / `@` panel now pauses the autosave, as the
// `/` panel does (FR-EDT-03 AC-5): choosing a row writes once; closing the panel saves the text. L5p (phone-webkit,
// phone-chromium).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, PE, editVault, eventually, needBody, nfc, panel, savedText, setCaret, sleep, startPhone, tap, tapToEdit, writeCalls, type PhoneHandle } from './phone-helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

async function open(page: Page): Promise<PhoneHandle> {
  const core = await startPhone(page, { vault: editVault(), route: `note/${PE.psani}`, now: EDIT_NOW });
  await needBody(page, PE.psani);
  return core;
}
const rows = (page: Page) => panel(page, 'Link suggestions').getByRole('option');

test('bug_193_fr_edt_06_create_after_a_pause_writes_the_note_once', async ({ page }) => {
  const core = await open(page);
  await tapToEdit(page, 'Konec');
  await setCaret(page, 'Konec.', 'end');
  const n0 = (await core.calls()).length;
  await ime(page, [{ text: ' [[Nová stránka' }]);
  await eventually(() => rows(page).allInnerTexts(), (t) => t.some((x) => x.includes('Create "Nová stránka"')), 2000);
  await sleep(1500); // longer than the autosave's 1 s maximum wait
  assert.deepEqual(await writeCalls(core, n0), [], 'nothing is written while the link panel is open');
  await tap(page, rows(page).filter({ hasText: 'Create "Nová stránka"' }).first(), 'Create "Nová stránka"');
  const w = await eventually(() => writeCalls(core, n0), (x) => x.length >= 2, 3000);
  await sleep(1500);
  assert.deepEqual((await writeCalls(core, n0)).map((x) => ({ cmd: x.cmd, path: x.path })), [{ cmd: 'note_create', path: 'Quick Notes/Nová stránka.md' }, { cmd: 'note_write', path: PE.psani }], `note_create, then the edited note once (${w.length})`);
  assert.ok((await core.files())[nfc(PE.psani)]?.includes('Konec. [Nová stránka](../Quick%20Notes/Nová%20stránka.md)\n'), 'Psaní holds the link to Nová stránka');
});

test('bug_193_fr_edt_06_closing_the_link_panel_saves_the_typed_text', async ({ page }) => {
  const core = await open(page);
  await tapToEdit(page, 'Konec');
  await setCaret(page, 'Konec.', 'end');
  const n0 = (await core.calls()).length;
  await ime(page, [{ text: ' [[Nic' }]);
  await eventually(() => rows(page).count(), (n) => n > 0, 2000);
  await sleep(1500);
  assert.deepEqual(await writeCalls(core, n0), [], 'nothing is written while the link panel is open');
  await ime(page, [{ text: ' ' }]);
  await setCaret(page, 'Nákup', 0); // a tap out of the trigger closes the panel (android-edit FR-EDT-06 AC-14)
  const t = await savedText(core, PE.psani, 3000);
  assert.ok(t?.includes('Konec. \\[\\[Nic'), `the typed text is saved as text once the panel closes: ${JSON.stringify(t?.slice(-30))}`);
});
