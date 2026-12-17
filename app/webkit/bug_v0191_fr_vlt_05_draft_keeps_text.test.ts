// Bug (QA review of the review-state change): a new object whose first save failed lost its text when its type changed
// (the palette's `Change type…`, and the `More` menu's since it starts a new draft). FR-VLT-05 AC-4, NFR-REL-02.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { click, eventually, fileText, inboxVault, must, runCommand, sleep, startMain } from './capture-helpers';
import { editorBody } from './editor-helpers';
import { mustBeDraft, pressNewObject } from './helpers';
import { changeTo } from './type-moves-helpers';

test.use({ timezoneId: 'Europe/Prague' });

for (const [how, from, to, file, review] of [
  ['More', 'Page', 'Nápad', 'Nápady/Zkouška.md', 'unreviewed'],
  ['More', 'Nápad', 'Page', 'Pages/Zkouška.md', null],
  ['the palette', 'Page', 'Nápad', 'Nápady/Zkouška.md', 'unreviewed'],
] as const) {
  test(`bug_v0191_fr_vlt_05_a_draft_whose_first_save_failed_keeps_its_text_when_its_type_changes_to_${to}_from_${how.replace(' ', '_')}`, async ({ page }) => {
    const core = await startMain(page, { vault: inboxVault() });
    await pressNewObject(page, '⌘N', from, 5000);
    await mustBeDraft(page, '⌘N', 5000);
    await core.writeControl({ fail: 'Io' });
    await (await must(page.getByRole('textbox', { name: 'Title', exact: true }), 'Title')).click();
    await page.keyboard.insertText('Zkouška');
    await page.keyboard.press('Enter');
    await editorBody(page).click();
    await page.keyboard.insertText('Důležitý text.');
    await sleep(800); // the first save has failed
    if (how === 'More') await changeTo(page, to);
    else {
      await runCommand(page, 'Change type…');
      await click(page.getByRole('menu', { name: 'Type' }).getByRole('menuitemradio', { name: to, exact: true }), to);
    }
    await core.writeControl({ fail: null });
    await editorBody(page).click();
    await page.keyboard.press('Meta+ArrowDown');
    await page.keyboard.insertText(' Dál.');
    const t = await eventually(() => fileText(core, file), (x) => !!x?.includes('Dál.'), 5000);
    assert.ok(t?.includes('Důležitý text. Dál.'), 'the text stays');
    assert.ok(new RegExp(`^type: ${to.toLowerCase()} *$`, 'm').test(t ?? ''), 'its new type');
    assert.equal(/^review: (\S+) *$/m.exec(t ?? '')?.[1] ?? null, review, 'its review state follows the type');
  });
}
