// D-3451 (docs/acceptance/types.md FR-TYP-12 AC-9): the notes a review switch can't read reach the user, also when no
// other note changes and so no dialog opens.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, fileWhen, gotoSettings, must, nfc, openTypes, section, seen, typeFile, typesVault } from './review-switch-helpers';
import { jobStatus, notUpdatedList } from './type-moves-helpers';

test('bug_v0200_fr_typ_12_ac9_a_switch_with_only_online_only_notes_lists_them', async ({ page }) => {
  const core = await openTypes(page, undefined, { vault: typesVault() });
  await core.skipOnWrite(P.napadKOvereni, 'placeholder');
  await gotoSettings(page, 'Nápady', 'Nápad');
  await (await must(section(page, 'Review workflow').getByRole('switch', { name: 'Review workflow' }), 'the switch')).click();
  await fileWhen(core, typeFile('nápad'), (t) => !!t?.includes('review: false'));
  assert.equal(await seen(page.getByRole('dialog').or(page.getByRole('alertdialog')), 300), false, 'nothing to ask');
  await must(jobStatus(page, 'Review turned off · removed from 0 notes · 1 not changed (not downloaded)'), 'the status');
  assert.deepEqual((await core.jobs()).at(-1)?.skipped.map((s) => [nfc(s.path), s.reason]), [[nfc(P.napadKOvereni), 'placeholder']]);
  await (await must(page.getByRole('button', { name: 'Show', exact: true }), 'Show')).click();
  assert.equal(await seen(notUpdatedList(page).getByText('not downloaded')), true, 'the list gives the reason');
});
