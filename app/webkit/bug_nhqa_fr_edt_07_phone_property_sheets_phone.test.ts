// QA review of slice NH, part one (docs/acceptance/note-header.md FR-EDT-07 AC-32): regressions found before the merge.
// - Closing the relation sheet while a tapped choice is still being resolved writes nothing.
// - Tab reaches `Close` from the date picker inside its sheet.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { EDIT_NOW, must, sleep, systemBack } from './phone-helpers';
import { needTabs, propRow, startTabs, T, tapTab } from './phone-tabs-helpers';

const start = async (page: Parameters<typeof tapTab>[0]) => {
  const core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}`, now: EDIT_NOW,
    edit: (f) => { const p = T.porada.normalize('NFC'); f[p] = f[p].replace('  - "[[Petr Dvořák]]"\n', ''); } });
  await needTabs(page);
  await tapTab(page, 'properties');
  return core;
};

test('bug_nhqa_fr_edt_07_a_cancelled_relation_choice_writes_nothing', async ({ page }) => {
  const core = await start(page);
  await (await must(propRow(page, 'účastníci').getByRole('button', { name: 'Add Účastníci' }), 'Add Účastníci')).tap();
  const option = await must(page.getByRole('dialog', { name: 'Choose Účastníci' }).getByRole('option', { name: /Petr Dvořák/ }), 'Petr Dvořák');
  await core.delayCommand('link_resolve', 800);
  await option.tap();
  await sleep(100);
  await systemBack(page);
  await sleep(1500);
  assert.equal(await page.getByRole('dialog').count(), 0, 'Back closed the sheet');
  assert.deepEqual(await core.writesTo(), [], 'the cancelled choice writes nothing');
});

test('bug_nhqa_fr_edt_07_tab_reaches_close_in_the_date_sheet', async ({ page }) => {
  await start(page);
  await (await must(propRow(page, 'datum').getByRole('button', { name: /^Datum: / }), 'Datum')).tap();
  const dialog = await must(page.getByRole('dialog', { name: 'Datum' }), 'the sheet Datum');
  let reached = false;
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await dialog.getByRole('button', { name: 'Close' }).evaluate((e) => e === document.activeElement);
  }
  assert.ok(reached, 'Tab reaches Close');
});
