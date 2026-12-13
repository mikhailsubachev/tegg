// Slice SM-1, QA review (qa/reviews/slice-sm1-build.md, findings 6 and 10): a note Docs saves again without a change
// while an edit waits, and a link in the title of a labelled callout.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { mergeDialog } from './editor-helpers';
import { absent, editorBody, eventually, fileWhen, main, must, mustBeSaved, mustCaret, openMm, startMm } from './mindmap-helpers';
import { NOW, SM, original, smVault } from './standard-markdown-helpers';

test.use({ timezoneId: 'Europe/Prague' });

test('bug_sm1_fr_fmt_14_ac10_a_resave_that_reads_the_same_is_no_conflict', async ({ page }) => {
  const core = await openMm(page, SM.docs, { vault: smVault(), now: NOW });
  await must(editorBody(page), 'the editor');
  await mustCaret(editorBody(page), 'Obyčejná věta', 'in the first paragraph');
  await page.keyboard.type(' navíc');
  const again = original(SM.docs).replace('---\n\n', '---\n\n\n');
  assert.notEqual(again, original(SM.docs), 'setup: other bytes');
  await core.setFile(SM.docs, again);
  const t = await fileWhen(core, SM.docs, (x) => !!x?.includes('navíc'));
  assert.ok(t?.includes('Obyčejná věta navíc.'), 'the edit is saved');
  await mustBeSaved(page);
  assert.ok(await absent(mergeDialog(page)), 'no conflict is shown');
});

test('bug_sm1_fr_fmt_14_ac7_a_link_in_a_labels_title_is_a_link', async ({ page }) => {
  const path = 'Pages/Štítek.md';
  const text = '---\nid: 01JBSM00000000000000000G01\ntype: page\ntitle: Štítek\n---\n> **Note: Jízdenky do [Telče](./Telč.md)**\n> text\n';
  await startMm(page, { vault: smVault((f) => { f[path] = text; }), at: path, now: NOW, readView: true });
  const note = await must(main(page).getByRole('note'), 'the callout');
  const link = note.locator('.callout-title [data-link-kind]');
  assert.equal(await eventually(() => link.count(), (n) => n === 1), 1, 'the link is in the title');
  assert.equal((await note.locator('.callout-text').innerText()).replace(/\s+/g, ' ').trim(), 'Jízdenky do Telče', 'after its words, without the label');
  await link.click();
  await must(page.getByRole('dialog', { name: 'Preview: Telč' }), 'a click shows the linked note (FR-LNK-11)');
});
