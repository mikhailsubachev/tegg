// Slice SM-1, L5p (projects `phone-webkit`, `phone-chromium`, 412 × 915, `__TEGG_PLATFORM__ = 'android'`): FR-FMT-14
// AC-5 (images) and AC-10 (a note saved by Google Docs) of docs/acceptance/standard-markdown.md; contract
// docs/contracts/standard-markdown.md §1, §5, §6. The read view on the phone is reached with `nfdNames` (a note with
// an NFD name opens read-only). Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { noModified, swap, watchNetwork } from './mindmap-helpers';
import { assertZeroWrites, fileStateOf, h1Is, main, must, needBody, noteBody, savedText, setCaret, sleep, startPhone, tap, tapToEdit } from './phone-helpers';
import { ime } from './phone-ime';
import { CLEAN, NOW, SM, checkDocsNote, checkImages, smVault } from './standard-markdown-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const open = (page: Page, path: string, readView = false) =>
  startPhone(page, { vault: smVault(), route: `note/${path}`, now: NOW, ...(readView ? { nfdNames: [path] } : {}) });

test('fr_fmt_14_ac5_standard_images_are_shown_on_the_phone', async ({ page }) => {
  const hits = watchNetwork(page);
  for (const readView of [true, false]) {
    const core = await open(page, SM.obrazky, readView);
    assert.ok(await h1Is(page, 'Obrázky', 5000), 'the note opens');
    const before = await fileStateOf(core);
    const scope = readView ? await must(main(page).getByRole('article'), 'the read view') : await needBody(page);
    await checkImages(scope, readView ? 'phone, read view' : 'phone, editor');
    await assertZeroWrites(core, before, 'showing the pictures');
  }
  await tap(page, noteBody(page).getByRole('img', { name: 'Věž celá', exact: true }), 'the picture');
  assert.ok(await h1Is(page, 'Věž', 4000), 'a tap on the picture opens its image object');
  assert.deepEqual(hits, [], 'no request to the web address (NFR-SEC-01)');
});

test('fr_fmt_14_ac10_docs_saved_note_reads_whole_on_the_phone', async ({ page }) => {
  const core = await open(page, SM.docs);
  assert.ok(await h1Is(page, 'Výlet z Dokumentů', 5000), 'the note opens');
  const before = await fileStateOf(core);
  await checkDocsNote(page, await needBody(page), 'phone');
  await sleep(1200);
  await assertZeroWrites(core, before, 'opening the note');
  const base = await core.version(SM.docs);
  await tapToEdit(page, 'věta');
  await setCaret(page, 'Obyčejná věta', 'end');
  await ime(page, [{ text: ' navíc' }]);
  const t = await savedText(core, SM.docs);
  await sleep(1500);
  assert.equal(noModified(t ?? ''), noModified(swap(CLEAN, 'Obyčejná věta.', 'Obyčejná věta navíc.')), 'the first edit writes the cleaned note with the edit');
  const w = (await core.calls()).filter((c) => c.cmd === 'note_write');
  assert.equal(w.length, 1, 'in one write');
  assert.deepEqual((w[0].args as any)?.base, base, 'against the version of the file itself');
});
