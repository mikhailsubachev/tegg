// Bug (QA review of the review-state change, D-3341): a new, unsaved object whose type is changed from its `More` menu
// was created with the type it started with, so its first save failed. FR-TYP-07, FR-TYP-12, FR-STO-04 AC-15, AC-16.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, fileText, inboxVault, must, startMain } from './capture-helpers';
import { mustBeDraft, pressNewObject } from './helpers';
import { changeTo } from './type-moves-helpers';

test.use({ timezoneId: 'Europe/Prague' });

for (const [from, to, file, type, review] of [
  ['Quick Note', 'Page', 'Pages/Zkouška.md', 'page', null],
  ['Page', 'Nápad', 'Nápady/Zkouška.md', 'nápad', 'unreviewed'],
] as const) {
  test(`bug_v0191_fr_typ_07_a_new_object_changed_to_${type}_saves_as_one`, async ({ page }) => {
    const core = await startMain(page, { vault: inboxVault() });
    await pressNewObject(page, '⌘N', from, 5000);
    await mustBeDraft(page, '⌘N', 5000);
    await changeTo(page, to);
    const title = await must(page.getByRole('textbox', { name: 'Title', exact: true }), 'Title');
    await title.click();
    await page.keyboard.insertText('Zkouška');
    await page.keyboard.press('Enter');
    const t = await eventually(() => fileText(core, file), (x) => x !== undefined, 3000);
    assert.match(t ?? '', new RegExp(`^type: ${type} *$`, 'm'), `${file} is created`);
    assert.equal(/^review: (\S+) *$/m.exec(t ?? '')?.[1] ?? null, review, 'its review state follows the type');
  });
}
