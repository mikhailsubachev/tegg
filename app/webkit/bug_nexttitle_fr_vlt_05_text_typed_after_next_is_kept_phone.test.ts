// The owner's report of 2026-12-30 (Android, 0.24.0): characters typed while adding a new object disappear (FR-VLT-05
// AC-17, FR-EDT-01 AC-19; T1). `Next` on the draft's title starts the note's first write, and the caret went to the body
// only once the file existed. On a phone that takes a moment; what was typed in it went into the title, after the title
// was committed, and disappeared with the title field.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, bodyFocused, caretInfo, eventually, keyboard, must, noteBody, openTypeSheet, startPhone, tap, titleField } from './phone-helpers';
import { inboxVault } from './capture-helpers';
import { ime, type ImeStep } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

/** How long the core takes to create the file: longer than the typing below. */
const CREATE_MS = 1500;
const bodyOf = (t: string | undefined) => (t ?? '').split('---\n').slice(2).join('---\n');

const TYPED: { what: string; steps: ImeStep[] }[] = [
  { what: 'composed words', steps: [{ compose: 'Pr' }, { commit: 'První ' }, { compose: 'sl' }, { commit: 'slovo ' }] },
  { what: 'a word, then its space', steps: [{ compose: 'První' }, { finish: true }, { text: ' ' }, { compose: 'slovo' }, { finish: true }, { text: ' ' }] },
];
for (const [i, c] of TYPED.entries()) {
  test(`bug_nexttitle_fr_vlt_05_text_typed_after_next_is_kept_${i + 1}`, async ({ page }) => {
    const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
    await core.delayCommand('note_create', CREATE_MS);
    await tap(page, (await openTypeSheet(page, 'tap')).getByRole('option', { name: /^Page\b/ }), 'Page');
    await must(titleField(page), 'Title');
    await keyboard(page, true);
    await ime(page, [{ compose: 'Čaj' }, { commit: 'Čajovna ' }, { enter: true }]);
    assert.ok(await bodyFocused(page), `${c.what}: Next puts the caret into the body at once`);
    await ime(page, c.steps);
    assert.equal((await core.files())['Pages/Čajovna.md'], undefined, `${c.what}: typed while the note is still being created`);
    assert.equal(await noteBody(page).innerText(), 'První slovo ', `${c.what}: the text is in the body, its last space too`);
    assert.ok(await eventually(async () => bodyOf((await core.files())['Pages/Čajovna.md']), (t) => t === 'První slovo\n', 6000), `${c.what}: the note is created with its title, and the text is saved`);
    assert.equal(await eventually(() => titleField(page).count(), (n) => n === 0, 2000), 0, 'the title is fixed (D-2503)');
    assert.equal(await noteBody(page).innerText(), 'První slovo ', `${c.what}: nothing disappears once the note exists`);
    // The caret stays where the user types: the next word goes on after the last one.
    assert.deepEqual([(await caretInfo(page)).inBody, await bodyFocused(page)], [true, true], `${c.what}: the caret stays in the body`);
    await ime(page, [{ compose: 'dál' }, { commit: 'dál ' }]);
    assert.equal(await noteBody(page).innerText(), 'První slovo dál ', `${c.what}: typing goes on at the caret`);
    assert.deepEqual(Object.keys(await core.files()).filter((f) => /^Pages\/(Čajovna|Untitled)/.test(f.normalize('NFC'))), ['Pages/Čajovna.md'], `${c.what}: one note`);
  });
}

// QA review of the 0.25.0 release set (M2): the user went back to `Title` while the note was being created. The field goes
// away with the first write, so the caret must go to the body, or the next words are lost.
test('bug_nexttitle_fr_vlt_05_caret_back_in_the_title_goes_to_the_body_once_the_note_exists', async ({ page }) => {
  const core = await startPhone(page, { vault: inboxVault(), route: 'inbox', now: EDIT_NOW });
  await core.delayCommand('note_create', CREATE_MS);
  await tap(page, (await openTypeSheet(page, 'tap')).getByRole('option', { name: /^Page\b/ }), 'Page');
  await must(titleField(page), 'Title');
  await keyboard(page, true);
  await ime(page, [{ compose: 'Čaj' }, { commit: 'Čajovna ' }, { enter: true }]);
  assert.ok(await bodyFocused(page), 'Next puts the caret into the body at once');
  await tap(page, titleField(page), 'Title');
  assert.equal(await bodyFocused(page), false, 'the caret is in Title again');
  assert.equal((await core.files())['Pages/Čajovna.md'], undefined, 'the note is still being created');
  assert.equal(await eventually(() => titleField(page).count(), (n) => n === 0, 6000), 0, 'the title is fixed once the note exists');
  assert.equal(await eventually(() => bodyFocused(page), (b) => b, 2000), true, 'the caret is in the body');
  await ime(page, [{ compose: 'slovo' }, { commit: 'slovo ' }]);
  assert.equal(await noteBody(page).innerText(), 'slovo ', 'what is typed next is in the body');
});
