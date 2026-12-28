// Slice EX-P, L5p (projects `phone-webkit`, `phone-chromium`): what the QA review of the export on the phone found (D-3603 f,
// proposed): a failure once the sheet is closed, a replaced file that couldn't be put back, and `Open` on a file that is gone.
// Interface docs/contracts/android-export.md §1, §4, §5; the rest is phone_export.ac.test.ts.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { callsOf } from './capture-helpers';
import { EX, NOW, exportVault } from './export-helpers';
import { absent } from './helpers';
import { assertZeroWrites, eventually, fileStateOf, moreButton, moreMenu, must, notice, rx, sheet, startPhone, tap, ui, type PhoneHandle, type PhoneOptions } from './phone-helpers';
import { axeContrast } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague' });

async function openPhone(page: Page, path: string, { theme, ...o }: PhoneOptions & { theme?: 'light' | 'dark' }): Promise<PhoneHandle> {
  const core = await startPhone(page, { vault: exportVault(), route: `note/${path}`, now: NOW, uiState: ui({ theme }), ...o });
  await must(moreButton(page), `setup: More actions of ${path}`, 8000);
  return core;
}
const exportSheet = (page: Page) => sheet(page, 'Export note');
const button = (page: Page, name: string) => exportSheet(page).getByRole('button', { name: rx(name) });
const done = (page: Page) => notice(page).filter({ hasText: 'Exported to' });
const failure = (page: Page) => page.getByRole('alert').filter({ hasText: 'The note couldn\'t be exported.' });
async function openExport(page: Page) {
  await tap(page, moreButton(page), 'More actions');
  await tap(page, moreMenu(page).getByRole('menuitem', { name: rx('Export…') }), 'menuitem "Export…"');
  await must(exportSheet(page), 'the sheet "Export note"');
}

test('fr_exp_02_ac17_a_copy_that_fails_with_the_sheet_closed_says_so', async ({ page }) => {
  const core = await openPhone(page, EX.plan, { export: { failCopy: true, holdSaveMs: 4000 } });
  await openExport(page);
  await tap(page, button(page, 'Save…'), 'button "Save…"');
  await eventually(() => callsOf(core, 'phone_export_save'), (c) => c.length === 1, 5000);
  await tap(page, button(page, 'Close'), 'Close');
  assert.ok(await absent(exportSheet(page)), 'setup: the sheet is closed while the file is copied');
  assert.equal(await failure(page).count(), 0, 'setup: the copy still runs');
  await must(failure(page), 'the alert "The note couldn\'t be exported."', 8000);
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_exp_02_ac17_the_kept_copy_is_offered (${theme})`, async ({ page }) => {
    const core = await openPhone(page, EX.chybi, { theme, install: true, export: { keepOld: true } });
    const before = await fileStateOf(core);
    await openExport(page);
    await tap(page, button(page, 'Save…'), 'button "Save…"');
    const alert = await must(page.getByRole('alert').filter({ hasText: 'Tegg kept a copy of that file.' }), 'the alert about the kept copy', 5000);
    assert.ok(await absent(exportSheet(page)), 'the sheet closes');
    assert.equal(await done(page).count(), 0, 'no message of success');
    assert.deepEqual(await axeContrast(page), [], 'enough contrast');
    await page.clock.fastForward(120_000);
    await tap(page, alert.getByRole('button', { name: rx('Share…') }), 'Share…');
    const shares = await eventually(() => callsOf(core, 'phone_export_share'), (c) => c.length > 0, 5000);
    assert.deepEqual(shares.map((c) => c.args), [{ id: 2 }], 'the kept copy is shared, not the made file');
    assert.equal(await alert.count(), 1, 'it stays until it is dismissed');
    await tap(page, alert.getByRole('button', { name: rx('Dismiss') }), 'Dismiss');
    assert.ok(await absent(alert), 'then it is gone');
    await assertZeroWrites(core, before, 'a kept copy');
  });
}

test('fr_exp_01_ac12_a_file_that_is_gone_is_not_a_missing_app', async ({ page }) => {
  await openPhone(page, EX.jen, { export: { noViewer: 'Io' } });
  await openExport(page);
  await tap(page, button(page, 'Save…'), 'button "Save…"');
  await tap(page, (await must(done(page), 'the message')).getByRole('button', { name: rx('Open') }), 'Open');
  await must(page.getByRole('alert').filter({ hasText: 'The file couldn\'t be opened.' }), 'the alert');
  assert.equal(await page.getByText('No app on this phone opens this file.').count(), 0);
});
